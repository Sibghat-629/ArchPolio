import type { PlannerDraft } from "@/lib/home-planner";

export const MAX_BACKUP_BYTES = 2 * 1024 * 1024;

export function isPlannerDraft(value: unknown): value is PlannerDraft {
  if (!value || typeof value !== "object") return false;
  const draft = value as Record<string, unknown>;
  const isNumberOrNull = (number: unknown) => number === null || (typeof number === "number" && Number.isFinite(number));
  return (draft.id === null || typeof draft.id === "string") &&
    (draft.shareId === null || typeof draft.shareId === "string") &&
    (draft.ownerId === undefined || draft.ownerId === null || typeof draft.ownerId === "string") &&
    (draft.revision === undefined || draft.revision === null || (Number.isSafeInteger(draft.revision) && typeof draft.revision === "number" && draft.revision >= 0)) &&
    (draft.dirty === undefined || typeof draft.dirty === "boolean") &&
    typeof draft.title === "string" &&
    isNumberOrNull(draft.coveredArea) && isNumberOrNull(draft.budget) &&
    Array.isArray(draft.rooms) && draft.rooms.every((room: unknown) => {
      if (!room || typeof room !== "object") return false;
      const entry = room as Record<string, unknown>;
      return typeof entry.id === "string" && typeof entry.name === "string" && Array.isArray(entry.lines) &&
        entry.lines.every((line: unknown) => {
          if (!line || typeof line !== "object") return false;
          const item = line as Record<string, unknown>;
          return typeof item.id === "string" && typeof item.itemId === "string" &&
            typeof item.variantId === "string" && typeof item.quantity === "number" && Number.isFinite(item.quantity);
        });
    });
}

export function createPlannerBackup(draft: PlannerDraft): string {
  return JSON.stringify({ version: 1, draft: { ...draft, id: null, shareId: null, ownerId: null, revision: null, dirty: true } }, null, 2);
}

export function readPlannerBackup(text: string): PlannerDraft {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new Error("This file is not valid JSON.");
  }
  if (!value || typeof value !== "object") throw new Error("This is not a valid planner backup.");
  const backup = value as Record<string, unknown>;
  if (backup.version !== 1 || !isPlannerDraft(backup.draft)) throw new Error("This is not a supported planner backup.");
  const roomIds = new Set(backup.draft.rooms.map((room) => room.id));
  const lines = backup.draft.rooms.flatMap((room) => room.lines);
  const lineIds = new Set(lines.map((line) => line.id));
  if (roomIds.size !== backup.draft.rooms.length || roomIds.has("") ||
      lineIds.size !== lines.length || lineIds.has("")) throw new Error("The backup contains duplicate or missing room or line IDs.");
  return { ...backup.draft, id: null, shareId: null, ownerId: null, revision: null, dirty: true };
}
