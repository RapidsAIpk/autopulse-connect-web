// PORTED by scripts/port-legacy.mjs from autopulse-connect-hub/public/assets/team.js — edit the port script, not this file.
// Team page (inbox-only dealerships): the owner, managers and agents with their departments and stores.
// Add a person with a temporary password (shown once) or an e-mail invite; edit, new password, resend invite,
// turn off, remove. Also the store's departments. CRM dealers manage their staff in AutoPulse CRM (tab hidden).
import { actionText, sessionBlocks } from "./activity.js";

let ctx = null;
let data = null;
let editing = null; // the person being edited, or null when adding
let live = new Map(); // person id → { online, lastActiveAt, device, today } (owner, managers, AutoPulse)
let liveTimer = null;

const ROLE_LABEL = { owner: "Owner", manager: "Manager", agent: "Agent" };

export function initTeam(deps) {
  ctx = deps;
  const { $ } = ctx;
  // The last column shows who is online and what they did today.
  const lastTh = document.querySelector(".team-table thead th:nth-child(6)");
  if (lastTh && /sign-in/i.test(lastTh.textContent)) lastTh.textContent = "Activity";
  $("team-add-btn")?.addEventListener("click", () => openMember(null));
  $("member-cancel")?.addEventListener("click", () => $("member-dialog").close());
  $("member-form")?.addEventListener("submit", saveMember);
  $("member-form")?.addEventListener("change", (e) => { if (e.target.name === "method") paintMethod(); });
  $("departments-form")?.addEventListener("submit", saveDepartments);
  $("secret-copy")?.addEventListener("click", async () => {
    const value = $("secret-value").textContent;
    try { await navigator.clipboard.writeText(value); ctx.toast("Copied", "success"); } catch { ctx.toast("Select the password and copy it", "info"); }
  });
  $("ai-profile-form")?.addEventListener("submit", saveAiProfile);
  $("store-page-form")?.addEventListener("submit", (e) => { e.preventDefault(); saveStorePage(false); });
  $("store-page-newkey")?.addEventListener("click", () => saveStorePage(true));
  $("my-page-form")?.addEventListener("submit", saveMyPage);
  for (const [btn, link] of [["store-page-copy", "store-page-open"], ["my-page-copy", "my-page-open"]]) {
    $(btn)?.addEventListener("click", async () => {
      try { await navigator.clipboard.writeText($(link).href); ctx.toast("Link copied", "success"); } catch { ctx.toast($(link).href, "info"); }
    });
  }
  $("notify-form")?.addEventListener("submit", saveNotify);
  $("app-address-form")?.addEventListener("submit", saveAppAddress);
  applyStoreKind();
  if (ctx.state?.me?.role === "admin" || ctx.state?.me?.crmAccount === "superadmin") loadAppAddress();
}

/**
 * Show only what applies to the store being viewed (again after switching store): the team, pages and store
 * settings exist for inbox-only dealerships; AutoPulse CRM dealers get neither the menu items nor the requests.
 */
export function applyStoreKind() {
  const { $ } = ctx;
  const store = ctx.state?.store || {};
  for (const view of ["staff", "pages"]) {
    const rail = document.querySelector(`.rail-btn[data-view="${view}"]`);
    // Team and Pages also exist for AutoPulse CRM dealers (their team comes from the CRM; pages are kept in Connect).
    if (rail && !store.hasTeam && !store.crmTeam) rail.hidden = true;
  }
  if (store.hasTeam || store.crmTeam) { loadTeam(); loadStorePage(); loadMyPage(); }
  else { data = null; for (const id of ["team-panel", "departments-panel", "roles-panel", "store-page-panel", "my-page-panel"]) { const n = $(id); if (n) n.hidden = true; } }
  // What the AI knows: every dealership (Connect and AutoPulse CRM); the panel hides itself if the store has none.
  loadAiProfile();
  if (store.inboxOnly) loadStoreSettings();
  else { for (const id of ["notify-panel"]) { const n = $(id); if (n) n.hidden = true; } const ro = $("route-options"); if (ro) ro.hidden = true; }
  ctx.refreshTabs?.();
}

// ---------- Team page → What each role can do ----------
async function loadRoles() {
  const { $, h, api } = ctx;
  let t;
  try {
    t = await api("/api/permissions");
  } catch {
    return;
  }
  if (!data) { $("roles-panel").hidden = true; return; } // only where the dealership's own team is managed here
  $("roles-panel").hidden = false;
  $("roles-head").replaceChildren(h("tr", {}, h("th", { text: "What" }), ...t.roles.map((r) => h("th", { text: r.label + (r.id === t.you.role ? " (you)" : "") }))));
  const rows = [];
  let group = "";
  for (const p of t.permissions) {
    if (p.group !== group) {
      group = p.group;
      rows.push(h("tr", {}, h("td", { class: "group", colspan: String(t.roles.length + 1), text: group })));
    }
    rows.push(h("tr", { class: t.you.allowed.includes(p.key) ? "mine" : "" }, h("td", { text: p.label }),
      ...t.roles.map((r) => h("td", {}, h("span", { class: p.roles[r.id] ? "yes" : "no", text: p.roles[r.id] ? "✓" : "—", "aria-label": p.roles[r.id] ? "Yes" : "No" })))));
  }
  $("roles-body").replaceChildren(...rows);
  ctx.refreshTabs?.();
}

// ---------- routing options and notification e-mails ----------
let storeSettingsData = null;

export async function loadStoreSettings() {
  const { $, h, api } = ctx;
  try {
    storeSettingsData = await api("/api/dealership/settings");
  } catch {
    $("notify-panel").hidden = true;
    $("route-options").hidden = true;
    return;
  }
  const s = storeSettingsData;
  $("route-mode").value = s.routing.mode;
  $("route-managers").checked = s.routing.managers;
  for (const el of [$("route-mode"), $("route-managers")]) el.disabled = !s.canEdit;
  $("notify-panel").hidden = false;
  const form = $("notify-form");
  form.elements.emails.value = s.notify.emails.join(", ");
  $("notify-events").replaceChildren(...s.events.map((e) => h("label", { class: "check-line" },
    h("input", { type: "checkbox", name: e.id, ...(s.notify[e.id] ? { checked: true } : {}), ...(s.canEdit ? {} : { disabled: true }) }), h("span", { text: e.label }))));
  form.elements.emails.disabled = !s.canEdit;
  $("notify-save").hidden = !s.canEdit;
  ctx.refreshTabs?.();
}

async function saveRouting() {
  if (!storeSettingsData?.canEdit) return;
  await ctx.api("/api/dealership/settings", { method: "POST", body: { routing: { enabled: ctx.$("route-chats").checked, mode: ctx.$("route-mode").value, managers: ctx.$("route-managers").checked } } });
}

async function saveNotify(event) {
  event.preventDefault();
  const { api, toast } = ctx;
  showErr("notify-error", "");
  const fd = new FormData(event.currentTarget);
  const body = { notify: { emails: String(fd.get("emails") || ""), ...Object.fromEntries(storeSettingsData.events.map((e) => [e.id, fd.get(e.id) === "on"])) } };
  try {
    storeSettingsData = { ...storeSettingsData, ...await api("/api/dealership/settings", { method: "POST", body }) };
    toast("Notifications saved", "success");
  } catch (error) {
    showErr("notify-error", error.message);
  }
}

// ---------- Settings → AutoPulse site → App web address (AutoPulse admins) ----------
async function loadAppAddress() {
  const { $, api } = ctx;
  let a;
  try {
    a = await api("/api/admin/app-address");
  } catch {
    return;
  }
  $("app-address-form").elements.address.value = a.current === a.fromEnv ? "" : a.current;
  $("app-address-hint").textContent = `In use now: ${a.current || "(not set)"}${a.current === a.fromEnv ? " (the server's default)" : ""}`;
}

async function saveAppAddress(event) {
  event.preventDefault();
  const { api, toast } = ctx;
  showErr("app-address-error", "");
  const address = String(new FormData(event.currentTarget).get("address") || "").trim();
  try {
    await api("/api/admin/app-address", { method: "POST", body: { address } });
    toast(address ? "Address checked and saved" : "Back to the server's default address", "success");
    loadAppAddress();
  } catch (error) {
    showErr("app-address-error", error.message);
  }
}

// ---------- Pages page → Dealership page and My page ----------
let storePageData = null;

function paintLink(openId, copyId, hintId, url, offText) {
  const { $ } = ctx;
  $(openId).hidden = !url;
  $(copyId).hidden = !url;
  if (url) $(openId).href = url;
  $(hintId).textContent = url ? `Link: ${url}` : offText;
}

export async function loadStorePage() {
  const { $, h, api } = ctx;
  try {
    storePageData = await api("/api/store-page");
  } catch {
    $("store-page-panel").hidden = true;
    return;
  }
  $("store-page-panel").hidden = false;
  const { page, departments, canEdit } = storePageData;
  const form = $("store-page-form");
  form.elements.visibility.value = page.visibility;
  form.elements.slug.value = page.slug || "";
  form.elements.intro.value = page.intro || "";
  form.elements.showTeam.checked = page.showTeam !== false;
  $("store-page-depts").replaceChildren(...departments.map((d) => h("div", { class: "row" },
    h("span", { text: d.label }),
    h("input", { name: `phone-${d.id}`, placeholder: "Phone", maxlength: "30", value: page.contacts?.[d.id]?.phone || "", inputmode: "tel" }),
    h("input", { name: `email-${d.id}`, placeholder: "E-mail", maxlength: "120", value: page.contacts?.[d.id]?.email || "", type: "email" }))));
  for (const el of form.elements) if (el.name) el.disabled = !canEdit;
  $("store-page-save").hidden = !canEdit;
  $("store-page-newkey").hidden = !canEdit || page.visibility !== "private";
  paintLink("store-page-open", "store-page-copy", "store-page-link", storePageData.url, "The page is off. Pick Private link or Public and Save.");
}

async function saveStorePage(newKey) {
  const { $, api, toast, confirmDialog } = ctx;
  showErr("store-page-error", "");
  if (newKey && !await confirmDialog({ title: "Make a new private link?", text: "The old link (and its QR code) stop working. Share the new one.", okLabel: "New link" })) return;
  const fd = new FormData($("store-page-form"));
  const contacts = Object.fromEntries((storePageData?.departments || []).map((d) => [d.id, { phone: String(fd.get(`phone-${d.id}`) || "").trim(), email: String(fd.get(`email-${d.id}`) || "").trim() }]));
  try {
    await api("/api/store-page", { method: "POST", body: { visibility: fd.get("visibility"), slug: String(fd.get("slug") || "").trim(), intro: String(fd.get("intro") || ""), showTeam: fd.get("showTeam") === "on", contacts, newKey } });
    toast(newKey ? "New private link made" : "Dealership page saved", "success");
    loadStorePage();
    loadMyPage();
  } catch (error) {
    showErr("store-page-error", error.message);
  }
}

export async function loadMyPage() {
  const { $, api } = ctx;
  let data;
  try {
    data = await api("/api/my-page");
  } catch {
    $("my-page-panel").hidden = true;
    return;
  }
  $("my-page-panel").hidden = false;
  const rail = document.querySelector('.rail-btn[data-view="pages"]');
  if (rail) rail.hidden = false;
  const form = $("my-page-form");
  form.elements.visibility.value = data.page.visibility;
  form.elements.bio.value = data.page.bio || "";
  const note = !data.storeVisible ? "Your page opens once the dealership page is on (Pages → Dealership page)."
    : "Your page is off. Pick Private link or Public and Save.";
  paintLink("my-page-open", "my-page-copy", "my-page-link", data.storeVisible ? data.url : "", note);
  if (data.page.code && data.url && data.storeVisible) $("my-page-link").textContent += ` · Your code: ${data.page.code}`;
}

async function saveMyPage(event) {
  event.preventDefault();
  const { api, toast } = ctx;
  showErr("my-page-error", "");
  const fd = new FormData(event.currentTarget);
  try {
    await api("/api/my-page", { method: "POST", body: { visibility: fd.get("visibility"), bio: String(fd.get("bio") || "") } });
    toast("Your page is saved", "success");
    loadMyPage();
  } catch (error) {
    showErr("my-page-error", error.message);
  }
}

// ---------- Store page → What the AI knows (inbox-only stores) ----------
export async function loadAiProfile() {
  const { $, api } = ctx;
  let p;
  try {
    p = await api("/api/dealership/ai-profile");
  } catch {
    $("ai-profile-panel").hidden = true;
    return;
  }
  $("ai-profile-panel").hidden = false;
  const form = $("ai-profile-form");
  // Empty fields are filled with what AutoPulse already knows (AutoPulse CRM, or the store's website): saved on Save.
  const SOURCE = { crm: "from AutoPulse CRM", store: "from your store's website" };
  for (const k of ["inventory", "credit", "trade", "website"]) {
    const field = form.elements[k];
    const suggested = !p.links[k] && p.suggested?.links?.[k];
    field.value = p.links[k] || suggested || "";
    let hint = field.parentElement.querySelector(".suggest-hint");
    if (suggested) {
      if (!hint) { hint = document.createElement("small"); hint.className = "suggest-hint"; field.after(hint); }
      hint.textContent = `Filled in ${SOURCE[p.suggested.source?.[k]] || "for you"}. Press Save to use it.`;
      hint.hidden = false;
    } else if (hint) hint.hidden = true;
  }
  form.elements.about.value = p.about || "";
  for (const el of form.elements) if (el.name) el.disabled = !p.canEdit;
  $("ai-profile-save").hidden = !p.canEdit;
  $("ai-profile-preview").textContent = p.preview || "";
}

async function saveAiProfile(event) {
  event.preventDefault();
  const { $, api, toast } = ctx;
  showErr("ai-profile-error", "");
  const fd = new FormData(event.currentTarget);
  const body = { links: Object.fromEntries(["inventory", "credit", "trade", "website"].map((k) => [k, String(fd.get(k) || "").trim()])), about: String(fd.get("about") || "") };
  try {
    const saved = await api("/api/dealership/ai-profile", { method: "POST", body });
    $("ai-profile-preview").textContent = saved.preview || "";
    for (const hint of document.querySelectorAll("#ai-profile-form .suggest-hint")) hint.hidden = true;
    toast("Saved. The AI uses these details from the next message, and they show in the Inbox (Store links) and the website chat.", "success");
  } catch (error) {
    showErr("ai-profile-error", error.message);
  }
}

const deptLabel = (id) => data?.departments.find((d) => d.id === id)?.label || id;
const storeName = (id) => data?.stores.find((s) => s.id === id)?.name || `Store ${id}`;

function showErr(id, message) {
  const node = ctx.$(id);
  node.textContent = message || "";
  node.hidden = !message;
}

export async function loadTeam() {
  const { $, api } = ctx;
  try {
    data = await api("/api/team");
  } catch {
    data = null; // CRM accounts: the team lives in AutoPulse CRM
  }
  $("team-panel").hidden = !data;
  $("departments-panel").hidden = !data;
  // The Team page (menu) is for dealerships whose team is managed here.
  const rail = document.querySelector('.rail-btn[data-view="staff"]');
  if (rail) rail.hidden = !data;
  ctx.refreshTabs?.();
  if (!data) return;
  // AutoPulse CRM dealer: people come from the CRM (added / removed there); Connect keeps role, departments, on/off.
  let note = document.getElementById("team-crm-note");
  if (!note) { note = ctx.h("p", { id: "team-crm-note", class: "callout" }); $("team-panel").querySelector(".records-table, table")?.before(note); }
  note.hidden = !data.crm;
  const intro = $("team-intro");
  if (intro) {
    intro.dataset.connect ||= intro.textContent;
    intro.textContent = data.crm && data.disconnected ? "Everyone who answers this dealership's chats. Users login & team are disconnected from AutoPulse CRM: the team and passwords are managed here."
      : data.crm ? "Everyone who answers this dealership's chats: its AutoPulse CRM team, and people added in Connect only." : intro.dataset.connect;
  }
  if (data.crm && data.disconnected) {
    // Users login & team disconnected: the team starts empty; AutoPulse created the owner, who adds everyone else.
    note.textContent = "Users login & team are disconnected from AutoPulse CRM, so this dealership's team and passwords are managed here. The owner was created by AutoPulse and adds everyone else; the people in AutoPulse CRM don't show here and can't sign in to Connect. Everyone signs in at connect.autopulse.ai with their e-mail and a Connect password. Give someone a temporary password with More → New temporary password, then download their sign-in sheet to share.";
  } else if (data.crm && data.merged) {
    // Reconnected after a disconnect: people on both sides were merged by e-mail; Sync team now also adds the CRM-only people.
    note.textContent = `"CRM & Connect": matched with AutoPulse CRM by e-mail; they sign in with their CRM login (unless AutoPulse kept their Connect password). "CRM only": added from the CRM by Sync team now; they sign in with their CRM login. For both, role and departments come from the CRM. "Connect only": added in Connect; they sign in with their e-mail and a Connect password.${data.syncedAt ? ` Last updated from the CRM ${ago(data.syncedAt).toLowerCase()}.` : ""}`;
  } else if (data.crm) {
    note.textContent = `People marked "From AutoPulse CRM" are added and removed in the CRM and sign in with their CRM login; here you can set their Connect role and departments, or turn them off in Connect only. "Add person" adds someone to Connect only (they sign in with their e-mail and a Connect password).${data.syncedAt ? ` Last updated from the CRM ${ago(data.syncedAt).toLowerCase()}.` : ""}`;
  }
  $("team-add-btn").hidden = !data.you.canManage;
  // Store controls: AutoPulse switched team invites off for this store.
  const invitesOff = (document.body.dataset.featuresOff || "").split(" ").includes("invites");
  $("team-add-btn").disabled = invitesOff;
  if (invitesOff) $("team-add-btn").dataset.tip = "Adding team members is switched off for this dealership by AutoPulse. Please contact AutoPulse.";
  else delete $("team-add-btn").dataset.tip;
  paintTeam();
  paintDepartments();
  loadRoles();
  loadLive();
}

/**
 * Who is online and what they did today (owner, managers and AutoPulse only). Refreshed every 30 s while the
 * Team page is open.
 */
async function loadLive() {
  if (!data?.you?.canManage) { live = new Map(); return; }
  try {
    const r = await ctx.api("/api/team/activity");
    live = new Map(r.people.map((p) => [String(p.id), p]));
    paintTeam();
  } catch {
    /* the columns fall back to the last sign-in */
  }
  clearTimeout(liveTimer);
  liveTimer = setTimeout(() => { if (ctx.state?.view === "staff" && !document.hidden) loadLive(); else liveTimer = null; }, 30_000);
}

/** The Activity cell: "● Online now" or "Active 5 min ago", and today's counts. */
function activityCell(m) {
  const { h } = ctx;
  const s = live.get(String(m.id));
  if (!s) return h("td", { class: "muted", text: ago(m.lastLoginAt) });
  const t = s.today || {};
  const bits = [t.replies ? `${t.replies} repl${t.replies === 1 ? "y" : "ies"}` : "", t.handling ? `${t.handling} chat${t.handling === 1 ? "" : "s"} open` : "", t.leads ? `${t.leads} lead${t.leads === 1 ? "" : "s"}` : "", t.appointments ? `${t.appointments} visit${t.appointments === 1 ? "" : "s"}` : ""].filter(Boolean);
  return h("td", { class: "team-live" },
    h("span", { class: `live-state ${s.online ? "on" : ""}`, "data-tip": s.device ? `Last on ${s.device}` : "" },
      h("span", { class: "dot-online", "aria-hidden": "true" }), s.online ? "Online now" : s.lastActiveAt ? `Active ${ago(s.lastActiveAt).toLowerCase()}` : "Never signed in"),
    h("small", { class: "muted", text: bits.length ? `Today: ${bits.join(" · ")}` : "Nothing today yet" }),
    h("button", { type: "button", class: "link-btn", text: "Activity", onclick: () => openActivity(m) }));
}

/** A person's steps, grouped into visits (sign-in → screens → actions). */
async function openActivity(m, before = 0) {
  const { h, api, toast } = ctx;
  let r;
  try {
    r = await api(`/api/team/${encodeURIComponent(m.id)}/activity${before ? `?before=${before}` : ""}`);
  } catch (error) {
    toast(error.message, "error");
    return;
  }
  let dlg = document.getElementById("team-activity-dialog");
  if (!dlg) { dlg = h("dialog", { id: "team-activity-dialog", class: "dialog team-activity-dialog" }); document.body.append(dlg); }
  const s = r.status || {};
  const t = s.today || {};
  dlg.replaceChildren(h("div", { class: "stack" },
    h("div", { class: "panel-head-row" },
      h("h3", { text: `${m.name}: activity` }),
      h("span", { class: `live-state ${s.online ? "on" : ""}` }, h("span", { class: "dot-online", "aria-hidden": "true" }), s.online ? "Online now" : s.lastActiveAt ? `Active ${ago(s.lastActiveAt).toLowerCase()}` : "Never signed in")),
    h("div", { class: "today-tiles" },
      ...[["Replies today", t.replies], ["Chats open", t.handling], ["Leads today", t.leads], ["Visits booked", t.appointments]].map(([label, n]) => h("div", { class: "today-tile" }, h("strong", { text: String(n || 0) }), h("span", { class: "muted", text: label })))),
    h("p", { class: "hint", text: "Screens opened and actions taken, newest first, grouped by visit. Kept 90 days. Message text is never recorded." }),
    h("div", { class: "team-activity-list" }, ...sessionBlocks(h, r.events, actionText)),
    h("div", { class: "dialog-actions" },
      r.events.length >= 100 ? h("button", { type: "button", class: "btn", text: "Older", onclick: () => openActivity(m, r.events[r.events.length - 1].at) }) : null,
      h("button", { type: "button", class: "btn btn-primary", text: "Close", onclick: () => dlg.close() }))));
  if (!dlg.open) dlg.showModal();
}


/** On a CRM dealer's team: someone from AutoPulse CRM (only Connect role / departments / on-off set here). */
/** Who a person is, on a team rebuilt in Connect and synced with AutoPulse CRM again. */
const ORIGIN_LABEL = { connect: "Connect only", merged: "CRM & Connect", crm: "CRM only" };
const fromCrm = (m) => Boolean(data?.crm && m && m.source !== "connect");

function ago(ts) {
  if (!ts) return "Never";
  const mins = Math.round((Date.now() - ts) / 60_000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} h ago`;
  return new Date(ts).toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" });
}

function statusOf(m) {
  if (m.removedInCrm) return ["Removed in AutoPulse CRM", "promo"];
  if (m.disabled) return ["Turned off", "promo"];
  if (m.invited) return ["Invite sent", "unreplied"];
  if (m.mustChangePassword) return ["Temporary password", "human"];
  return ["Active", "known"];
}

/** Can the signed-in person change this row? Owners/admins: everyone but the owner row; managers: agents. */
function mayChange(m) {
  if (!data.you.canManage || m.role === "owner" || m.id === data.you.id) return false;
  return data.you.role !== "manager" || m.role === "agent";
}

function paintTeam() {
  const { $, h } = ctx;
  const chips = (items) => (items.length ? h("div", { class: "chips" }, ...items.map((t) => h("span", { class: "tag", text: t }))) : h("span", { class: "muted", text: "—" }));
  $("team-body").replaceChildren(...data.team.map((m) => {
    const [status, tone] = statusOf(m);
    const acts = [];
    if (mayChange(m) && fromCrm(m)) {
      // CRM team: Connect role / departments, and on / off in Connect only.
      if (!m.removedInCrm) {
        acts.push(h("button", { type: "button", class: "btn btn-sm", text: "Edit", onclick: () => openMember(m) }));
        acts.push(h("button", { type: "button", class: "btn btn-sm", text: m.disabled ? "Turn on" : "Turn off", onclick: () => rowAction(m, "toggle") }));
      }
      // Kept their Connect password when the dealership was reconnected to AutoPulse CRM: still reset here.
      if (m.signInWith === "connect") acts.push(h("button", { type: "button", class: "btn btn-sm", text: "New temporary password", onclick: () => rowAction(m, "password") }));
    } else if (m.role === "owner" && data.you.role === "admin" && (data.signInHere || m.signInWith === "connect")) {
      // Disconnected from AutoPulse CRM: only AutoPulse resets the dealership's own account.
      acts.push(h("button", { type: "button", class: "btn btn-sm", text: "New temporary password", onclick: () => rowAction(m, "password") }));
    } else if (mayChange(m)) {
      acts.push(h("button", { type: "button", class: "btn btn-sm", text: "Edit", onclick: () => openMember(m) }));
      const more = h("select", { class: "btn btn-sm", "aria-label": `More for ${m.name}` },
        h("option", { value: "", text: "More…" }),
        // A CRM person signs in with their CRM password unless sign-in is disconnected (or they kept a Connect one).
        !m.fromCrm || data.signInHere || m.signInWith === "connect" ? h("option", { value: "password", text: "New temporary password" }) : null,
        m.invited ? h("option", { value: "invite", text: "Resend invite e-mail" }) : null,
        h("option", { value: "toggle", text: m.disabled ? "Turn on" : "Turn off" }),
        h("option", { value: "remove", text: "Remove from team" }));
      more.addEventListener("change", () => { const v = more.value; more.value = ""; rowAction(m, v); });
      acts.push(more);
    }
    return h("tr", {},
      h("td", {}, h("div", { class: "who" }, h("strong", { text: m.name + (m.id === data.you.id ? " (you)" : "") }), h("small", { text: [m.title, m.email].filter(Boolean).join(" · ") }),
        data.crm && data.merged && ORIGIN_LABEL[m.origin] ? h("span", { class: `src-pill ${m.origin === "connect" ? "connect" : "crm"}`, text: ORIGIN_LABEL[m.origin] })
          : data.crm ? h("span", { class: `src-pill ${fromCrm(m) ? "crm" : "connect"}`, text: fromCrm(m) ? "From AutoPulse CRM" : m.fromCrm ? "From CRM · managed here" : "Connect only" }) : null,
        m.signInWith === "connect" ? h("span", { class: "src-pill connect", text: "Signs in with Connect password", "data-tip": "Kept their Connect password when the dealership was reconnected to AutoPulse CRM. Their CRM password does not sign them in to Connect." }) : null)),
      h("td", {}, h("span", { class: `tag role-${m.role}`, text: ROLE_LABEL[m.role], "data-tip": m.roleSetInConnect ? "Set in Connect (overrides the AutoPulse CRM role)" : m.source === "crm" ? "From the AutoPulse CRM role's permissions" : "" }),
        m.crmRole ? h("small", { class: "crm-role", text: `CRM: ${m.crmRole}`, "data-tip": "This person's role in AutoPulse CRM" }) : null),
      h("td", {}, m.role === "owner" ? h("span", { class: "muted", text: "All" }) : chips(m.departments.map(deptLabel))),
      h("td", {}, m.role === "owner" ? h("span", { class: "muted", text: "All" }) : chips((m.stores || []).map(storeName))),
      h("td", {}, h("span", { class: `tag ${tone}`, text: status })),
      activityCell(m),
      h("td", {}, h("div", { class: "row-acts" }, ...acts)));
  }));
}

function checks(node, items, chosen, name) {
  const { h } = ctx;
  node.replaceChildren(...items.map((item) => h("label", { class: "check" },
    h("input", { type: "checkbox", name, value: String(item.id), ...(chosen.includes(item.id) ? { checked: true } : {}) }), item.label || item.name)));
}

function paintMethod() {
  const { $ } = ctx;
  const method = $("member-form").querySelector("[name=method]:checked")?.value;
  $("member-password-field").hidden = method !== "temp";
}

function openMember(member) {
  const { $ } = ctx;
  editing = member;
  const form = $("member-form");
  form.reset();
  showErr("member-error", "");
  $("member-title").textContent = member ? `Edit ${member.name}` : "Add person";
  $("member-submit").textContent = member ? "Save" : "Add person";
  for (const key of ["name", "email", "phone", "title"]) {
    form.elements[key].value = member?.[key] || "";
    // CRM people: name, e-mail and phone come from AutoPulse CRM.
    form.elements[key].disabled = fromCrm(member);
  }
  const roleSel = $("member-role");
  for (const opt of roleSel.options) opt.hidden = !data.roles.includes(opt.value);
  roleSel.value = member?.role && data.roles.includes(member.role) ? member.role : "agent";
  const offered = data.departments.filter((d) => data.storeDepartments.includes(d.id) || member?.departments.includes(d.id));
  checks($("member-departments"), offered, member?.departments || [], "departments");
  checks($("member-stores"), data.stores, member?.stores || (data.stores.length === 1 ? [data.stores[0].id] : []), "stores");
  // CRM person with Connect-only changes: one click back to what AutoPulse CRM says.
  let reset = document.getElementById("member-crm-reset");
  if (!reset) {
    reset = ctx.h("button", { type: "button", id: "member-crm-reset", class: "btn", text: "Use AutoPulse CRM settings" });
    reset.addEventListener("click", resetToCrm);
    $("member-submit").before(reset);
  }
  reset.hidden = !(fromCrm(member) && (member.roleSetInConnect || member.departmentsSetInConnect));
  reset.dataset.tip = "Role and departments go back to what AutoPulse CRM says";
  $("member-stores-set").hidden = Boolean(data.crm) || (data.stores.length < 2 && !member);
  $("member-access-set").hidden = Boolean(member);
  paintMethod();
  $("member-dialog").showModal();
}

function showSecret(title, text, value, member = null) {
  const { $, h } = ctx;
  $("secret-title").textContent = title;
  $("secret-text").textContent = text;
  $("secret-value").textContent = value;
  // A person with a temporary password: offer their one-page sign-in sheet (PDF) to share.
  let sheet = document.getElementById("secret-sheet");
  if (!sheet) {
    sheet = h("button", { type: "button", class: "btn", id: "secret-sheet", text: "Download sign-in sheet (PDF)" });
    $("secret-dialog").querySelector(".dialog-actions")?.prepend(sheet);
  }
  sheet.hidden = !member?.id || !member?.email;
  sheet.onclick = () => downloadSignInSheet(member, value);
  $("secret-dialog").showModal();
}

/** The person's sign-in sheet: the temporary password is sent once to make the PDF and is not kept anywhere. */
async function downloadSignInSheet(member, password) {
  const { toast, state } = ctx;
  try {
    const headers = { "Content-Type": "application/json", "X-CSRF-Token": state.csrf };
    if (state.sessionToken) headers["X-Session-Token"] = state.sessionToken;
    const res = await fetch(`/api/team/${encodeURIComponent(member.id)}/sign-in-sheet`, { method: "POST", credentials: "same-origin", headers, body: JSON.stringify({ password }) });
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      throw new Error(d.error || d.message || `Download failed (${res.status})`);
    }
    const name = /filename="([^"]+)"/.exec(res.headers.get("content-disposition") || "")?.[1] || "AutoPulse-Connect-sign-in.pdf";
    const a = document.createElement("a");
    a.href = URL.createObjectURL(await res.blob());
    a.download = name;
    document.body.append(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  } catch (error) {
    toast(error.message, "error");
  }
}

async function saveMember(event) {
  event.preventDefault();
  const { $, api, toast } = ctx;
  const form = event.currentTarget;
  showErr("member-error", "");
  const fd = new FormData(form);
  const body = {
    name: String(fd.get("name") || "").trim(), email: String(fd.get("email") || "").trim(), phone: String(fd.get("phone") || "").trim(),
    title: String(fd.get("title") || "").trim(), role: fd.get("role"),
    departments: fd.getAll("departments"), stores: fd.getAll("stores").map(Number),
  };
  if (!body.stores.length && data.stores.length === 1) body.stores = [data.stores[0].id];
  if (data.crm) delete body.stores; // a CRM dealer is one store
  try {
    if (editing && fromCrm(editing)) {
      // CRM people: only the Connect role and departments are set here.
      await api(`/api/team/${editing.id}`, { method: "PATCH", body: { role: body.role, departments: body.departments } });
      $("member-dialog").close();
      toast("Saved in Connect (AutoPulse CRM is not changed)", "success");
    } else if (editing) {
      await api(`/api/team/${editing.id}`, { method: "PATCH", body });
      $("member-dialog").close();
      toast("Saved", "success");
    } else {
      const result = await api("/api/team", { method: "POST", body: { ...body, method: fd.get("method"), password: String(fd.get("password") || "") } });
      $("member-dialog").close();
      if (result.temporaryPassword) {
        showSecret("Temporary password", `${result.member.name} signs in with ${result.member.email} and this password, then chooses their own.`, result.temporaryPassword, result.member);
      } else {
        toast(`Invite e-mailed to ${result.member.email}`, "success");
      }
    }
    loadTeam();
  } catch (error) {
    showErr("member-error", error.message);
  }
}

async function resetToCrm() {
  const { $, api, toast } = ctx;
  if (!editing) return;
  try {
    await api(`/api/team/${editing.id}`, { method: "PATCH", body: { role: null, departments: null } });
    $("member-dialog").close();
    toast(`${editing.name} follows AutoPulse CRM again`, "success");
    loadTeam();
  } catch (error) {
    showErr("member-error", error.message);
  }
}

async function rowAction(m, action) {
  const { api, toast, confirmDialog } = ctx;
  try {
    if (action === "password") {
      if (!await confirmDialog({ title: "New temporary password", text: `${m.name} is signed out and must use the new password, then choose their own.`, okLabel: "Make new password" })) return;
      const result = await api(`/api/team/${m.id}/password`, { method: "POST", body: {} });
      showSecret("New temporary password", m.email ? `${m.name} signs in with ${m.email} and this password.` : `${m.name} has no e-mail yet: add one with Edit so they can sign in.`, result.temporaryPassword, m);
    } else if (action === "invite") {
      await api(`/api/team/${m.id}/invite`, { method: "POST", body: {} });
      toast(`Invite e-mailed again to ${m.email}`, "success");
    } else if (action === "toggle") {
      if (!m.disabled && !await confirmDialog({ title: `Turn off ${m.name}?`, text: fromCrm(m)
        ? "They are signed out of AutoPulse Connect and can't sign in to it until turned on again. Chats they hold go back to the team. Nothing changes in AutoPulse CRM."
        : "They are signed out and cannot sign in until turned on again. Chats they hold go back to the team.", okLabel: "Turn off" })) return;
      await api(`/api/team/${m.id}`, { method: "PATCH", body: { disabled: !m.disabled } });
      toast(m.disabled ? `${m.name} is on again` : `${m.name} is turned off`, "success");
    } else if (action === "remove") {
      if (!await confirmDialog({ title: `Remove ${m.name}?`, text: "Their account is deleted and chats they hold go back to the team. Their messages stay in the chats.", okLabel: "Remove" })) return;
      await api(`/api/team/${m.id}`, { method: "DELETE" });
      toast(`${m.name} removed`, "success");
    } else return;
    loadTeam();
  } catch (error) {
    toast(error.message, "error");
  }
}

function paintDepartments() {
  const { $ } = ctx;
  checks($("departments-checks"), data.departments, data.storeDepartments, "enabled");
  const can = data.you.canManage;
  // CRM dealer: each person's departments come from AutoPulse CRM; only chat routing is set here.
  for (const input of $("departments-checks").querySelectorAll("input")) input.disabled = !can || Boolean(data.crm);
  $("route-chats").checked = data.routeChats !== false;
  $("route-chats").disabled = !can;
  $("departments-save").hidden = !can;
}

async function saveDepartments(event) {
  event.preventDefault();
  const { api, toast } = ctx;
  showErr("departments-error", "");
  const enabled = new FormData(event.currentTarget).getAll("enabled");
  try {
    const res = await api("/api/dealership/departments", { method: "POST", body: { enabled, routeChats: ctx.$("route-chats").checked } });
    data.routeChats = res.routeChats;
    if (data.crm) { toast(res.routeChats ? "New chats are routed to the team" : "New chats wait in the queue", "success"); return; }
    await saveRouting();
    data.storeDepartments = res.enabled;
    toast("Departments saved. The website chat shows them from the next visit.", "success");
  } catch (error) {
    showErr("departments-error", error.message);
  }
}
