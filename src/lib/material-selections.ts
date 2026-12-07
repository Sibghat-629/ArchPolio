export async function syncMaterialSelections(
  original: string[],
  selected: string[],
  add: (ids: string[]) => Promise<void>,
  remove: (ids: string[]) => Promise<void>,
) {
  const previous = new Set(original);
  const next = new Set(selected);
  const additions = [...next].filter((id) => !previous.has(id));
  const removals = [...previous].filter((id) => !next.has(id));
  if (additions.length) await add(additions);
  if (removals.length) await remove(removals);
}
