// Inbox → chat header → "User Activity": one banner for a website visitor's activity (instead of activity lines in
// the chat). Click it for the full list, newest first, with date and time: every page they visited (per visit, time on
// page, the car), the page they wrote from, department, saved cars, contact form, bookings, clicks, where they came
// from and their device. Data: GET /api/contacts/:key/activity.

let ctx = null;

const KINDS = {
  page: { icon: "🔗", label: "Wrote from this page" },
  department: { icon: "🏷", label: "Department" },
  human: { icon: "🙋", label: "Asked for a person" },
  match: { icon: "★", label: "Recognised" },
  form: { icon: "✓", label: "Contact form" },
  visit: { icon: "↻", label: "Came back" },
  inquiry: { icon: "🚗", label: "Car inquiry" },
  lead: { icon: "✉", label: "Details request" },
  callback: { icon: "☎", label: "Call back" },
  booking: { icon: "📅", label: "Visit booked" },
  location: { icon: "⌖", label: "Location" },
  saved: { icon: "♥", label: "Saved car" },
  ai: { icon: "⚡", label: "AI took over" },
};

export function initUserActivity(deps) {
  ctx = deps;
}

const isWebsiteChat = (contact) => /^web:/.test(String(contact?.phone || ""));

function ago(ts) {
  if (!ts) return "";
  const mins = Math.round((Date.now() - ts) / 60_000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  return days === 1 ? "yesterday" : `${days} days ago`;
}

const dateLine = (ts) => new Date(ts).toLocaleDateString([], { weekday: "short", month: "short", day: "numeric", year: "numeric" });
const timeOf = (ts) => new Date(ts).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
const fullTime = (ts) => (ts ? `${dateLine(ts)}, ${timeOf(ts)}` : "—");

function duration(seconds) {
  const s = Math.round(Number(seconds) || 0);
  if (!s) return "";
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} min${s % 60 ? ` ${s % 60}s` : ""}`;
  return `${Math.floor(m / 60)} h ${m % 60} min`;
}

function hostOf(url) {
  try { return new URL(url).host.replace(/^www\./, ""); } catch { return ""; }
}

/** A link that shows where it goes (host + path), opening in a new tab. Only http(s). */
function link(url, text) {
  const { h } = ctx;
  if (!/^https?:\/\//i.test(String(url || ""))) return h("span", { text: text || url || "" });
  let shown = text;
  if (!shown) {
    try { const u = new URL(url); shown = `${u.host.replace(/^www\./, "")}${u.pathname === "/" ? "" : u.pathname}${u.search}`; } catch { shown = url; }
  }
  return h("a", { href: url, target: "_blank", rel: "noopener noreferrer", class: "ua-link", title: url, text: shown.length > 95 ? `${shown.slice(0, 92)}…` : shown });
}

/** An activity line's text with its addresses as links. */
function richText(text) {
  const parts = [];
  const value = String(text || "");
  const rx = /https?:\/\/[^\s<>"]+/g;
  let last = 0;
  for (let m = rx.exec(value); m; m = rx.exec(value)) {
    if (m.index > last) parts.push(value.slice(last, m.index).replace(/\n/g, " · "));
    parts.push(link(m[0]));
    last = m.index + m[0].length;
  }
  if (last < value.length) parts.push(value.slice(last).replace(/\n/g, " · "));
  return parts;
}

const carName = (v) => (v ? [v.year, v.make, v.model, v.trim].filter(Boolean).join(" ") : "");

/**
 * The header banner for the open chat. messages = the chat's messages (its activity lines give the summary).
 * Website chats always get it; other chats only when they have activity lines.
 */
export function paintUserActivityBanner(box, contact, messages) {
  const { h } = ctx;
  const events = (messages || []).filter((m) => m.sender === "system" && String(m.type || "").startsWith("event:"));
  const website = isWebsiteChat(contact);
  box.hidden = !website && !events.length;
  if (box.hidden) { box.replaceChildren(); return; }
  const count = (kind) => events.filter((m) => m.type === `event:${kind}`).length;
  const bits = [];
  const presence = contact?.presence;
  if (presence?.lastSeenAt && Date.now() - presence.lastSeenAt < 90_000) bits.push(presence.chatOpen ? "Online · chat open" : "Online now");
  else if (presence?.lastSeenAt) bits.push(`Last seen ${ago(presence.lastSeenAt)}`);
  const pages = count("page");
  if (pages) bits.push(`${pages} page${pages === 1 ? "" : "s"} while chatting`);
  const visits = count("visit");
  if (visits) bits.push(`${visits + 1} visits`);
  for (const kind of ["inquiry", "saved", "booking", "callback", "lead", "human"]) {
    const n = count(kind);
    if (n) bits.push(n > 1 ? `${KINDS[kind].label} ×${n}` : KINDS[kind].label);
  }
  box.replaceChildren(h("button", { type: "button", class: "ua-banner", onclick: () => openUserActivity(contact), "data-tip": "Every page this visitor visited and everything they did, with date and time" },
    h("span", { class: "ua-banner-icon", "aria-hidden": "true", text: "📊" }),
    h("strong", { text: "User Activity" }),
    bits.length ? h("span", { class: "ua-banner-sum", text: bits.join(" · ") }) : h("span", { class: "ua-banner-sum", text: "Pages visited, clicks and steps" }),
    h("span", { class: "ua-banner-go", "aria-hidden": "true", text: "›" })));
}

/** Everything in one list, newest first: activity lines, visits starting and every page viewed. */
function timeline(data) {
  const rows = [];
  for (const e of data.events || []) {
    const k = KINDS[e.kind] || { icon: "•", label: e.kind };
    rows.push({ at: e.at, icon: k.icon, label: k.label, body: richText(e.text), kind: `ev-${e.kind}` });
  }
  for (const v of data.visitor?.visits || []) {
    rows.push({ at: v.startedAt, icon: "▶", label: `Visit started${v.browser > 1 ? ` (browser ${v.browser})` : ""}`, body: [v.referrer ? ["from ", link(v.referrer, hostOf(v.referrer) || v.referrer)] : "direct / typed address", v.seconds ? ` · ${duration(v.seconds)} on the site` : "", ` · ${v.pages.length} page${v.pages.length === 1 ? "" : "s"}`].flat(), kind: "visit-start" });
    for (const p of v.pages) {
      const car = carName(p.vehicle);
      rows.push({
        at: p.at,
        icon: p.vin ? "🚗" : "📄",
        label: p.vin ? "Viewed a car" : p.kindLabel || "Viewed a page",
        body: [car ? ctx.h("strong", { text: `${car} ` }) : null, link(p.url, p.title || null), p.seconds ? ctx.h("span", { class: "muted", text: ` · ${duration(p.seconds)}` }) : null].filter(Boolean),
        kind: p.vin ? "car" : "page",
      });
    }
  }
  return rows.sort((a, b) => b.at - a.at);
}

export async function openUserActivity(contact) {
  const { h, api, toast } = ctx;
  let data;
  try {
    data = await api(`/api/contacts/${encodeURIComponent(contact.phone)}/activity`);
  } catch (error) {
    toast(error.message, "error");
    return;
  }
  let dlg = document.getElementById("ua-dialog");
  if (!dlg) {
    dlg = h("dialog", { id: "ua-dialog", class: "dialog ua-dialog" });
    dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });
    document.body.append(dlg);
  }
  const s = data.session || {};
  const v = data.visitor;
  const name = contact.name || contact.profileName || (isWebsiteChat(contact) ? "Website visitor" : contact.phone);
  const online = s.lastSeenAt && Date.now() - s.lastSeenAt < 90_000;
  const tiles = [
    ["Status", online ? (s.chatOpen ? "Online · chat open" : "Online now") : s.lastSeenAt ? `Last seen ${ago(s.lastSeenAt)}` : "—"],
    ["First seen", fullTime(v?.firstSeenAt && Number.isFinite(v.firstSeenAt) ? v.firstSeenAt : s.startedAt)],
    ["Visits", v ? String(v.visits.length) : "—"],
    ["Pages viewed", v ? String(v.pagesShown) : "—"],
    ["Time on site", v ? duration(v.totalSeconds) || "—" : "—"],
    ["Messages sent", String(s.messages ?? "—")],
  ];
  const kv = (k, val) => (val ? [h("dt", { text: k }), h("dd", {}, ...[].concat(val))] : []);
  const browser = v?.browsers?.[0] || {};
  const rows = timeline(data);
  let lastDay = "";
  const list = [];
  for (const r of rows) {
    const day = dateLine(r.at);
    if (day !== lastDay) { lastDay = day; list.push(h("li", { class: "ua-day", text: day })); }
    list.push(h("li", { class: `ua-row ${r.kind}` },
      h("time", { text: timeOf(r.at), title: fullTime(r.at) }),
      h("span", { class: "ua-icon", "aria-hidden": "true", text: r.icon }),
      h("div", { class: "ua-text" }, h("strong", { text: r.label }), h("div", {}, ...r.body))));
  }
  dlg.replaceChildren(h("div", { class: "stack" },
    h("div", { class: "ua-head" },
      h("div", {}, h("h3", { text: "User Activity" }), h("p", { class: "muted", text: `${name}${s.site ? ` · on ${s.site}` : ""}` })),
      h("button", { type: "button", class: "btn btn-sm", text: "Close", onclick: () => dlg.close() })),
    data.website ? h("div", { class: "ua-tiles" }, ...tiles.map(([k, val]) => h("div", { class: "ua-tile" }, h("span", { class: "muted", text: k }), h("strong", { text: val })))) : null,
    data.website ? h("dl", { class: "kv ua-kv" },
      ...kv("Page now", s.page ? [s.page.title ? h("span", { text: `${s.page.title} · ` }) : "", link(s.page.url)] : null),
      ...kv("Came from", (s.referrer || browser.firstReferrer) ? link(s.referrer || browser.firstReferrer, hostOf(s.referrer || browser.firstReferrer)) : "Direct / typed address"),
      ...kv("First page", browser.landing ? link(browser.landing) : null),
      ...kv("Campaign", browser.campaign || null),
      ...kv("Device", s.device || browser.device || null),
      ...kv("Language / time zone", [s.language || browser.language, s.timezone || browser.timezone].filter(Boolean).join(" · ") || null),
      ...kv("ZIP", s.zip || null),
      ...kv("Chat window open", s.secondsChatOpen ? duration(s.secondsChatOpen) : null),
      ...kv("Clicks", (s.clicks || []).length ? s.clicks.map((c) => `${c.label}${c.count > 1 ? ` ×${c.count}` : ""}`).join(", ") : null),
      ...kv("Saved cars", (s.favorites || []).length ? s.favorites.map((vin) => `VIN ${vin}`).join(", ") : null)) : null,
    v?.cars?.length ? h("div", {},
      h("h4", { class: "ua-sub", text: `Cars viewed (${v.cars.length})` }),
      h("div", { class: "table-wrap" }, h("table", { class: "table ua-cars" },
        h("thead", {}, h("tr", {}, ...["Car", "Views", "Time", "Last viewed"].map((t) => h("th", { text: t })))),
        h("tbody", {}, ...v.cars.map((c) => h("tr", {},
          h("td", {}, link(c.url, carName(c.vehicle) || `VIN ${c.vin}`)),
          h("td", { text: String(c.views) }),
          h("td", { text: duration(c.seconds) || "—" }),
          h("td", { text: fullTime(c.lastAt) }))))))) : null,
    h("h4", { class: "ua-sub", text: "Everything, newest first" }),
    data.website && !v ? h("p", { class: "hint", text: "Only the pages they chatted from are listed: visitor tracking is off for this store or for this visitor (Website chat → Visitor tracking)." }) : null,
    rows.length ? h("ol", { class: "ua-list" }, ...list) : h("p", { class: "muted", text: "No activity recorded yet." })));
  if (!dlg.open) dlg.showModal();
}
