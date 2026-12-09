export const CONFIG = Object.freeze({
  channelId: "3587774",
  apiBase: "https://api.thingspeak.com",
  refreshMs: 20_000,
  staleMs: 90_000,
  timeoutMs: 12_000,
  defaultRangeHours: 6,
  historyResultsByRange: Object.freeze({ 1: 240, 6: 1_200, 24: 4_800 }),
});

