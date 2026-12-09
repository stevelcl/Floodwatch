export const STATUS = Object.freeze({ 0: { key: "normal", label: "NORMAL", title: "Normal", description: "Water level is within normal range" }, 1: { key: "warning", label: "WARNING", title: "Warning", description: "Elevated water level detected" }, 2: { key: "danger", label: "DANGER", title: "Danger", description: "High water level detected" } });

export function numeric(value) { if (value === null || value === undefined || value === "") return null; const parsed = Number(value); return Number.isFinite(parsed) ? parsed : null; }
export function binary(value, on, off) { const number = numeric(value); return number === 1 ? on : number === 0 ? off : null; }
export function parseRecord(feed) {
  const createdAt = new Date(feed?.created_at);
  return { entryId: numeric(feed?.entry_id), createdAt: Number.isNaN(createdAt.valueOf()) ? null : createdAt, water: numeric(feed?.field1), percentage: numeric(feed?.field2), rain: binary(feed?.field3, "WET", "DRY"), float: binary(feed?.field4, "UP", "DOWN"), statusCode: numeric(feed?.field5), raw: feed };
}
export function validStatus(record) { return record && Number.isInteger(record.statusCode) && STATUS[record.statusCode] ? STATUS[record.statusCode] : null; }
export function isFreshTimestamp(value, staleMs, now = Date.now()) { const timestamp = value instanceof Date ? value.valueOf() : new Date(value).valueOf(); const age = now - timestamp; return Number.isFinite(timestamp) && age >= 0 && age <= staleMs; }
export function formatTime(value, withDate = true) { if (!(value instanceof Date) || Number.isNaN(value.valueOf())) return "Unavailable"; return new Intl.DateTimeFormat(undefined, withDate ? { dateStyle: "medium", timeStyle: "medium" } : { hour: "2-digit", minute: "2-digit", second: "2-digit" }).format(value); }
export function formatShortTime(value) { if (!(value instanceof Date) || Number.isNaN(value.valueOf())) return "Unavailable"; return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }).format(value); }
export function ageLabel(ms) { if (!Number.isFinite(ms) || ms < 0) return "Unknown"; const seconds = Math.floor(ms / 1000); return seconds < 60 ? "just now" : seconds < 3600 ? `${Math.floor(seconds / 60)} min ago` : `${Math.floor(seconds / 3600)} hr ago`; }
export function escapeHtml(value) { return String(value ?? "—").replace(/[&<>'"]/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" })[char]); }
export function csvCell(value) { const text = String(value ?? ""); return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text; }
