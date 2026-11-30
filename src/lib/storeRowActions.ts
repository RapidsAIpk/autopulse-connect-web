// Dealers (admin "stores") table, Action column, reference style: a grey three-dot button that opens the row's FULL
// actions menu (every action, unchanged: it is the same <details> menu, only its "Actions" text becomes ⋮), then two
// quick icon buttons for the most used actions: Delete (red) and Log in as dealer (blue).
// The quick buttons do not run anything themselves: they click the matching item of that same menu, so the menu's own
// handler, confirmations and "not available" rules apply exactly as before (a greyed-out item gives a greyed-out icon
// with the same reason on hover). stores.js redraws the rows on every load, so a watcher re-applies this.
// Styles: src/app/(app)/dashboard-square.css.
const svg = (paths: string) => `<svg viewBox="0 0 24 24" aria-hidden="true">${paths}</svg>`;
const DOTS = svg('<circle cx="12" cy="5.5" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="12" cy="18.5" r="1.4"/>');
const QUICK = [
  { act: "delete", cls: "danger", icon: svg('<path d="M5 7h14M10 11v6M14 11v6M6 7l1 12h10l1-12M9 7V4h6v3"/>') },
  { act: "login", cls: "primary", icon: svg('<path d="M14 4h5v16h-5"/><path d="M10 8l4 4-4 4M14 12H4"/>') },
];

function enhance(body: Element) {
  for (const box of body.querySelectorAll<HTMLDetailsElement>("details.row-actions")) {
    if (box.dataset.enhanced) continue;
    box.dataset.enhanced = "1";
    const summary = box.querySelector("summary");
    if (summary) { summary.classList.add("row-dots"); summary.innerHTML = DOTS; }
    const wrap = document.createElement("div");
    wrap.className = "row-quick";
    box.replaceWith(wrap);
    wrap.append(box);
    for (const q of QUICK) {
      // The menu is inside the closed <details> right now, so its items can be found (and clicked later) from here.
      const item = box.querySelector<HTMLButtonElement>(`.row-actions-menu button[data-act="${q.act}"]`);
      if (!item) continue;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `row-quick-btn ${q.cls}`;
      const label = item.textContent || q.act;
      btn.setAttribute("aria-label", label);
      btn.innerHTML = q.icon;
      if (item.getAttribute("aria-disabled") === "true") {
        btn.setAttribute("aria-disabled", "true");
        btn.dataset.tip = item.dataset.tip || label;
      } else {
        btn.dataset.tip = label;
      }
      btn.addEventListener("click", () => item.click());
      wrap.append(btn);
    }
  }
}

/** Safe to call more than once. */
export function addStoreRowActions(root: Document) {
  const body = root.getElementById("stores-body");
  if (!body || body.dataset.enhanced) return;
  body.dataset.enhanced = "1";
  enhance(body);
  new MutationObserver(() => enhance(body)).observe(body, { childList: true });
}
