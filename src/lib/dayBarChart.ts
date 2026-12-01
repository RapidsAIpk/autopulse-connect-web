// Charts with one point per day, in the reference style (refBarChart.ts), for Dashboard → Trends.
// Same data and series as the old timeChart calls in src/legacy/dashcharts.js.
//  • conversationsChart — "Conversations per day": bars stacked by channel, legend under the plot.
//  • carPagesChart      — "Car page views and taps": thin overlaid spikes for views and taps, legend under the plot.
//  • messagesChart      — "Messages per day": a waterfall per day (customers → AI replies → team replies = total).
import { fmtNum, refBarChart, simpleTable, type Series } from "./refBarChart";

const shortDay = (d: string) => new Date(`${d}T16:00:00Z`).toLocaleDateString(undefined, { month: "short", day: "numeric" });
const longDay = (d: string) => new Date(`${d}T16:00:00Z`).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
const num = (v: unknown) => (typeof v === "number" ? v : 0);

type DayRow = { day: string } & Record<string, number | string>;
type DayChart = { title: string; note?: string; data: DayRow[]; series: Series[] };

function dayBarChart(host: HTMLElement, { title, note, data, series }: DayChart, lines: boolean, spikes = false, waterfall = false, height?: number, grouped = false) {
  refBarChart(host, {
    title, note, series, lines, spikes, waterfall, grouped, height,
    rows: () => data.map((d) => ({
      label: shortDay(d.day), tip: longDay(d.day),
      values: Object.fromEntries(series.map((s) => [s.key, num(d[s.key])])),
    })),
    // No total for grouped bars: identified visitors are part of all visitors, so adding them would double count.
    tipFooter: (_row, total) => (!lines && !grouped && series.length > 1 ? `Total: ${fmtNum(total)}` : null),
    table: () => simpleTable(["Day", ...series.map((s) => s.label)], [...data].reverse().map((d) => [longDay(d.day), ...series.map((s) => num(d[s.key]))])),
  });
}

export const conversationsChart = (host: HTMLElement, o: DayChart) => dayBarChart(host, o, false);
export const carPagesChart = (host: HTMLElement, o: DayChart) => dayBarChart(host, o, false, true);
// Same 210px plot height as the timeChart it replaces.
export const messagesChart = (host: HTMLElement, o: DayChart) => dayBarChart(host, o, false, false, true, 210);
// "Website visitors per day": grouped bars (visitors | identified) per day, same 210px height as the timeChart it replaces.
export const visitorsChart = (host: HTMLElement, o: DayChart) => dayBarChart(host, o, false, false, false, 210, true);
