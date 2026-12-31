import { z } from "zod";

export const ALLOWED_VISION_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

export type VisionMimeType = (typeof ALLOWED_VISION_MIME_TYPES)[number];

/** Raw byte cap kept under Next.js default 1 MB Server Action limit. */
export const MAX_VISION_RAW_BYTES = 900_000;

/** Raw client input cap before canvas compression. */
export const MAX_CLIENT_INPUT_BYTES = 15 * 1024 * 1024;

export const MAX_VISION_NOTE_LENGTH = 240;

export const visionNoteSchema = z
  .string()
  .trim()
  .max(MAX_VISION_NOTE_LENGTH, {
    error: `Keep your photo note under ${MAX_VISION_NOTE_LENGTH} characters.`,
  });

export function isAllowedVisionMimeType(mime: string): mime is VisionMimeType {
  const normalized = mime.trim().toLowerCase();
  return (ALLOWED_VISION_MIME_TYPES as readonly string[]).includes(normalized);
}

/**
 * Inspect actual file header bytes (magic numbers) so renamed non-images
 * cannot spoof an image MIME type.
 */
export function detectImageMimeFromBytes(bytes: Uint8Array): VisionMimeType | null {
  if (bytes.length < 12) return null;

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "image/png";
  }

  // WebP: "RIFF" .... "WEBP"
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "image/webp";
  }

  return null;
}

export type VisionValidationResult =
  | { ok: true; mimeType: VisionMimeType; note: string }
  | { ok: false; error: string };

export function validateVisionUpload(params: {
  bytes: Uint8Array;
  declaredMime?: string | null;
  note?: string | null;
}): VisionValidationResult {
  const { bytes, declaredMime, note } = params;

  if (bytes.length === 0) {
    return { ok: false, error: "The selected photo appears empty. Please choose another image." };
  }

  if (bytes.length > MAX_VISION_RAW_BYTES) {
    return {
      ok: false,
      error: "Photo is still too large after compression (limit ~900 KB). Try cropping closer to your plate.",
    };
  }

  const detectedMime = detectImageMimeFromBytes(bytes);
  if (!detectedMime) {
    return {
      ok: false,
      error: "Unsupported or invalid image file. Use a clear JPG, PNG, or WebP meal photo.",
    };
  }

  if (declaredMime && declaredMime.trim().length > 0) {
    const cleanDeclared = declaredMime.trim().toLowerCase();
    if (!isAllowedVisionMimeType(cleanDeclared)) {
      return {
        ok: false,
        error: "Unsupported photo format. Please use JPG, PNG, or WebP.",
      };
    }
  }

  const parsedNote = visionNoteSchema.safeParse(note ?? "");
  if (!parsedNote.success) {
    return {
      ok: false,
      error: parsedNote.error.issues[0]?.message ?? "Photo note is too long.",
    };
  }

  return {
    ok: true,
    mimeType: detectedMime,
    note: parsedNote.data,
  };
}

export function formatBytesCompact(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 KB";
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
