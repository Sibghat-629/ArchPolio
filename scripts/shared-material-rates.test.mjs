import { strict as assert } from "node:assert";
import { test } from "node:test";
import { attachMaterialRates, formatRange, getMaterialRange, materialRateBasis, sumMaterialRanges } from "../src/lib/utils.ts";

const material = {
  id: "v", name: "Tile", category: "Flooring", unit: "sq_ft",
  rate_low_pkr: 321, rate_high_pkr: 395, updated_on: "2026-10-02",
  data_points: 4, limited_data: false, is_stale: false,
};

test("architect and contractor ranges use the installed rates and shared formatting", () => {
  assert.deepEqual(getMaterialRange(material, 2000), { low: 642000, high: 790000 });
  assert.equal(formatRange(642000, 790000), "Rs 6.42 lakh to Rs 7.9 lakh");
  assert.equal(materialRateBasis(material), "Based on 4 prices · latest 2026-10-02");
});

test("unobserved and legacy zero placeholders never become free estimates", () => {
  for (const candidate of [
    { ...material, rate_low_pkr: null, rate_high_pkr: null, data_points: 0 },
    { ...material, rate_low_pkr: 0, rate_high_pkr: 0, data_points: undefined },
  ]) {
    assert.equal(getMaterialRange(candidate, 1), null);
    assert.equal(materialRateBasis(candidate), "Price range unavailable");
  }
});

test("genuine zero prices and data quality flags are preserved", () => {
  const zero = { ...material, rate_low_pkr: 0, rate_high_pkr: 0, data_points: 1, limited_data: true, is_stale: true };
  assert.deepEqual(getMaterialRange(zero, 1), { low: 0, high: 0 });
  assert.equal(materialRateBasis(zero), "Based on 1 price · latest 2026-10-02 · Limited data · Older prices");
});

test("recommended totals require every option to be priced", () => {
  const priced = { material, quantity: 2 };
  assert.deepEqual(sumMaterialRanges([priced, { material, quantity: 3 }]), { low: 1605, high: 1975 });
  assert.equal(sumMaterialRanges([priced, { material: { ...material, rate_low_pkr: null }, quantity: 1 }]), null);
  assert.equal(sumMaterialRanges([priced, { material: undefined, quantity: 1 }]), null);
});

test("rate metadata and amounts come from variant_rates, not view placeholders", () => {
  const oldView = { ...material, rate_low_pkr: 0, rate_high_pkr: 0 };
  const rate = { variant_id: "v", installed_low: 321, installed_high: 395, latest_on: "2026-10-02", data_points: 4, limited_data: false, is_stale: false };
  const [joined] = attachMaterialRates([oldView], [rate]);
  assert.deepEqual(getMaterialRange(joined, 1), { low: 321, high: 395 });
  assert.equal(materialRateBasis(joined), "Based on 4 prices · latest 2026-10-02");
  assert.equal(getMaterialRange(attachMaterialRates([oldView], [])[0], 1), null);
});
