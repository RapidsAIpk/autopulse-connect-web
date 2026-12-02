// leads.js: the View buttons (lead, booking, chat history, car) open their pop-up at once with "Loading…" and fill it
// when the record arrives, instead of opening only after the server answered. Same requests, same content; if a
// request fails the pop-up closes again (and the same error toast shows); if the person closes it while it is still
// loading, it does not pop back up. Used by scripts/port-legacy.mjs; styles in src/app/(app)/dashboard-square.css.
export const LEADS_LOADING = [
  // helpers, right before showRecord
  [
    "function showRecord(title, nodes, { phone } = {}) {\n  const { h, $ } = ui;\n",
    `/** Opens a pop-up straight away with "Loading…" (closes again on fail()). Not when it is already open. */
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
`,
  ],
  // car pop-up
  [
    "function showCar(data, { extra = [], actions = [] } = {}) {\n  const { h, $ } = ui;\n",
    "function showCar(data, { extra = [], actions = [] } = {}) {\n  const { h, $ } = ui;\n  if (loadingCancelled($(\"car-dialog\"))) return;\n",
  ],
  [
    "async function openCar(leadId) {\n  try {\n    showCar(await ui.api(`/api/leads/${leadId}/vehicle`));\n  } catch (error) {\n    ui.toast(error.message, \"error\");",
    "async function openCar(leadId) {\n  const fail = carLoading();\n  try {\n    showCar(await ui.api(`/api/leads/${leadId}/vehicle`));\n  } catch (error) {\n    fail();\n    ui.toast(error.message, \"error\");",
  ],
  [
    "async function openStockCar(vin) {\n  const { h } = ui;\n  try {\n",
    "async function openStockCar(vin) {\n  const { h } = ui;\n  const fail = carLoading();\n  try {\n",
  ],
  [
    "      ] : [],\n    });\n  } catch (error) {\n    ui.toast(error.message, \"error\");",
    "      ] : [],\n    });\n  } catch (error) {\n    fail();\n    ui.toast(error.message, \"error\");",
  ],
  // lead
  [
    "async function viewLead(id) {\n  const { h } = ui;\n  try {\n",
    "async function viewLead(id) {\n  const { h } = ui;\n  const fail = recordLoading(\"Lead details\");\n  try {\n",
  ],
  [
    "    ], { phone: lead.chatKey });\n    reload(tables.leads);\n  } catch (error) {\n    ui.toast(error.message, \"error\");",
    "    ], { phone: lead.chatKey });\n    reload(tables.leads);\n  } catch (error) {\n    fail();\n    ui.toast(error.message, \"error\");",
  ],
  // booking (its request never fails: it falls back to the list row)
  [
    "  // The full record: the same person's other phones / e-mails and the conversation id (the list row has less).\n  const full =",
    "  // The full record: the same person's other phones / e-mails and the conversation id (the list row has less).\n  recordLoading(\"Booking details\");\n  const full =",
  ],
  // chat history
  [
    "async function viewTranscript(phone) {\n  const { h } = ui;\n  try {\n",
    "async function viewTranscript(phone) {\n  const { h } = ui;\n  const fail = recordLoading(\"Chat history\");\n  try {\n",
  ],
  [
    "    ], { phone });\n  } catch (error) {\n    ui.toast(error.message, \"error\");",
    "    ], { phone });\n  } catch (error) {\n    fail();\n    ui.toast(error.message, \"error\");",
  ],
];

/** Applies the patches; throws if one no longer matches exactly once. */
export function applyLeadsLoading(src) {
  const eol = src.includes("\r\n") ? "\r\n" : "\n"; // the file may have Windows line endings
  for (const [lfFrom, lfTo] of LEADS_LOADING) {
    const from = lfFrom.replace(/\n/g, eol);
    const to = lfTo.replace(/\n/g, eol);
    const n = src.split(from).length - 1;
    if (n !== 1) throw new Error(`leads.js loading patch: expected 1 match, found ${n}: ${from.slice(0, 70)}`);
    src = src.replace(from, () => to);
  }
  return src;
}
