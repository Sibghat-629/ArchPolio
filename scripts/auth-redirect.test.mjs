import { strict as assert } from "node:assert";
import { test } from "node:test";
import { authCallbackUrl, safeNextPath } from "../src/lib/utils.ts";

test("keeps local paths and query strings for returning to a draft", () => {
  assert.equal(safeNextPath("/plan?autosave=1"), "/plan?autosave=1");
  assert.equal(safeNextPath("/my-plans"), "/my-plans");
});

test("Google and email callbacks preserve safe draft destinations", () => {
  const callback = new URL(authCallbackUrl("http://localhost:3000", "/plan?autosave=1"));
  assert.equal(callback.pathname, "/auth/callback");
  assert.equal(callback.searchParams.get("next"), "/plan?autosave=1");
  assert.equal(new URL(authCallbackUrl("http://localhost:3000", "//example.com")).searchParams.get("next"), "/dashboard");
});

test("rejects external or malformed redirect paths", () => {
  for (const value of ["https://example.com", "//example.com", "/\\example.com", "/\n/example.com", ""]) {
    assert.equal(safeNextPath(value), "/dashboard");
  }
});
