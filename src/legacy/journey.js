// A person's steps in the dashboard (screens, settings tabs, chats opened) and the browser errors they hit, for the
// Team page's Activity panel and AutoPulse's Activity page. Only names of screens and short ids are sent: never
// message text, customer details or anything typed. Steps are sent in batches every 10 s and when the tab is hidden.
// Server-side actions (replies, AI on/off, leads, sign-in…) are added to the same journey by the server.

let ctx = null;
let queue = [];
let timer = null;
let lastScreen = "";
let errorsSent = 0;
const seenErrors = new Set();
const SEND_MS = 10_000;
const MAX_ERRORS_PER_PAGE = 20;

// One id per tab visit, so the steps of one visit group together.
const sessionId = (() => {
  try {
    const saved = sessionStorage.getItem("autopulse.journey");
    if (saved) return saved;
    const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    sessionStorage.setItem("autopulse.journey", id);
    return id;
  } catch {
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  }
})();

function headers() {
  const out = { "Content-Type": "application/json", "X-CSRF-Token": ctx?.state?.csrf || "" };
  if (ctx?.state?.sessionToken) out["X-Session-Token"] = ctx.state.sessionToken;
  return out;
}

/** Sends with keepalive so it still arrives when the tab is closing. Failures are ignored. */
function post(path, body) {
  try {
    return fetch(path, { method: "POST", headers: headers(), credentials: "same-origin", keepalive: true, body: JSON.stringify(body) }).catch(() => null);
  } catch {
    return Promise.resolve(null);
  }
}

function flush() {
  if (!ctx?.state?.me || !queue.length) return;
  const events = queue.splice(0, 50);
  post("/api/activity/journey", { sessionId, events });
}

function push(kind, name, detail) {
  if (!ctx) return;
  queue.push({ kind, name, at: Date.now(), ...(detail ? { detail } : {}) });
  if (queue.length >= 50) flush();
}

/** A screen was opened (Inbox, Leads, Settings…). The same screen twice in a row counts once. */
export function journeyScreen(name, detail) {
  const key = `${name}|${detail ? JSON.stringify(detail) : ""}`;
  if (key === lastScreen) return;
  lastScreen = key;
  push("screen", name, detail);
}

/** Something the person did that the server does not already record (e.g. opened a chat). */
export function journeyAction(name, detail) {
  push("action", name, detail);
}

/** A browser error: grouped on the server, each one sent once per page and at most 20 per page. */
export function reportClientError({ title, message, stack, source }) {
  try {
    const t = String(title || message || "").slice(0, 200);
    if (!t || !ctx?.state?.me || errorsSent >= MAX_ERRORS_PER_PAGE || seenErrors.has(t)) return;
    seenErrors.add(t);
    errorsSent += 1;
    post("/api/activity/client-error", { title: t, message: String(message || "").slice(0, 1000), stack: String(stack || "").slice(0, 3000), source: String(source || "").slice(0, 200), route: ctx.state.view || "" });
  } catch {
    /* reporting must never cause another error */
  }
}

export function initJourney(deps) {
  ctx = deps;
  if (timer) return;
  timer = setInterval(flush, SEND_MS);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") flush(); });
  window.addEventListener("pagehide", flush);
  window.addEventListener("error", (e) => {
    // A failed image or script load has no message; only real script errors are reported.
    if (!e?.message) return;
    reportClientError({ title: e.message, message: e.message, stack: e.error?.stack || "", source: e.filename ? `${e.filename}:${e.lineno || 0}` : "" });
  });
  window.addEventListener("unhandledrejection", (e) => {
    const r = e?.reason;
    // A request the server refused (4xx) is shown to the person and is not a bug; network errors and 5xx are.
    if (r && r.status && r.status < 500) return;
    const message = r?.message || String(r || "Unhandled promise rejection");
    if (/^(Session expired|Request failed \(4\d\d\))$/.test(message)) return;
    reportClientError({ title: message, message, stack: r?.stack || "" });
  });
}
