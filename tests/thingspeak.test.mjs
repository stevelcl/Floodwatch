// Isolated fixtures: these never contact a live ThingSpeak channel.
import assert from "node:assert/strict";
import { getHistory, getLatest, ThingSpeakError } from "../js/thingspeak.js";
import { isFreshTimestamp } from "../js/utils.js";

const realFetch = globalThis.fetch;
const realSetTimeout = globalThis.setTimeout;
const realClearTimeout = globalThis.clearTimeout;
const response = (body, status = 200) => new Response(body, { status, headers: { "Content-Type": "application/json" } });
const validEntry = JSON.stringify({ entry_id: "42", created_at: "2026-11-20T08:00:00Z", field1: "201", field2: null, field3: "1", field4: "0", field5: "2" });

try {
  globalThis.fetch = async () => response(validEntry);
  const latest = await getLatest();
  assert.equal(latest.water, 201);
  assert.equal(latest.percentage, null);
  for (const value of ["0", "12.5", "100"]) {
    globalThis.fetch = async () => response(JSON.stringify({ ...JSON.parse(validEntry), field2: value }));
    assert.equal((await getLatest()).percentage, Number(value));
  }
  assert.equal(latest.rain, "WET");
  assert.equal(latest.float, "DOWN");
  assert.equal(latest.statusCode, 2);
  assert.equal(isFreshTimestamp("2026-11-20T08:00:00Z", 90_000, Date.parse("2026-11-20T08:01:30Z")), true);
  assert.equal(isFreshTimestamp("2026-11-20T08:00:00Z", 90_000, Date.parse("2026-11-20T08:01:30.001Z")), false);
  assert.equal(isFreshTimestamp("not-a-date", 90_000), false);

  let historyUrl;
  globalThis.fetch = async url => {
    historyUrl = new URL(url);
    return response(JSON.stringify({ feeds: [JSON.parse(validEntry), { entry_id: "43", created_at: "2026-11-20T08:00:20Z", field1: null, field2: "bad", field3: null, field4: "2", field5: "9" }] }));
  };
  const history = await getHistory(1);
  assert.equal(history.length, 2);
  assert.equal(history[1].water, null);
  assert.equal(history[1].percentage, null);
  assert.equal(historyUrl.pathname, "/channels/3587774/feeds.json");
  assert.match(historyUrl.searchParams.get("start"), /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/);
  assert.equal(historyUrl.searchParams.get("results"), "240");

  globalThis.fetch = async () => response("-1", 400);
  await assert.rejects(getLatest(), error => error instanceof ThingSpeakError && error.kind === "http" && error.diagnostic.httpStatus === 400);

  let invocation = 0;
  globalThis.fetch = (_url, { signal }) => new Promise((resolve, reject) => {
    invocation += 1;
    if (invocation === 1) signal.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")), { once: true });
    else resolve(response(validEntry));
  });
  const cancelled = new AbortController();
  const first = getLatest({ signal: cancelled.signal });
  const second = getLatest();
  cancelled.abort();
  await assert.rejects(first, error => error.kind === "cancelled");
  assert.equal((await second).entryId, 42, "cancelling one request must not cancel another");

  globalThis.setTimeout = callback => { queueMicrotask(callback); return 1; };
  globalThis.clearTimeout = () => {};
  globalThis.fetch = (_url, { signal }) => new Promise((_resolve, reject) => {
    if (signal.aborted) reject(new DOMException("Aborted", "AbortError"));
    else signal.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")), { once: true });
  });
  await assert.rejects(getLatest(), error => error.kind === "timeout");

  console.log("ThingSpeak fixture tests passed.");
} finally {
  globalThis.fetch = realFetch;
  globalThis.setTimeout = realSetTimeout;
  globalThis.clearTimeout = realClearTimeout;
}
