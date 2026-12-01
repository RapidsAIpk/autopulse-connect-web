// AutoPulse admins → Activity: who is online and what everyone is doing (user journeys), the audit trail with filters,
// app logs (API / worker warnings and errors), Errors & bugs (grouped, with resolve), outside services, website
// enquiries and system. Journeys, app logs and errors are kept 90 days. The Activity menu shows a red count of new
// errors in the last 24 hours.

let ctx = null;
let wired = false;
let stores = null; // [{ id, name }]
const filters = { tab: "", audit: { storeId: "", userId: "", userName: "", action: "", from: "", to: "" }, journeys: { storeId: "", userId: "", userName: "" }, logs: { app: "", level: "", q: "" }, errors: { status: "open", app: "", kind: "", page: 1 } };
const TAB_KEY = "autopulse.activityTab";

const TABS = [
  ["journeys", "Who's online"],
  ["errors", "Errors & bugs"],
  ["audit", "Audit log"],
  ["logs", "App logs"],
  ["outside", "Outside services"],
  ["enquiries", "Website enquiries"],
  ["system", "System"],
];

const APP_LABEL = { api: "API", worker: "Worker", web: "Dashboard", ai: "AI brain" };
const KIND_LABEL = { server: "Server", browser: "Browser", ai: "AI brain", send: "Message not sent", outbound: "Outside service" };

/** Journey step names in plain words. */
const SCREEN_LABEL = {
  dashboard: "Dashboard", inbox: "Inbox", leads: "Leads", appointments: "Appointments", conversations: "Conversations", visitors: "Visitors",
  vehicles: "Vehicles", team: "Inbox users", chatwidget: "Website chat", store: "Store", staff: "Team", pages: "Pages", activity: "Activity",
  settings: "Settings", stores: "Dealers", faqs: "FAQs", support: "Support",
};

/** Server actions in a person's journey, in plain words (anything else falls back to the audit log's labels). */
const ACTION_TEXT = {
  "message.sent": "Sent a reply", "message.template": "Sent a template message", "message.retry": "Retried a message", "message.hidden": "Deleted a message for themselves",
  "ai.takeover": "Took over a chat from the AI", "ai.channels": "Changed the AI channels", "call.started": "Started a call",
  "lead.created": "Created a lead", "lead.deleted": "Deleted a lead", "appointment.created": "Booked a visit", "appointment.deleted": "Deleted a visit",
  "contact.created": "Added a contact", "contact.renamed": "Renamed a contact", "customer.link": "Linked a customer", "customer.erased": "Erased a customer's data",
  "dealership.switched": "Switched store", "login.success": "Signed in", "login.as": "Signed in as a dealer", logout: "Signed out", "login.failed": "Failed sign-in",
  "password.changed": "Changed their password", "team.added": "Added a person", "team.changed": "Changed a person", "team.removed": "Removed a person",
  "team.password": "Gave a temporary password", "team.invited": "Sent an invite", "team.sign_in_sheet": "Downloaded a sign-in sheet",
  "stock.added": "Added a car", "stock.changed": "Changed a car", "stock.deleted": "Deleted a car", "stock.imported": "Imported cars",
  "widget.settings": "Changed the website chat", "store.profile": "Changed the store details", "store.ai_profile": "Changed what the AI knows",
  "visitors.export": "Exported visitors", "broadcast.sent": "Sent a broadcast", "group.sent": "Sent a group message",
  "consent.opted_out": "Marked a customer as opted out", "consent.restored": "Restored a customer's consent", "error.resolved": "Marked an error resolved", "error.reopened": "Reopened an error",
};
export const actionText = (a, fallback = (x) => x) => ACTION_TEXT[a] || fallback(a);

export function stepText(e, actionLabel = (a) => a) {
  if (e.kind === "signin") return e.name === "login.as" ? "Signed in as a dealer (AutoPulse)" : "Signed in";
  if (e.kind === "signout") return "Signed out";
  if (e.kind === "screen") {
    const screen = SCREEN_LABEL[e.name] || e.name;
    return e.detail?.tab ? `Opened ${screen} → ${e.detail.tab}` : `Opened ${screen}`;
  }
  if (e.name === "chat.open") return e.chatName ? `Opened the chat with ${e.chatName}` : "Opened a chat";
  const label = actionText(e.name, actionLabel);
  return label === e.name ? e.name.replace(/[._]/g, " ").replace(/^\w/, (c) => c.toUpperCase()) : label;
}

export function timeAgo(ts) {
  if (!ts) return "Never";
  const mins = Math.round((Date.now() - ts) / 60_000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} h ago`;
  return new Date(ts).toLocaleDateString([], { month: "short", day: "numeric" });
}

const clock = (ts) => new Date(ts).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

/** Steps grouped into visits: a new visit after sign-in, a new browser session, or 30 minutes of nothing. */
export function groupSessions(events) {
  const out = [];
  let cur = null;
  for (const e of [...events].sort((a, b) => a.at - b.at)) {
    const gap = cur && e.at - cur.end > 30 * 60_000;
    const newBrowser = cur && e.sessionId && cur.sessionId && e.sessionId !== cur.sessionId;
    if (!cur || gap || newBrowser || e.kind === "signin") {
      cur = { start: e.at, end: e.at, sessionId: e.sessionId || null, steps: [] };
      out.push(cur);
    }
    cur.steps.push(e);
    cur.end = e.at;
    if (!cur.sessionId && e.sessionId) cur.sessionId = e.sessionId;
  }
  return out.reverse(); // newest visit first
}

/** A visit as a block: "Today 9:02 – 9:40 · 14 steps", then the steps (newest first). */
export function sessionBlocks(h, events, actionLabel, { showUser = false } = {}) {
  const sessions = groupSessions(events);
  if (!sessions.length) return [h("p", { class: "muted", text: "Nothing yet in the last 90 days." })];
  return sessions.map((s) => h("div", { class: "act-session" },
    h("div", { class: "act-session-head" },
      h("strong", { text: `${new Date(s.start).toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" })} · ${clock(s.start)}${s.end - s.start > 60_000 ? ` – ${clock(s.end)}` : ""}` }),
      h("span", { class: "muted", text: `${s.steps.length} step${s.steps.length === 1 ? "" : "s"}` })),
    h("ol", { class: "act-steps" }, ...[...s.steps].reverse().map((e) => h("li", { class: `act-step k-${e.kind}` },
      h("time", { text: clock(e.at) }),
      h("span", { text: stepText(e, actionLabel) }),
      showUser && e.user ? h("small", { class: "muted", text: e.user }) : null)))));
}

export function initActivity(deps) {
  ctx = deps;
  if (!deps.isSuperAdmin) return;
  refreshErrorBadge();
  setInterval(refreshErrorBadge, 120_000);
}

/** The red count on the Activity menu button: open errors seen in the last 24 hours. */
export async function refreshErrorBadge() {
  if (!ctx?.isSuperAdmin) return;
  const btn = document.querySelector('.rail-btn[data-view="activity"]');
  if (!btn) return;
  let badge = btn.querySelector(".rail-badge");
  if (!badge) { badge = ctx.h("span", { class: "rail-badge", hidden: true }); btn.append(badge); }
  try {
    const s = await ctx.api("/api/admin/activity/summary");
    badge.hidden = !s.newErrors;
    badge.textContent = s.newErrors > 99 ? "99+" : String(s.newErrors || 0);
    btn.title = s.newErrors ? `Activity: ${s.newErrors} new error${s.newErrors === 1 ? "" : "s"} in the last 24 hours` : "Activity & system";
    const pill = document.getElementById("act-tab-errors-count");
    if (pill) { pill.hidden = !s.openErrors; pill.textContent = String(s.openErrors || 0); }
  } catch {
    /* the badge is a hint only */
  }
}

async function loadStores() {
  if (stores) return stores;
  const { api } = ctx;
  const all = [];
  try {
    for (let page = 1; page <= 10; page += 1) {
      const r = await api(`/api/admin/stores?perPage=100&page=${page}`);
      all.push(...r.items.map((s) => ({ id: s.id, name: s.name || s.id })));
      if (all.length >= r.total) break;
    }
  } catch {
    /* filters still work without names */
  }
  stores = all.sort((a, b) => a.name.localeCompare(b.name));
  return stores;
}

const storeName = (id) => (id ? stores?.find((s) => s.id === id)?.name || id : "—");

function storeSelect(value, onchange) {
  const { h } = ctx;
  const sel = h("select", { "aria-label": "Store" }, h("option", { value: "", text: "All stores" }), ...(stores || []).map((s) => h("option", { value: s.id, text: s.name })));
  sel.value = value || "";
  sel.addEventListener("change", () => onchange(sel.value));
  return sel;
}

/** Builds the tab bar and the new panels once, and files the existing panels under their tabs. */
function build() {
  const { h } = ctx;
  const view = document.getElementById("view-activity");
  if (!view || wired) return;
  wired = true;
  const grid = view.querySelector(".activity-grid");
  // The audit log and the system box were side by side: now each is its own tab.
  const [auditPanel, systemPanel] = grid ? [...grid.children] : [];
  const enquiries = [...view.querySelectorAll(".enquiries-panel")].find((p) => p.id !== "outbound-panel");
  const outside = document.getElementById("outbound-panel");
  const panel = (id, ...children) => h("div", { class: "panel pad act-panel", id: `act-${id}` }, ...children);

  const journeys = panel("journeys",
    h("div", { class: "panel-head-row" }, h("h3", {}, "Online now ", h("span", { class: "count-pill", id: "act-online-count", hidden: true })), h("button", { type: "button", class: "btn btn-sm", text: "Refresh", onclick: () => loadJourneysTab() })),
    h("p", { class: "hint", text: "Everyone signed in to Connect right now, across all stores, and what they did last. Click a person to see their steps." }),
    h("div", { class: "act-online", id: "act-online" }),
    h("div", { class: "panel-head-row act-gap" }, h("h3", { id: "act-journey-title", text: "Recent steps" }), h("div", { class: "btn-row", id: "act-journey-filters" })),
    h("div", { id: "act-journey-list" }));
  const errors = panel("errors",
    h("div", { class: "panel-head-row" }, h("h3", { text: "Errors & bugs" }), h("div", { class: "btn-row", id: "act-error-filters" })),
    h("p", { class: "hint", text: "Problems in the API, the worker, the dashboard, the AI brain, sending messages and outside services. The same problem is one row with a count. Mark it resolved once fixed: it opens again by itself if it happens again." }),
    h("div", { class: "table-wrap" }, h("table", { class: "table act-errors-table" },
      h("thead", {}, h("tr", {}, ...["Problem", "Where", "Times", "People", "Stores", "Last seen", ""].map((t) => h("th", { text: t })))),
      h("tbody", { id: "act-errors-body" }))),
    h("div", { class: "records-bar audit-bar" }, h("span", { class: "muted", id: "act-errors-count" }), h("div", { class: "pager", id: "act-errors-pager" })));
  const logs = panel("logs",
    h("div", { class: "panel-head-row" }, h("h3", { text: "App logs" }), h("div", { class: "btn-row", id: "act-log-filters" })),
    h("p", { class: "hint", text: "Warnings and errors written by the API and the worker (background jobs), newest first. Kept 90 days." }),
    h("div", { class: "table-wrap" }, h("table", { class: "table act-logs-table" },
      h("thead", {}, h("tr", {}, ...["Time", "App", "Level", "Part", "Message", "Store"].map((t) => h("th", { text: t })))),
      h("tbody", { id: "act-logs-body" }))),
    h("div", { class: "records-bar audit-bar" }, h("span", { class: "muted", id: "act-logs-count" }), h("button", { type: "button", class: "btn btn-sm", id: "act-logs-more", text: "Older", hidden: true })));

  const panels = { journeys, errors, audit: auditPanel, logs, outside, enquiries, system: systemPanel };
  for (const [key, node] of Object.entries(panels)) if (node) node.dataset.actTab = key;
  const tabs = h("div", { class: "seg act-tabs", role: "tablist", "aria-label": "Activity" },
    ...TABS.map(([key, label]) => h("button", { type: "button", class: "seg-btn", role: "tab", "data-act": key, onclick: () => pick(key) },
      label, key === "errors" ? h("span", { class: "count-pill", id: "act-tab-errors-count", hidden: true }) : null)));
  view.prepend(tabs, journeys, errors, logs);
  // The audit log and system boxes leave the two-column grid so each tab is full width.
  if (grid) { grid.after(...[auditPanel, systemPanel].filter(Boolean)); grid.remove(); }
  addAuditFilters();
  // The audit log gets a Store column (entries from 1 Dec 2026 record their store).
  auditPanel?.querySelector("thead tr th:nth-child(2)")?.after(h("th", { text: "Store" }));
}

function pick(key) {
  filters.tab = key;
  try { localStorage.setItem(TAB_KEY, key); } catch {}
  for (const btn of document.querySelectorAll(".act-tabs [data-act]")) {
    btn.classList.toggle("active", btn.dataset.act === key);
    btn.setAttribute("aria-selected", String(btn.dataset.act === key));
  }
  for (const node of document.querySelectorAll("#view-activity [data-act-tab]")) node.hidden = node.dataset.actTab !== key;
  if (key === "journeys") loadJourneysTab();
  if (key === "errors") loadErrors();
  if (key === "logs") loadLogs();
  if (key === "audit") loadAudit();
}

/** Opening Activity: build once, then show the last tab used. */
export async function loadActivityTabs() {
  if (!ctx?.isSuperAdmin) return;
  build();
  await loadStores();
  let saved = filters.tab;
  if (!saved) { try { saved = localStorage.getItem(TAB_KEY) || ""; } catch {} }
  pick(TABS.some(([k]) => k === saved) ? saved : "journeys");
  refreshErrorBadge();
}

// ---------- Who's online + journeys ----------

async function loadJourneysTab() {
  const { h, api, toast } = ctx;
  try {
    const { people } = await api("/api/admin/activity/online");
    const count = document.getElementById("act-online-count");
    count.hidden = !people.length;
    count.textContent = String(people.length);
    document.getElementById("act-online").replaceChildren(...(people.length ? people.map((p) => h("button", { type: "button", class: `act-person${String(p.id) === String(filters.journeys.userId) ? " active" : ""}`, onclick: () => { filters.journeys.userId = String(p.id); filters.journeys.userName = p.displayName || p.username; loadJourneysTab(); } },
      h("span", { class: "dot-online", "aria-hidden": "true" }),
      h("span", { class: "act-person-text" },
        h("strong", { text: p.displayName || p.username }),
        h("small", { text: [p.lastStep ? stepText(p.lastStep, ctx.actionLabel) : "", p.status?.device].filter(Boolean).join(" · ") || "Online" }),
        h("small", { class: "muted", text: personStore(p) })))) : [h("p", { class: "muted", text: "Nobody is signed in right now." })]));
  } catch (error) {
    toast(error.message, "error");
  }
  paintJourneyFilters();
  loadJourneyList();
}

function personStore(p) {
  if (p.role === "admin" || p.crmAccount === "superadmin") return "AutoPulse";
  if (p.crmDealerId) return storeName(p.crmDealerId);
  return "";
}

function paintJourneyFilters() {
  const { h } = ctx;
  const f = filters.journeys;
  document.getElementById("act-journey-filters").replaceChildren(...[
    storeSelect(f.storeId, (v) => { f.storeId = v; loadJourneyList(); }),
    f.userId ? h("button", { type: "button", class: "btn btn-sm chip-x", text: `${f.userName || `Person ${f.userId}`} ✕`, "data-tip": "Show everyone", onclick: () => { f.userId = ""; f.userName = ""; loadJourneysTab(); } }) : null].filter(Boolean));
  document.getElementById("act-journey-title").textContent = f.userId ? `${f.userName || "This person"}: steps` : "Recent steps (everyone)";
}

async function loadJourneyList() {
  const { h, api, toast } = ctx;
  const f = filters.journeys;
  const q = new URLSearchParams({ limit: "300" });
  if (f.userId) q.set("userId", f.userId);
  if (f.storeId) q.set("storeId", f.storeId);
  try {
    const { events } = await api(`/api/admin/activity/journeys?${q}`);
    const list = document.getElementById("act-journey-list");
    if (f.userId) list.replaceChildren(...sessionBlocks(h, events, ctx.actionLabel));
    else list.replaceChildren(events.length ? h("ol", { class: "act-steps act-steps-all" }, ...events.slice(0, 200).map((e) => h("li", { class: `act-step k-${e.kind}` },
      h("time", { text: `${new Date(e.at).toLocaleDateString([], { month: "short", day: "numeric" })} ${clock(e.at)}` }),
      h("button", { type: "button", class: "link-btn", text: e.user || `Person ${e.userId}`, onclick: () => { f.userId = String(e.userId); f.userName = e.user || ""; loadJourneysTab(); } }),
      h("span", { text: stepText(e, ctx.actionLabel) }),
      h("small", { class: "muted", text: e.storeId ? storeName(e.storeId) : "" })))) : h("p", { class: "muted", text: "No steps recorded yet." }));
  } catch (error) {
    toast(error.message, "error");
  }
}

// ---------- Errors & bugs ----------

async function loadErrors() {
  const { h, api, toast } = ctx;
  const f = filters.errors;
  const statusSeg = h("div", { class: "seg" }, ...[["open", "Open"], ["resolved", "Resolved"], ["", "All"]].map(([v, t]) => h("button", { type: "button", class: `seg-btn${f.status === v ? " active" : ""}`, text: t, onclick: () => { f.status = v; f.page = 1; loadErrors(); } })));
  const appSel = h("select", { "aria-label": "App" }, h("option", { value: "", text: "All apps" }), ...Object.entries(APP_LABEL).map(([v, t]) => h("option", { value: v, text: t })));
  appSel.value = f.app;
  appSel.addEventListener("change", () => { f.app = appSel.value; f.page = 1; loadErrors(); });
  const kindSel = h("select", { "aria-label": "Kind" }, h("option", { value: "", text: "All kinds" }), ...Object.entries(KIND_LABEL).map(([v, t]) => h("option", { value: v, text: t })));
  kindSel.value = f.kind;
  kindSel.addEventListener("change", () => { f.kind = kindSel.value; f.page = 1; loadErrors(); });
  const test = h("button", { type: "button", class: "btn btn-sm", text: "Send a test error", "data-tip": "Checks that errors are recorded: a test server error appears here within a few seconds", onclick: sendTestError });
  document.getElementById("act-error-filters").replaceChildren(statusSeg, appSel, kindSel, test);
  const q = new URLSearchParams({ page: String(f.page), perPage: "50" });
  for (const k of ["status", "app", "kind"]) if (f[k]) q.set(k, f[k]);
  try {
    const { items, total, page, perPage } = await api(`/api/admin/activity/errors?${q}`);
    document.getElementById("act-errors-body").replaceChildren(...(items.length ? items.map((e) => h("tr", { class: `act-error ${e.status}`, onclick: (ev) => { if (!ev.target.closest("button")) openError(e.fingerprint); } },
      h("td", {}, h("strong", { class: "act-error-title", text: e.title }), e.route ? h("small", { class: "muted", text: e.route }) : null),
      h("td", {}, h("span", { class: "tag", text: APP_LABEL[e.app] || e.app }), h("small", { class: "muted", text: KIND_LABEL[e.kind] || e.kind })),
      h("td", { class: "num", text: String(e.count || 0) }),
      h("td", { class: "num", text: String((e.users || []).length) }),
      h("td", { text: (e.stores || []).length ? (e.stores.length === 1 ? storeName(e.stores[0]) : `${e.stores.length} stores`) : "—" }),
      h("td", { "data-tip": `First seen ${ctx.dateTime(e.firstAt)}`, text: timeAgo(e.lastAt) }),
      h("td", {}, e.status === "resolved"
        ? h("button", { type: "button", class: "btn btn-sm", text: "Reopen", onclick: () => resolve(e.fingerprint, true) })
        : h("button", { type: "button", class: "btn btn-sm", text: "Mark resolved", onclick: () => resolve(e.fingerprint, false) }))))
      : [h("tr", {}, h("td", { colspan: "7", class: "muted", text: f.status === "open" ? "No open errors. 🎉" : "Nothing here." }))]));
    const start = total ? (page - 1) * perPage + 1 : 0;
    document.getElementById("act-errors-count").textContent = total ? `Showing ${start} to ${Math.min(total, page * perPage)} of ${total}` : "";
    const pages = Math.max(1, Math.ceil(total / perPage));
    document.getElementById("act-errors-pager").replaceChildren(
      h("button", { type: "button", class: "btn btn-sm", disabled: page <= 1, text: "←", onclick: () => { f.page -= 1; loadErrors(); } }),
      h("span", { class: "muted", text: ` ${page} / ${pages} ` }),
      h("button", { type: "button", class: "btn btn-sm", disabled: page >= pages, text: "→", onclick: () => { f.page += 1; loadErrors(); } }));
  } catch (error) {
    toast(error.message, "error");
  }
}

async function resolve(fp, reopen) {
  try {
    await ctx.api(`/api/admin/activity/errors/${fp}/resolve`, { method: "POST", body: { open: reopen } });
    ctx.toast(reopen ? "Reopened" : "Marked resolved. It opens again by itself if it happens again.", "success");
    loadErrors();
    refreshErrorBadge();
  } catch (error) {
    ctx.toast(error.message, "error");
  }
}

async function sendTestError() {
  try {
    await ctx.api("/api/admin/activity/test-error", { method: "POST", body: {} });
  } catch {
    // Expected: the request fails on purpose.
  }
  ctx.toast("Test error sent. It appears here in a few seconds.", "info");
  setTimeout(() => { loadErrors(); refreshErrorBadge(); }, 4000);
}

async function openError(fp) {
  const { h, api, toast } = ctx;
  let e;
  try {
    e = await api(`/api/admin/activity/errors/${fp}`);
  } catch (error) {
    toast(error.message, "error");
    return;
  }
  let dlg = document.getElementById("act-error-dialog");
  if (!dlg) { dlg = h("dialog", { id: "act-error-dialog", class: "dialog act-error-dialog" }); document.body.append(dlg); }
  const s = e.lastSample || {};
  const kv = (k, v) => (v ? [h("dt", { text: k }), h("dd", { text: String(v) })] : []);
  dlg.replaceChildren(h("div", { class: "stack" },
    h("h3", { text: e.title }),
    h("dl", { class: "kv" },
      ...kv("Where", `${APP_LABEL[e.app] || e.app} · ${KIND_LABEL[e.kind] || e.kind}`),
      ...kv("Route / screen", s.route || e.route),
      ...kv("Times", e.count),
      ...kv("First seen", ctx.dateTime(e.firstAt)),
      ...kv("Last seen", ctx.dateTime(e.lastAt)),
      ...kv("Status", e.status === "resolved" ? `Resolved${e.resolvedByName ? ` by ${e.resolvedByName}` : ""}${e.resolvedAt ? ` · ${ctx.dateTime(e.resolvedAt)}` : ""}` : "Open"),
      ...kv("Last person", s.user),
      ...kv("Last store", s.storeId ? storeName(s.storeId) : ""),
      ...kv("People", (e.userNames || []).map((u) => u.name || `#${u.id}`).join(", ")),
      ...kv("Stores", (e.stores || []).map(storeName).join(", ")),
      ...Object.entries(s.extra || {}).flatMap(([k, v]) => kv(k, v))),
    s.message ? h("pre", { class: "act-pre", text: s.message }) : null,
    s.stack ? h("details", {}, h("summary", { text: "Technical details (stack)" }), h("pre", { class: "act-pre", text: s.stack })) : null,
    h("div", { class: "dialog-actions" },
      h("button", { type: "button", class: "btn", text: e.status === "resolved" ? "Reopen" : "Mark resolved", onclick: async () => { dlg.close(); await resolve(e.fingerprint, e.status === "resolved"); } }),
      h("button", { type: "button", class: "btn btn-primary", text: "Close", onclick: () => dlg.close() }))));
  dlg.showModal();
}

// ---------- App logs ----------

let logsBefore = 0;
async function loadLogs({ older = false } = {}) {
  const { h, api, toast } = ctx;
  const f = filters.logs;
  if (!older) {
    logsBefore = 0;
    const appSel = h("select", { "aria-label": "App" }, h("option", { value: "", text: "All apps" }), ...["api", "worker"].map((v) => h("option", { value: v, text: APP_LABEL[v] })));
    appSel.value = f.app;
    appSel.addEventListener("change", () => { f.app = appSel.value; loadLogs(); });
    const levelSel = h("select", { "aria-label": "Level" }, h("option", { value: "", text: "Warnings and errors" }), h("option", { value: "error", text: "Errors only" }), h("option", { value: "warn", text: "Warnings only" }));
    levelSel.value = f.level;
    levelSel.addEventListener("change", () => { f.level = levelSel.value; loadLogs(); });
    const search = h("input", { type: "search", placeholder: "Search messages", value: f.q, "aria-label": "Search" });
    let t = null;
    search.addEventListener("input", () => { clearTimeout(t); t = setTimeout(() => { f.q = search.value.trim(); loadLogs(); }, 400); });
    document.getElementById("act-log-filters").replaceChildren(appSel, levelSel, search);
  }
  const q = new URLSearchParams({ limit: "200" });
  for (const k of ["app", "level", "q"]) if (f[k]) q.set(k, f[k]);
  if (older && logsBefore) q.set("before", String(logsBefore));
  try {
    const { lines } = await api(`/api/admin/activity/logs?${q}`);
    const rows = lines.map((l) => h("tr", { class: `log-${l.level}` },
      h("td", { class: "nowrap", text: ctx.dateTime(l.at) }),
      h("td", { text: APP_LABEL[l.app] || l.app }),
      h("td", {}, h("span", { class: `tag ${l.level === "error" ? "promo" : "human"}`, text: l.level === "error" ? "Error" : "Warning" })),
      h("td", { class: "muted", text: l.context || "—" }),
      h("td", {}, l.message.includes("\n") ? h("details", {}, h("summary", { text: l.message.split("\n")[0] }), h("pre", { class: "act-pre", text: l.message })) : h("span", { class: "act-log-msg", text: l.message })),
      h("td", { class: "muted", text: l.storeId ? storeName(l.storeId) : "—" })));
    const body = document.getElementById("act-logs-body");
    if (older) body.append(...rows);
    else body.replaceChildren(...(rows.length ? rows : [h("tr", {}, h("td", { colspan: "6", class: "muted", text: "No warnings or errors." }))]));
    if (lines.length) logsBefore = lines[lines.length - 1].at;
    const more = document.getElementById("act-logs-more");
    more.hidden = lines.length < 200;
    more.onclick = () => loadLogs({ older: true });
    document.getElementById("act-logs-count").textContent = `${body.querySelectorAll("tr[class^=log-]").length} lines shown`;
  } catch (error) {
    toast(error.message, "error");
  }
}

// ---------- Audit log (filters) ----------

const ACTION_GROUPS = [["", "All actions"], ["login", "Sign-ins"], ["logout", "Sign-outs"], ["message", "Messages"], ["bot", "AI on/off"], ["team", "Team changes"], ["user", "Inbox users"], ["account", "Accounts"], ["store", "Stores"], ["billing", "Billing"], ["error", "Errors resolved"]];

function addAuditFilters() {
  const { h } = ctx;
  const panel = document.querySelector('#view-activity [data-act-tab="audit"]');
  if (!panel || document.getElementById("audit-filters")) return;
  panel.querySelector("h3")?.after(h("div", { class: "btn-row act-filters", id: "audit-filters" }));
}

function paintAuditFilters() {
  const { h } = ctx;
  const f = filters.audit;
  const box = document.getElementById("audit-filters");
  if (!box) return;
  const actionSel = h("select", { "aria-label": "Action" }, ...ACTION_GROUPS.map(([v, t]) => h("option", { value: v, text: t })));
  actionSel.value = f.action;
  actionSel.addEventListener("change", () => { f.action = actionSel.value; auditChanged(); });
  const date = (key, label) => {
    const input = h("input", { type: "date", value: f[key], "aria-label": label });
    input.addEventListener("change", () => { f[key] = input.value; auditChanged(); });
    return h("label", { class: "inline-field" }, h("span", { class: "muted", text: label }), input);
  };
  box.replaceChildren(...[
    storeSelect(f.storeId, (v) => { f.storeId = v; auditChanged(); }),
    actionSel, date("from", "From"), date("to", "To"),
    f.userId ? h("button", { type: "button", class: "btn btn-sm chip-x", text: `${f.userName || `Person ${f.userId}`} ✕`, onclick: () => { f.userId = ""; f.userName = ""; auditChanged(); } }) : null].filter(Boolean));
}

let auditHook = null;
function auditChanged() {
  paintAuditFilters();
  auditHook?.();
}

function loadAudit() {
  paintAuditFilters();
  auditHook?.();
}

/** app.js's audit table asks for its address (with the filters) and tells us how to reload it. */
export function auditQuery(page, perPage, reload) {
  auditHook = reload;
  const f = filters.audit;
  const q = new URLSearchParams({ page: String(page), perPage: String(perPage) });
  if (f.storeId) q.set("storeId", f.storeId);
  if (f.userId) q.set("userId", f.userId);
  if (f.action) q.set("action", f.action);
  // Dates in the person's own day (from midnight to the end of the "to" day).
  if (f.from) q.set("from", String(new Date(`${f.from}T00:00:00`).getTime()));
  if (f.to) q.set("to", String(new Date(`${f.to}T00:00:00`).getTime() + 86_400_000));
  return ctx?.isSuperAdmin ? `/api/admin/activity/audit?${q}` : `/api/audit?page=${page}&perPage=${perPage}`;
}

/** Clicking a name in the audit log filters it to that person. */
export function filterAuditByUser(userId, name) {
  filters.audit.userId = String(userId || "");
  filters.audit.userName = name || "";
  auditChanged();
}

export { storeName as activityStoreName };
