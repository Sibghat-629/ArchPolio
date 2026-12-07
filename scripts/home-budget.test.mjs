import { strict as assert } from "node:assert";
import { test } from "node:test";
import { compareBudget, fitBudget } from "../src/lib/home-budget.ts";

const lines = [
  { id: "first", itemId: "floor", materialId: "tile", unit: "sq_ft", quantity: 1 },
  { id: "second", itemId: "floor", materialId: "tile", unit: "sq_ft", quantity: 1 },
];
const options = [
  { variantId: "b", itemId: "floor", materialId: "tile", unit: "sq_ft", tier: "basic", low: 8, high: 10 },
  { variantId: "s", itemId: "floor", materialId: "tile", unit: "sq_ft", tier: "standard", low: 16, high: 20 },
  { variantId: "p", itemId: "floor", materialId: "tile", unit: "sq_ft", tier: "premium", low: 24, high: 30 },
];

test("upgrades all lines when everything fits", () => {
  const result = fitBudget(lines, options, 60);
  assert.deepEqual(result.choices.map((choice) => choice.option.tier), ["premium", "premium"]);
  assert.equal(result.high, 60);
  assert.equal(result.low, 48);
  assert.deepEqual(result.missed, []);
});

test("reports when even basic choices exceed the budget", () => {
  const result = fitBudget(lines, options, 15);
  assert.equal(result.high, 20);
  assert.equal(result.overBy, 5);
  assert.deepEqual(result.choices.map((choice) => choice.option.tier), ["basic", "basic"]);
});

test("skips missing tiers and rejects options in a different unit", () => {
  const candidates = options.filter((option) => option.tier !== "standard");
  candidates.push({ ...options[1], variantId: "wrong-unit", unit: "piece", high: 1, low: 1 });
  const result = fitBudget(lines, candidates, 60);
  assert.deepEqual(result.choices.map((choice) => choice.option.tier), ["premium", "premium"]);
});

test("prioritises lines in order and reports upgrades that do not fit", () => {
  const result = fitBudget(lines, options, 35);
  assert.deepEqual(result.choices.map((choice) => choice.option.tier), ["standard", "basic"]);
  assert.equal(result.high, 30);
  assert.deepEqual(result.missed, [
    { lineId: "second", tier: "standard", additional: 10 },
    { lineId: "first", tier: "premium", additional: 10 },
    { lineId: "second", tier: "premium", additional: 20 },
  ]);
});

test("compares high estimates without inventing a current price", () => {
  assert.deepEqual(compareBudget(120, 100, 110), { remaining: 10, over: 0, change: -20 });
  assert.deepEqual(compareBudget(100, 120, 110), { remaining: 0, over: 10, change: 20 });
  assert.deepEqual(compareBudget(null, 110, 110), { remaining: 0, over: 0, change: null });
});

test("does not substitute a different material even when it shares item and unit", () => {
  const unrelated = { ...options[0], variantId: "countertop", materialId: "stone", high: 1, low: 1 };
  assert.equal(fitBudget([lines[0]], [...options, unrelated], 10).choices[0].option.variantId, "b");
  assert.throws(() => fitBudget([lines[0]], [unrelated], 10), /same material and unit/);
});

test("can start without a basic tier and never downgrades its selected tier", () => {
  const noBasic = options.slice(1);
  assert.equal(fitBudget([lines[0]], noBasic, 30).choices[0].option.tier, "premium");
  const cheaperPremium = [{ ...options[1], high: 40 }, { ...options[2], high: 30 }];
  assert.equal(fitBudget([lines[0]], cheaperPremium, 100).choices[0].option.tier, "premium");
});
