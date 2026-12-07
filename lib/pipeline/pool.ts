/** Uruchamia `worker` dla elementów z ograniczoną współbieżnością. Zachowuje kolejność startu. */
export async function runPool<T>(
  items: T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<void>,
): Promise<void> {
  const limit = Math.max(1, Math.floor(concurrency));
  let next = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      await worker(items[i] as T, i);
    }
  });
  await Promise.all(runners);
}
