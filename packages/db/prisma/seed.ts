import { fileURLToPath } from "node:url";
import { config } from "dotenv";

// Load root .env before dynamically importing @viora/db client
const rootEnvPath = fileURLToPath(new URL("../../../.env", import.meta.url));
config({ path: rootEnvPath, quiet: true });

interface SeedFood {
  slug: string;
  name: string;
  category: string;
  region: "Indian" | "General";
  servingLabel: string;
  servingGrams: number;
  caloriesPerServing: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fiberG: number;
  sugarG: number | null;
  sodiumMg: number | null;
  dietType: "VEGAN" | "VEGETARIAN" | "EGGETARIAN" | "NON_VEGETARIAN";
  allergens: string[];
  confidence: "HIGH" | "MEDIUM" | "LOW";
  uncertaintyPct: number;
}

const CURATED_FOODS: SeedFood[] = [
  // Staples (Grains & Breads)
  { slug: "roti-phulka", name: "Roti / Phulka (whole wheat)", category: "Staples", region: "Indian", servingLabel: "1 medium roti", servingGrams: 35, caloriesPerServing: 104, proteinG: 3.1, carbsG: 20.5, fatG: 0.9, fiberG: 2.7, sugarG: 0.2, sodiumMg: 120, dietType: "VEGAN", allergens: ["gluten"], confidence: "HIGH", uncertaintyPct: 10 },
  { slug: "tandoori-roti-plain", name: "Tandoori Roti (no butter)", category: "Staples", region: "Indian", servingLabel: "1 medium roti", servingGrams: 50, caloriesPerServing: 148, proteinG: 4.5, carbsG: 28, fatG: 1.8, fiberG: 3.2, sugarG: 0.5, sodiumMg: 210, dietType: "VEGAN", allergens: ["gluten"], confidence: "MEDIUM", uncertaintyPct: 15 },
  { slug: "plain-paratha", name: "Plain Paratha (whole wheat)", category: "Staples", region: "Indian", servingLabel: "1 medium paratha", servingGrams: 80, caloriesPerServing: 260, proteinG: 5.5, carbsG: 34, fatG: 11, fiberG: 3.5, sugarG: 0.5, sodiumMg: 280, dietType: "VEGETARIAN", allergens: ["gluten", "dairy"], confidence: "LOW", uncertaintyPct: 20 },
  { slug: "aloo-paratha", name: "Aloo Paratha", category: "Staples", region: "Indian", servingLabel: "1 medium paratha", servingGrams: 120, caloriesPerServing: 310, proteinG: 6.5, carbsG: 43, fatG: 12.5, fiberG: 4.0, sugarG: 1.5, sodiumMg: 420, dietType: "VEGETARIAN", allergens: ["gluten", "dairy"], confidence: "LOW", uncertaintyPct: 20 },
  { slug: "plain-naan", name: "Plain Naan", category: "Staples", region: "Indian", servingLabel: "1 medium naan", servingGrams: 90, caloriesPerServing: 262, proteinG: 7.6, carbsG: 45, fatG: 5.4, fiberG: 2.0, sugarG: 3.0, sodiumMg: 410, dietType: "VEGETARIAN", allergens: ["gluten", "dairy"], confidence: "LOW", uncertaintyPct: 22 },
  { slug: "white-rice-cooked", name: "Steamed White Rice", category: "Staples", region: "Indian", servingLabel: "1 katori (cooked)", servingGrams: 150, caloriesPerServing: 195, proteinG: 4.0, carbsG: 42.3, fatG: 0.4, fiberG: 0.6, sugarG: 0.1, sodiumMg: 5, dietType: "VEGAN", allergens: [], confidence: "HIGH", uncertaintyPct: 8 },
  { slug: "brown-rice-cooked", name: "Brown Rice (cooked)", category: "Staples", region: "General", servingLabel: "1 katori (cooked)", servingGrams: 150, caloriesPerServing: 185, proteinG: 4.1, carbsG: 38.4, fatG: 1.4, fiberG: 2.7, sugarG: 0.3, sodiumMg: 5, dietType: "VEGAN", allergens: [], confidence: "HIGH", uncertaintyPct: 8 },
  { slug: "jeera-rice", name: "Jeera Rice", category: "Staples", region: "Indian", servingLabel: "1 katori", servingGrams: 160, caloriesPerServing: 245, proteinG: 4.3, carbsG: 43, fatG: 6.2, fiberG: 1.0, sugarG: 0.3, sodiumMg: 310, dietType: "VEGETARIAN", allergens: ["dairy"], confidence: "MEDIUM", uncertaintyPct: 15 },
  { slug: "poha", name: "Poha (with peanuts)", category: "Staples", region: "Indian", servingLabel: "1 bowl", servingGrams: 180, caloriesPerServing: 250, proteinG: 5.5, carbsG: 38, fatG: 8.5, fiberG: 3.0, sugarG: 2.0, sodiumMg: 380, dietType: "VEGAN", allergens: ["peanuts"], confidence: "MEDIUM", uncertaintyPct: 15 },
  { slug: "upma-rava", name: "Rava Upma", category: "Staples", region: "Indian", servingLabel: "1 bowl", servingGrams: 180, caloriesPerServing: 235, proteinG: 5.6, carbsG: 35, fatG: 8.0, fiberG: 2.2, sugarG: 1.8, sodiumMg: 420, dietType: "VEGETARIAN", allergens: ["gluten"], confidence: "MEDIUM", uncertaintyPct: 15 },
  { slug: "idli-plain", name: "Idli (steamed)", category: "Staples", region: "Indian", servingLabel: "2 medium idlis", servingGrams: 100, caloriesPerServing: 140, proteinG: 4.0, carbsG: 28.5, fatG: 0.6, fiberG: 1.5, sugarG: 0.4, sodiumMg: 260, dietType: "VEGAN", allergens: [], confidence: "HIGH", uncertaintyPct: 10 },
  { slug: "dosa-plain", name: "Plain Dosa", category: "Staples", region: "Indian", servingLabel: "1 medium dosa", servingGrams: 90, caloriesPerServing: 168, proteinG: 3.9, carbsG: 29.0, fatG: 3.7, fiberG: 1.5, sugarG: 0.6, sodiumMg: 290, dietType: "VEGAN", allergens: [], confidence: "MEDIUM", uncertaintyPct: 15 },
  { slug: "masala-dosa", name: "Masala Dosa", category: "Staples", region: "Indian", servingLabel: "1 medium dosa", servingGrams: 180, caloriesPerServing: 325, proteinG: 6.5, carbsG: 48.0, fatG: 12.0, fiberG: 3.8, sugarG: 2.0, sodiumMg: 540, dietType: "VEGETARIAN", allergens: [], confidence: "LOW", uncertaintyPct: 20 },
  { slug: "moong-dal-chilla", name: "Moong Dal Chilla", category: "Staples", region: "Indian", servingLabel: "1 medium chilla", servingGrams: 90, caloriesPerServing: 155, proteinG: 9.5, carbsG: 18.0, fatG: 4.8, fiberG: 3.5, sugarG: 1.2, sodiumMg: 280, dietType: "VEGAN", allergens: [], confidence: "MEDIUM", uncertaintyPct: 12 },
  { slug: "besan-chilla", name: "Besan Chilla", category: "Staples", region: "Indian", servingLabel: "1 medium chilla", servingGrams: 90, caloriesPerServing: 175, proteinG: 8.5, carbsG: 20.0, fatG: 6.5, fiberG: 4.0, sugarG: 2.0, sodiumMg: 290, dietType: "VEGAN", allergens: [], confidence: "MEDIUM", uncertaintyPct: 12 },
  { slug: "rolled-oats-dry", name: "Rolled Oats (dry)", category: "Staples", region: "General", servingLabel: "40g serving", servingGrams: 40, caloriesPerServing: 152, proteinG: 5.4, carbsG: 27.0, fatG: 2.8, fiberG: 4.0, sugarG: 0.4, sodiumMg: 2, dietType: "VEGAN", allergens: ["gluten"], confidence: "HIGH", uncertaintyPct: 5 },
  { slug: "whole-wheat-bread", name: "Whole Wheat Bread", category: "Staples", region: "General", servingLabel: "2 slices", servingGrams: 60, caloriesPerServing: 155, proteinG: 6.0, carbsG: 28.5, fatG: 2.0, fiberG: 3.6, sugarG: 2.8, sodiumMg: 290, dietType: "VEGAN", allergens: ["gluten"], confidence: "HIGH", uncertaintyPct: 5 },
  { slug: "sweet-potato-boiled", name: "Sweet Potato (boiled)", category: "Staples", region: "General", servingLabel: "1 medium", servingGrams: 130, caloriesPerServing: 112, proteinG: 2.6, carbsG: 26.0, fatG: 0.2, fiberG: 4.0, sugarG: 5.4, sodiumMg: 70, dietType: "VEGAN", allergens: [], confidence: "HIGH", uncertaintyPct: 8 },

  // Dal & Legumes
  { slug: "dal-tadka-yellow", name: "Yellow Dal Tadka", category: "Dal & Legumes", region: "Indian", servingLabel: "1 katori", servingGrams: 180, caloriesPerServing: 175, proteinG: 8.5, carbsG: 23.0, fatG: 5.2, fiberG: 5.5, sugarG: 1.8, sodiumMg: 420, dietType: "VEGETARIAN", allergens: ["dairy"], confidence: "MEDIUM", uncertaintyPct: 15 },
  { slug: "moong-dal-plain", name: "Moong Dal (light tadka)", category: "Dal & Legumes", region: "Indian", servingLabel: "1 katori", servingGrams: 180, caloriesPerServing: 145, proteinG: 8.8, carbsG: 21.5, fatG: 2.5, fiberG: 5.2, sugarG: 1.5, sodiumMg: 360, dietType: "VEGAN", allergens: [], confidence: "MEDIUM", uncertaintyPct: 12 },
  { slug: "dal-makhani", name: "Dal Makhani", category: "Dal & Legumes", region: "Indian", servingLabel: "1 katori", servingGrams: 180, caloriesPerServing: 280, proteinG: 9.5, carbsG: 24.0, fatG: 16.0, fiberG: 5.0, sugarG: 2.5, sodiumMg: 540, dietType: "VEGETARIAN", allergens: ["dairy"], confidence: "LOW", uncertaintyPct: 22 },
  { slug: "rajma-masala", name: "Rajma Masala", category: "Dal & Legumes", region: "Indian", servingLabel: "1 katori", servingGrams: 180, caloriesPerServing: 210, proteinG: 9.2, carbsG: 31.0, fatG: 5.5, fiberG: 7.8, sugarG: 2.8, sodiumMg: 460, dietType: "VEGAN", allergens: [], confidence: "MEDIUM", uncertaintyPct: 15 },
  { slug: "chole-masala", name: "Chole / Chana Masala", category: "Dal & Legumes", region: "Indian", servingLabel: "1 katori", servingGrams: 180, caloriesPerServing: 235, proteinG: 9.5, carbsG: 32.0, fatG: 7.5, fiberG: 7.2, sugarG: 3.0, sodiumMg: 490, dietType: "VEGAN", allergens: [], confidence: "MEDIUM", uncertaintyPct: 15 },
  { slug: "boiled-chickpeas", name: "Boiled Chickpeas (Kabuli Chana)", category: "Dal & Legumes", region: "Indian", servingLabel: "100g cooked", servingGrams: 100, caloriesPerServing: 164, proteinG: 8.9, carbsG: 27.4, fatG: 2.6, fiberG: 7.6, sugarG: 4.8, sodiumMg: 7, dietType: "VEGAN", allergens: [], confidence: "HIGH", uncertaintyPct: 6 },
  { slug: "soya-chunks-dry", name: "Soya Chunks (dry)", category: "Dal & Legumes", region: "Indian", servingLabel: "50g dry", servingGrams: 50, caloriesPerServing: 173, proteinG: 26.0, carbsG: 16.5, fatG: 0.3, fiberG: 6.5, sugarG: 2.0, sodiumMg: 10, dietType: "VEGAN", allergens: ["soy"], confidence: "HIGH", uncertaintyPct: 5 },
  { slug: "sprouted-moong", name: "Sprouted Moong", category: "Dal & Legumes", region: "Indian", servingLabel: "1 bowl", servingGrams: 100, caloriesPerServing: 90, proteinG: 7.5, carbsG: 15.0, fatG: 0.6, fiberG: 4.0, sugarG: 2.0, sodiumMg: 15, dietType: "VEGAN", allergens: [], confidence: "HIGH", uncertaintyPct: 8 },
  { slug: "moong-dal-khichdi", name: "Moong Dal Khichdi", category: "Dal & Legumes", region: "Indian", servingLabel: "1 bowl", servingGrams: 220, caloriesPerServing: 225, proteinG: 7.5, carbsG: 36.0, fatG: 5.5, fiberG: 3.8, sugarG: 1.0, sodiumMg: 410, dietType: "VEGETARIAN", allergens: ["dairy"], confidence: "MEDIUM", uncertaintyPct: 15 },
  { slug: "sambar", name: "Sambar", category: "Dal & Legumes", region: "Indian", servingLabel: "1 katori", servingGrams: 180, caloriesPerServing: 110, proteinG: 4.5, carbsG: 16.5, fatG: 2.8, fiberG: 3.8, sugarG: 2.5, sodiumMg: 440, dietType: "VEGAN", allergens: [], confidence: "MEDIUM", uncertaintyPct: 15 },

  // Paneer, Dairy & Plant Protein
  { slug: "paneer-fresh", name: "Paneer (fresh full fat)", category: "Paneer & Dairy", region: "Indian", servingLabel: "100g", servingGrams: 100, caloriesPerServing: 265, proteinG: 18.3, carbsG: 1.2, fatG: 20.8, fiberG: 0, sugarG: 1.0, sodiumMg: 22, dietType: "VEGETARIAN", allergens: ["dairy"], confidence: "HIGH", uncertaintyPct: 8 },
  { slug: "paneer-low-fat", name: "Low-Fat Paneer", category: "Paneer & Dairy", region: "Indian", servingLabel: "100g", servingGrams: 100, caloriesPerServing: 180, proteinG: 22.0, carbsG: 2.5, fatG: 9.0, fiberG: 0, sugarG: 1.5, sodiumMg: 30, dietType: "VEGETARIAN", allergens: ["dairy"], confidence: "HIGH", uncertaintyPct: 8 },
  { slug: "paneer-bhurji", name: "Paneer Bhurji", category: "Paneer & Dairy", region: "Indian", servingLabel: "1 katori", servingGrams: 150, caloriesPerServing: 315, proteinG: 18.0, carbsG: 6.0, fatG: 24.5, fiberG: 1.2, sugarG: 2.0, sodiumMg: 420, dietType: "VEGETARIAN", allergens: ["dairy"], confidence: "MEDIUM", uncertaintyPct: 15 },
  { slug: "palak-paneer", name: "Palak Paneer", category: "Paneer & Dairy", region: "Indian", servingLabel: "1 katori", servingGrams: 180, caloriesPerServing: 260, proteinG: 12.5, carbsG: 9.0, fatG: 19.5, fiberG: 3.0, sugarG: 2.2, sodiumMg: 510, dietType: "VEGETARIAN", allergens: ["dairy"], confidence: "LOW", uncertaintyPct: 20 },
  { slug: "curd-dahi-full-fat", name: "Curd / Dahi (plain)", category: "Paneer & Dairy", region: "Indian", servingLabel: "1 katori", servingGrams: 150, caloriesPerServing: 92, proteinG: 5.0, carbsG: 6.5, fatG: 5.0, fiberG: 0, sugarG: 6.0, sodiumMg: 65, dietType: "VEGETARIAN", allergens: ["dairy"], confidence: "HIGH", uncertaintyPct: 8 },
  { slug: "curd-dahi-low-fat", name: "Low-Fat Curd / Dahi", category: "Paneer & Dairy", region: "Indian", servingLabel: "1 katori", servingGrams: 150, caloriesPerServing: 68, proteinG: 5.8, carbsG: 7.0, fatG: 1.8, fiberG: 0, sugarG: 6.2, sodiumMg: 70, dietType: "VEGETARIAN", allergens: ["dairy"], confidence: "HIGH", uncertaintyPct: 8 },
  { slug: "greek-yogurt-plain", name: "Greek Yogurt (plain)", category: "Paneer & Dairy", region: "General", servingLabel: "150g cup", servingGrams: 150, caloriesPerServing: 115, proteinG: 15.0, carbsG: 5.5, fatG: 3.5, fiberG: 0, sugarG: 4.5, sodiumMg: 55, dietType: "VEGETARIAN", allergens: ["dairy"], confidence: "HIGH", uncertaintyPct: 5 },
  { slug: "toned-milk", name: "Toned Milk", category: "Paneer & Dairy", region: "Indian", servingLabel: "1 glass (250ml)", servingGrams: 250, caloriesPerServing: 145, proteinG: 7.5, carbsG: 12.0, fatG: 7.5, fiberG: 0, sugarG: 11.8, sodiumMg: 105, dietType: "VEGETARIAN", allergens: ["dairy"], confidence: "HIGH", uncertaintyPct: 5 },
  { slug: "skimmed-milk", name: "Skimmed Milk", category: "Paneer & Dairy", region: "General", servingLabel: "1 glass (250ml)", servingGrams: 250, caloriesPerServing: 88, proteinG: 8.5, carbsG: 12.5, fatG: 0.3, fiberG: 0, sugarG: 12.0, sodiumMg: 110, dietType: "VEGETARIAN", allergens: ["dairy"], confidence: "HIGH", uncertaintyPct: 5 },
  { slug: "butter-tbsp", name: "Butter", category: "Paneer & Dairy", region: "General", servingLabel: "1 tbsp", servingGrams: 14, caloriesPerServing: 100, proteinG: 0.1, carbsG: 0, fatG: 11.4, fiberG: 0, sugarG: 0, sodiumMg: 90, dietType: "VEGETARIAN", allergens: ["dairy"], confidence: "HIGH", uncertaintyPct: 5 },
  { slug: "desi-ghee-tsp", name: "Desi Ghee", category: "Paneer & Dairy", region: "Indian", servingLabel: "1 tsp", servingGrams: 5, caloriesPerServing: 45, proteinG: 0, carbsG: 0, fatG: 5.0, fiberG: 0, sugarG: 0, sodiumMg: 0, dietType: "VEGETARIAN", allergens: ["dairy"], confidence: "HIGH", uncertaintyPct: 5 },
  { slug: "tofu-firm", name: "Tofu (firm)", category: "Paneer & Dairy", region: "General", servingLabel: "100g", servingGrams: 100, caloriesPerServing: 144, proteinG: 15.8, carbsG: 3.9, fatG: 8.7, fiberG: 2.3, sugarG: 0.6, sodiumMg: 14, dietType: "VEGAN", allergens: ["soy"], confidence: "HIGH", uncertaintyPct: 6 },

  // Sabzi & Curries
  { slug: "mixed-veg-sabzi", name: "Mixed Veg Sabzi", category: "Sabzi & Curries", region: "Indian", servingLabel: "1 katori", servingGrams: 150, caloriesPerServing: 135, proteinG: 3.5, carbsG: 15.0, fatG: 6.8, fiberG: 4.2, sugarG: 3.0, sodiumMg: 380, dietType: "VEGAN", allergens: [], confidence: "MEDIUM", uncertaintyPct: 15 },
  { slug: "aloo-gobi", name: "Aloo Gobi", category: "Sabzi & Curries", region: "Indian", servingLabel: "1 katori", servingGrams: 150, caloriesPerServing: 160, proteinG: 3.2, carbsG: 19.5, fatG: 7.8, fiberG: 3.8, sugarG: 2.5, sodiumMg: 390, dietType: "VEGAN", allergens: [], confidence: "MEDIUM", uncertaintyPct: 15 },
  { slug: "bhindi-masala", name: "Bhindi Masala", category: "Sabzi & Curries", region: "Indian", servingLabel: "1 katori", servingGrams: 150, caloriesPerServing: 145, proteinG: 3.0, carbsG: 13.0, fatG: 9.0, fiberG: 4.5, sugarG: 2.8, sodiumMg: 370, dietType: "VEGAN", allergens: [], confidence: "MEDIUM", uncertaintyPct: 15 },
  { slug: "matar-paneer", name: "Matar Paneer", category: "Sabzi & Curries", region: "Indian", servingLabel: "1 katori", servingGrams: 180, caloriesPerServing: 265, proteinG: 11.0, carbsG: 15.0, fatG: 18.0, fiberG: 3.5, sugarG: 3.2, sodiumMg: 510, dietType: "VEGETARIAN", allergens: ["dairy"], confidence: "LOW", uncertaintyPct: 20 },
  { slug: "cucumber-tomato-salad", name: "Cucumber Tomato Salad", category: "Sabzi & Curries", region: "Indian", servingLabel: "1 bowl", servingGrams: 150, caloriesPerServing: 32, proteinG: 1.2, carbsG: 6.5, fatG: 0.3, fiberG: 1.8, sugarG: 3.2, sodiumMg: 12, dietType: "VEGAN", allergens: [], confidence: "HIGH", uncertaintyPct: 10 },

  // Eggs
  { slug: "boiled-egg-whole", name: "Boiled Whole Egg", category: "Eggs", region: "General", servingLabel: "1 large egg", servingGrams: 50, caloriesPerServing: 78, proteinG: 6.3, carbsG: 0.6, fatG: 5.3, fiberG: 0, sugarG: 0.6, sodiumMg: 62, dietType: "EGGETARIAN", allergens: ["egg"], confidence: "HIGH", uncertaintyPct: 5 },
  { slug: "egg-whites-2", name: "Egg Whites", category: "Eggs", region: "General", servingLabel: "2 large whites", servingGrams: 66, caloriesPerServing: 34, proteinG: 7.2, carbsG: 0.5, fatG: 0.1, fiberG: 0, sugarG: 0.4, sodiumMg: 110, dietType: "EGGETARIAN", allergens: ["egg"], confidence: "HIGH", uncertaintyPct: 5 },
  { slug: "egg-bhurji", name: "Egg Bhurji (2 eggs)", category: "Eggs", region: "Indian", servingLabel: "1 serving (2 eggs)", servingGrams: 130, caloriesPerServing: 210, proteinG: 13.5, carbsG: 4.5, fatG: 15.5, fiberG: 0.8, sugarG: 1.8, sodiumMg: 390, dietType: "EGGETARIAN", allergens: ["egg"], confidence: "MEDIUM", uncertaintyPct: 14 },
  { slug: "masala-omelette", name: "Masala Omelette (2 eggs)", category: "Eggs", region: "Indian", servingLabel: "1 omelette (2 eggs)", servingGrams: 130, caloriesPerServing: 215, proteinG: 13.0, carbsG: 3.5, fatG: 16.5, fiberG: 0.5, sugarG: 1.5, sodiumMg: 380, dietType: "EGGETARIAN", allergens: ["egg"], confidence: "MEDIUM", uncertaintyPct: 14 },

  // Meat & Seafood
  { slug: "chicken-breast-raw", name: "Chicken Breast (raw, skinless)", category: "Meat & Seafood", region: "General", servingLabel: "100g raw", servingGrams: 100, caloriesPerServing: 120, proteinG: 22.5, carbsG: 0, fatG: 2.6, fiberG: 0, sugarG: 0, sodiumMg: 65, dietType: "NON_VEGETARIAN", allergens: [], confidence: "HIGH", uncertaintyPct: 5 },
  { slug: "chicken-breast-cooked", name: "Grilled / Boiled Chicken Breast", category: "Meat & Seafood", region: "General", servingLabel: "100g cooked", servingGrams: 100, caloriesPerServing: 165, proteinG: 31.0, carbsG: 0, fatG: 3.6, fiberG: 0, sugarG: 0, sodiumMg: 74, dietType: "NON_VEGETARIAN", allergens: [], confidence: "HIGH", uncertaintyPct: 8 },
  { slug: "tandoori-chicken", name: "Tandoori Chicken", category: "Meat & Seafood", region: "Indian", servingLabel: "150g edible portion", servingGrams: 150, caloriesPerServing: 265, proteinG: 32.0, carbsG: 4.0, fatG: 13.5, fiberG: 0.5, sugarG: 1.5, sodiumMg: 580, dietType: "NON_VEGETARIAN", allergens: ["dairy"], confidence: "MEDIUM", uncertaintyPct: 15 },
  { slug: "chicken-curry-homestyle", name: "Home-Style Chicken Curry", category: "Meat & Seafood", region: "Indian", servingLabel: "1 katori", servingGrams: 180, caloriesPerServing: 245, proteinG: 24.0, carbsG: 6.5, fatG: 13.5, fiberG: 1.5, sugarG: 2.0, sodiumMg: 520, dietType: "NON_VEGETARIAN", allergens: [], confidence: "MEDIUM", uncertaintyPct: 18 },
  { slug: "butter-chicken", name: "Butter Chicken (restaurant style)", category: "Meat & Seafood", region: "Indian", servingLabel: "1 katori", servingGrams: 180, caloriesPerServing: 345, proteinG: 22.0, carbsG: 11.0, fatG: 23.5, fiberG: 1.5, sugarG: 5.0, sodiumMg: 680, dietType: "NON_VEGETARIAN", allergens: ["dairy", "tree nuts"], confidence: "LOW", uncertaintyPct: 22 },
  { slug: "chicken-biryani", name: "Chicken Biryani", category: "Meat & Seafood", region: "Indian", servingLabel: "1 plate", servingGrams: 300, caloriesPerServing: 485, proteinG: 24.0, carbsG: 58.0, fatG: 17.0, fiberG: 2.8, sugarG: 3.0, sodiumMg: 780, dietType: "NON_VEGETARIAN", allergens: ["dairy"], confidence: "LOW", uncertaintyPct: 22 },
  { slug: "grilled-fish-fillet", name: "Grilled Rohu / Fish Fillet", category: "Meat & Seafood", region: "Indian", servingLabel: "100g cooked", servingGrams: 100, caloriesPerServing: 145, proteinG: 23.0, carbsG: 0, fatG: 5.5, fiberG: 0, sugarG: 0, sodiumMg: 80, dietType: "NON_VEGETARIAN", allergens: ["fish"], confidence: "HIGH", uncertaintyPct: 10 },
  { slug: "prawns-cooked", name: "Prawns / Shrimp (cooked)", category: "Meat & Seafood", region: "General", servingLabel: "100g cooked", servingGrams: 100, caloriesPerServing: 99, proteinG: 24.0, carbsG: 0.2, fatG: 0.3, fiberG: 0, sugarG: 0, sodiumMg: 111, dietType: "NON_VEGETARIAN", allergens: ["shellfish"], confidence: "HIGH", uncertaintyPct: 8 },
  { slug: "mutton-curry", name: "Mutton Curry", category: "Meat & Seafood", region: "Indian", servingLabel: "1 katori", servingGrams: 180, caloriesPerServing: 335, proteinG: 24.0, carbsG: 6.0, fatG: 24.0, fiberG: 1.0, sugarG: 1.5, sodiumMg: 590, dietType: "NON_VEGETARIAN", allergens: [], confidence: "LOW", uncertaintyPct: 22 },

  // Protein & Supplements
  { slug: "whey-protein-concentrate", name: "Whey Protein Concentrate", category: "Protein & Supplements", region: "General", servingLabel: "1 scoop (30g)", servingGrams: 30, caloriesPerServing: 120, proteinG: 24.0, carbsG: 3.0, fatG: 1.8, fiberG: 0.2, sugarG: 1.5, sodiumMg: 90, dietType: "VEGETARIAN", allergens: ["dairy"], confidence: "HIGH", uncertaintyPct: 5 },
  { slug: "whey-protein-isolate", name: "Whey Protein Isolate", category: "Protein & Supplements", region: "General", servingLabel: "1 scoop (30g)", servingGrams: 30, caloriesPerServing: 112, proteinG: 27.0, carbsG: 0.8, fatG: 0.3, fiberG: 0, sugarG: 0.5, sodiumMg: 75, dietType: "VEGETARIAN", allergens: ["dairy"], confidence: "HIGH", uncertaintyPct: 5 },
  { slug: "plant-protein-powder", name: "Plant Protein Powder", category: "Protein & Supplements", region: "General", servingLabel: "1 scoop (35g)", servingGrams: 35, caloriesPerServing: 135, proteinG: 24.0, carbsG: 4.5, fatG: 2.2, fiberG: 2.5, sugarG: 0.5, sodiumMg: 210, dietType: "VEGAN", allergens: [], confidence: "HIGH", uncertaintyPct: 5 },

  // Fruits & Nuts
  { slug: "banana-medium", name: "Banana", category: "Fruits & Nuts", region: "General", servingLabel: "1 medium banana", servingGrams: 118, caloriesPerServing: 105, proteinG: 1.3, carbsG: 27.0, fatG: 0.4, fiberG: 3.1, sugarG: 14.4, sodiumMg: 1, dietType: "VEGAN", allergens: [], confidence: "HIGH", uncertaintyPct: 8 },
  { slug: "apple-medium", name: "Apple", category: "Fruits & Nuts", region: "General", servingLabel: "1 medium apple", servingGrams: 182, caloriesPerServing: 95, proteinG: 0.5, carbsG: 25.0, fatG: 0.3, fiberG: 4.4, sugarG: 19.0, sodiumMg: 2, dietType: "VEGAN", allergens: [], confidence: "HIGH", uncertaintyPct: 8 },
  { slug: "papaya-bowl", name: "Papaya", category: "Fruits & Nuts", region: "Indian", servingLabel: "1 bowl", servingGrams: 150, caloriesPerServing: 65, proteinG: 0.7, carbsG: 16.5, fatG: 0.4, fiberG: 2.6, sugarG: 11.7, sodiumMg: 12, dietType: "VEGAN", allergens: [], confidence: "HIGH", uncertaintyPct: 10 },
  { slug: "mango-medium", name: "Mango", category: "Fruits & Nuts", region: "Indian", servingLabel: "1 medium (edible)", servingGrams: 150, caloriesPerServing: 90, proteinG: 1.2, carbsG: 22.5, fatG: 0.6, fiberG: 2.4, sugarG: 20.5, sodiumMg: 2, dietType: "VEGAN", allergens: [], confidence: "HIGH", uncertaintyPct: 10 },
  { slug: "almonds-10", name: "Almonds", category: "Fruits & Nuts", region: "General", servingLabel: "10 almonds", servingGrams: 14, caloriesPerServing: 81, proteinG: 3.0, carbsG: 3.0, fatG: 7.0, fiberG: 1.7, sugarG: 0.6, sodiumMg: 0, dietType: "VEGAN", allergens: ["tree nuts"], confidence: "HIGH", uncertaintyPct: 5 },
  { slug: "peanut-butter-tbsp", name: "Peanut Butter (natural)", category: "Fruits & Nuts", region: "General", servingLabel: "1 tbsp", servingGrams: 16, caloriesPerServing: 95, proteinG: 4.0, carbsG: 3.2, fatG: 8.0, fiberG: 1.3, sugarG: 1.1, sodiumMg: 5, dietType: "VEGAN", allergens: ["peanuts"], confidence: "HIGH", uncertaintyPct: 5 },
  { slug: "roasted-makhana", name: "Roasted Makhana (Fox Nuts)", category: "Fruits & Nuts", region: "Indian", servingLabel: "1 bowl (25g)", servingGrams: 25, caloriesPerServing: 90, proteinG: 2.5, carbsG: 19.0, fatG: 0.3, fiberG: 2.0, sugarG: 0.2, sodiumMg: 180, dietType: "VEGAN", allergens: [], confidence: "HIGH", uncertaintyPct: 10 },
  { slug: "roasted-chana", name: "Roasted Chana", category: "Fruits & Nuts", region: "Indian", servingLabel: "30g handful", servingGrams: 30, caloriesPerServing: 112, proteinG: 6.5, carbsG: 18.0, fatG: 1.8, fiberG: 4.8, sugarG: 1.2, sodiumMg: 120, dietType: "VEGAN", allergens: [], confidence: "HIGH", uncertaintyPct: 8 },

  // Beverages, Oils & Snacks
  { slug: "cooking-oil-tbsp", name: "Cooking Oil (mustard / olive / sunflower)", category: "Fats & Oils", region: "General", servingLabel: "1 tbsp", servingGrams: 14, caloriesPerServing: 124, proteinG: 0, carbsG: 0, fatG: 14.0, fiberG: 0, sugarG: 0, sodiumMg: 0, dietType: "VEGAN", allergens: [], confidence: "HIGH", uncertaintyPct: 5 },
  { slug: "white-sugar-tsp", name: "White Sugar", category: "Fats & Oils", region: "General", servingLabel: "1 tsp", servingGrams: 4, caloriesPerServing: 16, proteinG: 0, carbsG: 4.2, fatG: 0, fiberG: 0, sugarG: 4.2, sodiumMg: 0, dietType: "VEGAN", allergens: [], confidence: "HIGH", uncertaintyPct: 5 },
  { slug: "honey-tbsp", name: "Honey", category: "Fats & Oils", region: "General", servingLabel: "1 tbsp", servingGrams: 21, caloriesPerServing: 64, proteinG: 0.1, carbsG: 17.3, fatG: 0, fiberG: 0, sugarG: 17.2, sodiumMg: 1, dietType: "VEGETARIAN", allergens: [], confidence: "HIGH", uncertaintyPct: 5 },
  { slug: "masala-chai", name: "Masala Chai (milk + 1 tsp sugar)", category: "Beverages", region: "Indian", servingLabel: "1 cup", servingGrams: 150, caloriesPerServing: 85, proteinG: 2.8, carbsG: 11.5, fatG: 3.0, fiberG: 0, sugarG: 8.5, sodiumMg: 40, dietType: "VEGETARIAN", allergens: ["dairy"], confidence: "MEDIUM", uncertaintyPct: 15 },
  { slug: "black-coffee", name: "Black Coffee (unsweetened)", category: "Beverages", region: "General", servingLabel: "1 cup", servingGrams: 200, caloriesPerServing: 4, proteinG: 0.2, carbsG: 0.3, fatG: 0, fiberG: 0, sugarG: 0, sodiumMg: 4, dietType: "VEGAN", allergens: [], confidence: "HIGH", uncertaintyPct: 5 },
  { slug: "chaas-buttermilk", name: "Plain Chaas (Buttermilk)", category: "Beverages", region: "Indian", servingLabel: "1 glass", servingGrams: 250, caloriesPerServing: 48, proteinG: 2.6, carbsG: 3.8, fatG: 2.4, fiberG: 0, sugarG: 3.5, sodiumMg: 260, dietType: "VEGETARIAN", allergens: ["dairy"], confidence: "MEDIUM", uncertaintyPct: 12 },
  { slug: "samosa-medium", name: "Samosa (potato)", category: "Snacks", region: "Indian", servingLabel: "1 medium samosa", servingGrams: 80, caloriesPerServing: 262, proteinG: 4.5, carbsG: 28.0, fatG: 14.5, fiberG: 2.5, sugarG: 1.5, sodiumMg: 420, dietType: "VEGAN", allergens: ["gluten"], confidence: "LOW", uncertaintyPct: 22 },
  { slug: "maggi-noodles-pack", name: "Maggi Noodles (dry pack)", category: "Snacks", region: "Indian", servingLabel: "1 pack (70g)", servingGrams: 70, caloriesPerServing: 315, proteinG: 6.8, carbsG: 45.0, fatG: 11.8, fiberG: 2.5, sugarG: 1.8, sodiumMg: 820, dietType: "VEGETARIAN", allergens: ["gluten"], confidence: "HIGH", uncertaintyPct: 5 },
  { slug: "khaman-dhokla", name: "Dhokla (steamed)", category: "Snacks", region: "Indian", servingLabel: "2 pieces", servingGrams: 80, caloriesPerServing: 128, proteinG: 4.5, carbsG: 21.0, fatG: 3.0, fiberG: 2.2, sugarG: 4.5, sodiumMg: 340, dietType: "VEGAN", allergens: [], confidence: "MEDIUM", uncertaintyPct: 15 },
  { slug: "veg-momos-steamed", name: "Veg Momos (steamed)", category: "Snacks", region: "Indian", servingLabel: "6 pieces", servingGrams: 180, caloriesPerServing: 255, proteinG: 7.5, carbsG: 42.0, fatG: 6.5, fiberG: 3.0, sugarG: 2.5, sodiumMg: 590, dietType: "VEGAN", allergens: ["gluten"], confidence: "LOW", uncertaintyPct: 20 },
  { slug: "chicken-momos-steamed", name: "Chicken Momos (steamed)", category: "Snacks", region: "Indian", servingLabel: "6 pieces", servingGrams: 180, caloriesPerServing: 305, proteinG: 18.0, carbsG: 36.0, fatG: 9.5, fiberG: 2.0, sugarG: 2.0, sodiumMg: 640, dietType: "NON_VEGETARIAN", allergens: ["gluten"], confidence: "LOW", uncertaintyPct: 20 },
];

async function main() {
  const { prisma } = await import("../src/index.ts");
  try {
    const batchSize = 5;
    for (let i = 0; i < CURATED_FOODS.length; i += batchSize) {
      const batch = CURATED_FOODS.slice(i, i + batchSize);
      await Promise.all(
        batch.map((food) =>
          prisma.foodItem.upsert({
            where: { slug: food.slug },
            create: {
              slug: food.slug,
              name: food.name,
              category: food.category,
              region: food.region,
              servingLabel: food.servingLabel,
              servingGrams: food.servingGrams,
              caloriesPerServing: food.caloriesPerServing,
              proteinG: food.proteinG,
              carbsG: food.carbsG,
              fatG: food.fatG,
              fiberG: food.fiberG,
              sugarG: food.sugarG,
              sodiumMg: food.sodiumMg,
              dietType: food.dietType,
              allergens: food.allergens,
              source: "CURATED",
              confidence: food.confidence,
              uncertaintyPct: food.uncertaintyPct,
              isArchived: false,
            },
            update: {
              name: food.name,
              category: food.category,
              region: food.region,
              servingLabel: food.servingLabel,
              servingGrams: food.servingGrams,
              caloriesPerServing: food.caloriesPerServing,
              proteinG: food.proteinG,
              carbsG: food.carbsG,
              fatG: food.fatG,
              fiberG: food.fiberG,
              sugarG: food.sugarG,
              sodiumMg: food.sodiumMg,
              dietType: food.dietType,
              allergens: food.allergens,
              source: "CURATED",
              confidence: food.confidence,
              uncertaintyPct: food.uncertaintyPct,
              isArchived: false,
            },
          }),
        ),
      );
    }

    const curatedCount = await prisma.foodItem.count({
      where: { source: "CURATED", userId: null },
    });
    const totalCount = await prisma.foodItem.count();
    console.log(`SEED OK: ${curatedCount} curated foods ready (${totalCount} total in DB)`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error("SEED FAILED:", err);
  process.exit(1);
});
