import assert from "node:assert/strict";
import { test } from "node:test";
import { Backoff, backoffDelay } from "../lib/backoff.mjs";

test("1 s, 2 s, 5 s, 15 s, then every 30 s", () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 50].map((n) => backoffDelay(n)), [1000, 2000, 5000, 15000, 30000, 30000, 30000, 30000]);
  assert.equal(backoffDelay(0), 1000);
  assert.equal(backoffDelay(3, []), 0);
});

test("quick exits climb the ladder", () => {
  const b = new Backoff();
  let t = 0;
  const delays = [];
  for (let i = 0; i < 6; i++) {
    b.started(t);
    t += 500; // dies after half a second
    delays.push(b.exited(t));
  }
  assert.deepEqual(delays, [1000, 2000, 5000, 15000, 30000, 30000]);
});

test("a run longer than resetAfterMs forgives earlier failures", () => {
  const b = new Backoff({ resetAfterMs: 60_000 });
  b.started(0);
  b.exited(100);
  b.started(1000);
  b.exited(1100);
  assert.equal(b.failures, 2);
  b.started(2000);
  assert.equal(b.exited(2000 + 60_000), 1000);
  assert.equal(b.failures, 1);
});

test("tick() forgives while still running", () => {
  const b = new Backoff({ resetAfterMs: 1000 });
  b.started(0);
  b.exited(10);
  b.started(20);
  b.tick(500);
  assert.equal(b.failures, 1);
  b.tick(1100);
  assert.equal(b.failures, 0);
});
