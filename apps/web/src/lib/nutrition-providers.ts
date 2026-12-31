import { z } from "zod";
import {
  DIET_TYPES,
  FOOD_CONFIDENCE_LEVELS,
  checkFoodSafety,
  normalizeAllergens,
  round1,
  type AiFoodDraftItem,
  type DietPreference,
  type FoodSearchItem,
} from "@/lib/nutrition";

const OPEN_FOOD_FACTS_USER_AGENT = "VIORA/0.1 (nutrition-lookup)";
const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";

export function isGeminiConfigured(): boolean {
  return Boolean(process.env["GEMINI_API_KEY"]?.trim());
}

function asFiniteNumber(val: unknown): number | null {
  if (typeof val === "number" && Number.isFinite(val)) return val;
  if (typeof val === "string" && val.trim()) {
    const parsed = Number(val);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function inferOpenFoodFactsDiet(
  labelsRaw: unknown,
  analysisRaw: unknown,
): DietPreference | null {
  const tags: string[] = [];
  if (Array.isArray(labelsRaw)) {
    for (const item of labelsRaw) if (typeof item === "string") tags.push(item.toLowerCase());
  }
  if (Array.isArray(analysisRaw)) {
    for (const item of analysisRaw) if (typeof item === "string") tags.push(item.toLowerCase());
  }
  if (tags.includes("en:vegan")) return "VEGAN";
  if (tags.includes("en:vegetarian")) return "VEGETARIAN";
  if (tags.includes("en:non-vegetarian")) return "NON_VEGETARIAN";
  return null;
}

export async function searchOpenFoodFacts(
  rawQuery: string,
  profile: { allergies: readonly string[]; dietPreference: DietPreference },
): Promise<FoodSearchItem[]> {
  const query = rawQuery.trim();
  if (query.length < 2) return [];

  const url = new URL("https://world.openfoodfacts.org/cgi/search.pl");
  url.searchParams.set("search_terms", query);
  url.searchParams.set("search_simple", "1");
  url.searchParams.set("action", "process");
  url.searchParams.set("json", "1");
  url.searchParams.set("page_size", "12");
  url.searchParams.set(
    "fields",
    "code,product_name,brands,categories,serving_size,serving_quantity,nutriments,allergens_tags,labels_tags,ingredients_analysis_tags",
  );

  try {
    const res = await fetch(url.toString(), {
      method: "GET",
      headers: {
        "User-Agent": OPEN_FOOD_FACTS_USER_AGENT,
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(6_500),
      cache: "no-store",
    });

    if (!res.ok) return [];
    const contentType = res.headers.get("content-type") ?? "";
    if (!contentType.includes("application/json")) return [];

    const json = (await res.json()) as { products?: unknown };
    if (!Array.isArray(json.products)) return [];

    const seen = new Set<string>();
    const results: FoodSearchItem[] = [];

    for (const entry of json.products) {
      if (!entry || typeof entry !== "object") continue;
      const p = entry as Record<string, unknown>;
      const code = typeof p["code"] === "string" ? p["code"].trim() : "";
      const name = typeof p["product_name"] === "string" ? p["product_name"].trim() : "";
      if (!code || !/^[A-Za-z0-9_-]{3,40}$/.test(code) || !name || seen.has(code)) {
        continue;
      }

      const nut =
        p["nutriments"] && typeof p["nutriments"] === "object"
          ? (p["nutriments"] as Record<string, unknown>)
          : null;
      if (!nut) continue;

      const kcal100 =
        asFiniteNumber(nut["energy-kcal_100g"]) ??
        (asFiniteNumber(nut["energy-kj_100g"]) !== null
          ? (asFiniteNumber(nut["energy-kj_100g"]) ?? 0) / 4.184
          : null);
      if (kcal100 === null || kcal100 < 0 || kcal100 > 950) continue;

      const protein100 = Math.max(0, Math.min(100, asFiniteNumber(nut["proteins_100g"]) ?? 0));
      const carbs100 = Math.max(0, Math.min(100, asFiniteNumber(nut["carbohydrates_100g"]) ?? 0));
      const fat100 = Math.max(0, Math.min(100, asFiniteNumber(nut["fat_100g"]) ?? 0));
      const fiberRaw = asFiniteNumber(nut["fiber_100g"]);
      const fiber100 = fiberRaw !== null ? Math.max(0, Math.min(100, fiberRaw)) : null;

      const servingQtyRaw = asFiniteNumber(p["serving_quantity"]);
      const servingGrams =
        servingQtyRaw !== null && servingQtyRaw >= 5 && servingQtyRaw <= 1000
          ? round1(servingQtyRaw)
          : 100;
      const factor = servingGrams / 100;

      const servingSizeText =
        typeof p["serving_size"] === "string" && p["serving_size"].trim()
          ? p["serving_size"].trim().slice(0, 60)
          : `${servingGrams}g`;

      const brand =
        typeof p["brands"] === "string" && p["brands"].trim()
          ? p["brands"].split(",")[0]!.trim().slice(0, 80)
          : null;

      const rawCategory =
        typeof p["categories"] === "string" && p["categories"].trim()
          ? p["categories"].split(",")[0]!.trim().slice(0, 50)
          : "Packaged";

      const allergenTags = Array.isArray(p["allergens_tags"])
        ? p["allergens_tags"].filter((t): t is string => typeof t === "string")
        : [];
      const allergens = normalizeAllergens(allergenTags);
      const dietType = inferOpenFoodFactsDiet(
        p["labels_tags"],
        p["ingredients_analysis_tags"],
      );

      seen.add(code);
      results.push({
        key: `off-${code}`,
        origin: "OPEN_FOOD_FACTS",
        localId: null,
        externalCode: code,
        name: name.slice(0, 140),
        brand,
        category: rawCategory || "Packaged",
        region: "Global",
        servingLabel: servingSizeText,
        servingGrams,
        caloriesPerServing: round1(kcal100 * factor),
        proteinG: round1(protein100 * factor),
        carbsG: round1(carbs100 * factor),
        fatG: round1(fat100 * factor),
        fiberG: fiber100 !== null ? round1(fiber100 * factor) : null,
        dietType,
        allergens,
        source: "BARCODE",
        confidence: "MEDIUM",
        uncertaintyPct: 10,
        safety: checkFoodSafety({ allergens, dietType }, profile),
      });

      if (results.length >= 10) break;
    }

    return results;
  } catch (err) {
    console.warn("[nutrition] Open Food Facts lookup failed:", err);
    return [];
  }
}

const geminiOutputSchema = z.object({
  items: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(160),
        cuisineRegion: z.string().trim().min(1).max(60),
        servingLabel: z.string().trim().min(1).max(80),
        servingGrams: z.number().finite().min(1).max(2000),
        caloriesPerServing: z.number().finite().min(0).max(5000),
        proteinG: z.number().finite().min(0).max(400),
        carbsG: z.number().finite().min(0).max(800),
        fatG: z.number().finite().min(0).max(400),
        fiberG: z.number().finite().min(0).max(200).nullable().optional(),
        dietType: z.enum(DIET_TYPES),
        allergens: z.array(z.string().trim().max(40)).max(15),
        confidence: z.enum(FOOD_CONFIDENCE_LEVELS),
        uncertaintyPct: z.number().finite().min(5).max(45),
        notes: z.string().trim().max(200).nullable().optional(),
      }),
    )
    .min(1)
    .max(8),
});

const GEMINI_RESPONSE_SCHEMA = {
  type: "OBJECT",
  required: ["items"],
  properties: {
    items: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        required: [
          "name",
          "cuisineRegion",
          "servingLabel",
          "servingGrams",
          "caloriesPerServing",
          "proteinG",
          "carbsG",
          "fatG",
          "dietType",
          "allergens",
          "confidence",
          "uncertaintyPct",
        ],
        properties: {
          name: { type: "STRING" },
          cuisineRegion: { type: "STRING" },
          servingLabel: { type: "STRING" },
          servingGrams: { type: "NUMBER" },
          caloriesPerServing: { type: "NUMBER" },
          proteinG: { type: "NUMBER" },
          carbsG: { type: "NUMBER" },
          fatG: { type: "NUMBER" },
          fiberG: { type: "NUMBER", nullable: true },
          dietType: { type: "STRING", enum: [...DIET_TYPES] },
          allergens: { type: "ARRAY", items: { type: "STRING" } },
          confidence: { type: "STRING", enum: [...FOOD_CONFIDENCE_LEVELS] },
          uncertaintyPct: { type: "NUMBER" },
          notes: { type: "STRING", nullable: true },
        },
      },
    },
  },
};

export type AiEstimateResult =
  | { ok: true; model: string; items: AiFoodDraftItem[] }
  | { ok: false; code: "NOT_CONFIGURED" | "UPSTREAM_ERROR" | "BAD_OUTPUT"; error: string };

export async function estimateMealWithGemini(
  mealDescription: string,
  profile: { allergies: readonly string[]; dietPreference: DietPreference },
): Promise<AiEstimateResult> {
  const apiKey = process.env["GEMINI_API_KEY"]?.trim();
  if (!apiKey) {
    return {
      ok: false,
      code: "NOT_CONFIGURED",
      error:
        "Universal AI food estimation activates once GEMINI_API_KEY is added to your server .env file. Local search and global Open Food Facts search work right now.",
    };
  }

  const model = process.env["GEMINI_MODEL"]?.trim() || DEFAULT_GEMINI_MODEL;
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

  const systemPrompt = [
    "You are a nutrition database analyst covering ALL world cuisines (Indian regional, East/Southeast Asian, Middle Eastern, European, African, Americas, street food, home-cooked dishes, and packaged items).",
    "Break the user's meal description into individual food items and return accurate typical nutrition estimates per stated serving (or 1 standard serving if omitted).",
    "Rules:",
    "- Reflect the exact quantities asked (e.g. '2 rotis' -> servingLabel '2 medium rotis', servingGrams ~70, calories/macros for 2 rotis).",
    "- Report standard allergens using lowercase terms when present: dairy, gluten, egg, peanuts, tree nuts, soy, fish, shellfish, sesame.",
    "- Set dietType accurately (VEGAN, VEGETARIAN, EGGETARIAN, NON_VEGETARIAN). Note ghee/butter/paneer/curd = dairy & VEGETARIAN.",
    "- Set confidence HIGH (5-8% uncertainty) for plain whole/weighed foods, MEDIUM (10-16%) for typical home-cooked recipes, LOW (18-30%) for restaurant/street/ambiguous dishes.",
    "- Keep macros mathematically consistent with calories (protein*4 + carbs*4 + fat*9 roughly matches caloriesPerServing).",
    "- Never refuse normal foods and never invent medical advice.",
  ].join("\n");

  const body = {
    systemInstruction: {
      parts: [{ text: systemPrompt }],
    },
    contents: [
      {
        role: "user",
        parts: [{ text: `Estimate nutrition for: ${mealDescription}` }],
      },
    ],
    generationConfig: {
      responseMimeType: "application/json",
      responseSchema: GEMINI_RESPONSE_SCHEMA,
    },
  };

  try {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(18_000),
      cache: "no-store",
    });

    if (!res.ok) {
      const errBody = await res.text().catch(() => "");
      console.error("[nutrition-ai] Gemini HTTP error:", res.status, errBody.slice(0, 400));
      return {
        ok: false,
        code: "UPSTREAM_ERROR",
        error: "Could not reach the AI food estimator right now. Please try again in a moment.",
      };
    }

    const raw = (await res.json()) as {
      candidates?: Array<{
        content?: {
          parts?: Array<{ text?: unknown; thought?: unknown }>;
        };
      }>;
    };

    const parts = raw.candidates?.[0]?.content?.parts ?? [];
    const text = parts
      .filter((part) => part.thought !== true && typeof part.text === "string")
      .map((part) => part.text as string)
      .join("")
      .trim();

    if (!text) {
      return {
        ok: false,
        code: "BAD_OUTPUT",
        error: "AI returned an empty estimate. Try phrasing the dish and portion slightly more specifically.",
      };
    }

    const parsedJson = JSON.parse(text) as unknown;
    const validated = geminiOutputSchema.safeParse(parsedJson);
    if (!validated.success) {
      console.error("[nutrition-ai] Invalid schema from Gemini:", validated.error.issues);
      return {
        ok: false,
        code: "BAD_OUTPUT",
        error: "AI estimate was incomplete. Please try again.",
      };
    }

    const items: AiFoodDraftItem[] = validated.data.items.map((item) => {
      const allergens = normalizeAllergens(item.allergens);
      return {
        name: item.name,
        cuisineRegion: item.cuisineRegion,
        servingLabel: item.servingLabel,
        servingGrams: round1(item.servingGrams),
        caloriesPerServing: round1(item.caloriesPerServing),
        proteinG: round1(item.proteinG),
        carbsG: round1(item.carbsG),
        fatG: round1(item.fatG),
        fiberG: item.fiberG !== undefined && item.fiberG !== null ? round1(item.fiberG) : null,
        dietType: item.dietType,
        allergens,
        confidence: item.confidence,
        uncertaintyPct: Math.round(item.uncertaintyPct),
        notes: item.notes ?? null,
        safety: checkFoodSafety({ allergens, dietType: item.dietType }, profile),
      };
    });

    return { ok: true, model, items };
  } catch (err) {
    console.error("[nutrition-ai] Network/parse failure:", err);
    return {
      ok: false,
      code: "UPSTREAM_ERROR",
      error: "Connection error while estimating meal. Try again or use manual/global search.",
    };
  }
}

const geminiVisionItemSchema = z.object({
  name: z.string().trim().min(1).max(160),
  cuisineRegion: z.string().trim().min(1).max(60),
  servingLabel: z.string().trim().min(1).max(80),
  servingGrams: z.number().finite().min(1).max(2000),
  caloriesPerServing: z.number().finite().min(0).max(5000),
  proteinG: z.number().finite().min(0).max(400),
  carbsG: z.number().finite().min(0).max(800),
  fatG: z.number().finite().min(0).max(400),
  fiberG: z.number().finite().min(0).max(200).nullable().optional(),
  dietType: z.enum(DIET_TYPES),
  allergens: z.array(z.string().trim().max(40)).max(15),
  confidence: z.enum(FOOD_CONFIDENCE_LEVELS),
  uncertaintyPct: z.number().finite().min(5).max(45),
  notes: z.string().trim().max(200).nullable().optional(),
});

const geminiVisionOutputSchema = z.object({
  isFood: z.boolean(),
  mealSummary: z.string().trim().max(240).nullable().optional(),
  items: z.array(geminiVisionItemSchema).max(10),
});

const GEMINI_VISION_RESPONSE_SCHEMA = {
  type: "OBJECT",
  required: ["isFood", "items"],
  properties: {
    isFood: { type: "BOOLEAN" },
    mealSummary: { type: "STRING", nullable: true },
    items: {
      type: "ARRAY",
      items: GEMINI_RESPONSE_SCHEMA.properties.items.items,
    },
  },
};

export type AiVisionEstimateResult =
  | {
      ok: true;
      model: string;
      mealSummary: string | null;
      items: AiFoodDraftItem[];
    }
  | {
      ok: false;
      code: "NOT_CONFIGURED" | "NOT_FOOD" | "UPSTREAM_ERROR" | "BAD_OUTPUT";
      error: string;
    };

export async function estimateMealFromPhotoWithGemini(params: {
  base64Data: string;
  mimeType: "image/jpeg" | "image/png" | "image/webp";
  note?: string;
  profile: { allergies: readonly string[]; dietPreference: DietPreference };
}): Promise<AiVisionEstimateResult> {
  const apiKey = process.env["GEMINI_API_KEY"]?.trim();
  if (!apiKey) {
    return {
      ok: false,
      code: "NOT_CONFIGURED",
      error:
        "Meal photo scanning activates once a Gemini API key is configured on the server.",
    };
  }

  const model = process.env["GEMINI_MODEL"]?.trim() || DEFAULT_GEMINI_MODEL;
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

  const systemPrompt = [
    "You are a nutrition database analyst inspecting a meal photo covering ALL world cuisines (Indian regional thalis/bowls/rotis/curries/street food, East/Southeast Asian, Middle Eastern, European, African, Americas, home-cooked meals, and packaged foods).",
    "Rules:",
    "- First set isFood=true ONLY if recognizable food or caloric/protein beverages appear. If the photo is non-food, pitch-black, or unreadable, set isFood=false and items=[].",
    "- Break the meal into individual visible food items with realistic portion sizes using visual cues (plate, bowl, spoon, cup, rotis/slices count).",
    "- If the user provides an optional note (e.g. 'homemade, low oil, 2 rotis'), treat that note as helpful context for hidden ingredients or exact counts.",
    "- Set mealSummary to one concise plain-text sentence describing the whole plate (or null if isFood=false).",
    "- Report standard allergens using lowercase terms when present: dairy, gluten, egg, peanuts, tree nuts, soy, fish, shellfish, sesame.",
    "- Set dietType accurately (VEGAN, VEGETARIAN, EGGETARIAN, NON_VEGETARIAN). Note ghee/butter/paneer/curd = dairy & VEGETARIAN.",
    "- Calibrate uncertainty honestly for photos: HIGH (5-8%) only for plainly identifiable whole items with clear scale; MEDIUM (10-18%) for typical plated home meals; LOW (20-35%) for gravies, curries, mixed bowls, restaurant/street foods, hidden oil/butter, or unclear lighting.",
    "- Keep macros mathematically consistent (protein*4 + carbs*4 + fat*9 roughly matches caloriesPerServing).",
    "- Never refuse normal foods and never invent medical advice.",
  ].join("\n");

  const userText = params.note?.trim()
    ? `Analyze this meal photo and estimate each visible food item. User context note: ${params.note.trim()}`
    : "Analyze this meal photo and estimate each visible food item with realistic portion sizes.";

  const body = {
    systemInstruction: {
      parts: [{ text: systemPrompt }],
    },
    contents: [
      {
        role: "user",
        parts: [
          { text: userText },
          {
            inlineData: {
              mimeType: params.mimeType,
              data: params.base64Data,
            },
          },
        ],
      },
    ],
    generationConfig: {
      responseMimeType: "application/json",
      responseSchema: GEMINI_VISION_RESPONSE_SCHEMA,
    },
  };

  try {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(25_000),
      cache: "no-store",
    });

    if (!res.ok) {
      const errBody = await res.text().catch(() => "");
      console.error("[nutrition-vision] Gemini HTTP error:", res.status, errBody.slice(0, 400));
      return {
        ok: false,
        code: "UPSTREAM_ERROR",
        error: "Could not scan the meal photo right now. Please try again in a moment.",
      };
    }

    const raw = (await res.json()) as {
      candidates?: Array<{
        content?: {
          parts?: Array<{ text?: unknown; thought?: unknown }>;
        };
      }>;
    };

    const parts = raw.candidates?.[0]?.content?.parts ?? [];
    const text = parts
      .filter((part) => part.thought !== true && typeof part.text === "string")
      .map((part) => part.text as string)
      .join("")
      .trim();

    if (!text) {
      return {
        ok: false,
        code: "BAD_OUTPUT",
        error: "Photo scan returned an empty result. Try a brighter, closer shot of your meal.",
      };
    }

    const parsedJson = JSON.parse(text) as unknown;
    const validated = geminiVisionOutputSchema.safeParse(parsedJson);
    if (!validated.success) {
      console.error("[nutrition-vision] Invalid schema from Gemini:", validated.error.issues);
      return {
        ok: false,
        code: "BAD_OUTPUT",
        error: "Photo estimate was incomplete. Try adding a brief note or clearer photo.",
      };
    }

    if (!validated.data.isFood || validated.data.items.length === 0) {
      return {
        ok: false,
        code: "NOT_FOOD",
        error:
          "No recognizable food or drink found in that photo. Try a well-lit overhead shot of your plate.",
      };
    }

    const items: AiFoodDraftItem[] = validated.data.items.map((item) => {
      const allergens = normalizeAllergens(item.allergens);
      return {
        name: item.name,
        cuisineRegion: item.cuisineRegion,
        servingLabel: item.servingLabel,
        servingGrams: round1(item.servingGrams),
        caloriesPerServing: round1(item.caloriesPerServing),
        proteinG: round1(item.proteinG),
        carbsG: round1(item.carbsG),
        fatG: round1(item.fatG),
        fiberG:
          item.fiberG !== undefined && item.fiberG !== null
            ? round1(item.fiberG)
            : null,
        dietType: item.dietType,
        allergens,
        confidence: item.confidence,
        uncertaintyPct: Math.round(item.uncertaintyPct),
        notes: item.notes ?? null,
        safety: checkFoodSafety({ allergens, dietType: item.dietType }, params.profile),
      };
    });

    return {
      ok: true,
      model,
      mealSummary: validated.data.mealSummary ?? null,
      items,
    };
  } catch (err) {
    console.error("[nutrition-vision] Network/parse failure:", err);
    return {
      ok: false,
      code: "UPSTREAM_ERROR",
      error: "Connection error while scanning your photo. Please try again.",
    };
  }
}
