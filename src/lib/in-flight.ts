export function shareInFlight<T>(load: () => Promise<T>): () => Promise<T> {
  let pending: Promise<T> | undefined;
  return () => {
    if (!pending) {
      pending = Promise.resolve().then(load).finally(() => {
        pending = undefined;
      });
    }
    return pending;
  };
}

export function cacheFor<T>(load: () => Promise<T>, maxAgeMs: number) {
  let cached: { value: T; expires: number } | undefined;
  let pending: Promise<T> | undefined;
  let generation = 0;
  return {
    load(): Promise<T> {
      if (cached && Date.now() < cached.expires) return Promise.resolve(cached.value);
      if (pending) return pending;
      const current = generation;
      const request = Promise.resolve().then(load).then((value) => {
        if (generation === current) cached = { value, expires: Date.now() + maxAgeMs };
        return value;
      }).finally(() => {
        if (pending === request) pending = undefined;
      });
      pending = request;
      return request;
    },
    invalidate() {
      generation++;
      cached = undefined;
      pending = undefined;
    },
  };
}
