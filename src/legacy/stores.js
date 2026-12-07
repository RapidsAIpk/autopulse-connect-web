// PORTED by scripts/port-legacy.mjs from autopulse-connect-hub/public/assets/stores.js — edit the port script, not this file.
import { legacyFetch } from "@/lib/legacyFetch";
import { openStoreBilling } from "./billing.js";
// AutoPulse admin screens: Stores (list, filters, CSV, import, add, password, delete, log in as dealer),
// the "Back to admin" banner, the outside-services log (Activity) and global settings (Settings → AutoPulse site).
let ctx = null;
const t = { page: 1, perPage: 25, filters: {} };
const out = { page: 1, perPage: 50 };

// Dealer types: a Connect dealer, or a CRM dealer that is "CRM only" until we turn Connect on ("CRM & Connect").
const TYPE_CLASS = { connect: "src-twilio", crm_connect: "src-website", crm_only: "src-sms" };
const TYPE_TIP = {
  connect: "Lives only in AutoPulse Connect. Its owner and team sign in here.",
  crm_connect: "An AutoPulse CRM dealer that also uses Connect. Its staff sign in with their CRM login.",
  crm_only: "An AutoPulse CRM dealer that isn't subscribed to Connect. Its staff can't sign in here; you can still open it. Subscribe it in Actions.",
};

export function initStores(deps) {
  ctx = deps;
  const { $ } = ctx;
  const form = $("stores-filters");
  form?.addEventListener("submit", (e) => {
    e.preventDefault();
    t.filters = Object.fromEntries([...new FormData(form)].filter(([, v]) => v));
    t.page = 1;
    loadStores();
  });
  form?.querySelector("[data-reset]")?.addEventListener("click", () => {
    form.reset();
    t.filters = {};
    t.page = 1;
    loadStores();
  });
  $("stores-per-page")?.addEventListener("change", (e) => { t.perPage = Number(e.target.value); t.page = 1; loadStores(); });
  const paintAccess = () => { $("store-add-password-field").hidden = $("store-add-access").value !== "temp"; };
  $("store-add-access")?.addEventListener("change", paintAccess);
  $("stores-add-btn")?.addEventListener("click", () => { $("store-add-form").reset(); paintAccess(); showErr("store-add-error", ""); $("store-add-dialog").showModal(); });
  $("store-add-cancel")?.addEventListener("click", () => $("store-add-dialog").close());
  $("store-add-form")?.addEventListener("submit", addStore);
  $("stores-import-file")?.addEventListener("change", importCsv);
  $("impersonation-return")?.addEventListener("click", backToAdmin);
  $("out-service")?.addEventListener("change", () => { out.page = 1; loadOutbound(); });
  $("out-failed")?.addEventListener("change", () => { out.page = 1; loadOutbound(); });
  $("site-form")?.addEventListener("submit", saveSite);
  $("site-logo-light-input")?.addEventListener("change", (e) => uploadLogo(e, "light"));
  $("site-logo-dark-input")?.addEventListener("change", (e) => uploadLogo(e, "dark"));
}

function showErr(id, message) {
  const node = ctx.$(id);
  if (!node) return;
  node.textContent = message || "";
  node.hidden = !message;
}

const query = (extra = {}) => new URLSearchParams(Object.entries({ ...t.filters, page: t.page, perPage: t.perPage, ...extra }).filter(([, v]) => v !== "" && v != null)).toString();

function pager(node, page, perPage, total, go) {
  const { h } = ctx;
  const pages = Math.max(1, Math.ceil(total / perPage));
  const nums = [];
  for (let p = Math.max(1, page - 2); p <= Math.min(pages, page + 2); p += 1) nums.push(p);
  node.replaceChildren(
    h("button", { type: "button", class: "btn btn-sm", disabled: page <= 1, onclick: () => go(page - 1), "aria-label": "Previous page" }, "←"),
    ...nums.map((p) => h("button", { type: "button", class: `btn btn-sm${p === page ? " btn-primary" : ""}`, onclick: () => go(p) }, String(p))),
    h("button", { type: "button", class: "btn btn-sm", disabled: page >= pages, onclick: () => go(page + 1), "aria-label": "Next page" }, "→"),
  );
}

// ---------- Stores ----------

export async function loadStores() {
  const { $, h, api, toast } = ctx;
  let data;
  try {
    data = await api(`/api/admin/stores?${query()}`);
  } catch (error) {
    toast(error.message, "error");
    return;
  }
  $("stores-csv").href = `/api/admin/stores/export?${query({ page: "", perPage: "" })}`;
  const body = $("stores-body");
  body.replaceChildren(...(data.items.length ? data.items.map((s) => h("tr", {},
    h("td", {}, h("strong", { text: s.name || "—" }), controlBadges(s)),
    h("td", { class: "muted", text: s.website || "—" }),
    h("td", {}, h("span", { class: `source-tag ${TYPE_CLASS[s.type] || ""}`, text: s.kindLabel, "data-tip": s.crmDisconnected ? `An AutoPulse CRM dealer that also uses Connect. Disconnected from the CRM: ${partsText(s.crmParts)}.` : TYPE_TIP[s.type] || "" }),
      s.test ? h("span", { class: "source-tag src-demo type-test", text: "Test", "data-tip": "A store for testing. Real dealers never get its e-mails. It can't be deleted." }) : null,
      s.crmDisconnected ? h("span", { class: "source-tag type-disconnected", text: allPartsOff(s.crmParts) ? "Disconnected from CRM" : "Partly disconnected from CRM", "data-tip": `Still an AutoPulse CRM dealer. Managed in Connect instead of the CRM: ${partsText(s.crmParts)}. Change it under Actions → AutoPulse CRM connection.` }) : null),
    h("td", { text: s.contactName || "—" }),
    h("td", {}, s.email ? h("a", { href: `mailto:${s.email}`, text: s.email }) : "—"),
    h("td", { text: s.phone || "—" }),
    h("td", {}, h("span", {
      class: `tag ${s.subscribed ? "known" : "tag-warn"}`,
      text: s.subscribed ? "Subscribed" : "Unsubscribed",
      "data-tip": s.subscribed
        ? `Can use AutoPulse Connect${s.subscription?.since ? ` · since ${new Date(s.subscription.since).toLocaleDateString()}` : ""}`
        : "Can't use AutoPulse Connect: no sign-in for the dealer's team, website chat off. Subscribe in Actions.",
    }), billingLine(s)),
    h("td", { text: String(s.leads) }),
    h("td", {}, actionsFor(s)),
  )) : [h("tr", {}, h("td", { colspan: "9", class: "muted records-empty", text: "No dealers match these filters." }))]));
  const from = data.total ? (data.page - 1) * data.perPage + 1 : 0;
  $("stores-count").textContent = data.total ? `Showing ${from} to ${Math.min(data.page * data.perPage, data.total)} of ${data.total} dealers` : "No dealers";
  pager($("stores-pager"), data.page, data.perPage, data.total, (p) => { t.page = p; loadStores(); });
}

/**
 * The same Actions menu on every store. What a store cannot do is greyed out, and hovering it says why.
 * (A native <select> cannot show a reason on one option, so this is a small menu of buttons.)
 */
function storeActions(s) {
  // Same rules as the server. Unsubscribed stores: admins can still open them and log in as them; the dealer can't.
  const crm = s.kind === "crm", hasOwner = Boolean(s.owner);
  const ownerOff = s.owner?.disabled ? "This dealer account is turned off, so no one can sign in as them." : "";
  const noAccount = "No one signs in to this store: it has no owner account. Use 'Open store in new tab'.";
  return [
    { key: "open", label: "Open store in new tab" },
    { key: "details", label: "Edit store details" },
    { key: "controls", label: "Store controls (switch AI, channels, features on/off)" },
    { key: "billing", label: "Billing & payments" },
    { key: "guide", label: "Download setup guide (PDF)", off: s.website ? "" : "This store has no website yet, so it has no chat code. Add the website first." },
    s.subscribed
      ? { key: "unsubscribe", label: "Unsubscribe (can't use Connect)", danger: true, off: s.billing?.mode === "stripe" && ["active", "trialing", "past_due"].includes(s.billing?.status) ? "This store pays by card. Cancel its subscription in Billing & payments." : "" }
      : { key: "subscribe", label: "Subscribe (can use Connect)" },
    crm
      ? { key: "crmLink", label: s.crmDisconnected ? "AutoPulse CRM connection (choose what is disconnected)" : "Disconnect from AutoPulse CRM (choose what)", off: s.subscribed || s.crmDisconnected ? "" : "Only CRM & Connect dealers can be disconnected. Subscribe it first." }
      : null,
    { key: "people", label: "Team & passwords", off: crm && !s.crmParts?.users ? "Its team signs in with AutoPulse CRM. Disconnect its users & team from the CRM to manage them here." : "" },
    { key: "login", label: "Log in as dealer", off: crm ? "" : !hasOwner ? noAccount : ownerOff },
    { key: "password", label: "Change password", off: crm ? (s.crmParts?.users ? "Use Team & passwords: give the person a temporary password there." : "AutoPulse CRM dealers change their password in AutoPulse CRM.") : hasOwner ? "" : noAccount },
    { key: "delete", label: "Delete store", danger: true, off: crm ? "AutoPulse CRM dealers are removed in AutoPulse CRM. Use Store controls to pause sign-in or chat." : s.test ? "Test stores are kept for testing and cannot be deleted." : "" },
  ].filter(Boolean);
}

/** What can be disconnected from AutoPulse CRM, one by one (same order and meaning as the server's crm-parts.ts). */
const CRM_PARTS = [
  ["users", "Users login & team", "Checked: the team is copied from AutoPulse CRM and signs in with CRM logins. Unchecked: the team is managed in Connect with Connect passwords; the CRM people are hidden, you create the owner below and the owner adds the team. Checking it again merges people by e-mail; use Sync team now to also add the people only in the CRM."],
  ["feed", "Feed", "Checked: Vehicles shows the AutoPulse CRM and Connect tabs, and the store picks which cars the AI suggests. Unchecked: only cars added in Connect, everywhere (Vehicles, website chat, AI replies, car pages)."],
  ["leads", "Leads", "Checked: leads are e-mailed to the CRM (ADF), chats get the IN CRM tag, CRM leads show in other dealerships. Unchecked: none of that; leads stay in Connect."],
  ["appointments", "Appointments", "Checked: appointments are e-mailed to the CRM (ADF). Unchecked: they stay in Connect."],
  ["profile", "Store profile", "Checked: name, chatbot name and website come from the CRM. Unchecked: copied once, then edited here (Edit store details)."],
];
const partsOff = (parts) => CRM_PARTS.filter(([k]) => parts?.[k]);
const allPartsOff = (parts) => partsOff(parts).length === CRM_PARTS.length;
const partsText = (parts) => partsOff(parts).map(([, label]) => label).join(", ") || "nothing";

/** POST that returns a file (a sign-in sheet PDF), saved by the browser. */
async function postDownload(url, body, fallbackName) {
  const { state } = ctx;
  const headers = { "Content-Type": "application/json", "X-CSRF-Token": state?.csrf || "" };
  try { const token = sessionStorage.getItem("autopulse.sessionToken"); if (token) headers["X-Session-Token"] = token; } catch {}
  const res = await fetch(url, { method: "POST", credentials: "same-origin", headers, body: JSON.stringify(body) });
  if (!res.ok) {
    const d = await res.json().catch(() => ({}));
    throw new Error(d.error || d.message || `Download failed (${res.status})`);
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(await res.blob());
  a.download = /filename="([^"]+)"/.exec(res.headers.get("content-disposition") || "")?.[1] || fallbackName;
  document.body.append(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

/**
 * The AutoPulse CRM connection form of a CRM & Connect dealer: checked = connected (comes from AutoPulse CRM),
 * unchecked = disconnected (managed in Connect instead); check everything to connect it fully again.
 * - Users login & team unchecked: the CRM people are hidden; the form makes the owner (temporary password + sign-in sheet).
 * - Users login & team checked again (resync): people made in Connect with a CRM person's e-mail are merged with them
 *   (each keeps the CRM password or their Connect one, as picked here); the others stay Connect only; people only in
 *   the CRM are not added.
 */
async function openCrmLink(s) {
  const { h, api, toast, confirmDialog } = ctx;
  let data;
  try {
    data = await api(`/api/admin/stores/${encodeURIComponent(s.id)}/crm-link`);
  } catch (error) {
    toast(error.message, "error");
    return;
  }
  let dialog = document.getElementById("crm-link-dialog");
  if (!dialog) {
    dialog = h("dialog", { id: "crm-link-dialog", class: "dialog" });
    document.body.append(dialog);
  }
  const was = data.parts || {};
  const inputs = {};
  const rows = CRM_PARTS.map(([k, label, help]) => {
    // Checked = connected (the API's parts say what is disconnected: true = off).
    inputs[k] = h("input", { type: "checkbox", checked: !was[k], "data-part": k });
    return h("label", { class: "ctl-row" }, inputs[k], h("span", {}, h("strong", { text: label }), h("em", { text: help })));
  });

  // The owner: made here while users & team is disconnected and the store has none. An owner copied from AutoPulse
  // CRM (the dealer account) is hidden when users & team is disconnected, so it doesn't count: a new owner is needed.
  const keptOwner = data.owner && !data.owner.crmCopy ? data.owner : null;
  const ownerName = h("input", { type: "text", name: "ownerName", maxlength: "80", placeholder: "Owner's full name", autocomplete: "off" });
  const ownerEmail = h("input", { type: "email", name: "ownerEmail", maxlength: "120", placeholder: "Owner's e-mail (they sign in with it)", autocomplete: "off" });
  const ownerBox = h("div", { class: "crm-people", hidden: true },
    h("h4", { class: "ctl-head", text: "Owner of this dealership" }),
    keptOwner
      ? h("p", { class: "hint", text: `${keptOwner.name} (${keptOwner.email}) is the owner. Give them a new temporary password in Team & passwords.` })
      : h("div", { class: "stack" },
        h("p", { class: "hint", text: "The team starts empty. Make the owner: they get a temporary password (shown once, with a sign-in sheet to share), choose their own at first sign-in, and add the rest of the team." }),
        ownerName, ownerEmail,
        h("p", { class: "hint crm-owner-required", text: "Required: Save stays off until the owner's name and a valid e-mail are entered." })));

  // Resync preview: merged / Connect only / CRM only, and the password choice for each merged person.
  const preview = data.mergePreview;
  const choice = {};
  const radio = (p, value, text) => {
    const input = h("input", { type: "radio", name: `crm-person-${p.id}`, value, checked: value === "crm" });
    input.addEventListener("change", () => { choice[p.id] = value; });
    return h("label", { class: "crm-choice" }, input, " ", text);
  };
  const mergedIds = new Set((preview?.merged || []).map((p) => p.id));
  const connectOnlyPeople = (data.people || []).filter((p) => !mergedIds.has(p.id));
  const nameList = (people) => people.map((p) => `${p.name || p.email}${p.owner ? " (owner)" : ""}`).join(", ");
  const count = (n, text) => h("span", { class: "crm-count" }, h("strong", { text: String(n) }), ` ${text}`);
  const resyncBox = h("div", { class: "crm-people crm-resync", hidden: true },
    h("h4", { class: "ctl-head", text: "What happens to the team" }),
    !preview
      ? h("p", { class: "callout", text: "AutoPulse CRM can't be reached right now, so the team can't be merged. Try again in a minute." })
      : h("div", { class: "stack" },
        h("div", { class: "crm-counts" },
          count(preview.merged.length, "merged (same e-mail in Connect and the CRM)"),
          count(preview.connectOnly, "Connect only (they stay)"),
          count(preview.crmOnly, "only in the CRM (not added, can't sign in)")),
        preview.merged.length
          ? h("p", { class: "hint", text: "For each merged person: CRM password = they sign in with AutoPulse CRM again. Keep Connect password = they keep their Connect one, and their CRM password does not sign them in to Connect." })
          : h("p", { class: "callout", text: "Nobody here has the same e-mail as a person in AutoPulse CRM for this dealership, so nobody will be merged. If someone should be, check their e-mail in the CRM (and that they are under this dealership) before saving." }),
        ...preview.merged.map((p) => {
          choice[p.id] = "crm";
          return h("div", { class: "crm-person" },
            h("span", {}, h("strong", { text: p.name || p.email }), h("small", { class: "muted", text: ` ${p.email}${p.owner ? " · owner" : ""}` })),
            h("span", { class: "crm-choices" }, radio(p, "crm", "CRM password"), p.hasConnectPassword ? radio(p, "connect", "Keep Connect password") : h("small", { class: "muted", text: "no Connect password yet" })));
        }),
        connectOnlyPeople.length ? h("p", { class: "hint", text: `Connect only: ${nameList(connectOnlyPeople)}.` }) : null));

  // Users & team disconnected and no owner yet: the owner must be made in the same Save (nobody could sign in otherwise).
  const needsOwner = () => !inputs.users.checked && !keptOwner;
  const ownerReady = () => ownerName.value.trim().length >= 2 && Boolean(ownerEmail.value.trim()) && ownerEmail.checkValidity();
  const paint = () => {
    const ownerAppears = !inputs.users.checked && ownerBox.hidden;
    ownerBox.hidden = inputs.users.checked;
    if (ownerAppears && needsOwner()) { ownerBox.scrollIntoView({ behavior: "smooth", block: "nearest" }); ownerName.focus({ preventScroll: true }); }
    save.disabled = needsOwner() && !ownerReady();
    save.title = save.disabled ? "Enter the owner's name and e-mail first" : "";
    const showResync = was.users && inputs.users.checked;
    const appears = showResync && resyncBox.hidden;
    resyncBox.hidden = !showResync;
    if (appears) resyncBox.scrollIntoView({ behavior: "smooth", block: "nearest" }); // it opens under the rows: bring it into view
  };
  for (const k of Object.keys(inputs)) inputs[k].addEventListener("change", paint);
  ownerName.addEventListener("input", paint);
  ownerEmail.addEventListener("input", paint);
  const save = h("button", { type: "submit", class: "btn btn-primary" }, "Save");
  const form = h("form", { class: "stack", method: "dialog" },
    h("h3", { text: `AutoPulse CRM connection: ${s.name}` }),
    h("p", { class: "muted", text: "Checked = connected: it comes from AutoPulse CRM. Uncheck a part to manage it in Connect instead. Its chats, website chat and subscription stay as they are, and AutoPulse CRM itself is never changed. Check everything to connect it fully again." }),
    ...rows, ownerBox, resyncBox, actionsBox(),
    h("div", { class: "dialog-actions" }, h("button", { type: "button", class: "btn", onclick: () => dialog.close() }, "Cancel"), save));

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const parts = Object.fromEntries(CRM_PARTS.map(([k]) => [k, !inputs[k].checked])); // true = disconnected
    const off = CRM_PARTS.filter(([k]) => parts[k] && !was[k]);
    const on = CRM_PARTS.filter(([k]) => !parts[k] && was[k]);
    const makeOwner = needsOwner();
    if (makeOwner && !ownerReady()) { toast("Enter the owner's name and a valid e-mail", "warn"); return; }
    if (on.some(([k]) => k === "users") && !preview) { toast("AutoPulse CRM can't be reached, so the team can't be merged. Try again in a minute.", "error"); return; }
    if (!off.length && !on.length && !makeOwner) { dialog.close(); return; }
    const lines = [
      off.length ? `Disconnected from AutoPulse CRM: ${off.map(([, l]) => l).join(", ")}.${off.some(([k]) => k === "users") ? " Its people from the CRM are hidden and signed out now." : ""}` : "",
      on.length ? `From AutoPulse CRM again: ${on.map(([, l]) => l).join(", ")}. The CRM wins: changes made in Connect meanwhile (the store profile, team roles and departments of merged people) are replaced by what AutoPulse CRM has.` : "",
      on.some(([k]) => k === "users") && preview ? `${preview.merged.length} merged, ${preview.connectOnly} stay Connect only, ${preview.crmOnly} only in the CRM are not added.` : "",
      makeOwner ? `Owner: ${ownerName.value.trim()} (${ownerEmail.value.trim()}) with a temporary password.` : "",
    ].filter(Boolean);
    if (!await confirmDialog({ title: `Change ${s.name}'s AutoPulse CRM connection?`, text: lines.join("\n\n"), okLabel: "Save" })) return;
    save.disabled = true;
    try {
      const base = `/api/admin/stores/${encodeURIComponent(s.id)}`;
      const r = (off.length || on.length) ? await api(`${base}/crm-link`, { method: "POST", body: { parts, people: on.some(([k]) => k === "users") ? choice : undefined } }) : null;
      if (r) toast(!r.disconnected ? `${s.name} is fully connected to AutoPulse CRM again` : `${s.name}: managed in Connect now: ${partsText(r.parts)}`, "success");
      if (r) Object.assign(was, r.parts); // saved: a second Save (e.g. after fixing the owner's e-mail) only does what is left
      if (makeOwner) {
        let made;
        try {
          made = await api(`${base}/owner`, { method: "POST", body: { name: ownerName.value.trim(), email: ownerEmail.value.trim() } });
        } catch (error) {
          toast(`${r ? "Saved, but the owner" : "The owner"} could not be made: ${error.message} Fix it and press Save again.`, "error");
          loadStores();
          return;
        }
        showOwnerSecret(s, made);
      } else if (r && on.some(([k]) => k === "users")) showResyncResult(s, r);
      else dialog.close();
      loadStores();
    } catch (error) {
      toast(error.message, "error");
    } finally {
      if (dialog.contains(save)) paint();
    }
  });
  dialog.replaceChildren(form);
  paint();
  if (!dialog.open) dialog.showModal();

  /** A button that only works once the dealer's name is typed (for the two resets). */
  function typedConfirm(label, run) {
    const typed = h("input", { type: "text", autocomplete: "off", placeholder: `Type ${s.name} to confirm` });
    const btn = h("button", { type: "button", class: "btn btn-danger", disabled: true }, label);
    const same = () => typed.value.trim().replace(/\s+/g, " ").toLowerCase() === String(s.name || "").trim().replace(/\s+/g, " ").toLowerCase();
    typed.addEventListener("input", () => { btn.disabled = !same(); });
    btn.addEventListener("click", async () => {
      if (!same()) return;
      btn.disabled = true;
      try { await run(typed.value); } finally { if (document.body.contains(btn)) btn.disabled = !same(); }
    });
    return h("div", { class: "crm-typed" }, typed, btn);
  }

  /**
   * Actions: Sync team now (copy the CRM team again, merge by e-mail), Reset and sync (Connect team deleted, everything
   * connected, the CRM team copied again), Simple reset (all of the dealer's Connect data deleted; the CRM is not touched).
   */
  function actionsBox() {
    const base = `/api/admin/stores/${encodeURIComponent(s.id)}`;
    const syncBtn = h("button", { type: "button", class: "btn" }, "Sync team now");
    syncBtn.addEventListener("click", () => openTeamSync());
    const fieldsBtn = h("button", { type: "button", class: "btn" }, "Show CRM fields (for AutoPulse)");
    fieldsBtn.addEventListener("click", () => openCrmFields());
    const resetAndSync = typedConfirm("Reset and sync", async (confirm) => {
      if (!await confirmDialog({ title: `Reset and sync ${s.name}?`, text: "Every part is connected to AutoPulse CRM again. Everyone on its Connect team is deleted and signed out: the owner made here, people added in Connect and merged people. Its whole team is then copied again from AutoPulse CRM (the dealer account is the owner) and signs in with CRM logins. Chats, leads, appointments and cars stay. AutoPulse CRM itself is not changed. This can't be undone.", okLabel: "Reset and sync" })) return;
      try {
        const r = await api(`${base}/crm-team-reset`, { method: "POST", body: { confirm } });
        toast(`${s.name} is back to its AutoPulse CRM team: ${r.removed} removed, ${(r.people || []).length} copied from the CRM`, "success");
        dialog.close();
        loadStores();
      } catch (error) { toast(error.message, "error"); }
    });
    const simpleReset = typedConfirm("Simple reset", async (confirm) => {
      if (!await confirmDialog({ title: `Simple reset of ${s.name}?`, text: "Deletes ALL of this dealer's data in Connect: chats and messages, calls, leads, appointments, customers, website visitors, cars added in Connect and its whole Connect team (signed out). Every part is connected again.\n\nKept: AutoPulse CRM (never changed), the website chat install, Facebook / Instagram, subscription & billing, ADF e-mail, store settings and the Activity log. The CRM team comes back by itself when the Team page is opened.\n\nThis can't be undone.", okLabel: "Delete everything" })) return;
      try {
        const r = await api(`${base}/connect-reset`, { method: "POST", body: { confirm } });
        toast(`${s.name} reset: ${r.chats} chats, ${r.leads} leads, ${r.appointments} appointments, ${r.cars} cars and ${r.people} people deleted`, "success");
        dialog.close();
        loadStores();
      } catch (error) { toast(error.message, "error"); }
    });
    return h("div", { class: "crm-people crm-actions" },
      h("h4", { class: "ctl-head", text: "Actions" }),
      h("div", { class: "crm-action" },
        h("p", { class: "hint", text: "Sync team now: reads the team in AutoPulse CRM again and puts everyone on the Team page: Connect only people stay, people with the same e-mail are merged (CRM & Connect) and people only in the CRM are added (CRM only, they sign in with their CRM login). Nothing is deleted." }),
        syncBtn),
      h("div", { class: "crm-action" },
        h("p", { class: "hint", text: "Which fields AutoPulse CRM keeps for this dealer's leads and appointments (names only, no customer data). Read-only." }),
        fieldsBtn),
      h("details", { class: "crm-action" },
        h("summary", { text: "Reset and sync" }),
        h("p", { class: "hint", text: "Back to how it was before it was ever disconnected: every part connected, its Connect team deleted (owner, people added here, merged people) and its whole team copied again from AutoPulse CRM. Chats, leads and cars stay." }),
        resetAndSync),
      h("details", { class: "crm-action crm-danger" },
        h("summary", { text: "Simple reset (delete all Connect data)" }),
        h("p", { class: "hint", text: "Deletes this dealer's chats, leads, appointments, customers, visitors, Connect cars and Connect team. Keeps AutoPulse CRM, the website chat install, Facebook / Instagram, subscription, ADF e-mail, store settings and the Activity log." }),
        simpleReset));
  }

  /** The CRM's lead and appointment field names (read-only, no values), to copy and send to AutoPulse. */
  async function openCrmFields() {
    let r;
    try { r = await api(`/api/admin/stores/${encodeURIComponent(s.id)}/crm-fields`); } catch (error) { toast(error.message, "error"); return; }
    const text = JSON.stringify(r, null, 2);
    const copy = h("button", { type: "button", class: "btn btn-primary" }, "Copy");
    copy.addEventListener("click", async () => {
      try { await navigator.clipboard.writeText(text); toast("Copied", "success"); } catch { toast("Could not copy: select the text and copy it", "error"); }
    });
    dialog.replaceChildren(h("div", { class: "stack" },
      h("h3", { text: `${s.name}: AutoPulse CRM fields` }),
      h("p", { class: "hint", text: "Field names and types of this dealer's leads and appointments in AutoPulse CRM. No customer data is shown." }),
      h("pre", { class: "crm-fields", text }),
      h("div", { class: "dialog-actions" }, h("button", { type: "button", class: "btn", onclick: () => dialog.close() }, "Close"), copy)));
    if (!dialog.open) dialog.showModal();
  }

  /** Sync team now: who is in both, who will be merged (with the password choice), Connect only and CRM only; then Apply. */
  async function openTeamSync() {
    const base = `/api/admin/stores/${encodeURIComponent(s.id)}`;
    let p;
    try { p = await api(`${base}/crm-team-sync`); } catch (error) { toast(error.message, "error"); return; }
    const picks = {};
    const person = (x, extra) => h("div", { class: "crm-person" },
      h("span", {}, h("strong", { text: x.name || x.email || "(no name)" }), h("small", { class: "muted", text: ` ${x.email || "no e-mail"}${x.owner ? " · owner" : ""}` })),
      extra || null);
    const section = (title, list, render, empty) => [h("h4", { class: "ctl-head", text: `${title} (${list.length})` }), ...(list.length ? list.map(render) : [h("p", { class: "hint", text: empty })])];
    const choose = (x) => {
      picks[x.id] = "crm";
      const opt = (value, text) => {
        const input = h("input", { type: "radio", name: `sync-person-${x.id}`, value, checked: value === "crm" });
        input.addEventListener("change", () => { picks[x.id] = value; });
        return h("label", { class: "crm-choice" }, input, " ", text);
      };
      return person(x, h("span", { class: "crm-choices" }, opt("crm", "CRM password"), x.hasConnectPassword ? opt("connect", "Keep Connect password") : h("small", { class: "muted", text: "no Connect password yet" })));
    };
    const apply = h("button", { type: "button", class: "btn btn-primary", disabled: !p.usersConnected }, "Apply sync");
    apply.addEventListener("click", async () => {
      apply.disabled = true;
      try {
        const r = await api(`${base}/crm-team-sync`, { method: "POST", body: { people: picks } });
        toast(`${s.name}: team synced with AutoPulse CRM`, "success");
        showSyncResult(s, r);
        loadStores();
      } catch (error) { toast(error.message, "error"); apply.disabled = false; }
    });
    dialog.replaceChildren(h("div", { class: "stack crm-people" },
      h("h3", { text: `${s.name}: sync team with AutoPulse CRM` }),
      p.usersConnected ? h("p", { class: "hint", text: "Sync adds everyone: Connect only people stay, people with the same e-mail are merged (CRM & Connect), people only in the CRM are added (CRM only)." })
        : h("p", { class: "callout", text: "Users login & team is disconnected, so nobody is merged. Connect it (check Users login & team and Save) to apply a sync." }),
      h("div", { class: "crm-counts" },
        count(p.inBoth.length, "in both"), count(p.toMerge.length, "to merge"), count(p.connectOnly.length, "Connect only"), count(p.crmOnly.length, "only in the CRM")),
      ...section("Will be merged (same e-mail)", p.toMerge, choose, "Nobody: no Connect person has the e-mail of a CRM person who isn't linked yet."),
      ...section("In both (From AutoPulse CRM)", p.inBoth, (x) => person(x, h("small", { class: "muted", text: x.signInWith === "connect" ? "Keeps Connect password" : "CRM password" })), "Nobody."),
      ...section("Connect only (they stay)", p.connectOnly, (x) => person(x, h("small", { class: "muted", text: "Connect password" })), "Nobody."),
      ...section("Only in the CRM (will be added, sign in with CRM login)", p.crmOnly, (x) => person(x, h("small", { class: "muted", text: "CRM password" })), "Nobody."),
      h("div", { class: "dialog-actions" }, h("button", { type: "button", class: "btn", onclick: () => dialog.close() }, "Close"), apply)));
  }

  /** After Sync team now: everyone on the team, in three groups. */
  function showSyncResult(store, r) {
    const people = r.people || [];
    const added = new Set((r.crmOnlyAdded || []).map((p) => p.id));
    const group = (kind) => people.filter((p) => p.kind === kind);
    const row = (p, tag) => h("div", { class: "crm-person" },
      h("span", {}, h("strong", { text: p.name || p.email }), h("small", { class: "muted", text: ` ${p.email || "no e-mail"}${p.owner ? " · owner" : ""}` })),
      h("small", { class: "muted", text: tag }));
    const list = (title, rows, tag) => [h("h4", { class: "ctl-head", text: `${title} (${rows.length})` }), ...(rows.length ? rows.map((p) => row(p, tag(p))) : [h("p", { class: "hint", text: "Nobody." })])];
    const both = group("merged"), crm = group("crm"), connect = group("connect");
    dialog.replaceChildren(h("div", { class: "stack crm-people" },
      h("h3", { text: `${store.name}: team synced with AutoPulse CRM` }),
      h("div", { class: "crm-counts" }, count(both.length, "CRM & Connect"), count(crm.length, "CRM only"), count(connect.length, "Connect only")),
      ...list("CRM & Connect (merged by e-mail)", both, (p) => p.signInWith === "connect" ? "Keeps Connect password" : "CRM password"),
      ...list("CRM only", crm, (p) => `${added.has(p.id) ? "Added now · " : ""}CRM password`),
      ...list("Connect only", connect, () => "Connect password"),
      h("div", { class: "dialog-actions" }, h("button", { type: "button", class: "btn btn-primary", onclick: () => dialog.close() }, "Done"))));
  }

  /** After users & team is connected again: who was merged with AutoPulse CRM, who stays Connect only, who was not added. */
  function showResyncResult(store, r, crmOnly = preview?.crmOnly ?? 0, title = "team merged with AutoPulse CRM") {
    const people = r.people || [];
    const merged = people.filter((p) => p.fromCrm);
    const connectOnly = people.filter((p) => !p.fromCrm);
    const row = (p, tag) => h("div", { class: "crm-person" },
      h("span", {}, h("strong", { text: p.name || p.email }), h("small", { class: "muted", text: ` ${p.email}${p.owner ? " · owner" : ""}` })),
      h("small", { class: "muted", text: tag }));
    dialog.replaceChildren(h("div", { class: "stack crm-people" },
      h("h3", { text: `${store.name}: ${title}` }),
      h("div", { class: "crm-counts" },
        count(merged.length, "merged"),
        count(connectOnly.length, "Connect only"),
        count(crmOnly, "only in the CRM (not added)")),
      h("h4", { class: "ctl-head", text: "Merged (From AutoPulse CRM)" }),
      ...(merged.length ? merged.map((p) => row(p, p.signInWith === "connect" ? "Keeps Connect password" : "Signs in with CRM password"))
        : [h("p", { class: "callout", text: "Nobody was merged: no one here has the same e-mail as a person in AutoPulse CRM for this dealership. Fix the e-mail in the CRM and they are merged at the next update (within a few minutes); open the Team page to see it." })]),
      h("h4", { class: "ctl-head", text: "Connect only (they stay)" }),
      ...(connectOnly.length ? connectOnly.map((p) => row(p, "Connect password")) : [h("p", { class: "hint", text: "Nobody." })]),
      h("div", { class: "dialog-actions" }, h("button", { type: "button", class: "btn btn-primary", onclick: () => dialog.close() }, "Done"))));
  }

  /** The owner's temporary password, shown once, with their sign-in sheet (PDF) to share. */
  function showOwnerSecret(store, made) {
    const sheet = h("button", { type: "button", class: "btn" }, "Download sign-in sheet (PDF)");
    sheet.addEventListener("click", () => postDownload(`/api/admin/stores/${encodeURIComponent(store.id)}/owner/sign-in-sheet`, { password: made.temporaryPassword }, "AutoPulse-Connect-sign-in.pdf").catch((error) => toast(error.message, "error")));
    dialog.replaceChildren(h("div", { class: "stack" },
      h("h3", { text: `Owner of ${store.name} created` }),
      h("p", { text: `${made.owner.name} signs in at Connect with ${made.owner.email} and this temporary password, then chooses their own. It is shown only now.` }),
      h("div", { class: "secret-box" }, h("code", { class: "secret-value", text: made.temporaryPassword })),
      h("div", { class: "dialog-actions" }, sheet, h("button", { type: "button", class: "btn btn-primary", onclick: () => dialog.close() }, "Done"))));
  }
}

/** Under the Subscribed tag: how the store pays (card / manual) and until when. */
function billingLine(s) {
  const { h } = ctx;
  const b = s.billing;
  if (!b) return null;
  const date = (ms) => new Date(ms).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
  const ymd = (d) => date(Date.parse(`${d}T12:00:00`));
  let text = "";
  if (b.mode === "stripe") {
    text = b.status === "past_due" ? "Card · payment failed" : ["active", "trialing"].includes(b.status) ? `Card · ${b.cancelAtPeriodEnd ? "ends" : "paid to"} ${b.currentPeriodEnd ? date(b.currentPeriodEnd) : "—"}` : `Card · ${b.status === "canceled" ? "cancelled" : "not paid"}`;
  } else if (b.mode === "manual") {
    text = b.status === "canceled" ? "Manual · ended" : b.endsOn ? `Manual · until ${ymd(b.endsOn)}` : b.trialEndsOn ? `Trial · until ${ymd(b.trialEndsOn)}` : "Manual · no end date";
  }
  return text ? h("div", { class: "hint billing-line", text }) : null;
}

async function setSubscribed(s, on) {
  const { api, toast, confirmDialog } = ctx;
  const crm = s.kind === "crm";
  const ok = await confirmDialog(on
    ? { title: `Subscribe ${s.name}?`, text: `It can use AutoPulse Connect: ${crm ? "its staff sign in with their AutoPulse CRM login" : "its owner and team can sign in"}, and its website chat works.`, okLabel: "Subscribe" }
    : { title: `Unsubscribe ${s.name}?`, text: `It can't use AutoPulse Connect: ${crm ? "its staff are signed out now" : "its owner and team are stopped"}, and its website chat shows 'Chat is not available'. Its chats and leads stay; you can still open it.${s.billing?.mode === "manual" ? " Its manual subscription is ended." : ""}`, okLabel: "Unsubscribe" });
  if (!ok) return;
  try {
    const r = await api(`/api/admin/stores/${encodeURIComponent(s.id)}/subscription`, { method: "POST", body: { subscribed: on } });
    toast(on ? `${s.name} is subscribed` : `${s.name} is unsubscribed${r.signedOut ? ` · ${r.signedOut} signed out` : ""}`, "success");
    loadStores();
  } catch (error) {
    toast(error.message, "error");
  }
}

function closeRowMenus(except) {
  for (const d of document.querySelectorAll("details.row-actions[open]")) if (d !== except) d.open = false;
  // A menu whose row was redrawn while it was open has nothing to go back to.
  for (const m of document.querySelectorAll("body > .row-actions-menu")) if (!m.owner?.isConnected) m.remove();
}

function actionsFor(s) {
  const { h } = ctx;
  const items = storeActions(s);
  const list = h("div", { class: "row-actions-menu", role: "menu" }, ...items.map((a) => {
    const b = h("button", { type: "button", role: "menuitem", class: `row-actions-item${a.danger ? " danger" : ""}${a.off ? " is-disabled" : ""}`, text: a.label, "data-act": a.key });
    if (a.off) { b.setAttribute("aria-disabled", "true"); b.dataset.tip = a.off; }
    return b;
  }));
  const box = h("details", { class: "row-actions" },
    h("summary", { class: "btn row-actions-btn", "aria-label": `Actions for ${s.name}`, "data-tip": "What to do with this store", text: "Actions" }), list);
  list.owner = box;
  box.addEventListener("toggle", () => {
    if (!box.open) { box.append(list); return; }
    closeRowMenus(box);
    // Lifted out of the table while open: the sticky Actions column would otherwise paint over it.
    document.body.append(list);
    // Fixed position so the table's scroll box never cuts it off; open upwards near the bottom of the window.
    const r = box.querySelector("summary").getBoundingClientRect();
    list.style.top = list.style.bottom = "";
    list.style.right = `${Math.max(6, innerWidth - r.right)}px`;
    const below = innerHeight - r.bottom;
    if (below < list.offsetHeight + 12 && r.top > below) list.style.bottom = `${innerHeight - r.top + 4}px`;
    else list.style.top = `${r.bottom + 4}px`;
  });
  list.addEventListener("click", (e) => {
    const b = e.target.closest("button[data-act]");
    if (!b || b.getAttribute("aria-disabled") === "true") return;
    box.open = false;
    const action = b.dataset.act;
    if (action === "open") openStore(s, "dashboard"); // you, as admin, viewing this store
    if (action === "details") openStore(s, "settings-dealership");
    if (action === "controls") openControls(s);
    if (action === "login") loginAs(s);
    if (action === "password") changePassword(s);
    if (action === "delete") deleteStore(s);
    if (action === "billing") openStoreBilling(s);
    if (action === "guide") downloadFile(`/api/admin/stores/${encodeURIComponent(s.id)}/setup-guide`, "AutoPulse-Setup-Guide.pdf", ctx.toast);
    if (action === "crmLink") openCrmLink(s);
    if (action === "people") openStore(s, "staff"); // that store's Team page, in a new tab
    if (action === "subscribe") setSubscribed(s, true);
    if (action === "unsubscribe") setSubscribed(s, false);
  });
  return box;
}

// Close an open Actions menu on an outside click, Escape, or when the page scrolls under it.
document.addEventListener("click", (e) => { if (!e.target.closest?.("details.row-actions, .row-actions-menu")) closeRowMenus(); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeRowMenus(); });
addEventListener("scroll", () => closeRowMenus(), true);

// ---------- Store controls (AutoPulse admins switch parts of one dealership off) ----------
const CONTROL_INFO = {
  chat: ["Website chat", "Off: the chat bubble disappears from the dealer's website within about 5 minutes. Their website code stays as it is.", "Chat off"],
  ai: ["AI replies", "Off: the AI stops answering on every channel (website, WhatsApp, SMS, Messenger); the team answers everything.", "AI off"],
  signin: ["Dealer sign-in", "Off: the dealer and their team cannot use the inbox (they see that AutoPulse paused access). Nothing is deleted; you can still log in as them.", "Sign-in paused"],
  tracking: ["Visitor tracking", "Off: visitor tracking is forced off on their website, whatever the store chose.", "Tracking off"],
  whatsapp: ["WhatsApp", "Off: no AI or staff messages; chats hidden from their Inbox (kept); no WhatsApp button in the website chat.", "WhatsApp off"],
  sms: ["SMS", "Off: no AI or staff texts; SMS chats hidden from their Inbox (kept).", "SMS off"],
  messenger: ["Messenger", "Off: no AI or staff messages; chats hidden (kept); no Messenger button in the website chat.", "Messenger off"],
  instagram: ["Instagram", "Off: no AI or staff messages; chats hidden (kept); no Instagram button in the website chat.", "Instagram off"],
};
Object.assign(CONTROL_INFO, {
  aiWebsite: ["AI on website chat", "Off: the AI stops answering in the website chat. The team still replies there.", "Website AI off"],
  aiWhatsapp: ["AI on WhatsApp", "Off: the AI stops answering on WhatsApp. The team still replies there.", "WhatsApp AI off"],
  aiSms: ["AI on SMS", "Off: the AI stops answering texts. The team still replies there.", "SMS AI off"],
  aiMessenger: ["AI on Messenger", "Off: the AI stops answering on Messenger. The team still replies there.", "Messenger AI off"],
  aiInstagram: ["AI on Instagram", "Off: the AI stops answering on Instagram. The team still replies there.", "Instagram AI off"],
  popups: ["Pop-ups", "Off: no pop-up greetings or attention messages on the dealer's website. The chat bubble stays.", "Pop-ups off"],
  cars: ["Cars tab and car pages", "Off: no Cars tab or 'All cars' link in the website chat; AutoPulse car pages send visitors to the dealer's own website.", "Car pages off"],
  booking: ["Booking a visit", "Off: customers can't book a visit from the website chat (the team can still book one from the Inbox).", "Booking off"],
  invites: ["Team invites", "Off: the dealer can't add or invite team members. People already on the team keep working.", "Invites off"],
});
const CHANNEL_KEYS = ["whatsapp", "sms", "messenger", "instagram"];
// Channel table in Store controls: [label, channel switch, AI switch].
const CHANNEL_ROWS = [["Website chat", "chat", "aiWebsite"], ["WhatsApp", "whatsapp", "aiWhatsapp"], ["SMS", "sms", "aiSms"], ["Messenger", "messenger", "aiMessenger"], ["Instagram", "instagram", "aiInstagram"]];

function controlBadges(s) {
  const { h } = ctx;
  const off = Object.keys(CONTROL_INFO).filter((k) => s.controls && s.controls[k] === false);
  const badges = [
    ...(s.controls?.adfLive ? [h("span", { class: "tag known", text: "ADF live", "data-tip": "Lead e-mails go to the dealer's CRM" })] : []),
    ...off.map((k) => h("span", { class: "tag tag-warn", text: CONTROL_INFO[k][2] })),
  ];
  return badges.length ? h("div", { class: "ctl-badges" }, ...badges) : null;
}

async function openControls(s) {
  const { h, api, toast, confirmDialog } = ctx;
  let data;
  try {
    data = await api(`/api/admin/stores/${encodeURIComponent(s.id)}/controls`);
  } catch (error) {
    toast(error.message, "error");
    return;
  }
  let dialog = document.getElementById("controls-dialog");
  if (!dialog) {
    dialog = h("dialog", { id: "controls-dialog", class: "dialog" });
    document.body.append(dialog);
  }
  const inputs = {};
  const row = ([k, [label, help]]) => {
    inputs[k] = h("input", { type: "checkbox", checked: data.controls[k] !== false });
    return h("label", { class: "ctl-row" }, inputs[k], h("span", {}, h("strong", { text: label }), h("em", { text: help })));
  };
  const entries = Object.entries(CONTROL_INFO);
  // Lead e-mails (ADF): off = test mode (AutoPulse's test inbox); on = the dealer's CRM gets real leads.
  inputs.adfLive = h("input", { type: "checkbox", checked: data.controls.adfLive === true });
  const adfTo = (data.adfEmails || []).join(", ");
  const testBtn = h("button", { type: "button", class: "btn btn-sm", disabled: !adfTo }, "Send a test ADF lead");
  testBtn.addEventListener("click", async () => {
    testBtn.disabled = true;
    try {
      const r = await api(`/api/admin/stores/${encodeURIComponent(s.id)}/adf-test`, { method: "POST", body: {} });
      toast(r.mode === "test" ? `Test ADF lead sent to the test inbox (instead of ${r.intended.join(", ")})` : `Test ADF lead sent to ${r.recipients.join(", ")}`, "success");
    } catch (error) {
      toast(error.message, "error");
    } finally {
      testBtn.disabled = false;
    }
  });
  const pick = (keys) => keys.map((k) => entries.find(([x]) => x === k)).filter(Boolean).map(row);
  // Why it is off, in the admin's words: the dealer's team sees it in the ⚠ popup and Settings → Subscription & features.
  const notes = {};
  const note = (k, what) => {
    notes[k] = h("input", { type: "text", class: "ctl-note", maxlength: "300", value: data.controls.notes?.[k] || "", placeholder: `Note for the dealer: why ${what} is off (optional)` });
    return notes[k];
  };
  // Channels: "Channel" off = nothing in or out there; "AI" off = only the AI stops, the team still replies.
  const sw = (k, label) => {
    inputs[k] = h("input", { type: "checkbox", checked: data.controls[k] !== false, "aria-label": label });
    return h("label", { class: "switch", "data-tip": `${CONTROL_INFO[k][0]}. ${CONTROL_INFO[k][1]}` }, inputs[k], h("span", { class: "switch-track" }, h("span", { class: "switch-thumb" })));
  };
  const table = h("table", { class: "ctl-table" },
    h("thead", {}, h("tr", {}, h("th", { text: "Channel" }), h("th", { text: "On", "data-tip": "Off: nothing goes in or out on this channel" }), h("th", { text: "AI replies", "data-tip": "Off: the AI stops here; the team still replies" }))),
    h("tbody", {}, ...CHANNEL_ROWS.map(([label, ch, ai]) => h("tr", {}, h("td", { text: label }), h("td", {}, sw(ch, `${label} on`)), h("td", {}, sw(ai, `AI on ${label}`))))));
  const paintTable = () => {
    for (const [, ch, ai] of CHANNEL_ROWS) {
      const off = !inputs.ai.checked || !inputs[ch].checked;
      inputs[ai].disabled = off;
      inputs[ai].closest(".switch").classList.toggle("is-disabled", off);
    }
  };
  const rows = [
    h("h4", { class: "ctl-head", text: "Access" }), ...pick(["signin"]), note("signin", "sign-in"),
    h("h4", { class: "ctl-head", text: "AI" }), ...pick(["ai"]), note("ai", "the AI"),
    h("h4", { class: "ctl-head", text: "Channels" }), table,
    h("p", { class: "hint", text: "On: the channel works. AI replies: off stops only the AI on that channel; the team can still reply." }),
    note("chat", "website chat"), note("channels", "a channel"),
    h("h4", { class: "ctl-head", text: "Website chat features" }), h("div", { class: "ctl-grid" }, ...pick(["popups", "cars", "booking", "tracking"])),
    h("h4", { class: "ctl-head", text: "Team" }), ...pick(["invites"]), note("features", "a feature (pop-ups, cars, booking, tracking, team invites)"),
    h("h4", { class: "ctl-head", text: "Subscription" }), note("subscription", "the subscription"),
    h("h4", { class: "ctl-head", text: "Lead e-mails (ADF)" }),
    h("label", { class: "ctl-row" }, inputs.adfLive, h("span", {}, h("strong", { text: "Send ADF leads to the dealer (live)" }),
      h("em", { text: adfTo
        ? `Off (test mode): new leads, appointments and car-sold alerts go to AutoPulse's test inbox, marked with the dealer's address. On: they go to ${adfTo}.`
        : "No ADF address is set for this dealership yet (Settings → E-mails & alerts while viewing it). Until then nothing can be sent live." }))),
    h("div", { class: "btn-row" }, testBtn, h("span", { class: "hint", text: "Uses the same test / live routing as real leads; the customer is named 'AutoPulse Test Lead - please delete'." })),
  ];
  paintTable();
  inputs.ai.addEventListener("change", paintTable);
  for (const [, ch] of CHANNEL_ROWS) inputs[ch].addEventListener("change", paintTable);
  const save = h("button", { type: "submit", class: "btn btn-primary" }, "Save controls");
  const form = h("form", { class: "stack", method: "dialog" },
    h("h3", { text: `Store controls: ${data.store.name}` }),
    h("p", { class: "muted", text: `${data.store.website || "No website"} · ${data.store.kind}. Ticked = on. Every change is in the audit log.` }),
    ...rows,
    data.controls.updatedAt ? h("p", { class: "hint", text: `Last changed ${new Date(data.controls.updatedAt).toLocaleString()}` }) : null,
    h("div", { class: "dialog-actions" }, h("button", { type: "button", class: "btn", onclick: () => dialog.close() }, "Cancel"), save));
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const body = Object.fromEntries(Object.keys(inputs).map((k) => [k, inputs[k].checked]));
    const turningOff = Object.keys(body).filter((k) => k !== "adfLive" && !body[k] && data.controls[k] !== false && !inputs[k].disabled);
    if (body.adfLive && !data.controls.adfLive && !await confirmDialog({ title: `Send real leads to ${data.store.name}?`, text: `From now on, new leads, appointments and car-sold alerts for this dealership are e-mailed to ${adfTo || "its ADF address"}. Other dealers stay in test mode.`, okLabel: "Switch ADF live" })) return;
    if (turningOff.length && !await confirmDialog({ title: `Switch off for ${data.store.name}?`, text: turningOff.map((k) => `${CONTROL_INFO[k][0]}: ${CONTROL_INFO[k][1]}`).join("\n\n"), okLabel: "Switch off" })) return;
    save.disabled = true;
    try {
      await api(`/api/admin/stores/${encodeURIComponent(s.id)}/controls`, { method: "POST", body: { ...body, notes: Object.fromEntries(Object.entries(notes).map(([k, el]) => [k, el.value.trim()])) } });
      dialog.close();
      toast("Store controls saved", "success");
      loadStores();
    } catch (error) {
      toast(error.message, "error");
    } finally {
      save.disabled = false;
    }
  });
  dialog.replaceChildren(form);
  if (!dialog.open) dialog.showModal();
}

/** Open a store view in a separate tab. Dealer accounts use an isolated tab session. */
async function openStore(s, target) {
  const { toast } = ctx;
  const tab = window.open("about:blank", "_blank");
  if (!tab) {
    toast("Allow pop-ups to open a dealership in a new tab", "error");
    return;
  }
  try { tab.opener = null; } catch {}
  // The new tab makes its own session and switches store there, so this tab keeps the store it is showing.
  tab.location.href = `/admin#open-store=${encodeURIComponent(s.id)}&view=${encodeURIComponent(target)}`;
}

/**
 * "Log in as dealer": a short confirmation whose button is a link to the dealer's inbox in a new tab. A link you
 * click always opens (no pop-up blocker, no blank tab waiting while you confirm); that tab signs in as the dealer.
 */
function loginAs(s) {
  const { h } = ctx;
  const url = `/admin#login-as=${encodeURIComponent(s.id)}`;
  const dialog = h("dialog", { class: "dialog" });
  const go = h("a", { href: url, target: "_blank", rel: "noopener", class: "btn btn-primary", text: "Log in as dealer" });
  go.addEventListener("click", () => setTimeout(() => dialog.close(), 0));
  dialog.append(h("form", { method: "dialog", class: "stack" },
    h("h3", { text: `Log in as ${s.name}?` }),
    h("p", { class: "muted", text: "The dealer's inbox opens in a new tab, exactly as they see it. It is recorded in the audit log. Use 'Back to admin' at the top of that tab to return." }),
    h("div", { class: "dialog-actions" }, h("button", { class: "btn", value: "cancel", text: "Cancel" }), go)));
  dialog.addEventListener("close", () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
  go.focus();
}

async function changePassword(s) {
  const { api, toast, confirmDialog } = ctx;
  const password = await confirmDialog({ title: `New password for ${s.contactName || s.name}`, text: "At least 12 characters, with letters and a number or symbol. Their other sessions are signed out.", okLabel: "Change password", input: true });
  if (!password) return;
  try {
    await api(`/api/admin/stores/${encodeURIComponent(s.id)}/password`, { method: "POST", body: { password } });
    toast("Password changed", "success");
  } catch (error) {
    toast(error.message, "error");
  }
}

async function deleteStore(s) {
  const { api, toast, confirmDialog } = ctx;
  const ok = await confirmDialog({ title: `Delete ${s.name}?`, text: "The store is removed: its website chat stops, its Facebook Page is disconnected, and a dealer account with no store left is turned off with its team. Its chats and leads stay, for the record (a super admin can delete a customer's data from the chat).", okLabel: "Delete store" });
  if (!ok) return;
  try {
    await api(`/api/admin/stores/${encodeURIComponent(s.id)}`, { method: "DELETE" });
    toast("Store deleted", "success");
    loadStores();
  } catch (error) {
    toast(error.message, "error");
  }
}

async function addStore(event) {
  event.preventDefault();
  const { $, api, toast } = ctx;
  const form = event.currentTarget;
  showErr("store-add-error", "");
  const body = Object.fromEntries([...new FormData(form)].map(([k, v]) => [k, String(v).trim()]));
  try {
    const result = await api("/api/admin/stores", { method: "POST", body: { ...body, invite: body.access === "invite" } });
    $("store-add-dialog").close();
    if (result.invited) toast(`Store added. Invite e-mailed to ${body.email}`, "success");
    else {
      $("secret-title").textContent = "Store added: temporary password";
      $("secret-text").textContent = `${body.name} signs in with ${body.email} and this password, then chooses their own.`;
      $("secret-value").textContent = result.temporaryPassword;
      $("secret-dialog").showModal();
    }
    loadStores();
  } catch (error) {
    showErr("store-add-error", error.message);
  }
}

async function importCsv(event) {
  const { $, state, toast } = ctx;
  const file = event.target.files?.[0];
  event.target.value = "";
  if (!file) return;
  const note = $("stores-import-result");
  note.hidden = false;
  note.textContent = "Importing…";
  try {
    const res = await legacyFetch("/api/admin/stores/import", {
      method: "POST",
      headers: { "content-type": "text/csv", "x-csrf-token": state.csrf, ...(state.sessionToken ? { "x-session-token": state.sessionToken } : {}) },
      credentials: "same-origin",
      body: file,
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Import failed");
    const problems = data.results.filter((r) => !r.ok).slice(0, 5).map((r) => `row ${r.row}: ${r.error}`);
    note.textContent = `Imported ${data.added} store${data.added === 1 ? "" : "s"}${data.failed ? `, ${data.failed} skipped (${problems.join("; ")}${data.failed > 5 ? "; …" : ""})` : ""}. New dealers set their password with "Forgot password".`;
    loadStores();
  } catch (error) {
    note.textContent = error.message;
    toast(error.message, "error");
  }
}

// ---------- Back to admin ----------

export function showImpersonation(me) {
  const { $ } = ctx;
  if (!me.impersonatedBy) return;
  $("impersonation-text").textContent = `You are logged in as ${me.user.displayName} (opened by ${me.impersonatedBy.name}).`;
  $("impersonation-bar").hidden = false;
  $("impersonation-bar").parentElement.classList.add("has-banner");
}

async function backToAdmin() {
  const { api, toast } = ctx;
  try {
    const result = await api("/api/admin/return", { method: "POST", body: {} });
    location.href = result.signedOut ? "/login" : "/admin";
  } catch (error) {
    toast(error.message, "error");
  }
}

// ---------- outside services (Activity) ----------

export async function loadOutbound() {
  const { $, h, api } = ctx;
  if (!$("out-body")) return;
  const service = $("out-service").value;
  const failed = $("out-failed").checked;
  let data;
  try {
    data = await api(`/api/admin/outbound?page=${out.page}&perPage=${out.perPage}${service ? `&service=${encodeURIComponent(service)}` : ""}${failed ? "&failed=1" : ""}`);
  } catch {
    return;
  }
  const select = $("out-service");
  const keep = select.value;
  select.replaceChildren(h("option", { value: "", text: "All services" }), ...data.services.map((s) => h("option", { value: s, text: s })));
  select.value = data.services.includes(keep) ? keep : "";
  $("out-failures").hidden = !data.failures;
  $("out-failures").textContent = `${data.failures} failed`;
  $("out-body").replaceChildren(...(data.items.length ? data.items.map((r) => h("tr", { class: r.ok ? "" : "out-fail" },
    h("td", { class: "nowrap", text: new Date(r.at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "medium" }) }),
    h("td", { text: r.service }),
    h("td", { class: "mono out-call", text: `${r.method} ${r.host}${r.path}` }),
    h("td", {}, h("span", { class: `tag ${r.ok ? "known" : "tag-warn"}`, text: r.ok ? String(r.status) : r.status ? `${r.status} failed` : "No answer" }), r.error ? h("div", { class: "muted", text: r.error }) : null),
    h("td", { text: `${r.ms} ms` }),
  )) : [h("tr", {}, h("td", { colspan: "5", class: "muted records-empty", text: "No calls recorded yet." }))]));
  const from = data.total ? (data.page - 1) * data.perPage + 1 : 0;
  $("out-count").textContent = data.total ? `Showing ${from} to ${Math.min(data.page * data.perPage, data.total)} of ${data.total} calls` : "No calls";
  pager($("out-pager"), data.page, data.perPage, data.total, (p) => { out.page = p; loadOutbound(); });
}

// ---------- messaging permissions ----------

export async function loadMessaging() {
  const { $, api } = ctx;
  if ($("messaging-panel")?.hidden) return;
  showErr("messaging-error", "");
  try {
    const { controls } = await api("/api/admin/messaging");
    paintMessaging(controls);
  } catch (error) {
    showErr("messaging-error", error.message);
  }
}

function paintMessaging(controls) {
  const { $, h, api, toast } = ctx;
  $("messaging-controls").replaceChildren(...Object.entries(controls).map(([key, c]) => {
    const input = h("input", { type: "checkbox" });
    input.checked = c.on;
    input.disabled = !c.allowed;
    input.addEventListener("change", async () => {
      showErr("messaging-error", "");
      try {
        const { controls: next } = await api("/api/admin/messaging", { method: "POST", body: { controls: { [key]: input.checked } } });
        paintMessaging(next);
        toast(`${c.label}: ${input.checked ? "on" : "off"}`, "success");
      } catch (error) {
        input.checked = !input.checked;
        showErr("messaging-error", error.message);
      }
    });
    return h("div", { class: "control-row" },
      h("label", { class: "switch" }, input,
        h("span", { class: "switch-track" }, h("span", { class: "switch-thumb" })),
        h("span", { class: "switch-label", text: c.label })),
      h("p", { class: "hint", text: c.help }),
      c.allowed ? null : h("p", { class: "hint control-locked", text: `Not allowed on this server yet (${c.env}=false). Ask DevOps to turn it on once the account is approved.` }));
  }));
}

// ---------- global settings ----------

const SITE_FIELDS = ["siteName", "supportEmail", "supportPhone", "address", "facebook", "instagram", "linkedin", "twitter", "youtube"];

function paintLogo(slot, url) {
  const { $, h } = ctx;
  $(slot).replaceChildren(url ? h("img", { src: url, alt: "" }) : h("span", { class: "muted", text: "No logo" }));
}

export async function loadSite() {
  const { $, api } = ctx;
  if ($("site-panel")?.hidden) return;
  try {
    const { settings, view } = await api("/api/admin/site");
    const form = $("site-form");
    for (const f of SITE_FIELDS) form[f].value = settings[f] || "";
    paintLogo("site-logo-light", view.logoLight);
    paintLogo("site-logo-dark", view.logoDark);
  } catch (error) {
    showErr("site-error", error.message);
  }
}

async function saveSite(event) {
  event.preventDefault();
  const { api, toast } = ctx;
  showErr("site-error", "");
  const form = event.currentTarget;
  try {
    await api("/api/admin/site", { method: "POST", body: Object.fromEntries(SITE_FIELDS.map((f) => [f, form[f].value])) });
    toast("Global settings saved", "success");
  } catch (error) {
    showErr("site-error", error.message);
  }
}

async function uploadLogo(event, variant) {
  const { state, toast } = ctx;
  const file = event.target.files?.[0];
  event.target.value = "";
  if (!file) return;
  try {
    const res = await legacyFetch(`/api/admin/site/logo?variant=${variant}`, {
      method: "POST",
      headers: { "content-type": file.type || "application/octet-stream", "x-csrf-token": state.csrf, ...(state.sessionToken ? { "x-session-token": state.sessionToken } : {}) },
      credentials: "same-origin",
      body: file,
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Upload failed");
    paintLogo(`site-logo-${variant}`, variant === "dark" ? data.view.logoDark : data.view.logoLight);
    toast("Logo updated", "success");
  } catch (error) {
    toast(error.message, "error");
  }
}

/** Downloads a file from the API with this tab's session (tab sessions send X-Session-Token, not the cookie). */
async function downloadFile(url, fallbackName, toast) {
  try {
    const headers = {};
    let token = "";
    try { token = sessionStorage.getItem("autopulse.sessionToken") || ""; } catch {}
    if (token) headers["X-Session-Token"] = token;
    const res = await fetch(url, { credentials: "same-origin", headers });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || data.message || `Download failed (${res.status})`);
    }
    const name = /filename="([^"]+)"/.exec(res.headers.get("content-disposition") || "")?.[1] || fallbackName;
    const blob = await res.blob();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.append(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
  } catch (error) {
    toast?.(error.message, "error");
  }
}
