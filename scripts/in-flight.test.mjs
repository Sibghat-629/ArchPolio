import { strict as assert } from "node:assert";
import { test } from "node:test";
import { cacheFor, shareInFlight } from "../src/lib/in-flight.ts";

test("concurrent loads share one request but later loads fetch fresh data", async () => {
  let calls = 0;
  const load = shareInFlight(async () => ++calls);
  assert.deepEqual(await Promise.all([load(), load(), load()]), [1, 1, 1]);
  assert.equal(await load(), 2);
});

test("failed requests are shared and can be retried", async () => {
  let calls = 0;
  const load = shareInFlight(async () => {
    if (++calls === 1) throw new Error("offline");
    return "ok";
  });
  const results = await Promise.allSettled([load(), load()]);
  assert.equal(calls, 1);
  assert.ok(results.every((result) => result.status === "rejected" && result.reason.message === "offline"));
  assert.equal(await load(), "ok");
});

test("cached data is shared until it expires and failures can be retried", async (t) => {
  let now = 100;
  t.mock.method(Date, "now", () => now);
  let calls = 0;
  const cache = cacheFor(async () => {
    calls++;
    if (calls === 2) throw new Error("offline");
    return calls;
  }, 30);
  assert.deepEqual(await Promise.all([cache.load(), cache.load()]), [1, 1]);
  now = 129;
  assert.equal(await cache.load(), 1);
  now = 130;
  await assert.rejects(cache.load(), /offline/);
  assert.equal(await cache.load(), 3);
});

test("invalidation prevents an old in-flight response from repopulating the cache", async () => {
  let resolveFirst;
  let calls = 0;
  const cache = cacheFor(() => {
    if (++calls === 1) return new Promise((resolve) => { resolveFirst = resolve; });
    return Promise.resolve("fresh");
  }, 30_000);
  const old = cache.load();
  await Promise.resolve();
  cache.invalidate();
  assert.equal(await cache.load(), "fresh");
  resolveFirst("old");
  assert.equal(await old, "old");
  assert.equal(await cache.load(), "fresh");
  assert.equal(calls, 2);
});
