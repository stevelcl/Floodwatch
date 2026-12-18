import { CONFIG } from "./config.js";
import { getHistory, getLatest, ThingSpeakError } from "./thingspeak.js";
import { ageLabel, csvCell, escapeHtml, formatShortTime, formatTime, isFreshTimestamp, validStatus } from "./utils.js";
import { renderHistory, renderOverview } from "./charts.js";

const state = {
  latest: null,
  latestPromise: null,
  overviewRecords: [],
  historyRecords: [],
  overviewRange: CONFIG.defaultRangeHours,
  historyRange: 24,
  overviewController: null,
  historyController: null,
  overviewRequestId: 0,
  historyRequestId: 0,
  historyLoaded: false,
  refreshTimer: null,
  freshnessTimer: null,
};
const $ = id => document.getElementById(id);

function setNotice(message = "", type = "") {
  const notice = $("notice");
  notice.className = `notice ${type}`;
  $("notice-text").textContent = message;
  notice.hidden = !message;
}
function setLatestLoading(isLoading) {
  $("refresh-button").disabled = isLoading;
  $("refresh-button").classList.toggle("spinning", isLoading);
}
function setText(id, text) { $(id).textContent = text; }
function recordFresh(record) { return record?.createdAt ? isFreshTimestamp(record.createdAt, CONFIG.staleMs) : false; }
function errorMessage(error, fallback) {
  if (!(error instanceof ThingSpeakError)) return fallback;
  if (error.kind === "http" && error.diagnostic?.httpStatus === 400) {
    return "ThingSpeak rejected the public request (HTTP 400, response -1). Verify the channel ID and public sharing; this is not caused by the dashboard's date filters.";
  }
  return error.message || fallback;
}

function immersionText(record) {
  if (record?.percentage == null) return "—";
  return record.water > 213 ? "≥82.5%" : record.percentage + "%";
}

function renderLatest(record) {
  state.latest = record || null;
  const fresh = recordFresh(record);
  const status = fresh ? validStatus(record) : null;
  const statusCard = $("status-card");
  const connection = $("connection-chip");
  const connectionLabel = record?.createdAt ? fresh ? "Telemetry online" : "Telemetry stale" : "Data unavailable";
  connection.className = `connection-chip ${fresh ? "online" : "unknown"}`;
  setText("connection-text", connectionLabel);
  setText("last-update", record?.createdAt ? `${formatTime(record.createdAt)} (${ageLabel(Date.now() - record.createdAt)})` : "Unavailable");
  setText("device-last-update", record?.createdAt ? formatTime(record.createdAt) : "Unavailable");
  statusCard.className = `status-card ${status?.key || "unknown"}`;
  setText("status-symbol", status ? ({ normal: "✓", warning: "!", danger: "!" }[status.key]) : "?");
  setText("status-title", status?.title || (record?.createdAt && !fresh ? "Telemetry stale" : "Data unavailable"));
  setText("status-description", status?.description || (record?.createdAt && !fresh ? "The last cloud reading is older than 90 seconds, so current flood status cannot be confirmed." : "A valid, recent firmware flood-status reading has not been received."));
  setText("status-badge", status?.label || "UNKNOWN");
  setText("water-value", record?.water ?? "—");
  setText("adc-label", record?.water == null ? "Raw ADC" : "ADC · " + (record.water / 2) + "% of danger threshold");
  setText("percentage-value", immersionText(record));
  setText("percentage-label", record?.percentage == null ? "No Field 2 data" : record.water > 213 ? "Calibration limit" : "Estimated · Field 2");
  setText("rain-value", record?.rain || "—");
  setText("rain-label", record?.rain ? "Field 3 reading" : "No valid reading");
  setText("float-value", record?.float || "—");
  setText("float-label", record?.float ? "Field 4 reading" : "No valid reading");
  setText("device-value", fresh ? "ONLINE" : record?.createdAt ? "OFFLINE" : "UNKNOWN");
  setText("device-label", fresh ? "Recent cloud telemetry" : record?.createdAt ? "Cloud update over 90 sec old" : "Awaiting cloud update");
}

function activityItem(kind, title, record, detail) {
  return `<div class="activity-item"><span class="activity-mark ${kind}"></span><div><strong>${escapeHtml(title)}</strong><p>${escapeHtml(detail)}</p></div><time>${escapeHtml(formatShortTime(record.createdAt))}</time></div>`;
}
function transitions(records) {
  const events = [];
  for (let index = 1; index < records.length; index += 1) {
    const previous = records[index - 1];
    const current = records[index];
    const previousStatus = validStatus(previous);
    const currentStatus = validStatus(current);
    if (previousStatus && currentStatus && previous.statusCode !== current.statusCode) events.push({ type: "status", record: current, from: previousStatus, to: currentStatus });
    if (previous.rain && current.rain && previous.rain !== current.rain) events.push({ type: "rain", record: current, from: previous.rain, to: current.rain });
    if (previous.float && current.float && previous.float !== current.float) events.push({ type: "float", record: current, from: previous.float, to: current.float });
  }
  return events;
}
function renderActivities(records) {
  const events = transitions(records).slice(-7).reverse();
  $("activity-list").innerHTML = events.length ? events.map(event => event.type === "status"
    ? activityItem(event.to.key, `${event.from.title} → ${event.to.title}`, event.record, `First recorded observation · field 5${event.record.water !== null ? ` · ADC ${event.record.water}` : ""}`)
    : activityItem(event.type === "rain" ? "blue" : "amber", `${event.type === "rain" ? "Rain" : "Float switch"} changed`, event.record, `${event.from} → ${event.to} · first recorded observation`)).join("")
    : '<p class="empty-state">No recorded changes were found in the retrieved readings.</p>';
}
function renderTimeline(records) {
  const statusEvents = transitions(records).filter(event => event.type === "status").slice(-12).reverse();
  const switchEvents = transitions(records).filter(event => event.type !== "status").slice(-12).reverse();
  const node = event => `<div class="timeline-event"><span class="timeline-dot ${event.to?.key || (event.type === "rain" ? "blue" : "amber")}"></span><div><strong>${escapeHtml(event.type === "status" ? `${event.from.title} → ${event.to.title}` : `${event.type === "rain" ? "Rain" : "Float"}: ${event.from} → ${event.to}`)}</strong><p>First recorded observation · ${escapeHtml(formatTime(event.record.createdAt))}</p></div></div>`;
  $("timeline-list").innerHTML = statusEvents.length ? statusEvents.map(node).join("") : '<p class="empty-state">No recorded flood-status transitions in this range.</p>';
  $("switch-list").innerHTML = switchEvents.length ? switchEvents.map(node).join("") : '<p class="empty-state">No recorded rain or float changes in this range.</p>';
}
function renderTable(records) {
  const reversed = [...records].reverse().slice(0, 250);
  $("table-description").textContent = `${records.length} readings returned · showing newest 250`;
  $("readings-table").innerHTML = reversed.length ? reversed.map(r => `<tr><td>${escapeHtml(formatTime(r.createdAt))}</td><td>${escapeHtml(r.entryId)}</td><td>${escapeHtml(r.water)}</td><td>${escapeHtml(immersionText(r))}</td><td>${escapeHtml(r.rain)}</td><td>${escapeHtml(r.float)}</td><td><span class="table-status ${validStatus(r)?.key || "unknown"}">${escapeHtml(validStatus(r)?.label || "UNKNOWN")}</span></td></tr>`).join("") : '<tr><td colspan="7" class="empty-cell">No readings were returned for this range.</td></tr>';
}
function renderAlerts(records) {
  const events = transitions(records).filter(event => event.type === "status" && event.record.statusCode !== 0).reverse();
  $("alerts-list").innerHTML = events.length ? events.map(event => `<article class="alert-record ${event.to.key}"><div class="alert-level">${escapeHtml(event.to.label)}</div><div><h3>${escapeHtml(event.from.title)} → ${escapeHtml(event.to.title)}</h3><p>First recorded observation: ${escapeHtml(formatTime(event.record.createdAt))}</p></div><div class="alert-details">${event.record.water !== null ? `ADC ${escapeHtml(event.record.water)}` : "ADC unavailable"}<br />Float: ${escapeHtml(event.record.float || "Unavailable")}</div></article>`).join("") : '<div class="empty-state panel">No historical warning or danger transitions were found within the retrieved telemetry.</div>';
}
function updateFilterButtons(containerId, range) {
  document.querySelectorAll(`#${containerId} [data-range]`).forEach(button => button.classList.toggle("active", Number(button.dataset.range) === range));
}

async function refreshLatest({ initial = false } = {}) {
  if (state.latestPromise) return state.latestPromise;
  setLatestLoading(true);
  if (initial) setNotice("Loading live ThingSpeak telemetry…", "loading");
  state.latestPromise = getLatest()
    .then(record => {
      renderLatest(record);
      setNotice("");
      return record;
    })
    .catch(error => {
      // Preserve the last good latest record; historical failures never enter this path.
      renderLatest(state.latest);
      setNotice(`Latest telemetry could not be refreshed. ${errorMessage(error, "Please try again.")}`, "error");
      return null;
    })
    .finally(() => {
      state.latestPromise = null;
      setLatestLoading(false);
    });
  return state.latestPromise;
}

async function loadOverviewHistory(hours = state.overviewRange) {
  state.overviewRange = hours;
  const requestId = ++state.overviewRequestId;
  state.overviewController?.abort();
  const controller = new AbortController();
  state.overviewController = controller;
  $("overview-chart-state").classList.remove("hidden");
  $("overview-chart-state").textContent = "Loading chart data…";
  try {
    const records = await getHistory(hours, { signal: controller.signal });
    if (requestId !== state.overviewRequestId) return;
    state.overviewRecords = records;
    renderOverview(records);
    renderActivities(records);
    document.querySelectorAll(".chart-panel .time-filters:not(#history-filters) [data-range]").forEach(button => button.classList.toggle("active", Number(button.dataset.range) === hours));
  } catch (error) {
    if (error.kind === "cancelled" || requestId !== state.overviewRequestId) return;
    $("overview-chart-state").textContent = `Chart unavailable: ${errorMessage(error, "Historical request failed.")}`;
    $("activity-list").innerHTML = '<p class="empty-state">Historical activity could not be loaded.</p>';
  } finally {
    if (state.overviewController === controller) state.overviewController = null;
  }
}

async function loadHistory(hours = state.historyRange) {
  state.historyRange = hours;
  const requestId = ++state.historyRequestId;
  state.historyController?.abort();
  const controller = new AbortController();
  state.historyController = controller;
  $("history-chart-state").classList.remove("hidden");
  $("history-chart-state").textContent = "Loading historical readings…";
  try {
    const records = await getHistory(hours, { signal: controller.signal });
    if (requestId !== state.historyRequestId) return;
    state.historyRecords = records;
    state.historyLoaded = true;
    renderHistory(records);
    renderTimeline(records);
    renderTable(records);
    renderAlerts(records);
    updateFilterButtons("history-filters", hours);
  } catch (error) {
    if (error.kind === "cancelled" || requestId !== state.historyRequestId) return;
    $("history-chart-state").textContent = `Historical data unavailable: ${errorMessage(error, "Historical request failed.")}`;
    $("readings-table").innerHTML = `<tr><td colspan="7" class="empty-cell">${escapeHtml(errorMessage(error, "Historical request failed."))}</td></tr>`;
  } finally {
    if (state.historyController === controller) state.historyController = null;
  }
}

function downloadCsv() {
  const rows = [["recorded_at", "entry_id", "water_level_adc_field1", "estimated_probe_immersion_pct_capped_82_5_field2", "rain_field3", "float_field4", "flood_status_field5"], ...state.historyRecords.map(r => [r.createdAt?.toISOString() || "", r.entryId ?? "", r.water ?? "", r.percentage ?? "", r.rain ?? "", r.float ?? "", validStatus(r)?.label || ""])];
  const blob = new Blob([rows.map(row => row.map(csvCell).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = Object.assign(document.createElement("a"), { href: url, download: `floodwatch-readings-${new Date().toISOString().slice(0, 10)}.csv` });
  link.click();
  URL.revokeObjectURL(url);
}
function ensureHistoricalData() { if (!state.historyLoaded && !state.historyController) loadHistory(); }
function activatePage(page) {
  document.querySelectorAll(".page").forEach(section => section.classList.toggle("active", section.dataset.pageContent === page));
  document.querySelectorAll(".nav-link").forEach(button => button.classList.toggle("active", button.dataset.page === page));
  const map = { overview: ["Overview", "LIVE MONITORING"], historical: ["Historical data", "TELEMETRY ARCHIVE"], alerts: ["Alert history", "RECORDED TRANSITIONS"], device: ["Device information", "SYSTEM PROFILE"] };
  setText("page-title", map[page][0]);
  setText("page-kicker", map[page][1]);
  if (page === "historical" || page === "alerts") ensureHistoricalData();
  $("sidebar").classList.remove("open");
}
function init() {
  document.querySelectorAll(".nav-link").forEach(button => button.addEventListener("click", () => activatePage(button.dataset.page)));
  $("menu-toggle").addEventListener("click", () => $("sidebar").classList.toggle("open"));
  $("refresh-button").addEventListener("click", () => refreshLatest());
  document.querySelectorAll(".chart-panel .time-filters:not(#history-filters) [data-range]").forEach(button => button.addEventListener("click", () => loadOverviewHistory(Number(button.dataset.range))));
  document.querySelectorAll("#history-filters [data-range]").forEach(button => button.addEventListener("click", () => loadHistory(Number(button.dataset.range))));
  $("download-csv").addEventListener("click", downloadCsv);
  const updateClock = () => setText("local-time", new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date()));
  setText("dashboard-refresh", (CONFIG.refreshMs / 1000) + " seconds");
  updateClock();
  setInterval(updateClock, 1_000);
  state.freshnessTimer = setInterval(() => renderLatest(state.latest), 1_000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) refreshLatest(); });
  state.refreshTimer = setInterval(() => { if (!document.hidden) refreshLatest(); }, CONFIG.refreshMs);
  window.addEventListener("beforeunload", () => {
    clearInterval(state.refreshTimer);
    clearInterval(state.freshnessTimer);
    state.overviewController?.abort();
    state.historyController?.abort();
  });
  refreshLatest({ initial: true });
  // Historical requests are deliberate and separate from live polling.
  loadOverviewHistory();
}
init();
