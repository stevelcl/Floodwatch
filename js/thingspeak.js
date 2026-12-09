import { CONFIG } from "./config.js";
import { parseRecord } from "./utils.js";

const SENSITIVE_PARAMETER = /key|password|token|secret/i;

export class ThingSpeakError extends Error {
  constructor(message, kind = "request", diagnostic = null) {
    super(message);
    this.name = "ThingSpeakError";
    this.kind = kind;
    this.diagnostic = diagnostic;
  }
}

function safeParameters(params) {
  return Object.fromEntries(Object.entries(params)
    .filter(([, value]) => value !== undefined && value !== null)
    .map(([key, value]) => [key, SENSITIVE_PARAMETER.test(key) ? "[redacted]" : String(value)]));
}

function report(level, diagnostic) {
  const logger = level === "error" ? console.error : level === "warn" ? console.warn : console.info;
  logger("[FloodWatch ThingSpeak]", diagnostic);
}

function formatThingSpeakDate(date) {
  // ThingSpeak documents start/end as YYYY-MM-DD HH:MM:SS. UTC keeps this dashboard's range calculations consistent.
  return date.toISOString().replace("T", " ").replace(/\.\d{3}Z$/, "");
}

function throwUnexpected(message, diagnostic) {
  const error = new ThingSpeakError(message, "response", diagnostic);
  report("error", { ...diagnostic, outcome: "unexpected-response", message });
  throw error;
}

async function requestJson(path, params = {}, { signal, operation } = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort("timeout"), CONFIG.timeoutMs);
  const abortFromCaller = () => controller.abort("cancelled");
  if (signal) {
    if (signal.aborted) abortFromCaller();
    else signal.addEventListener("abort", abortFromCaller, { once: true });
  }

  const url = new URL(`${CONFIG.apiBase}${path}`);
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null) url.searchParams.set(key, value);
  });
  const startedAt = performance.now();
  const diagnostic = {
    operation: operation || "ThingSpeak request",
    endpoint: url.pathname,
    parameters: safeParameters(params),
    timeoutMs: CONFIG.timeoutMs,
  };

  try {
    const response = await fetch(url, { signal: controller.signal, headers: { Accept: "application/json" } });
    const responseText = await response.text();
    diagnostic.httpStatus = response.status;
    diagnostic.durationMs = Math.round(performance.now() - startedAt);

    if (!response.ok) {
      const accessHint = responseText.trim() === "-1"
        ? " ThingSpeak returned -1, which means this channel is not available to this unauthenticated request."
        : "";
      const message = `ThingSpeak request failed with HTTP ${response.status}.${accessHint}`;
      report("warn", { ...diagnostic, outcome: "http-error", responseMarker: responseText.trim().slice(0, 40) || undefined });
      throw new ThingSpeakError(message, "http", diagnostic);
    }

    let data;
    try { data = JSON.parse(responseText); }
    catch { return throwUnexpected("ThingSpeak returned HTTP 200 but not valid JSON.", diagnostic); }
    report("info", { ...diagnostic, outcome: "success" });
    return { data, diagnostic };
  } catch (error) {
    if (error instanceof ThingSpeakError) throw error;
    const durationMs = Math.round(performance.now() - startedAt);
    if (controller.signal.aborted) {
      const timedOut = controller.signal.reason === "timeout";
      const kind = timedOut ? "timeout" : "cancelled";
      const message = timedOut ? `ThingSpeak request timed out after ${CONFIG.timeoutMs / 1000} seconds.` : "ThingSpeak request was cancelled.";
      const abortDiagnostic = { ...diagnostic, durationMs, outcome: kind };
      report(timedOut ? "warn" : "info", abortDiagnostic);
      throw new ThingSpeakError(message, kind, abortDiagnostic);
    }
    // Browsers intentionally do not distinguish a CORS block from a DNS/offline failure in fetch().
    const networkDiagnostic = { ...diagnostic, durationMs, outcome: "network-or-cors-failure" };
    report("warn", networkDiagnostic);
    throw new ThingSpeakError("Could not reach ThingSpeak due to a network or browser CORS failure.", "network", networkDiagnostic);
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener("abort", abortFromCaller);
  }
}

export async function getLatest({ signal } = {}) {
  const { data, diagnostic } = await requestJson(`/channels/${CONFIG.channelId}/feeds/last.json`, {}, { signal, operation: "latest reading" });
  if (!data || typeof data !== "object" || Array.isArray(data) || !data.created_at) {
    return throwUnexpected("ThingSpeak returned no usable latest entry.", diagnostic);
  }
  const record = parseRecord(data);
  if (!record.createdAt) return throwUnexpected("ThingSpeak latest entry has an invalid created_at timestamp.", diagnostic);
  return record;
}

export async function getHistory(hours, { signal } = {}) {
  const end = new Date();
  const start = new Date(end.valueOf() - hours * 3_600_000);
  const results = CONFIG.historyResultsByRange[hours] ?? Math.min(8_000, Math.max(100, Math.ceil((hours * 3_600) / 20) + 60));
  const { data, diagnostic } = await requestJson(`/channels/${CONFIG.channelId}/feeds.json`, {
    start: formatThingSpeakDate(start),
    end: formatThingSpeakDate(end),
    results,
  }, { signal, operation: `${hours}-hour history` });
  if (!data || typeof data !== "object" || !Array.isArray(data.feeds)) {
    return throwUnexpected("ThingSpeak returned an unexpected historical-feed format.", diagnostic);
  }
  return data.feeds.map(parseRecord).filter(record => record.createdAt).sort((a, b) => a.createdAt - b.createdAt);
}
