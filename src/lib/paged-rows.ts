type PageResponse<T> = {
  data: T[] | null;
  count: number | null;
  error: { message: string } | null;
};

export async function loadAllRows<T>(fetchPage: (start: number, end: number) => PromiseLike<PageResponse<T>>) {
  const rows: T[] = [];
  let expectedCount: number | undefined;
  for (;;) {
    const result = await fetchPage(rows.length, rows.length + 499);
    if (result.error) throw new Error(result.error.message);
    if (!result.data || result.count === null) throw new Error("The complete result count is unavailable.");
    if (expectedCount !== undefined && result.count !== expectedCount) throw new Error("The result changed while loading. Please try again.");
    expectedCount = result.count;
    rows.push(...result.data);
    if (rows.length === result.count) return rows;
    if (rows.length > result.count || result.data.length === 0) throw new Error("The result changed while loading. Please try again.");
  }
}
