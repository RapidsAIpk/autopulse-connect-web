// Inbox users (Team) table, Action column: the text buttons (Reset password, Disable / Enable, Delete) shown as icon
// buttons. They stay the SAME buttons with the same click handlers; only their content becomes an icon, and their
// name moves to aria-label and the app's hover tooltip (data-tip, help.js), which says what each one does.
// app.js rebuilds the rows on every load, so a watcher re-applies this. Also used for the Website enquiries table
// and the Team → Team table.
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

// Team → Team table (team.js paintTeam): Edit, Turn on / Turn off and (for a disconnected owner) New temporary
// password as icon buttons, the same way; the "More…" list becomes a ⋮ button (below).
const MEMBER_KINDS: typeof KINDS = {
  Edit: {
    cls: "edit", tip: "Edit",
    icon: svg('<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>'),
  },
  "Turn on": {
    cls: "enable", tip: "Turn on",
    icon: svg('<circle cx="12" cy="12" r="8.5"/><path d="M8 12.5l2.7 2.7L16 9.8"/>'),
  },
  "Turn off": {
    cls: "disable", tip: "Turn off",
    icon: svg('<circle cx="12" cy="12" r="8.5"/><path d="M6 6l12 12"/>'),
  },
  "New temporary password": {
    cls: "reset", tip: "New temporary password",
    icon: svg('<circle cx="8" cy="15" r="3.5"/><path d="M10.5 12.5L19 4M16 7l2.5 2.5M14 9l2 2"/>'),
  },
};
const DOTS = svg('<circle cx="12" cy="5.5" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="12" cy="18.5" r="1.6"/>');

/**
 * The row's "More…" list as a ⋮ button. The SAME <select> stays in the row (its options and change handler unchanged)
 * but out of sight; tapping ⋮ opens a small menu right under the button with the same options, in the same order.
 * Choosing one sets the select to it and fires its own "change" event, so team.js runs exactly what it did before.
 * (The browser's own list opened as a sheet at the bottom of the screen on phones.)
 */
let openMenu: { menu: HTMLElement; wrap: HTMLElement } | null = null;

function closeMenu(focusBack = false) {
  if (!openMenu) return;
  const { menu, wrap } = openMenu;
  openMenu = null;
  menu.remove();
  wrap.setAttribute("aria-expanded", "false");
  wrap.classList.remove("open");
  if (focusBack) wrap.focus();
}

function showMenu(wrap: HTMLElement, sel: HTMLSelectElement) {
  const doc = wrap.ownerDocument;
  closeMenu();
  const menu = doc.createElement("div");
  menu.className = "row-more-menu";
  menu.setAttribute("role", "menu");
  for (const opt of sel.options) {
    if (opt.value === "" || opt.disabled) continue; // the "More…" placeholder line is not an action
    const item = doc.createElement("button");
    item.type = "button";
    item.setAttribute("role", "menuitem");
    item.textContent = opt.textContent;
    if (opt.value === "remove") item.classList.add("danger");
    item.addEventListener("click", () => {
      closeMenu(true);
      sel.value = opt.value;
      sel.dispatchEvent(new Event("change", { bubbles: true }));
    });
    menu.append(item);
  }
  doc.body.append(menu);
  // Under the ⋮ button, right edges lined up; kept inside the window (above the button if there is no room below).
  const r = wrap.getBoundingClientRect();
  const w = menu.offsetWidth, h = menu.offsetHeight;
  const left = Math.max(8, Math.min(r.right - w, window.innerWidth - w - 8));
  const below = r.bottom + 6 + h <= window.innerHeight - 8;
  menu.style.left = `${left}px`;
  menu.style.top = `${below ? r.bottom + 6 : Math.max(8, r.top - h - 6)}px`;
  wrap.setAttribute("aria-expanded", "true");
  wrap.classList.add("open");
  openMenu = { menu, wrap };
  (menu.querySelector("button") as HTMLButtonElement | null)?.focus();
}

let wired = false;
function wireClosing(doc: Document) {
  if (wired) return;
  wired = true;
  doc.addEventListener("click", (e) => {
    if (openMenu && !openMenu.menu.contains(e.target as Node) && !openMenu.wrap.contains(e.target as Node)) closeMenu();
  });
  doc.addEventListener("keydown", (e) => { if (e.key === "Escape" && openMenu) closeMenu(true); });
  window.addEventListener("resize", () => closeMenu());
  doc.addEventListener("scroll", () => closeMenu(), true);
}

function dotsMenus(body: Element) {
  const doc = body.ownerDocument;
  wireClosing(doc);
  for (const sel of body.querySelectorAll<HTMLSelectElement>(".row-acts > select")) {
    if (sel.parentElement?.classList.contains("row-more")) continue;
    const wrap = doc.createElement("span");
    wrap.className = "row-more";
    wrap.tabIndex = 0;
    wrap.setAttribute("role", "button");
    wrap.setAttribute("aria-haspopup", "menu");
    wrap.setAttribute("aria-expanded", "false");
    wrap.setAttribute("aria-label", sel.getAttribute("aria-label") || "More");
    sel.before(wrap);
    wrap.insertAdjacentHTML("afterbegin", DOTS);
    wrap.append(sel);
    sel.tabIndex = -1;
    sel.setAttribute("aria-hidden", "true");
    const toggle = () => (openMenu?.wrap === wrap ? closeMenu() : showMenu(wrap, sel));
    wrap.addEventListener("click", (e) => { e.preventDefault(); toggle(); });
    wrap.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " " || e.key === "ArrowDown") { e.preventDefault(); toggle(); }
    });
  }
}

// Activity → Errors & bugs (activity.js): "Mark resolved" / "Reopen" as icon buttons, the same way.
const ERROR_KINDS: typeof KINDS = {
  "Mark resolved": {
    cls: "enable", tip: "Mark resolved",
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
  if (id === "team-body") dotsMenus(body);
  new MutationObserver(() => { enhance(body, selector, kinds); if (id === "team-body") dotsMenus(body); }).observe(body, { childList: true });
}

/** Safe to call more than once. */
export function addTeamRowActions(root: Document) {
  watch(root, "users-body", ".actions > button.btn", KINDS);
  watch(root, "enq-body", "td > button.btn", ENQUIRY_KINDS);
  watch(root, "team-body", ".row-acts > button.btn", MEMBER_KINDS);
  // Activity builds its Errors & bugs table later (activity.js): start once it is there.
  if (root.getElementById("act-errors-body")) watch(root, "act-errors-body", "td > button.btn", ERROR_KINDS);
  else {
    const view = root.getElementById("view-activity");
    if (view) {
      const wait = new MutationObserver(() => {
        if (!root.getElementById("act-errors-body")) return;
        wait.disconnect();
        watch(root, "act-errors-body", "td > button.btn", ERROR_KINDS);
      });
      wait.observe(view, { childList: true, subtree: true });
    }
  }
}
