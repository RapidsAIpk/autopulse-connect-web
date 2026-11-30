// Inbox users (Team) table, Action column: the text buttons (Reset password, Disable / Enable, Delete) shown as icon
// buttons. They stay the SAME buttons with the same click handlers; only their content becomes an icon, and their
// name moves to aria-label and the app's hover tooltip (data-tip, help.js), which says what each one does.
// app.js rebuilds the rows on every load, so a watcher re-applies this. Also used for the Website enquiries table.
// Styles: src/app/(app)/dashboard-square.css.
const svg = (paths: string) => `<svg viewBox="0 0 24 24" aria-hidden="true">${paths}</svg>`;

const KINDS: Record<string, { cls: string; tip: string; icon: string }> = {
  "Reset password": {
    cls: "reset", tip: "Reset password",
    icon: svg('<circle cx="8" cy="15" r="3.5"/><path d="M10.5 12.5L19 4M16 7l2.5 2.5M14 9l2 2"/>'),
  },
  Disable: {
    cls: "disable", tip: "Disable account (they can't sign in)",
    icon: svg('<circle cx="12" cy="12" r="8.5"/><path d="M6 6l12 12"/>'),
  },
  Enable: {
    cls: "enable", tip: "Enable account (they can sign in again)",
    icon: svg('<circle cx="12" cy="12" r="8.5"/><path d="M8 12.5l2.7 2.7L16 9.8"/>'),
  },
  Delete: {
    cls: "delete", tip: "Delete account",
    icon: svg('<path d="M5 7h14M10 11v6M14 11v6M6 7l1 12h10l1-12M9 7V4h6v3"/>'),
  },
};

// Activity → Website enquiries table: "Mark done" / "Reopen" as icon buttons, the same way (profile.js redraws rows).
const ENQUIRY_KINDS: typeof KINDS = {
  "Mark done": {
    cls: "enable", tip: "Mark done",
    icon: svg('<circle cx="12" cy="12" r="8.5"/><path d="M8 12.5l2.7 2.7L16 9.8"/>'),
  },
  Reopen: {
    cls: "disable", tip: "Reopen",
    icon: svg('<path d="M4 12a8 8 0 1 0 2.4-5.7"/><path d="M4 4.5v4h4"/>'),
  },
};

function enhance(body: Element, selector: string, kinds: typeof KINDS) {
  for (const btn of body.querySelectorAll<HTMLButtonElement>(selector)) {
    if (btn.classList.contains("team-ico")) continue;
    const kind = kinds[btn.textContent?.trim() ?? ""];
    if (!kind) continue;
    btn.classList.add("team-ico", kind.cls);
    btn.setAttribute("aria-label", kind.tip);
    btn.dataset.tip = kind.tip;
    btn.innerHTML = kind.icon;
  }
}

function watch(root: Document, id: string, selector: string, kinds: typeof KINDS) {
  const body = root.getElementById(id);
  if (!body || body.dataset.enhanced) return;
  body.dataset.enhanced = "1";
  enhance(body, selector, kinds);
  new MutationObserver(() => enhance(body, selector, kinds)).observe(body, { childList: true });
}

/** Safe to call more than once. */
export function addTeamRowActions(root: Document) {
  watch(root, "users-body", ".actions > button.btn", KINDS);
  watch(root, "enq-body", "td > button.btn", ENQUIRY_KINDS);
}
