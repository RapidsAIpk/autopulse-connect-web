import { ownCarButtons, setTabCounts, vehiclesSource } from "./stock.js";
// PORTED by scripts/port-legacy.mjs from autopulse-connect-hub/public/assets/leads.js — edit the port script, not this file.
// Leads and Appointments views (same tabs and columns as the AutoPulse chatbot admin), plus
// "Save lead" / "Book visit" from a chat and the dealership's ADF e-mail setting.
let ui = null; // helpers passed in from app.js

const SOURCE_LABELS = {
  facebook_messenger: "Facebook", messenger: "Facebook", website: "Website", direct: "Direct",
  whatsapp: "WhatsApp", twilio: "WhatsApp", sms: "SMS", instagram: "Instagram", manual: "Added by staff", import: "Imported",
};
const sourceLabel = (value) => SOURCE_LABELS[value] || (value ? value[0].toUpperCase() + value.slice(1) : "Direct");

const day = (ms) => (ms ? new Date(ms).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" }) : "");
const dateTime = (ms) => (ms ? new Date(ms).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "");
const money = (n) => (Number.isFinite(n) && n > 0 ? `$${Math.round(n).toLocaleString()}` : "");
const miles = (n) => (Number.isFinite(n) ? `${Math.round(n).toLocaleString()} mi` : "");
function time12(value) {
  const [hh, mm] = String(value || "").split(":").map(Number);
  if (!Number.isFinite(hh) || !Number.isFinite(mm)) return value || "";
  return `${((hh + 11) % 12) + 1}:${String(mm).padStart(2, "0")} ${hh >= 12 ? "PM" : "AM"}`;
}

function makeTable(kind) {
  return { kind, page: 1, perPage: 10, sort: "date", dir: "desc", filters: {}, admin: false, loading: 0, mode: "people", vin: "" };
}
const tables = { leads: makeTable("leads"), appts: makeTable("appts"), convs: makeTable("convs"), veh: { ...makeTable("veh"), perPage: 25 } };

// ---------- AutoPulse CRM / Connect / Both tabs (Leads and Appointments of a CRM dealer) ----------

const ORIGINS = [["crm", "AutoPulse CRM"], ["connect", "Connect"], ["both", "Both"]];
const originKey = (t) => `autopulse.${t.kind}Tab`;
for (const t of [tables.leads, tables.appts]) {
  let saved = "";
  try { saved = localStorage.getItem(originKey(t)) || ""; } catch {}
  t.origin = ORIGINS.some(([k]) => k === saved) ? saved : "connect";
}
const onTab = (t) => (t.origin && t.origin !== "connect" ? t.origin : "");
const FROM_LABEL = { connect: "Connect", crm: "AutoPulse CRM", both: "Connect + CRM" };
const fromPill = (origin) => ui.h("span", { class: `src-pill ${origin === "connect" ? "connect" : origin === "both" ? "both" : "crm"}`, text: FROM_LABEL[origin] || "Connect" });

/** The tabs above the list (only for a CRM dealer with that part connected), with counts. */
function paintOriginTabs(t, data, boxId) {
  const { h, $ } = ui;
  const box = $(boxId);
  if (!box) return;
  if (data && !data.tabs) { box.hidden = true; t.origin = "connect"; connectOnlyFilters(t); return; }
  const counts = data?.originCounts || t.counts || {};
  t.counts = counts;
  box.replaceChildren(...ORIGINS.map(([key, label]) => {
    const n = typeof counts[key] === "number" ? ` (${counts[key].toLocaleString()})` : "";
    const btn = h("div", { class: `stock-tab${t.origin === key ? " active" : ""}`, role: "tab", tabindex: "0", "aria-selected": String(t.origin === key) }, h("strong", { text: `${label}${n}` }));
    const choose = () => {
      if (t.origin === key) return;
      t.origin = key;
      t.page = 1;
      t.sort = "date";
      t.dir = "desc";
      try { localStorage.setItem(originKey(t), key); } catch {}
      paintOriginTabs(t, null, boxId);
      reload(t);
    };
    btn.addEventListener("click", choose);
    btn.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); choose(); } });
    return btn;
  }));
  box.hidden = false;
  connectOnlyFilters(t);
}

/** By customer / By car, Not opened / Car no longer listed and the channel filter are Connect's: hidden on the other tabs. */
function connectOnlyFilters(t) {
  const { $ } = ui;
  const other = Boolean(onTab(t));
  const form = $(t.kind === "leads" ? "leads-filters" : "appts-filters");
  for (const name of ["status", "source"]) {
    const el = form?.querySelector(`[name=${name}]`);
    if (el) { el.hidden = other; if (other) { el.value = ""; delete t.filters[name]; } }
  }
  if (t.kind === "leads") {
    const seg = document.querySelector("#view-leads .records-top .seg");
    if (seg) seg.hidden = other;
    if (other && t.mode === "cars") t.mode = "people";
  } else {
    const tracking = $("appts-tracking-csv");
    if (tracking) tracking.hidden = other;
    const note = $("appts-stats-note");
    if (note) note.hidden = !other;
  }
}

/** The CRM can't be reached: say so in the table (the Connect tab still works). */
function crmDown(t, error) {
  const { $ } = ui;
  if (error?.status !== 424) return false;
  const body = $(t.kind === "leads" ? "leads-body" : "appts-body");
  body.replaceChildren(emptyRow(10, error.message || "AutoPulse CRM can't be reached right now. Try again in a minute."));
  $(t.kind === "leads" ? "leads-count" : "appts-count").textContent = "";
  $(t.kind === "leads" ? "leads-pager" : "appts-pager").replaceChildren();
  return true;
}

/** A lead / appointment from AutoPulse CRM: view only. */
async function viewCrmRecord(kind, id) {
  const fail = recordLoading(kind === "leads" ? "Lead details" : "Booking details");
  try {
    const r = await ui.api(`/api/${kind}/crm/${encodeURIComponent(id)}?${query(kind === "leads" ? tables.leads : tables.appts, { page: "", perPage: "", sort: "", dir: "" })}`);
    const x = r.lead || r.appointment;
    showRecord(kind === "leads" ? "Lead details" : "Booking details", [
      recordHead({ name: x.name, kind: kind === "leads" ? "Lead" : "Appointment", sub: ["AutoPulse CRM", dateTime(x.createdAt)].filter(Boolean).join(" · "), chips: [x.status ? [x.status, ""] : null] }),
      ui.h("p", { class: "hint", text: "From AutoPulse CRM: view only. Edit it in the CRM." }),
      quickActions({ phone: x.phone, email: x.email }),
      recordSection("Customer", [["Name", x.name], ["E-mail", x.email, { type: "email" }], ["Phone", x.phone, { type: "tel" }]]),
      kind === "leads"
        ? recordSection("Lead", [["VIN", x.vin, { type: "mono" }], ["Car", x.car], ["Source", x.source], ["Lead type", x.leadType], ["Status", x.status],
          ["Appointment", [x.bookingDate, time12(x.bookingTime)].filter(Boolean).join(" ")], ["Created", dateTime(x.createdAt)]])
        : recordSection("Appointment", [["Date", x.bookingDate], ["Time", time12(x.bookingTime)], ["Type", x.type], ["Salesperson", x.salesperson],
          ["BDC agent", x.bdcAgent], ["Status", x.status], ["Car", x.car], ["Created", dateTime(x.createdAt)]]),
    ]);
  } catch (error) {
    fail();
    ui.toast(error.message, "error");
  }
}

function query(t, extra = {}) {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...t.filters, vin: t.vin, origin: onTab(t), page: t.page, perPage: t.perPage, sort: t.sort, dir: t.dir, ...extra })) {
    if (v !== "" && v !== undefined && v !== null) params.set(k, v);
  }
  return params.toString();
}

function exportQuery(t) {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...t.filters, vin: t.vin, origin: onTab(t) })) if (v) params.set(k, v);
  return params.toString();
}

// ---------- shared table pieces ----------

function header(t, columns) {
  const { h } = ui;
  return columns.map(([key, label]) => {
    if (!key) return h("th", { text: label });
    const active = t.sort === key;
    return h("th", {
      class: `sortable${active ? ` sorted-${t.dir}` : ""}`,
      tabindex: "0",
      "aria-sort": active ? (t.dir === "asc" ? "ascending" : "descending") : "none",
      onclick: () => resort(t, key),
      onkeydown: (e) => { if (e.key === "Enter") resort(t, key); },
    }, label);
  });
}

function resort(t, key) {
  if (t.sort === key) t.dir = t.dir === "asc" ? "desc" : "asc";
  else { t.sort = key; t.dir = key === "date" ? "desc" : "asc"; }
  t.page = 1;
  reload(t);
}

function pager(t, total, el) {
  const { h } = ui;
  const pages = Math.max(1, Math.ceil(total / t.perPage));
  const go = (p) => { t.page = p; reload(t); };
  const nums = [];
  for (let p = Math.max(1, t.page - 2); p <= Math.min(pages, t.page + 2); p += 1) nums.push(p);
  el.replaceChildren(
    h("button", { type: "button", class: "btn btn-sm", disabled: t.page <= 1, onclick: () => go(t.page - 1), "aria-label": "Previous page" }, "←"),
    ...nums.map((p) => h("button", { type: "button", class: `btn btn-sm${p === t.page ? " btn-primary" : ""}`, onclick: () => go(p) }, String(p))),
    h("button", { type: "button", class: "btn btn-sm", disabled: t.page >= pages, onclick: () => go(t.page + 1), "aria-label": "Next page" }, "→"),
  );
}

function countText(t, total, shown) {
  if (!total) return "Showing 0 records";
  const start = (t.page - 1) * t.perPage + 1;
  return `Showing ${start} to ${start + shown - 1} of ${total} records`;
}

function emptyRow(colspan, text) {
  return ui.h("tr", {}, ui.h("td", { colspan: String(colspan), class: "muted records-empty", text }));
}

function actionButtons(...buttons) {
  return ui.h("td", { class: "records-actions" }, ...buttons.filter(Boolean));
}

/** "Open chat" when there is a chat; otherwise the same button, greyed out, saying why (never just missing). */
function chatButton(chatKey, what) {
  if (chatKey) return iconButton("Open chat", CHAT, () => openChat(chatKey));
  const b = iconButton(`No chat: this ${what} was not made in a chat`, CHAT, null, "is-disabled");
  b.disabled = true;
  return b;
}

function iconButton(label, path, onclick, extra = "") {
  const { h } = ui;
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  const p = document.createElementNS("http://www.w3.org/2000/svg", "path");
  p.setAttribute("d", path);
  svg.append(p);
  return h("button", { type: "button", class: `icon-btn${extra ? ` ${extra}` : ""}`, title: label, "aria-label": label, onclick }, svg);
}
const EYE = "M2.5 12s3.5-6.5 9.5-6.5S21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM12 9a3 3 0 1 1 0 6 3 3 0 0 1 0-6z";
const CHAT = "M4 5h16v10h-9l-5 4v-4H4z";
const BIN = "M5 7h14M10 7V4.5h4V7M7 7l1 13h8l1-13";
const ERASE_PERSON = "M9.5 8.5a3 3 0 1 0 0-.01M3.5 19.5c.6-3.3 3-5.2 6-5.2 1.6 0 3 .5 4.1 1.4M16 10l5 5M21 10l-5 5";

async function openChat(phone) {
  if (!phone) return;
  ui.showView("inbox");
  await ui.openContact(phone);
}

async function confirmDelete(what, url, t) {
  const ok = await ui.confirmDialog({ title: `Delete this ${what}?`, text: "This cannot be undone.", okLabel: "Delete" });
  if (!ok) return;
  try {
    await ui.api(url, { method: "DELETE" });
    ui.toast(`${what[0].toUpperCase()}${what.slice(1)} deleted`, "success");
    reload(t);
  } catch (error) {
    ui.toast(error.message, "error");
  }
}

function detailList(rows) {
  const { h } = ui;
  return h("dl", { class: "kv" }, ...rows.filter(([, v]) => v !== "" && v !== null && v !== undefined)
    .flatMap(([k, v]) => [h("dt", { text: k }), h("dd", {}, v instanceof Node ? v : String(v))]));
}

// ---------- record popups: one clean layout for leads, bookings, tracking and chat history ----------
// [avatar] Name / kind · when      [status chips]
// [Open chat] [Call] [E-mail] [Customer page] …
// Sections of labelled fields (phone and e-mail click to call / write, with a copy button).

const initials = (name) => String(name || "").trim().split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "?";
const telHref = (phone) => { const d = String(phone || "").replace(/[^\d+]/g, ""); return d ? `tel:${d}` : ""; };
/** 16789786549 → +1 (678) 978-6549; other countries keep their digits with a +. */
function prettyPhone(phone) {
  const d = String(phone || "").replace(/\D/g, "");
  if (!d) return phone || "";
  const us = d.length === 11 && d[0] === "1" ? d.slice(1) : d.length === 10 ? d : "";
  return us ? `+1 (${us.slice(0, 3)}) ${us.slice(3, 6)}-${us.slice(6)}` : `+${d}`;
}
/** "2026-11-30" → "Mon, Nov 30, 2026" (other text is shown as it is). */
function prettyDay(value) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ""));
  if (!m) return value || "";
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", year: "numeric" });
}
const isChatKey = (key) => Boolean(key) && !/^(group|tg|wg|bc):/.test(String(key));
const phoneTail = (value) => String(value || "").replace(/\D/g, "").slice(-10);

function copyButton(text) {
  const { h } = ui;
  return h("button", { type: "button", class: "rc-copy", title: "Copy", "aria-label": `Copy ${text}`, onclick: (e) => {
    e.preventDefault();
    navigator.clipboard?.writeText(String(text)).then(() => ui.toast("Copied", "success")).catch(() => {});
  } }, "⧉");
}

/** The popup's top: initials, name, what it is, and status chips. chips: [text, tone] with tone ok | warn | danger | info. */
function recordHead({ name, kind, sub, chips = [] }) {
  const { h } = ui;
  return h("div", { class: "rc-head" },
    h("span", { class: "rc-avatar", "aria-hidden": "true", text: initials(name) }),
    h("div", { class: "rc-id" },
      h("div", { class: "rc-name", text: name || "Customer" }),
      h("div", { class: "rc-sub" }, kind ? h("span", { class: "rc-kind", text: kind }) : null, sub ? h("span", { text: sub }) : null)),
    chips.length ? h("div", { class: "rc-chips" }, ...chips.filter(Boolean).map(([text, tone]) => h("span", { class: `rc-chip ${tone || ""}`, text }))) : null);
}

/** One-click actions for the person: open the chat, call, e-mail, their customer page, plus any extras. */
function quickActions({ chatKey, phone, email, extra = [] }) {
  const { h, $ } = ui;
  const items = [
    isChatKey(chatKey) ? h("button", { type: "button", class: "btn btn-primary rc-act", onclick: () => { $("record-dialog").close(); openChat(chatKey); } }, "💬 Open chat") : null,
    telHref(phone) ? h("a", { class: "btn rc-act", href: telHref(phone) }, "📞 Call") : null,
    email ? h("a", { class: "btn rc-act", href: `mailto:${email}` }, "✉️ E-mail") : null,
    isChatKey(chatKey) ? h("a", { class: "btn rc-act", href: `/customer/${encodeURIComponent(chatKey)}`, target: "_blank", rel: "noopener" }, "👤 Customer page") : null,
    ...extra,
  ].filter(Boolean);
  return items.length ? h("div", { class: "rc-actions" }, ...items) : null;
}

/** A titled card of fields. rows: [label, value, { type: tel | email | url | mono, wide }]; empty values are left out. */
function recordSection(title, rows, ...more) {
  const { h } = ui;
  const fields = (rows || []).filter(([, v]) => v !== "" && v !== null && v !== undefined).map(([label, value, opt = {}]) => {
    let val;
    if (value instanceof Node) val = value;
    else if (opt.type === "tel" && telHref(value)) val = h("span", { class: "rc-val-row" }, h("a", { href: telHref(value), text: prettyPhone(value) }), copyButton(value));
    else if (opt.type === "email") val = h("span", { class: "rc-val-row" }, h("a", { href: `mailto:${value}`, text: String(value) }), copyButton(value));
    else if (opt.type === "url") val = h("a", { href: /^https?:/i.test(value) ? value : `https://${value}`, target: "_blank", rel: "noopener noreferrer", text: String(value).replace(/^https?:\/\//, "") });
    else val = h("span", { class: opt.type === "mono" ? "mono" : "", text: String(value) });
    return h("div", { class: `rc-field${opt.wide ? " wide" : ""}` }, h("span", { class: "rc-label", text: label }), h("span", { class: "rc-value" }, val));
  });
  if (!fields.length && !more.filter(Boolean).length) return null;
  return h("section", { class: "rc-sec" }, h("h4", { class: "rc-sec-title", text: title }), fields.length ? h("div", { class: "rc-grid" }, ...fields) : null, ...more);
}

/** A record's conversation id: click it to open that chat, or copy it. */
function conversationValue(id, chatKey) {
  if (!id) return "";
  const { h, $ } = ui;
  const label = isChatKey(chatKey)
    ? h("a", { href: "#", class: "mono", text: String(id), title: "Open this chat", onclick: (e) => { e.preventDefault(); $("record-dialog").close(); openChat(chatKey); } })
    : h("span", { class: "mono", text: String(id) });
  return h("span", { class: "rc-val-row" }, label, copyButton(id));
}

/**
 * The Customer section: the record's own phone / e-mail first, then every other one the same person used (one
 * customer = everyone who shares an e-mail or a phone), so the popup matches the customer page.
 */
function customerSection(record) {
  const c = record.customer || null;
  const phones = [];
  for (const p of [record.phone, ...(c?.phones || []).map((x) => x.value)]) {
    if (p && !phones.some((q) => phoneTail(q) === phoneTail(p))) phones.push(p);
  }
  const emails = [];
  for (const e of [record.email, ...(c?.emails || []).map((x) => x.value)]) {
    if (e && !emails.some((q) => q.toLowerCase() === String(e).toLowerCase())) emails.push(e);
  }
  const others = (c?.chats || []).filter((x) => x.key !== record.chatKey).length;
  return recordSection("Customer", [
    ["Name", record.name || c?.name],
    ...phones.map((p, i) => [i === 0 ? "Phone" : "Also used phone", p, { type: "tel" }]),
    ...emails.map((e, i) => [i === 0 ? "E-mail" : "Also used e-mail", e, { type: "email" }]),
    ["Zip", record.zip],
    c ? ["Customer", `#${c.id}${others ? ` · ${others} other chat${others === 1 ? "" : "s"}` : ""}`] : null,
  ].filter(Boolean));
}

function adfChip(sentAt, error) {
  return sentAt ? ["✓ Sent to CRM", "ok"] : error ? ["CRM e-mail failed", "danger"] : ["CRM e-mail waiting", "warn"];
}

/** Opens a pop-up straight away with "Loading…" (closes again on fail()). Not when it is already open. */
function dialogLoading(dialogId, bodyId, actionsId, titleId, title) {
  const { h, $ } = ui;
  const dlg = $(dialogId);
  if (!dlg || dlg.open) return () => {};
  if (!dlg.dataset.loadingWired) {
    dlg.dataset.loadingWired = "1";
    dlg.addEventListener("close", () => { if (dlg.classList.contains("is-loading")) dlg.dataset.loadingClosed = "1"; });
  }
  delete dlg.dataset.loadingClosed;
  if (titleId) $(titleId).textContent = title;
  $(bodyId).replaceChildren(h("div", { class: "dlg-loading", role: "status" }, h("span", { class: "dlg-spinner", "aria-hidden": "true" }), h("span", { text: "Loading…" })));
  $(actionsId).replaceChildren(h("button", { class: "btn", value: "close" }, "Close"));
  dlg.classList.add("is-loading");
  dlg.showModal();
  return () => { if (dlg.classList.contains("is-loading")) { dlg.classList.remove("is-loading"); if (dlg.open) dlg.close(); } };
}
const recordLoading = (title) => dialogLoading("record-dialog", "record-body", "record-actions", "record-title", title);
const carLoading = () => dialogLoading("car-dialog", "car-body", "car-actions", "", "");
/** True when the person closed the pop-up while it was loading: then it is not opened again. */
function loadingCancelled(dlg) {
  const closed = Boolean(dlg.dataset.loadingClosed);
  delete dlg.dataset.loadingClosed;
  dlg.classList.remove("is-loading");
  return closed;
}

function showRecord(title, nodes, { phone } = {}) {
  const { h, $ } = ui;
  if (loadingCancelled($("record-dialog"))) return;
  $("record-title").textContent = title;
  $("record-body").replaceChildren(...nodes.filter(Boolean));
  const rich = nodes.some((n) => n?.classList?.contains("rc-head"));
  $("record-dialog").classList.toggle("rc", rich);
  const actions = $("record-actions");
  actions.replaceChildren(...[
    phone && !rich ? h("button", { type: "button", class: "btn btn-primary", onclick: () => { $("record-dialog").close(); openChat(phone); } }, "Open chat") : null,
    h("button", { class: "btn", value: "close" }, "Close"),
  ].filter(Boolean));
  if (!$("record-dialog").open) $("record-dialog").showModal();
  $("record-body").scrollTop = 0;
}

// ---------- leads ----------

const LEAD_COLUMNS = (admin) => [
  ["car", "Car"], ["vin", "VIN"], ["name", "Name"], ["zip", "Zip"], ["email", "Email"], ["phone", "Phone"],
  ...(admin ? [["dealer", "Dealer Name"]] : []), ["date", "Date"], [null, "Action"],
];

async function loadLeads() {
  const t = tables.leads;
  const seq = ++t.loading;
  try {
    const data = await ui.api(`/api/leads${t.mode === "cars" ? "/by-car" : ""}?${query(t)}`);
    if (seq !== t.loading) return;
    t.admin = Boolean(data.admin);
    fillStorePick(data.stores);
    syncVinChip(t);
    if (t.mode !== "cars") paintOriginTabs(t, data, "leads-tabs");
    if (t.mode === "cars") paintCars(t, data);
    else if (onTab(t)) paintOtherLeads(t, data);
    else paintLeads(t, data);
  } catch (error) {
    if (seq === t.loading && crmDown(t, error)) return;
    ui.toast(error.message, "error");
  }
}

function showSeeAll(allowed) {
  for (const el of document.querySelectorAll(".see-all")) el.hidden = !allowed;
}

/** Store pickers (Leads, Appointments, Vehicles): "This store", "All stores" and each store the person may see. */
function fillStorePick(stores) {
  const { h } = ui;
  const list = Array.isArray(stores) ? stores : [];
  for (const select of document.querySelectorAll(".store-pick")) {
    const keep = select.value;
    select.replaceChildren(
      h("option", { value: "", text: "This store" }),
      h("option", { value: "all", text: "All stores" }),
      ...list.map((st) => h("option", { value: st.id, text: st.name })),
    );
    select.value = [...select.options].some((o) => o.value === keep) ? keep : "";
    select.hidden = list.length < 2;
  }
}

function syncVinChip(t) {
  const { h, $ } = ui;
  const chip = $("leads-vin-chip");
  chip.hidden = !t.vin;
  chip.replaceChildren(...(t.vin ? [
    h("span", { text: `Car ${t.vin}` }),
    h("button", { type: "button", class: "icon-btn", "aria-label": "Show all cars", title: "Show all cars", onclick: () => { t.vin = ""; t.page = 1; loadLeads(); } }, "×"),
  ] : []));
}

function setLeadsMode(mode) {
  const t = tables.leads;
  if (t.mode === mode) return;
  t.mode = mode;
  t.page = 1;
  t.sort = "date";
  t.dir = "desc";
  for (const btn of document.querySelectorAll("[data-leads-mode]")) {
    const on = btn.dataset.leadsMode === mode;
    btn.classList.toggle("active", on);
    btn.setAttribute("aria-selected", String(on));
  }
  loadLeads();
}

function unlistedBadge(at) {
  return at ? ui.h("span", { class: "tag tag-warn", title: `Not on the lot since ${day(at)}`, text: "No longer listed" }) : null;
}

const CAR_COLUMNS = (admin) => [
  ["car", "Car"], ["vin", "VIN"], ["count", "Leads"], [null, "Not opened"], ...(admin ? [[null, "Dealer Name"]] : []),
  ["date", "Latest lead"], [null, "Status"], [null, "Action"],
];

function paintCars(t, data) {
  const { h, $ } = ui;
  const columns = CAR_COLUMNS(t.admin);
  $("leads-head").replaceChildren(...header(t, columns));
  $("leads-body").replaceChildren(...(data.items.length ? data.items.map((row) => h("tr", {},
    h("td", {}, h("div", { class: "car-cell" },
      row.vehicle?.image ? h("img", { src: row.vehicle.image, alt: "", loading: "lazy", referrerpolicy: "no-referrer" }) : null,
      h("span", { text: row.car || "—" }))),
    h("td", { class: "mono", text: row.vin }),
    h("td", {}, h("strong", { text: String(row.count) })),
    h("td", { text: row.unviewed ? String(row.unviewed) : "—" }),
    t.admin ? h("td", { text: row.dealerName }) : null,
    h("td", { text: day(row.latestAt) }),
    h("td", {}, unlistedBadge(row.vehicleUnlistedAt) || h("span", { class: "muted", text: "On the lot" })),
    actionButtons(
      iconButton("View car", CAR, () => openCar(row.leadId)),
      iconButton("Show leads", "M9 7h11M9 12h11M9 17h11M4.5 7h.01M4.5 12h.01M4.5 17h.01", () => { t.vin = row.vin; t.page = 1; setLeadsMode("people"); loadLeads(); }, "show-leads"),
    ),
  )) : [emptyRow(columns.length, "No leads with a car yet.")]));
  $("leads-count").textContent = countText(t, data.total, data.items.length).replace("records", "cars");
  pager(t, data.total, $("leads-pager"));
  $("leads-csv").href = `/api/leads/export?${exportQuery(t)}`;
}

const CAR = "M4 16v-4l2-5h12l2 5v4M4 16h16M4 16v2h3v-2M17 16v2h3v-2M7.5 13h.01M16.5 13h.01";

async function openCar(leadId) {
  const fail = carLoading();
  try {
    showCar(await ui.api(`/api/leads/${leadId}/vehicle`));
  } catch (error) {
    fail();
    ui.toast(error.message, "error");
  }
}

/** Car pop-up shared by Leads and Vehicles. `extra` goes above the car, `actions` before Close. */
function showCar(data, { extra = [], actions = [] } = {}) {
  const { h, $ } = ui;
  if (loadingCancelled($("car-dialog"))) return;
    const v = data.vehicle || {};
    const snap = data.snapshot || {};
    const nodes = [];
    if (!data.listed) {
      const title = [snap.year, snap.make, snap.model, snap.trim].filter(Boolean).join(" ") || `VIN ${snap.vin}`;
      nodes.push(
        h("h3", { text: title }),
        h("p", { class: "callout warn", text: data.available
          ? "This car is no longer listed on the dealer's lot. It was probably sold. The details below are what the customer saw."
          : "Live stock could not be reached right now. The details below are what the customer saw." }),
        detailList([["VIN", snap.vin], ["Price", money(snap.price)], ["Mileage", miles(snap.miles)], ["Transmission", snap.transmission], ["Fuel", snap.fuelType]]),
      );
    } else {
      const photos = v.photos || [];
      const gallery = h("div", { class: "car-gallery" });
      const main = photos.length ? h("img", { class: "car-main", src: photos[0], alt: v.title, referrerpolicy: "no-referrer" }) : null;
      if (main) gallery.append(main);
      if (photos.length > 1) {
        gallery.append(h("div", { class: "car-thumbs" }, ...photos.map((src) => h("button", { type: "button", class: "car-thumb", onclick: () => { main.src = src; } },
          h("img", { src, alt: "", loading: "lazy", referrerpolicy: "no-referrer" })))));
      }
      const flags = [v.certified && "Certified", v.carfaxOneOwner && "Carfax 1-owner", v.carfaxCleanTitle && "Clean title", v.inventoryType && v.inventoryType.toUpperCase()].filter(Boolean);
      nodes.push(
        gallery,
        h("div", { class: "car-headline" },
          h("div", {}, h("h3", { text: v.title }), h("div", { class: "muted", text: [v.exteriorColor, v.bodyType, v.drivetrain].filter(Boolean).join(" · ") })),
          h("div", { class: "car-price" }, h("strong", { text: money(v.price) || "Price N/A" }), v.msrp && v.msrp !== v.price ? h("span", { class: "muted", text: `MSRP ${money(v.msrp)}` }) : null)),
        flags.length ? h("div", { class: "car-flags" }, ...flags.map((f) => h("span", { class: "tag", text: f }))) : null,
        h("h4", { text: "Specifications" }),
        detailList([
          ["VIN", v.vin], ["Mileage", miles(v.miles)], ["Engine", v.engine], ["Transmission", v.transmission], ["Drivetrain", v.drivetrain],
          ["Fuel", v.fuelType], ["MPG", v.cityMpg || v.highwayMpg ? `${v.cityMpg ?? "?"} city / ${v.highwayMpg ?? "?"} hwy` : ""],
          ["Doors", v.doors || ""], ["Cylinders", v.cylinders || ""], ["Exterior", v.exteriorColor], ["Interior", v.interiorColor], ["Days on lot", v.daysOnLot],
        ]),
      );
      if ((v.features || []).length) {
        const byCat = new Map();
        for (const f of v.features) {
          if (!byCat.has(f.category)) byCat.set(f.category, []);
          byCat.get(f.category).push(f.description);
        }
        nodes.push(h("h4", { text: "Features" }), h("div", { class: "car-features" },
          ...[...byCat].map(([cat, list]) => h("div", {}, h("strong", { text: cat }), h("ul", {}, ...list.map((d) => h("li", { text: d })))))));
      }
      if (data.dealer?.name) {
        nodes.push(h("h4", { text: "Dealer" }), detailList([["Name", data.dealer.name], ["Address", data.dealer.address], ["Phone", data.dealer.phone]]));
      }
      if ((data.similar || []).length) {
        nodes.push(h("h4", { text: "Similar cars on the lot" }), h("div", { class: "car-similar" },
          ...data.similar.map((c) => h(c.url ? "a" : "div", { class: "car-similar-item", ...(c.url ? { href: c.url, target: "_blank", rel: "noopener noreferrer" } : {}) },
            c.image ? h("img", { src: c.image, alt: "", loading: "lazy", referrerpolicy: "no-referrer" }) : null,
            h("strong", { text: c.title }),
            h("span", { class: "muted", text: [money(c.price) || "Call for price", miles(c.miles)].filter(Boolean).join(" · ") })))));
      }
    }
    $("car-body").replaceChildren(...[...extra, ...nodes].filter(Boolean));
    $("car-actions").replaceChildren(...[
      ...actions,
      v.url ? h("a", { class: "btn", href: v.url, target: "_blank", rel: "noopener noreferrer" }, "Open on dealer site") : null,
      h("button", { class: "btn btn-primary", value: "close" }, "Close"),
    ].filter(Boolean));
    if (!$("car-dialog").open) $("car-dialog").showModal();
}

function paintLeads(t, data) {
  const { h, $ } = ui;
  const columns = LEAD_COLUMNS(t.admin);
  $("leads-head").replaceChildren(...header(t, columns));
  const body = $("leads-body");
  body.replaceChildren(...(data.items.length ? data.items.map((lead) => h("tr", { class: lead.viewed ? "" : "unviewed" },
    h("td", {}, lead.viewed ? null : h("span", { class: "new-dot", title: "Not opened yet" }), lead.car || h("span", { class: "muted", text: "—" }), unlistedBadge(lead.vehicleUnlistedAt)),
    h("td", { class: "mono", text: lead.vehicle?.vin || "" }),
    h("td", { text: lead.name }),
    h("td", { text: lead.zip }),
    h("td", { text: lead.email }),
    h("td", { text: lead.phone }),
    t.admin ? h("td", { text: lead.dealerName }) : null,
    h("td", { text: day(lead.createdAt) }),
    actionButtons(
      iconButton("View lead", EYE, () => viewLead(lead.id)),
      chatButton(lead.chatKey, "lead"),
      t.admin ? iconButton("Delete lead", BIN, () => confirmDelete("lead", `/api/leads/${lead.id}`, t), "danger") : null,
      lead.chatKey && ui.isSuperAdmin?.() ? iconButton("Delete all of this customer's data", ERASE_PERSON, async () => { if (await ui.eraseCustomer(lead.chatKey)) reload(t); }, "danger erase") : null,
    ),
  )) : [emptyRow(columns.length, "No leads yet. Leads appear when a customer taps “I'm Interested” on a car, or when you save one from a chat.")]));
  $("leads-count").textContent = countText(t, data.total, data.items.length);
  pager(t, data.total, $("leads-pager"));
  $("leads-csv").href = `/api/leads/export?${exportQuery(t)}`;
}

/** The AutoPulse CRM and Both tabs of Leads. */
function paintOtherLeads(t, data) {
  const { h, $ } = ui;
  const both = t.origin === "both";
  const columns = both
    ? [[null, "From"], [null, "Name"], [null, "Email"], [null, "Phone"], [null, "Car"], [null, "VIN"], [null, "Status"], [null, "Date"], [null, "Action"]]
    : [[null, "Name"], [null, "Email"], [null, "Phone"], [null, "VIN"], [null, "Source"], [null, "Lead type"], [null, "Status"], [null, "Appointment"], [null, "Created"], [null, "Action"]];
  $("leads-head").replaceChildren(...header(t, columns));
  const view = (r) => (r.origin === "crm" ? iconButton("View lead", EYE, () => viewCrmRecord("leads", r.id)) : iconButton("View lead", EYE, () => viewLead(r.id)));
  $("leads-body").replaceChildren(...(data.items.length ? data.items.map((r) => (both
    ? h("tr", {},
      h("td", {}, fromPill(r.origin)),
      h("td", { text: r.name }), h("td", { text: r.email }), h("td", { text: r.phone }),
      h("td", { text: r.car || "" }), h("td", { class: "mono", text: r.vin || r.vehicle?.vin || "" }),
      h("td", { text: r.status || r.crmStatus || "" }), h("td", { text: day(r.createdAt) }),
      actionButtons(view(r), r.origin === "crm" ? null : chatButton(r.chatKey, "lead")))
    : h("tr", {},
      h("td", { text: r.name }), h("td", { text: r.email }), h("td", { text: r.phone }),
      h("td", { class: "mono", text: r.vin }), h("td", { text: r.source }), h("td", { text: r.leadType }),
      h("td", { text: r.status }), h("td", { text: [r.bookingDate, time12(r.bookingTime)].filter(Boolean).join(" ") }),
      h("td", { text: day(r.createdAt) }), actionButtons(view(r)))))
    : [emptyRow(columns.length, both ? "No leads in Connect or AutoPulse CRM." : "No leads in AutoPulse CRM for this dealer.")]));
  $("leads-count").textContent = countText(t, data.total, data.items.length) + (data.capped ? " (narrow the dates to see older ones)" : "");
  pager(t, data.total, $("leads-pager"));
  $("leads-csv").href = `/api/leads/export?${exportQuery(t)}`;
}

async function viewLead(id) {
  const { h } = ui;
  const fail = recordLoading("Lead details");
  try {
    const { lead } = await ui.api(`/api/leads/${id}`);
    const v = lead.vehicle || {};
    const carTitle = [v.year, v.make, v.model, v.trim].filter(Boolean).join(" ");
    const car = h("div", { class: "record-car" },
      v.image ? h("img", { src: v.image, alt: carTitle || "Vehicle", loading: "lazy", referrerpolicy: "no-referrer" }) : null,
      h("div", {},
        h("strong", { text: carTitle || (v.vin ? `VIN ${v.vin}` : "No car on this lead") }),
        h("div", { class: "muted", text: [v.year, v.fuelType, v.transmission].filter(Boolean).join(" | ") }),
        h("div", { class: "record-price", text: money(v.price) || (carTitle ? "Price N/A" : "") }),
        v.url ? h("a", { href: v.url, target: "_blank", rel: "noopener noreferrer", text: "View on the dealer's site ↗" }) : null));
    showRecord("Lead details", [
      recordHead({
        name: lead.name, kind: "Lead", sub: [sourceLabel(lead.source), dateTime(lead.createdAt)].filter(Boolean).join(" · "),
        chips: [adfChip(lead.adfSentAt, lead.adfError), lead.vehicleUnlistedAt ? ["Car no longer listed", "warn"] : null],
      }),
      quickActions({
        chatKey: lead.chatKey, phone: lead.phone, email: lead.email,
        extra: [v.vin ? h("button", { type: "button", class: "btn rc-act", onclick: () => { ui.$("record-dialog").close(); openCar(lead.id); } }, "🚗 Car page") : null],
      }),
      customerSection(lead),
      recordSection("Vehicle", [
        ["VIN", v.vin, { type: "mono" }], ["Mileage", miles(v.miles)], ["Drivetrain", v.drivetrain], ["Body", v.bodyType],
        ["On the lot", lead.vehicleUnlistedAt ? `No, not listed since ${day(lead.vehicleUnlistedAt)}` : (v.vin ? "Yes, as of the last daily check" : "")],
      ], car),
      recordSection("Lead", [
        ["Dealer", lead.dealerName], ["Website", lead.dealerSource, { type: "url" }], ["Source", sourceLabel(lead.source)],
        ["Created", dateTime(lead.createdAt)],
        ["Conversation ID", conversationValue(lead.conversationId, lead.chatKey), { wide: true }],
        ["CRM e-mail (ADF)", lead.adfSentAt ? `Sent ${dateTime(lead.adfSentAt)}` : (lead.adfError || "Waiting"), { wide: true }],
      ]),
    ], { phone: lead.chatKey });
    reload(tables.leads);
  } catch (error) {
    fail();
    ui.toast(error.message, "error");
  }
}

// ---------- appointments ----------

const APPT_COLUMNS = (admin) => [
  ["name", "Name"], ["email", "Email"], ["phone", "Phone"], ["bookingDate", "Booking Date"], ["bookingTime", "Booking Time"],
  ["source", "Source"], [null, "Tracking Data"], ...(admin ? [["dealer", "Dealer Name"]] : []), ["date", "Date"], [null, "Actions"],
];

async function loadAppointments() {
  const t = tables.appts;
  const seq = ++t.loading;
  try {
    const data = await ui.api(`/api/appointments?${query(t)}`);
    if (seq !== t.loading) return;
    t.admin = Boolean(data.admin);
    fillStorePick(data.stores);
    paintOriginTabs(t, data, "appts-tabs");
    if (onTab(t)) paintOtherAppointments(t, data);
    else paintAppointments(t, data);
  } catch (error) {
    if (seq === t.loading && crmDown(t, error)) return;
    ui.toast(error.message, "error");
  }
}

function paintAppointments(t, data) {
  const { h, $ } = ui;
  const a = data.analytics || {};
  $("a-total").textContent = a.totalBookings ?? 0;
  $("a-month").textContent = a.thisMonthBookings ?? 0;
  $("a-fb").textContent = a.facebookVisits ?? 0;
  $("a-rate").textContent = `${Number(a.conversionRate || 0).toFixed(1)}%`;
  const columns = APPT_COLUMNS(t.admin);
  $("appts-head").replaceChildren(...header(t, columns));
  $("appts-body").replaceChildren(...(data.items.length ? data.items.map((appt) => h("tr", {},
    h("td", { text: appt.name }),
    h("td", { text: appt.email }),
    h("td", { text: appt.phone }),
    h("td", { text: appt.bookingDate }),
    h("td", { text: time12(appt.bookingTime) }),
    h("td", {}, h("span", { class: `source-tag src-${appt.source || "direct"}`, text: sourceLabel(appt.source) })),
    h("td", {}, appt.tracking
      ? h("button", { type: "button", class: "btn btn-sm", onclick: () => viewTracking(appt) }, "View")
      : h("span", { class: "muted", text: "No data" })),
    t.admin ? h("td", { text: appt.dealerName }) : null,
    h("td", { text: day(appt.createdAt) }),
    actionButtons(
      iconButton("View appointment", EYE, () => viewAppointment(appt)),
      chatButton(appt.chatKey, "booking"),
      t.admin ? iconButton("Delete appointment", BIN, () => confirmDelete("appointment", `/api/appointments/${appt.id}`, t), "danger") : null,
    ),
  )) : [emptyRow(columns.length, "No appointments yet. Book a visit from any chat with “Book visit”.")]));
  $("appts-count").textContent = countText(t, data.total, data.items.length);
  pager(t, data.total, $("appts-pager"));
  $("appts-csv").href = `/api/appointments/export?${exportQuery(t)}`;
  $("appts-tracking-csv").href = `/api/appointments/export-tracking?${exportQuery(t)}`;
}

/** The AutoPulse CRM and Both tabs of Appointments (the totals above stay Connect's). */
function paintOtherAppointments(t, data) {
  const { h, $ } = ui;
  const a = data.analytics || {};
  $("a-total").textContent = a.totalBookings ?? 0;
  $("a-month").textContent = a.thisMonthBookings ?? 0;
  $("a-fb").textContent = a.facebookVisits ?? 0;
  $("a-rate").textContent = `${Number(a.conversionRate || 0).toFixed(1)}%`;
  const both = t.origin === "both";
  const columns = [...(both ? [[null, "From"]] : []), [null, "Name"], [null, "Email"], [null, "Phone"], [null, "Appt. date"], [null, "Appt. time"],
    [null, "Type"], [null, "Salesperson"], [null, "BDC agent"], [null, "Status"], [null, "Actions"]];
  $("appts-head").replaceChildren(...header(t, columns));
  $("appts-body").replaceChildren(...(data.items.length ? data.items.map((r) => h("tr", {},
    both ? h("td", {}, fromPill(r.origin)) : null,
    h("td", { text: r.name }), h("td", { text: r.email }), h("td", { text: r.phone }),
    h("td", { text: r.bookingDate }), h("td", { text: time12(r.bookingTime) }),
    h("td", { text: r.type || (r.origin === "crm" ? "" : sourceLabel(r.source)) }),
    h("td", { text: r.salesperson || "" }), h("td", { text: r.bdcAgent || "" }),
    h("td", { text: r.status || r.crmStatus || "" }),
    actionButtons(
      r.origin === "crm" ? iconButton("View appointment", EYE, () => viewCrmRecord("appointments", r.id)) : iconButton("View appointment", EYE, () => viewAppointment(r)),
      r.origin === "crm" ? null : chatButton(r.chatKey, "booking"),
    ),
  )) : [emptyRow(columns.length, both ? "No appointments in Connect or AutoPulse CRM." : "No appointments in AutoPulse CRM for this dealer.")]));
  $("appts-count").textContent = countText(t, data.total, data.items.length) + (data.capped ? " (narrow the dates to see older ones)" : "");
  pager(t, data.total, $("appts-pager"));
  $("appts-csv").href = `/api/appointments/export?${exportQuery(t)}`;
}

async function viewAppointment(row) {
  const { h } = ui;
  // The full record: the same person's other phones / e-mails and the conversation id (the list row has less).
  recordLoading("Booking details");
  const full = await ui.api(`/api/appointments/${row.id}`).then((r) => r.appointment).catch(() => null);
  const appt = { ...row, ...(full || {}) };
  const when = [prettyDay(appt.bookingDate), time12(appt.bookingTime)].filter(Boolean).join(" at ");
  showRecord("Booking details", [
    recordHead({
      name: appt.name, kind: "Visit booking", sub: when || "No time picked",
      chips: [adfChip(appt.adfSentAt, appt.adfError), appt.source ? [sourceLabel(appt.source), "info"] : null],
    }),
    quickActions({
      chatKey: appt.chatKey, phone: appt.phone, email: appt.email,
      extra: [appt.tracking ? h("button", { type: "button", class: "btn rc-act", onclick: () => viewTracking(appt) }, "📈 Tracking") : null],
    }),
    when ? h("div", { class: "rc-when" },
      h("span", { class: "rc-when-ic", "aria-hidden": "true", text: "📅" }),
      h("div", {}, h("strong", { text: prettyDay(appt.bookingDate) }), h("span", { class: "muted", text: time12(appt.bookingTime) || "" })),
      appt.vehicleTitle ? h("div", { class: "rc-when-car" }, h("span", { class: "muted", text: "Car" }), h("strong", { text: appt.vehicleTitle })) : null) : null,
    customerSection(appt),
    recordSection("Booking", [
      ["Dealer", appt.dealerName], ["Source", sourceLabel(appt.source)], ["Created", dateTime(appt.createdAt)],
      ["Vehicle", appt.vehicleTitle], ["Vehicle ID", appt.vehicleId, { type: "mono" }],
      ["Conversation ID", conversationValue(appt.conversationId, appt.chatKey), { wide: true }],
      ["CRM e-mail (ADF)", appt.adfSentAt ? `Sent ${dateTime(appt.adfSentAt)}` : (appt.adfError || "Waiting"), { wide: true }],
    ]),
  ], { phone: appt.chatKey });
}

function viewTracking(appt) {
  const { h } = ui;
  const t = appt.tracking || {};
  const toConvert = t.visitedAt && t.convertedAt ? Math.round((Date.parse(t.convertedAt) - Date.parse(t.visitedAt)) / 60000) : null;
  showRecord("Tracking analytics", [
    recordHead({ name: appt.name, kind: "Visit tracking", sub: t.utmSource || sourceLabel(appt.source), chips: [t.status ? [t.status, "info"] : null] }),
    quickActions({ chatKey: appt.chatKey, phone: appt.phone, email: appt.email }),
    recordSection("Visit", [["Visited", t.visitedAt], ["Source", t.utmSource || sourceLabel(appt.source)], ["Status", t.status], ["Session ID", t.sessionId, { type: "mono", wide: true }]]),
    recordSection("Journey", [["Converted", t.convertedAt], ["Time to convert", Number.isFinite(toConvert) ? `${toConvert} min` : ""]]),
    t.additionalData ? recordSection("More data", [], h("pre", { class: "record-json", text: JSON.stringify(t.additionalData, null, 2) })) : null,
  ], { phone: appt.chatKey });
}

// ---------- filters ----------

function wireFilters(t, formId, perPageId) {
  const { $ } = ui;
  const form = $(formId);
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    t.filters = Object.fromEntries([...new FormData(form)].map(([k, v]) => [k, String(v).trim()]));
    if (t.filters.from && t.filters.to && t.filters.from > t.filters.to) {
      ui.toast("“From” must be before “To”", "error");
      return;
    }
    t.page = 1;
    reload(t);
  });
  form.querySelector("[data-reset]").addEventListener("click", () => {
    form.reset();
    t.filters = {};
    t.vin = "";
    t.page = 1;
    reload(t);
  });
  $(perPageId).addEventListener("change", (e) => {
    t.perPage = Number(e.target.value) || 10;
    t.page = 1;
    reload(t);
  });
}

function reload(t) {
  if (t.kind === "leads") return loadLeads();
  if (t.kind === "convs") return loadConversations();
  if (t.kind === "veh") return loadVehicles();
  return loadAppointments();
}

// ---------- conversations report ----------

const CHANNEL_NAMES = { website: "Website", whatsapp: "WhatsApp", twilio: "WhatsApp", sms: "SMS", messenger: "Messenger", instagram: "Instagram" };

function duration(seconds) {
  const s = Math.max(0, Math.round(Number(seconds) || 0));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 48) return `${h}h ${m % 60}m`;
  return `${Math.floor(h / 24)}d ${h % 24}h`;
}

const CONV_COLUMNS = (all) => [
  ["date", "Started"], ["name", "Customer"], [null, "Channel"], ...(all ? [[null, "Dealer Name"]] : []), [null, "First question"],
  ["messages", "Messages"], ["followUps", "Follow-ups"], ["session", "Session time"], [null, "Clicks"], [null, "Booked"], [null, "Action"],
];

async function loadConversations() {
  const t = tables.convs;
  const seq = ++t.loading;
  try {
    const data = await ui.api(`/api/conversations?${query(t)}`);
    if (seq !== t.loading) return;
    showSeeAll(data.canSeeAll);
    paintConversations(t, data);
  } catch (error) {
    ui.toast(error.message, "error");
  }
}

function clickSummary(clicks = {}) {
  const parts = [
    clicks.viewVehicle && `${clicks.viewVehicle} viewed car`,
    clicks.visitWebsite && `${clicks.visitWebsite} visited site`,
    clicks.vinRequest && `${clicks.vinRequest} VIN request`,
    clicks.exploreMore && `${clicks.exploreMore} explore more`,
    clicks.vinCopy && `${clicks.vinCopy} copied VIN`,
    clicks.teaserOpen && `${clicks.teaserOpen} opened from pop-up`,
  ].filter(Boolean);
  return parts.join(", ");
}

function paintConversations(t, data) {
  const { h, $ } = ui;
  const sum = data.summary || {};
  $("c-chats").textContent = sum.chats ?? 0;
  $("c-messages").textContent = sum.messages ?? 0;
  $("c-session").textContent = duration(sum.sessionSeconds);
  $("c-average").textContent = duration(sum.averageSeconds);
  $("c-booked").textContent = sum.booked ?? 0;
  const wide = Boolean(t.filters.all) || data.canSeeAll;
  const columns = CONV_COLUMNS(wide);
  $("convs-head").replaceChildren(...header(t, columns));
  $("convs-body").replaceChildren(...(data.items.length ? data.items.map((row) => h("tr", {},
    h("td", { text: dateTime(row.startedAt) }),
    h("td", { text: row.name || (row.channel === "website" ? "Website visitor" : "") }),
    h("td", {}, h("span", { class: `source-tag src-${row.channel}`, text: row.source === "chatbot_messenger" ? "Messenger (chatbot)" : CHANNEL_NAMES[row.channel] || row.channel })),
    wide ? h("td", { text: row.dealerName }) : null,
    h("td", { class: "records-question", title: row.firstQuestion, text: row.firstQuestion }),
    h("td", { text: String(row.messages) }),
    h("td", { text: String(row.followUps ?? 0) }),
    h("td", { text: duration(row.sessionSeconds) }),
    h("td", { class: "muted", text: clickSummary(row.clicks) || "—" }),
    h("td", {}, row.booked ? h("span", { class: "tag known", text: "Booked" }) : h("span", { class: "muted", text: "—" })),
    actionButtons(
      iconButton("View conversation", EYE, () => viewTranscript(row.phone)),
      iconButton("Open in inbox", CHAT, () => openChat(row.phone)),
    ),
  )) : [emptyRow(columns.length, "No conversations match these filters.")]));
  $("convs-count").textContent = countText(t, data.total, data.items.length);
  pager(t, data.total, $("convs-pager"));
  $("convs-csv").href = `/api/conversations/export?${exportQuery(t)}`;
  $("convs-transcripts").href = `/api/conversations/export-transcripts?${exportQuery(t)}`;
}

async function viewTranscript(phone) {
  const { h } = ui;
  const fail = recordLoading("Chat history");
  try {
    const { chat, messages } = await ui.api(`/api/conversations/${encodeURIComponent(phone)}/transcript`);
    const who = (m) => (m.direction === "in" ? (chat.name || "Customer") : m.sender === "bot" ? "AI" : m.sender === "system" ? "Note" : (m.agentName || "Staff"));
    const stat = (label, value) => (value === "" || value === null || value === undefined ? null : h("div", { class: "rc-stat" }, h("strong", { text: String(value) }), h("span", { text: label })));
    showRecord("Chat history", [
      recordHead({
        name: chat.name || (chat.channel === "website" ? "Website visitor" : "Customer"),
        kind: CHANNEL_NAMES[chat.channel] || chat.channel,
        sub: [chat.dealerName, dateTime(chat.startedAt)].filter(Boolean).join(" · "),
        chips: [chat.booked ? ["✓ Booked a visit", "ok"] : null, chat.leads ? [`${chat.leads} lead${chat.leads === 1 ? "" : "s"}`, "info"] : null],
      }),
      quickActions({ chatKey: phone }),
      h("div", { class: "rc-stats" }, ...[
        stat("Messages", chat.messages), stat("Session", duration(chat.sessionSeconds)),
        chat.channel === "website" ? stat("Car found", chat.carFound ? "Yes" : "No") : null, stat("Last message", day(chat.lastAt)),
      ].filter(Boolean)),
      recordSection("Details", [["Zip", chat.zip], ["Country", chat.country], ["Clicks", clickSummary(chat.clicks)], ["Page", chat.pageUrl ? h("span", { class: "rc-val-row rc-page" }, h("a", { class: "btn btn-sm rc-act rc-page-btn", href: /^https?:/i.test(chat.pageUrl) ? chat.pageUrl : `https://${chat.pageUrl}`, target: "_blank", rel: "noopener noreferrer" }, "🔗 Open page")) : chat.pageUrl, { wide: true }]]),
      recordSection("Conversation", [], h("div", { class: "transcript" }, ...messages.map((m) => h("div", { class: `transcript-row ${m.direction === "in" ? "in" : "out"}${m.sender === "system" ? " system" : ""}` },
        h("div", { class: "transcript-meta" }, h("strong", { text: who(m) }), h("span", { class: "muted", text: dateTime(m.createdAt) })),
        h("div", { class: "transcript-body", text: m.type === "text" ? m.body : /^event:/.test(m.type || "") ? String(m.body || "").replace(/^\[event:[^\]]*\]\s*/, "") : `[${m.type}] ${m.body || ""}` }))))),
    ], { phone });
  } catch (error) {
    fail();
    ui.toast(error.message, "error");
  }
}

// ---------- vehicles (dealer stock) ----------

const VIN_RX = /^[A-HJ-NPR-Z0-9]{11,17}$/i;
const ACTIVITY_COLUMNS = [["leads", "Leads"], ["shownInChats", "In chats"], ["views", "Page views"], ["calls", "Calls"], ["texts", "Texts"], ["whatsapp", "WhatsApp"]];

async function loadVehicles() {
  const t = tables.veh;
  const seq = ++t.loading;
  const { $ } = ui;
  $("veh-count").textContent = "Loading stock…";
  try {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...t.filters, page: t.page, perPage: t.perPage })) if (v !== "" && v != null) params.set(k, v);
    // The Inventory tab (AutoPulse CRM / Connect) for this store; not for "All stores" or another store's list.
    const tab = t.filters.store ? "" : vehiclesSource();
    if (tab) params.set("source", tab);
    const data = await ui.api(`/api/vehicles?${params}`);
    if (seq !== t.loading) return;
    fillStorePick(data.stores);
    if (data.sourceCounts) setTabCounts(data.sourceCounts);
    paintVehicles(t, data);
  } catch (error) {
    $("veh-count").textContent = "";
    $("veh-body").replaceChildren(emptyRow(10, error.message));
    $("veh-pager").replaceChildren();
  }
}

function fillFacet(select, options, current, allLabel, label = (v) => v) {
  const { h } = ui;
  select.replaceChildren(h("option", { value: "", text: allLabel }),
    ...options.map((o) => h("option", { value: String(o.value).toLowerCase(), text: `${label(o.value)} (${o.count})` })));
  select.value = current || "";
}

function paintVehicles(t, data) {
  const { h, $ } = ui;
  $("veh-dealer").textContent = data.dealer?.name || data.dealer?.source || "";
  const tabName = data.source === "own" ? " in the Connect tab" : data.source === "feed" ? " in this tab" : " on the lot";
  $("veh-stock").textContent = `${data.stockTotal} car${data.stockTotal === 1 ? "" : "s"}${tabName} · updated ${data.fetchedAt ? new Date(data.fetchedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : ""}`;
  const form = $("veh-filters");
  fillFacet(form.elements.make, data.facets.make, t.filters.make, "All makes");
  fillFacet(form.elements.model, data.facets.model, t.filters.model, "All models");
  form.elements.model.disabled = !t.filters.make;
  fillFacet(form.elements.bodyType, data.facets.bodyType, t.filters.bodyType, "All bodies");
  fillFacet(form.elements.condition, data.facets.condition, t.filters.condition, "New & used", (v) => v[0].toUpperCase() + v.slice(1));
  $("veh-head").replaceChildren(...["Car", "VIN", "Price", "Miles", "Days on lot", ...ACTIVITY_COLUMNS.map(([, l]) => l), "Action"]
    .map((label) => h("th", { text: label })));
  $("veh-body").replaceChildren(...(data.items.length ? data.items.map((car) => h("tr", {},
    h("td", {}, h("div", { class: "car-cell" },
      car.image ? h("img", { src: car.image, alt: "", loading: "lazy", referrerpolicy: "no-referrer" }) : null,
      h("span", {}, car.ownId ? h("span", { class: "tag known own-tag", title: "Added in Connect (My own cars)", text: "Own" }) : null, car.title || "—",
        car.store ? h("small", { class: "muted car-store", text: car.store }) : null))),
    h("td", { class: "mono", text: car.vin }),
    h("td", { text: money(car.price) || "Call" }),
    h("td", { text: miles(car.miles) }),
    h("td", { text: car.daysOnLot ?? "" }),
    ...ACTIVITY_COLUMNS.map(([key]) => {
      const n = car.activity?.[key] || 0;
      return h("td", { class: `activity-cell${n ? "" : " zero"}`, text: String(n) });
    }),
    actionButtons(
      iconButton("View car", CAR, () => openStockCar(car.vin)),
      car.publicUrl ? iconButton("Copy public link", "M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1", () => copyLink(car.publicUrl)) : null,
      ...ownCarButtons(car.ownId),
    ),
  )) : [emptyRow(12, "No cars match these filters.")]));
  $("veh-count").textContent = countText(t, data.total, data.items.length).replace("records", "cars");
  pager(t, data.total, $("veh-pager"));
}

async function copyLink(url) {
  try {
    await navigator.clipboard.writeText(url);
    ui.toast("Public link copied", "success");
  } catch {
    window.prompt("Copy this link", url);
  }
}

async function openStockCar(vin) {
  const { h } = ui;
  const fail = carLoading();
  try {
    const store = tables.veh.filters.store;
    const data = await ui.api(`/api/vehicles/${encodeURIComponent(vin)}${store ? `?store=${encodeURIComponent(store)}` : ""}`);
    const a = data.activity || {};
    const extra = [
      h("div", { class: "veh-activity" }, ...ACTIVITY_COLUMNS.map(([key, label]) => h("div", {}, h("span", { text: label }), h("strong", { text: String(a[key] || 0) })))),
      data.leads?.length ? h("div", {}, h("h4", { text: `Leads on this car (${data.leads.length})` }),
        detailList(data.leads.map((l) => [l.name || l.phone || "Customer", day(l.createdAt)]))) : null,
    ];
    const car = data.car || { vin };
    showCar({
      listed: data.listed,
      available: true,
      vehicle: { ...car, inventoryType: car.condition, url: car.url },
      snapshot: { vin },
      dealer: car.dealer || {},
      similar: (data.similar || []).map((c) => ({ ...c, url: c.url || "" })),
    }, {
      extra,
      actions: data.publicUrl ? [
        ui.h("button", { type: "button", class: "btn", onclick: () => copyLink(data.publicUrl) }, "Copy public link"),
        ui.h("a", { class: "btn", href: data.publicUrl, target: "_blank", rel: "noopener" }, "Open public page"),
      ] : [],
    });
  } catch (error) {
    fail();
    ui.toast(error.message, "error");
  }
}

// ---------- dealer dashboard ----------

let dashStore = "";
// The Dashboard's own Store picker follows "Viewing": switching the viewed store resets it.
document.addEventListener("dealership:switched", () => { dashStore = ""; });

async function loadDashboard() {
  const { h, $ } = ui;
  try {
    const data = await ui.api(`/api/dashboard${dashStore ? `?store=${encodeURIComponent(dashStore)}` : ""}`);
    const t = data.totals || {};
    const select = $("dash-store");
    $("dash-store-wrap").hidden = (data.choices || []).length < 2;
    select.replaceChildren(
      ...(data.choices.length > 1 ? [h("option", { value: "all", text: `All my stores (${data.choices.length})` })] : []),
      ...data.choices.map((c) => h("option", { value: c.id, text: c.name })));
    select.value = data.selected;
    document.dispatchEvent(new CustomEvent("dashboard:loaded", { detail: { selected: data.selected } })); // Trends charts
    const many = data.selected === "all";
    $("dash-note").textContent = many ? "" : (data.stores[0]?.source || "");
    $("d-vehicles").textContent = t.vehicles === null || t.vehicles === undefined ? "—" : t.vehicles.toLocaleString();
    $("d-vehicles-sub").textContent = t.vehicles === null ? "Stock feed not answering" : "on the lot now";
    $("d-views").textContent = (t.views || 0).toLocaleString();
    $("d-views-sub").textContent = `${t.taps || 0} call, text or WhatsApp taps`;
    $("d-leads").textContent = (t.leads || 0).toLocaleString();
    $("d-leads-sub").textContent = `${t.leadsMonth || 0} this month · ${t.leadsUnopened || 0} not opened`;
    $("d-appts").textContent = (t.appointments || 0).toLocaleString();
    $("d-appts-sub").textContent = `${t.upcoming || 0} upcoming`;
    $("d-chats").textContent = (t.chats30 || 0).toLocaleString();
    $("d-chats-sub").textContent = `${t.websiteChats30 || 0} from the website`;
    $("dash-dealer-col").hidden = !many;
    $("dash-leads").replaceChildren(...(data.latestLeads.length ? data.latestLeads.map((l) => h("tr", { class: l.viewed ? "" : "unviewed" },
      h("td", {}, h("div", { class: "car-cell" },
        l.image ? h("img", { src: l.image, alt: "", loading: "lazy", referrerpolicy: "no-referrer" }) : null,
        h("span", {}, l.viewed ? null : h("span", { class: "new-dot", title: "Not opened yet" }), l.car || (l.vin ? `VIN ${l.vin}` : "—")))),
      h("td", { text: l.name }),
      h("td", { text: l.phone }),
      many ? h("td", { text: l.dealerName }) : null,
      h("td", { text: day(l.createdAt) }),
      h("td", {}, unlistedBadge(l.vehicleUnlistedAt) || h("span", { class: "muted", text: money(l.price) || "" })),
      actionButtons(
        iconButton("View lead", EYE, () => viewLead(l.id)),
        chatButton(l.chatKey, "lead"),
      ),
    )) : [emptyRow(7, "No leads yet.")]));
    const ov = data.overview;
    $("dash-overview").hidden = !ov;
    if (ov) {
      const hours = (sec) => (sec >= 3600 ? `${Math.floor(sec / 3600)}h ${Math.round((sec % 3600) / 60)}m` : `${Math.round(sec / 60)}m`);
      const cells = [
        ["Stores", ov.stores], ["Customers", ov.customers, `${ov.activeCustomers30} active in 30 days`], ["Leads", ov.leads], ["Appointments", ov.appointments],
        ["Website chats", ov.websiteChats], ["Session time", hours(ov.sessionSeconds)],
        ["View vehicle", ov.clicks.viewVehicle], ["Visit website", ov.clicks.visitWebsite], ["VIN request", ov.clicks.vinRequest],
        ["Explore more", ov.clicks.exploreMore], ["VIN copied", ov.clicks.vinCopy],
      ];
      $("dash-overview-grid").replaceChildren(...cells.map(([label, value, sub]) => h("div", { class: "overview-cell" },
        h("span", { class: "muted", text: label }), h("strong", { text: typeof value === "number" ? value.toLocaleString() : value }), sub ? h("small", { class: "muted", text: sub }) : null)));
    }
    $("dash-stores-panel").hidden = !many;
    $("dash-stores").replaceChildren(...(many ? data.stores.map((s) => h("tr", {},
      h("td", {}, h("strong", { text: s.name }), h("div", { class: "muted", text: s.source })),
      h("td", { text: s.vehicles === null ? "—" : String(s.vehicles) }),
      h("td", { text: String(s.views) }),
      h("td", { text: String(s.leads) }),
      h("td", { text: String(s.leadsMonth) }),
      h("td", { text: String(s.leadsUnopened) }),
      h("td", { text: String(s.appointments) }),
      h("td", { text: String(s.chats30) }),
    )) : []));
  } catch (error) {
    ui.toast(error.message, "error");
  }
}

export function loadDashboardView() {
  return loadDashboard();
}

export function loadVehiclesView() {
  return loadVehicles();
}

export function loadConversationsView() {
  return loadConversations();
}

// ---------- chat actions ----------

// Save lead / Book visit start from what is known: the CRM, the chat's name, and what a website visitor typed in
// the chat's contact form (name, e-mail, phone).
function contactName(c) {
  return c?.crmIdentity?.customer?.name || c?.crmIdentity?.lead?.name || c?.visitor?.name || c?.name || c?.profileName || "";
}
function contactEmail(c) {
  return c?.crmIdentity?.customer?.email || c?.crmIdentity?.lead?.email || c?.visitor?.email || "";
}
function contactPhone(c) {
  const key = String(c?.phone || "").split("@")[0];
  if (/^(tw|sms):|^\d/.test(key)) return key.replace(/\D/g, "");
  return String(c?.visitor?.phone || c?.crmIdentity?.customer?.phone || "").replace(/\D/g, "");
}

function openForm(dialogId, formId, values) {
  const { $ } = ui;
  const form = $(formId);
  form.reset();
  for (const [k, v] of Object.entries(values)) if (form.elements[k]) form.elements[k].value = v || "";
  $(`${formId}-error`).hidden = true;
  $(dialogId).showModal();
}

function wireForm(dialogId, formId, submit) {
  const { $ } = ui;
  const form = $(formId);
  form.querySelector("[data-close]").addEventListener("click", () => $(dialogId).close());
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const err = $(`${formId}-error`);
    err.hidden = true;
    const button = form.querySelector("button[type=submit]");
    button.disabled = true;
    try {
      await submit(Object.fromEntries([...new FormData(form)].map(([k, v]) => [k, String(v).trim()])));
      $(dialogId).close();
    } catch (error) {
      err.textContent = error.message;
      err.hidden = false;
    } finally {
      button.disabled = false;
    }
  });
}

/** Shows or hides the chat buttons for the open chat (people only, not groups or broadcast lists). */
export function syncChatActions(contact) {
  if (!ui) return;
  const show = Boolean(contact) && !contact.isGroup && !contact.isBroadcast;
  ui.$("save-lead-btn").hidden = !show;
  ui.$("book-visit-btn").hidden = !show;
}

// ---------- ADF setting ----------

function paintAdfMode(mode) {
  const note = ui.$("adf-mode");
  note.hidden = false;
  note.classList.toggle("warn", mode !== "live");
  note.textContent = mode === "live"
    ? "On: new leads and appointments are e-mailed to the address below."
    : "Off: leads and appointments are not sent to the CRM (they stay in Connect). Turn on \"Send leads to the CRM\" to send them.";
}

async function loadAdf() {
  const { $ } = ui;
  if ($("adf-panel").hidden) return;
  try {
    const { emails, alertEmails, mode, live, canChange } = await ui.api("/api/dealership/adf");
    // On / off: the store's "ADF leads live" switch (owner, managers and AutoPulse may change it).
    paintAdfMode(mode);
    const sw = $("adf-live");
    sw.checked = live === true;
    sw.disabled = canChange === false;
    $("adf-form").elements.emails.value = (emails || []).join(", ");
    $("adf-form").elements.alertEmails.value = (alertEmails || []).join(", ");
  } catch {
    // panel stays empty
  }
}

// ---------- entry points ----------

export function loadLeadsView() {
  return loadLeads();
}

/** Open one lead's / appointment's popup by id (links like /admin#view=leads&lead=12 from other dealerships). */
export function openLeadRecord(id) {
  return viewLead(Number(id));
}
export function openAppointmentRecord(id) {
  return viewAppointment({ id: Number(id) });
}

export function loadAppointmentsView() {
  return loadAppointments();
}

export function loadAdfSetting() {
  return loadAdf();
}

/** Live updates: refresh the open table when a new record arrives. */
export function onRecordEvent(kind) {
  if (!ui) return;
  if (kind === "lead" && ui.state.view === "leads") loadLeads();
  if (kind === "appointment" && ui.state.view === "appointments") loadAppointments();
  if (kind === "lead" && ui.state.view !== "leads") {
    const badge = ui.$("rail-leads");
    badge.textContent = String((Number(badge.textContent) || 0) + 1);
    badge.hidden = false;
  }
}

export function clearLeadsBadge() {
  if (!ui) return;
  ui.$("rail-leads").hidden = true;
  ui.$("rail-leads").textContent = "0";
}

export function initLeads(helpers) {
  ui = helpers;
  const { $ } = ui;
  wireFilters(tables.leads, "leads-filters", "leads-per-page");
  for (const btn of document.querySelectorAll("[data-leads-mode]")) btn.addEventListener("click", () => setLeadsMode(btn.dataset.leadsMode));
  wireFilters(tables.appts, "appts-filters", "appts-per-page");
  wireFilters(tables.convs, "convs-filters", "convs-per-page");
  wireFilters(tables.veh, "veh-filters", "veh-per-page");
  $("dash-store").addEventListener("change", (e) => { dashStore = e.target.value; loadDashboard(); });
  for (const el of document.querySelectorAll("#view-dashboard [data-go]")) el.addEventListener("click", () => ui.showView(el.dataset.go));
  // A VIN typed in the Vehicles search opens that car straight away (VIN lookup).
  $("veh-filters").addEventListener("submit", (e) => {
    const q = String(e.target.elements.q.value || "").trim();
    if (VIN_RX.test(q)) openStockCar(q.toUpperCase());
  });
  $("veh-filters").elements.make.addEventListener("change", (e) => {
    tables.veh.filters = { ...tables.veh.filters, make: e.target.value, model: "" };
    e.target.form.elements.model.value = "";
  });

  $("save-lead-btn").addEventListener("click", () => {
    const c = ui.state.active;
    if (!c) return;
    openForm("lead-form-dialog", "lead-form", { name: contactName(c), email: contactEmail(c), phone: contactPhone(c) });
  });
  $("book-visit-btn").addEventListener("click", () => {
    const c = ui.state.active;
    if (!c) return;
    const tomorrow = new Date(Date.now() + 86400000);
    const iso = `${tomorrow.getFullYear()}-${String(tomorrow.getMonth() + 1).padStart(2, "0")}-${String(tomorrow.getDate()).padStart(2, "0")}`;
    openForm("appt-form-dialog", "appt-form", { name: contactName(c), email: contactEmail(c), phone: contactPhone(c), date: iso, time: "10:00" });
  });

  wireForm("lead-form-dialog", "lead-form", async (body) => {
    const c = ui.state.active;
    const { lead, created } = await ui.api(`/api/contacts/${encodeURIComponent(c.phone)}/leads`, { method: "POST", body });
    ui.toast(created ? "Lead saved" : `Already saved today as lead #${lead.id}`, "success");
    // The chat header's lead tag changes right away ("New lead" → "Inbox lead", "In CRM" → "CRM + Inbox lead").
    if (ui.state.active?.phone === c.phone) await ui.openContact(c.phone).catch(() => {});
  });
  wireForm("appt-form-dialog", "appt-form", async (body) => {
    const c = ui.state.active;
    await ui.api(`/api/contacts/${encodeURIComponent(c.phone)}/appointments`, { method: "POST", body });
    ui.toast("Visit booked", "success");
    if (ui.state.active?.phone === c.phone) await ui.openContact(c.phone).catch(() => {});
  });

  $("adf-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const err = $("adf-error");
    err.hidden = true;
    try {
      const sw = e.target.elements.live;
      const { emails, alertEmails } = await ui.api("/api/dealership/adf", {
        method: "POST",
        body: { emails: e.target.elements.emails.value, alertEmails: e.target.elements.alertEmails.value, ...(sw && !sw.disabled ? { live: sw.checked } : {}) },
      });
      e.target.elements.emails.value = emails.join(", ");
      e.target.elements.alertEmails.value = alertEmails.join(", ");
      await loadAdf();
      ui.toast("E-mail settings saved", "success");
    } catch (error) {
      err.textContent = error.message;
      err.hidden = false;
    }
  });
}
