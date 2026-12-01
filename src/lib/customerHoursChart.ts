// "When customers write" (Dashboard → Trends) as a reference-style spline chart (refBarChart.ts). It replaces the
// old day × hour heatmap (src/legacy/charts.js) and uses the same data — matrix[0..6][0..23], Monday first.
// "By day" totals each weekday; "By hour" totals each hour of the day. The Table view lists every day × hour count.
import { fmtNum, htmlEl, refBarChart, simpleTable } from "./refBarChart";

const DOW = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const DOW_LONG = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const hourName = (h: number) => new Date(2026, 0, 1, h).toLocaleTimeString(undefined, { hour: "numeric" });
const hourShort = (h: number) => hourName(h).replace(/\s?(AM|PM)/i, (m) => m.trim()[0].toLowerCase());

export function customerHoursChart(host: HTMLElement, { title, note, matrix }: { title: string; note?: string; matrix: number[][] }) {
  let mode: "day" | "hour" = "day";
  const dayBtn = htmlEl("button", { type: "button", class: "chb-seg active", "aria-pressed": "true", text: "By day" });
  const hourBtn = htmlEl("button", { type: "button", class: "chb-seg", "aria-pressed": "false", text: "By hour" });
  const seg = htmlEl("div", { class: "chb-segs", role: "group", "aria-label": "Group messages" }, dayBtn, hourBtn);

  const chart = refBarChart(host, {
    title, note, controls: seg, lines: true, spline: true,
    series: [{ key: "n", label: "Messages", slot: 1 }],
    tipValue: (n) => `${fmtNum(n)} customer ${n === 1 ? "message" : "messages"}`,
    rows: () => mode === "day"
      ? matrix.map((row, d) => ({ label: DOW[d], tip: DOW_LONG[d], values: { n: row.reduce((a, b) => a + (b || 0), 0) } }))
      : Array.from({ length: 24 }, (_, h) => ({
        label: hourShort(h), tip: `${hourName(h)}–${hourName((h + 1) % 24)}`,
        values: { n: matrix.reduce((a, row) => a + (row[h] || 0), 0) },
      })),
    table: () => simpleTable(["Day", ...Array.from({ length: 24 }, (_, h) => hourName(h))], matrix.map((row, d) => [DOW[d], ...row])),
  });

  for (const [btn, m] of [[dayBtn, "day"], [hourBtn, "hour"]] as const) {
    btn.addEventListener("click", () => {
      if (mode === m) return;
      mode = m;
      dayBtn.classList.toggle("active", m === "day");
      hourBtn.classList.toggle("active", m === "hour");
      dayBtn.setAttribute("aria-pressed", String(m === "day"));
      hourBtn.setAttribute("aria-pressed", String(m === "hour"));
      chart.redraw();
    });
  }
}
