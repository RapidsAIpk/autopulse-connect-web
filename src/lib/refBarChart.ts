// Charts in the dashboard's reference style: dashed grid, solid left and bottom axes with tick marks, square stacked
// bars (or a line per series with `lines`) and a centred legend under the plot whose text takes each series' colour.
// Used by customerHoursChart.ts and dayBarChart.ts (Dashboard → Trends).
// Colours come from CSS classes chb-s1…chb-s5 (dashboard-square.css), never inline colours (the page's security policy).
const NS = "http://www.w3.org/2000/svg";

type Attrs = Record<string, string | number | boolean | null | undefined>;

export function svgEl(tag: string, attrs: Attrs = {}) {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v !== null && v !== undefined) el.setAttribute(k, String(v));
  return el;
}
export function htmlEl(tag: string, attrs: Attrs = {}, ...children: (Node | string | null)[]) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue;
    if (k === "class") el.className = String(v);
    else if (k === "text") el.textContent = String(v);
    else el.setAttribute(k, v === true ? "" : String(v));
  }
  for (const c of children) if (c !== null) el.append(c);
  return el;
}

export const fmtNum = (n: number) => Number(n || 0).toLocaleString();

export function simpleTable(headers: string[], rows: (string | number)[][]) {
  return htmlEl("table", { class: "table records-table ch-tbl" },
    htmlEl("thead", {}, htmlEl("tr", {}, ...headers.map((h) => htmlEl("th", { text: h })))),
    htmlEl("tbody", {}, ...rows.map((r) => htmlEl("tr", {}, ...r.map((c, i) => htmlEl("td", { class: i ? "num" : "", text: typeof c === "number" ? fmtNum(c) : c }))))));
}

/** A round top for the y axis and about 4 steps (0, 3, 6, 9, 12 …). */
function niceMax(max: number) {
  if (max <= 4) return { top: Math.max(max, 1), step: 1 };
  const raw = max / 4;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 1.5, 2, 2.5, 3, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  return { top: Math.ceil(max / step) * step, step };
}

/** SVG path through the points as a monotone cubic curve (Fritsch–Carlson): smooth, but no bumps past the data. */
function monotonePath(pts: [number, number][]) {
  const n = pts.length;
  if (n < 2) return n ? `M${pts[0][0]},${pts[0][1]}` : "";
  const d = pts.slice(0, -1).map((p, k) => (pts[k + 1][1] - p[1]) / (pts[k + 1][0] - p[0]));
  const m = pts.map((_, k) => (k === 0 ? d[0] : k === n - 1 ? d[n - 2] : d[k - 1] * d[k] <= 0 ? 0 : (d[k - 1] + d[k]) / 2));
  for (let k = 0; k < n - 1; k += 1) {
    if (d[k] === 0) { m[k] = 0; m[k + 1] = 0; continue; }
    const a = m[k] / d[k];
    const b = m[k + 1] / d[k];
    const s = a * a + b * b;
    if (s > 9) { const t = 3 / Math.sqrt(s); m[k] = t * a * d[k]; m[k + 1] = t * b * d[k]; }
  }
  let path = `M${pts[0][0]},${pts[0][1]}`;
  for (let k = 0; k < n - 1; k += 1) {
    const [x0, y0] = pts[k];
    const [x1, y1] = pts[k + 1];
    const h = (x1 - x0) / 3;
    path += ` C${x0 + h},${y0 + m[k] * h} ${x1 - h},${y1 - m[k + 1] * h} ${x1},${y1}`;
  }
  return path;
}

export type Series = { key: string; label: string; slot: number };
export type Row = { label: string; tip: string; values: Record<string, number> };

export type RefBarChartOptions = {
  title: string;
  note?: string;
  series: Series[];
  rows: () => Row[];
  table: () => HTMLElement;
  /** Extra buttons beside "Table" (hidden with the chart). */
  controls?: HTMLElement;
  /** A line per series instead of stacked bars. */
  lines?: boolean;
  /** Thin 1–2px spikes per day, series overlaid (not stacked) on one scale: the taller value behind, the shorter in front. */
  spikes?: boolean;
  /**
   * Per-day waterfall: each series is a floating step beside the last (series[0] from 0, the next starting where it
   * ended, …), joined by dashed connectors, so the last step tops out at the day's total. Values are only added, never negated.
   */
  waterfall?: boolean;
  /** Grouped bars: one bar per series side by side in each day, each from 0 (not stacked). */
  grouped?: boolean;
  /** With `lines`: a smooth curve (monotone, so it never dips below 0 or overshoots a point) with a soft area under it. */
  spline?: boolean;
  /** Tooltip line under the per-series lines, e.g. a total. */
  tipFooter?: (row: Row, total: number) => string | null;
  /** Tooltip line for a single-series chart. */
  tipValue?: (n: number) => string;
  height?: number;
};

export function refBarChart(host: HTMLElement, opts: RefBarChartOptions) {
  const { title, note, series, controls, lines = false, spikes = false, waterfall = false, grouped = false, spline = false, height = 260 } = opts;
  const overlaid = lines || spikes || grouped; // each series on its own from 0, not stacked
  const tip = htmlEl("div", { class: "ch-tip", role: "status", hidden: true });
  const plot = htmlEl("div", { class: "ch-plot chb-plot" }, tip);
  const tableBox = htmlEl("div", { class: "ch-table table-wrap", hidden: true });
  const legend = htmlEl("div", { class: "chb-legend" },
    ...series.map((s) => htmlEl("span", { class: `chb-s${s.slot}` }, htmlEl("i", { class: "chb-key" }), s.label)));
  const chartParts = [plot, legend, controls].filter(Boolean) as HTMLElement[];

  const tableBtn = htmlEl("button", { type: "button", class: "btn btn-sm ch-toggle", "aria-pressed": "false", text: "Table" });
  tableBtn.addEventListener("click", () => {
    const show = tableBox.hidden;
    tableBox.hidden = !show;
    for (const el of chartParts) el.hidden = show;
    tableBtn.textContent = show ? "Chart" : "Table";
    tableBtn.setAttribute("aria-pressed", String(show));
    if (show && !tableBox.firstChild) tableBox.append(opts.table());
  });

  host.replaceChildren(
    htmlEl("div", { class: "ch-head" },
      htmlEl("div", {}, htmlEl("h3", { text: title }), note ? htmlEl("p", { class: "muted ch-note", text: note }) : null),
      htmlEl("div", { class: "chb-tools" }, controls ?? null, tableBtn)),
    plot, legend, tableBox,
  );
  host.classList.add("chb-card");

  const sum = (r: Row) => series.reduce((a, s) => a + (r.values[s.key] || 0), 0);
  if (!opts.rows().some((r) => sum(r) > 0)) {
    for (const el of [legend, controls]) el?.remove(); // nothing to show on an empty chart
    plot.append(htmlEl("p", { class: "muted ch-empty", text: "Nothing in this period yet." }));
    return { redraw: () => {} };
  }

  const draw = (width: number) => {
    plot.querySelector("svg")?.remove();
    tip.hidden = true;
    const data = opts.rows();
    const totals = data.map(sum);
    const peaks = data.map((r) => (overlaid ? Math.max(0, ...series.map((s) => r.values[s.key] || 0)) : sum(r)));
    const pad = { l: 52, r: 12, t: 10, b: 28 };
    const w = width - pad.l - pad.r;
    const h = height - pad.t - pad.b;
    const { top, step } = niceMax(Math.max(0, ...peaks));
    const y = (v: number) => pad.t + h - (v / top) * h;
    const n = data.length;
    const band = w / n;
    const xAt = (i: number) => pad.l + band * i + band / 2;
    const labelEvery = Math.ceil(n / Math.max(2, Math.floor(w / 56)));

    const svg = svgEl("svg", { width, height, viewBox: `0 0 ${width} ${height}`, class: "ch-svg chb-svg", role: "img", "aria-label": title }) as SVGSVGElement;
    svg.style.width = `${width}px`; // the app's icon rule sizes every svg to 20px
    svg.style.height = `${height}px`;

    // Dashed grid: a line at every y step; vertical lines between categories (or at the labelled days when there are many).
    for (let v = step; v <= top + 1e-9; v += step) svg.append(svgEl("line", { x1: pad.l, x2: width - pad.r, y1: y(v), y2: y(v), class: "chb-grid" }));
    if (n <= 12) {
      for (let i = 1; i <= n; i += 1) svg.append(svgEl("line", { x1: pad.l + band * i, x2: pad.l + band * i, y1: pad.t, y2: pad.t + h, class: "chb-grid" }));
    } else {
      for (let i = 0; i < n; i += labelEvery) svg.append(svgEl("line", { x1: xAt(i), x2: xAt(i), y1: pad.t, y2: pad.t + h, class: "chb-grid" }));
      svg.append(svgEl("line", { x1: width - pad.r, x2: width - pad.r, y1: pad.t, y2: pad.t + h, class: "chb-grid" }));
    }
    for (let v = 0; v <= top + 1e-9; v += step) {
      svg.append(svgEl("line", { x1: pad.l - 5, x2: pad.l, y1: y(v), y2: y(v), class: "chb-axis-line" }));
      const t = svgEl("text", { x: pad.l - 9, y: y(v) + 4, class: "chb-tick", "text-anchor": "end" });
      t.textContent = fmtNum(Math.round(v * 100) / 100);
      svg.append(t);
    }

    const bw = Math.max(1, band * (n > 12 ? 0.72 : 0.8));
    const groups: SVGElement[] = [];
    data.forEach((r, i) => {
      const g = svgEl("g", { class: "chb-col" });
      let base = 0;
      if (grouped) {
        const groupW = Math.max(series.length, band * (n > 12 ? 0.76 : 0.7));
        const gap = groupW / series.length >= 6 ? 2 : 0; // a small gap between a day's bars when there is room
        const bwG = Math.max(1, (groupW - gap * (series.length - 1)) / series.length);
        const left = xAt(i) - groupW / 2;
        series.forEach((s, j) => {
          const v = r.values[s.key] || 0;
          if (v > 0) g.append(svgEl("rect", { x: left + j * (bwG + gap), y: y(v), width: bwG, height: y(0) - y(v), class: `chb-bar chb-grp chb-s${s.slot}` }));
        });
      } else if (waterfall) {
        const slotW = Math.max(1, band * 0.86) / series.length;
        const sw = Math.max(1, slotW * 0.7);
        const left = xAt(i) - (slotW * series.length) / 2 + (slotW - sw) / 2;
        series.forEach((s, j) => {
          const v = r.values[s.key] || 0;
          const x0 = left + j * slotW;
          if (v > 0) g.append(svgEl("rect", { x: x0, y: y(base + v), width: sw, height: y(base) - y(base + v), class: `chb-bar chb-wf chb-s${s.slot}` }));
          base += v;
          // Connector from this step's end to where the next step starts (only when there is room to see it).
          if (j < series.length - 1 && slotW - sw >= 2 && base > 0) {
            g.append(svgEl("line", { x1: x0 + sw, x2: x0 + slotW, y1: y(base), y2: y(base), class: "chb-wf-conn" }));
          }
        });
      } else if (spikes) {
        // Taller value first (behind), so the shorter one stays visible in front of it.
        const sw = Math.max(1, Math.min(2, band * 0.5));
        const order = series.map((s) => ({ s, v: r.values[s.key] || 0 })).filter((p) => p.v > 0).sort((a, b) => b.v - a.v);
        for (const { s, v } of order) {
          g.append(svgEl("rect", { x: xAt(i) - sw / 2, y: y(v), width: sw, height: y(0) - y(v), class: `chb-bar chb-spike chb-s${s.slot}` }));
        }
      } else if (!lines) {
        for (const s of series) {
          const v = r.values[s.key] || 0;
          if (v <= 0) continue;
          g.append(svgEl("rect", { x: xAt(i) - bw / 2, y: y(base + v), width: bw, height: y(base) - y(base + v), class: `chb-bar chb-s${s.slot}` }));
          base += v;
        }
      }
      groups.push(g);
      svg.append(g);
      if (i % labelEvery === 0) {
        svg.append(svgEl("line", { x1: xAt(i), x2: xAt(i), y1: pad.t + h, y2: pad.t + h + 5, class: "chb-axis-line" }));
        const t = svgEl("text", { x: xAt(i), y: height - 6, class: "chb-tick", "text-anchor": "middle" });
        t.textContent = r.label;
        svg.append(t);
      }
    });
    const dots: SVGElement[] = [];
    if (lines) {
      for (const s of series) {
        if (spline) {
          const pts = data.map((r, i): [number, number] => [xAt(i), y(r.values[s.key] || 0)]);
          const curve = monotonePath(pts);
          svg.append(svgEl("path", { d: `${curve} L${pts[pts.length - 1][0]},${y(0)} L${pts[0][0]},${y(0)} Z`, class: `chb-area chb-s${s.slot}` }));
          svg.append(svgEl("path", { d: curve, class: `chb-line chb-s${s.slot}` }));
          for (const [px, py] of pts) svg.append(svgEl("circle", { cx: px, cy: py, r: 3, class: `chb-pt chb-s${s.slot}` }));
          dots.push(svgEl("circle", { r: 5, class: `chb-dot chb-s${s.slot}`, visibility: "hidden" }));
          continue;
        }
        svg.append(svgEl("polyline", { points: data.map((r, i) => `${xAt(i)},${y(r.values[s.key] || 0)}`).join(" "), class: `chb-line chb-s${s.slot}` }));
        dots.push(svgEl("circle", { r: 4, class: `chb-dot chb-s${s.slot}`, visibility: "hidden" }));
      }
    }
    svg.append(svgEl("line", { x1: pad.l, x2: pad.l, y1: pad.t, y2: pad.t + h, class: "chb-axis-line" }));
    svg.append(svgEl("line", { x1: pad.l, x2: width - pad.r, y1: pad.t + h, y2: pad.t + h, class: "chb-axis-line" }));
    svg.append(...dots);

    const hit = svgEl("rect", { x: pad.l, y: pad.t, width: w, height: h, class: "ch-hit chb-hit" });
    svg.append(hit);
    hit.addEventListener("mousemove", (e) => {
      const r = svg.getBoundingClientRect();
      const i = Math.max(0, Math.min(n - 1, Math.floor(((e as MouseEvent).clientX - r.left - pad.l) / band)));
      groups.forEach((g, k) => g.classList.toggle("hover", k === i));
      const row = data[i];
      dots.forEach((dot, k) => {
        dot.setAttribute("cx", String(xAt(i)));
        dot.setAttribute("cy", String(y(row.values[series[k].key] || 0)));
        dot.setAttribute("visibility", "visible");
      });
      const lines2: Node[] = [htmlEl("strong", { text: row.tip })];
      if (series.length === 1) {
        const s = series[0];
        lines2.push(htmlEl("div", {}, htmlEl("i", { class: `chb-key chb-s${s.slot}` }), opts.tipValue ? opts.tipValue(totals[i]) : `${s.label}: ${fmtNum(totals[i])}`));
      } else {
        const order = overlaid ? series : [...series].reverse(); // stacked: top segment first
        for (const s of order) lines2.push(htmlEl("div", {}, htmlEl("i", { class: `chb-key chb-s${s.slot}` }), `${s.label}: ${fmtNum(row.values[s.key] || 0)}`));
      }
      const foot = opts.tipFooter?.(row, totals[i]);
      if (foot) lines2.push(htmlEl("div", {}, foot));
      tip.replaceChildren(...lines2);
      tip.hidden = false;
      const max = plot.clientWidth - tip.offsetWidth - 4;
      tip.style.left = `${Math.max(4, Math.min(xAt(i) + 12, max))}px`;
      tip.style.top = `${Math.max(4, y(peaks[i]) - tip.offsetHeight - 8)}px`;
    });
    hit.addEventListener("mouseleave", () => {
      tip.hidden = true;
      groups.forEach((g) => g.classList.remove("hover"));
      dots.forEach((dot) => dot.setAttribute("visibility", "hidden"));
    });
    plot.prepend(svg);
  };

  let last = 0;
  const run = () => { const wd = plot.clientWidth; if (wd && wd !== last) { last = wd; draw(wd); } };
  const redraw = () => { last = 0; run(); };
  new ResizeObserver(run).observe(plot);
  run();
  return { redraw };
}
