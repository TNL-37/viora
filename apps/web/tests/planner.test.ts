import assert from "node:assert/strict";
import { test } from "node:test";
import {
  aggregateGroceryItems,
  formatGroceryListForCopy,
  getMondayIso,
  normalizeGroceryCategory,
  parseIngredientsJson,
  resolveMealSlots,
  shiftIsoDate,
} from "../src/lib/planner";

test("week date normalization and meal slot resolution", () => {
  assert.equal(getMondayIso("2026-12-31"), "2026-12-28");
  assert.equal(getMondayIso("2026-12-27"), "2026-12-21");
  assert.equal(shiftIsoDate("2026-12-28", 6), "2027-01-03");
  assert.deepEqual(resolveMealSlots(2), ["LUNCH", "DINNER"]);
  assert.deepEqual(resolveMealSlots(3), ["BREAKFAST", "LUNCH", "DINNER"]);
  assert.deepEqual(resolveMealSlots(4), ["BREAKFAST", "LUNCH", "SNACK", "DINNER"]);
});

test("aggregateGroceryItems merges duplicates and converts kg->g and L->ml", () => {
  assert.equal(normalizeGroceryCategory("Vegetables"), "Produce");
  assert.equal(normalizeGroceryCategory("Lentils"), "Grains & Pulses");

  const merged = aggregateGroceryItems([
    [
      { name: "spinach", quantity: 250, unit: "grams", category: "Produce" },
      { name: "Milk", quantity: 0.5, unit: "L", category: "Dairy" },
    ],
    [
      { name: "Spinach", quantity: 0.9, unit: "kg", category: "Produce" },
      { name: "milk", quantity: 750, unit: "ml", category: "Dairy" },
      { name: "Eggs", quantity: 6, unit: "pieces", category: "Protein" },
    ],
  ]);

  assert.equal(merged.length, 3);
  assert.equal(merged.find((r) => r.name === "Spinach")?.quantityLabel, "1.2 kg");
  assert.equal(merged.find((r) => r.name === "Milk")?.quantityLabel, "1.3 L");
  assert.equal(merged.find((r) => r.name === "Eggs")?.quantityLabel, "6 pcs");
  assert.equal(parseIngredientsJson("not-json").length, 0);
});

test("formatGroceryListForCopy omits checked items and groups by aisle", () => {
  const txt = formatGroceryListForCopy("2026-12-28", [
    { name: "Spinach", quantityLabel: "500 g", category: "Produce", checked: false },
    { name: "Milk", quantityLabel: "1 L", category: "Dairy", checked: true },
  ]);
  assert.ok(txt.includes("Produce"));
  assert.ok(txt.includes("Spinach (500 g)"));
  assert.ok(!txt.includes("Milk"));
});
