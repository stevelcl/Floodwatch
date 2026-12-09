import { formatShortTime } from "./utils.js";

const thresholdPlugin = { id: "thresholdLines", afterDraw(chart) { const { ctx, chartArea, scales } = chart; if (!chartArea || !scales.y) return; [[100, "#fbbf24", "Warning · 100"], [200, "#ef4444", "Danger · 200"]].forEach(([value, color, label]) => { const y = scales.y.getPixelForValue(value); if (y < chartArea.top || y > chartArea.bottom) return; ctx.save(); ctx.setLineDash([5, 5]); ctx.strokeStyle = color; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(chartArea.left, y); ctx.lineTo(chartArea.right, y); ctx.stroke(); ctx.setLineDash([]); ctx.fillStyle = color; ctx.font = "12px system-ui"; ctx.fillText(label, chartArea.left + 7, y - 6); ctx.restore(); }); } };
let overviewChart = null; let historyChart = null;
function create(canvas, records) {
  const usable = records.filter(r => r.water !== null);
  const labels = usable.map(r => formatShortTime(r.createdAt));
  const values = usable.map(r => r.water);
  const exactTimes = usable.map(r => r.createdAt);
  return new Chart(canvas, { type: "line", data: { labels, datasets: [{ label: "Water level (Raw ADC)", data: values, borderColor: "#3b82f6", backgroundColor: "rgba(59,130,246,.12)", fill: true, borderWidth: 2.5, tension: 0, pointRadius: values.length > 160 ? 0 : 2, pointHoverRadius: 5 }] }, options: { responsive: true, maintainAspectRatio: false, interaction: { mode: "nearest", intersect: false }, plugins: { legend: { display: false }, tooltip: { callbacks: { title: items => formatShortTime(exactTimes[items[0].dataIndex]), label: item => ` Raw ADC: ${item.parsed.y}` } } }, scales: { x: { grid: { display: false }, ticks: { maxTicksLimit: 6, color: "#667085" } }, y: { beginAtZero: true, grid: { color: "#edf1f6" }, ticks: { color: "#667085", precision: 0 }, title: { display: true, text: "Raw ADC", color: "#667085" } } } }, plugins: [thresholdPlugin] });
}
function state(id, text, visible) { const element = document.getElementById(id); element.textContent = text; element.classList.toggle("hidden", !visible); }
export function renderOverview(records) { if (overviewChart) overviewChart.destroy(); const withWater = records.filter(r => r.water !== null); state("overview-chart-state", withWater.length ? "" : "No valid field 1 readings were returned for this range.", !withWater.length); if (withWater.length) overviewChart = create(document.getElementById("overview-chart"), records); }
export function renderHistory(records) { if (historyChart) historyChart.destroy(); const withWater = records.filter(r => r.water !== null); state("history-chart-state", withWater.length ? "" : "No valid field 1 readings were returned for this range.", !withWater.length); if (withWater.length) historyChart = create(document.getElementById("history-chart"), records); }
