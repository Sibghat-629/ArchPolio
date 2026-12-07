import { strict as assert } from "node:assert";
import { test } from "node:test";
import { syncMaterialSelections } from "../src/lib/material-selections.ts";

test("adds new materials before removing only deselected materials", async () => {
  const calls = [];
  await syncMaterialSelections(["keep", "remove"], ["keep", "add"], async (ids) => calls.push(["add", ids]), async (ids) => calls.push(["remove", ids]));
  assert.deepEqual(calls, [["add", ["add"]], ["remove", ["remove"]]]);
});

test("does not remove existing selections when adding fails", async () => {
  let removed = false;
  await assert.rejects(syncMaterialSelections(["old"], ["new"], async () => { throw new Error("insert failed"); }, async () => { removed = true; }), /insert failed/);
  assert.equal(removed, false);
});
