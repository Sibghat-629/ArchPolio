import { strict as assert } from "node:assert";
import { test } from "node:test";
import { createPlannerBackup, readPlannerBackup } from "../src/lib/planner-backup.ts";

const draft = {
  id: "saved-plan", shareId: "secret-share-link", title: "My plan", coveredArea: null, budget: 100,
  rooms: [{ id: "room-1", name: "Kitchen", lines: [{ id: "line-1", itemId: "", variantId: "", quantity: 0 }] }],
};

test("backup preserves an incomplete draft without exporting its account or share identity", () => {
  const text = createPlannerBackup(draft);
  assert.ok(!text.includes("saved-plan") && !text.includes("secret-share-link"));
  assert.deepEqual(readPlannerBackup(text), { ...draft, id: null, shareId: null, ownerId: null, revision: null, dirty: true });
});

test("restoring cannot retain account or sharing identifiers", () => {
  assert.deepEqual(readPlannerBackup(JSON.stringify({ version: 1, draft })), { ...draft, id: null, shareId: null, ownerId: null, revision: null, dirty: true });
});

test("invalid backups and duplicate line ids are rejected", () => {
  assert.throws(() => readPlannerBackup("{"), /valid JSON/);
  assert.throws(() => readPlannerBackup(JSON.stringify({ version: 2, draft })), /supported/);
  const duplicate = structuredClone(draft);
  duplicate.rooms[0].lines.push({ ...duplicate.rooms[0].lines[0] });
  assert.throws(() => readPlannerBackup(JSON.stringify({ version: 1, draft: duplicate })), /duplicate/);
  assert.throws(() => readPlannerBackup(JSON.stringify({ version: 1, draft: { ...draft, rooms: "invalid" } })), /supported/);
});
