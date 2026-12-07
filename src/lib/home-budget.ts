export type BudgetOption = {
  variantId: string;
  itemId: string;
  materialId: string;
  unit: string;
  tier: "basic" | "standard" | "premium";
  low: number;
  high: number;
};

export type BudgetLine = {
  id: string;
  itemId: string;
  materialId: string;
  unit: string;
  quantity: number;
};

export type BudgetResult = {
  choices: { lineId: string; option: BudgetOption }[];
  low: number;
  high: number;
  overBy: number;
  missed: { lineId: string; tier: "standard" | "premium"; additional: number }[];
};

export function compareBudget(currentHigh: number | null, suggestionHigh: number, budget: number) {
  return {
    remaining: Math.max(0, budget - suggestionHigh),
    over: Math.max(0, suggestionHigh - budget),
    change: currentHigh === null ? null : suggestionHigh - currentHigh,
  };
}

export function fitBudget(lines: BudgetLine[], options: BudgetOption[], budget: number): BudgetResult {
  if (!Number.isFinite(budget) || budget <= 0 || lines.length === 0) {
    throw new Error("Enter a positive budget and add at least one priced line.");
  }
  const choices = lines.map((line) => {
    if (!Number.isFinite(line.quantity) || line.quantity <= 0) {
      throw new Error("Each line must have a positive quantity.");
    }
    const candidates = options
      .filter((option) => option.itemId === line.itemId && option.materialId === line.materialId && option.unit === line.unit &&
        Number.isFinite(option.low) && Number.isFinite(option.high) &&
        option.low >= 0 && option.high >= option.low)
      .sort((a, b) => a.high - b.high || a.variantId.localeCompare(b.variantId));
    const starting = candidates.find((option) => option.tier === "basic") ?? candidates[0];
    if (!starting) throw new Error("Every line needs a priced option in the same material and unit.");
    return { line, option: starting, candidates };
  });
  let low = choices.reduce((sum, choice) => sum + choice.option.low * choice.line.quantity, 0);
  let high = choices.reduce((sum, choice) => sum + choice.option.high * choice.line.quantity, 0);
  const overBy = Math.max(0, high - budget);
  const missed: BudgetResult["missed"] = [];
  if (overBy === 0) {
    for (const tier of ["standard", "premium"] as const) {
      for (const choice of choices) {
        const rank = { basic: 0, standard: 1, premium: 2 };
        if (rank[tier] <= rank[choice.option.tier]) continue;
        const upgrade = choice.candidates.find((option) => option.tier === tier);
        if (!upgrade) continue;
        const additional = (upgrade.high - choice.option.high) * choice.line.quantity;
        if (high + additional <= budget) {
          low += (upgrade.low - choice.option.low) * choice.line.quantity;
          high += additional;
          choice.option = upgrade;
        } else {
          missed.push({ lineId: choice.line.id, tier, additional });
        }
      }
    }
  }
  return {
    choices: choices.map(({ line, option }) => ({ lineId: line.id, option })),
    low, high, overBy, missed,
  };
}
