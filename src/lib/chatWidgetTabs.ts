// Section tabs: a page's panels shown one at a time, picked from a menu of buttons at the top. Display only: the
// panels, their forms and their scripts stay as they are; the others are only hidden with a class (not the `hidden`
// attribute, which the page's own code uses). A panel the page's code hides (e.g. not for this account) also hides
// its button. Used on Website chat, Store and Activity. Styles: src/app/(app)/dashboard-square.css (.cw-tabs).

/** Website chat: widget, pop-ups, visitor tracking. */
const CHAT_TABS: Array<[id: string, label: string]> = [
  ["widget-panel", "Chat widget"],
  ["popups-panel", "Pop-up messages"],
  ["tracking-panel", "Visitor tracking"],
];

/** Store: each tab is named by its panel's own heading. */
const STORE_TABS = ["store-panel", "ai-profile-panel", "number-binding", "stores-panel", "dealership-panel"];

/** The heading's own text, without its count badge (e.g. "Website enquiries" without the open count). */
const headingText = (panel: HTMLElement) =>
  [...(panel.querySelector("h3")?.childNodes ?? [])].filter((n) => n.nodeType === Node.TEXT_NODE).map((n) => n.textContent).join("").trim();

function addTabs(root: Document, viewId: string, tabs: Array<[panel: HTMLElement | string, label?: string]>, label: string) {
  const view = root.getElementById(viewId);
  if (!view || view.querySelector(":scope > .cw-tabs")) return;

  const bar = root.createElement("div");
  bar.className = "cw-tabs";
  bar.setAttribute("role", "tablist");
  bar.setAttribute("aria-label", label);
  const items: Array<{ panel: HTMLElement; btn: HTMLButtonElement }> = [];

  const select = (panel: HTMLElement) => {
    for (const it of items) {
      const on = it.panel === panel;
      it.panel.classList.toggle("cw-off", !on);
      it.btn.classList.toggle("on", on);
      it.btn.setAttribute("aria-selected", String(on));
    }
  };
  // If the selected panel gets hidden by the page's code (or none is selected yet), show the first one available.
  const sync = () => {
    for (const it of items) it.btn.hidden = it.panel.hidden;
    const current = items.find((it) => it.btn.classList.contains("on"));
    if (!current || current.panel.hidden) {
      const first = items.find((it) => !it.panel.hidden);
      if (first) select(first.panel);
    }
  };

  for (const [ref, name] of tabs) {
    const panel = typeof ref === "string" ? root.getElementById(ref) : ref;
    if (!panel) continue;
    const btn = root.createElement("button");
    btn.type = "button";
    btn.className = "cw-tab";
    btn.setAttribute("role", "tab");
    btn.textContent = name ?? (headingText(panel) || "Section");
    btn.addEventListener("click", () => select(panel));
    bar.append(btn);
    items.push({ panel, btn });
    new MutationObserver(sync).observe(panel, { attributes: true, attributeFilter: ["hidden"] });
    // Other screens jump to a panel with panel.scrollIntoView() (e.g. Visitors → "Turn it on"): open its tab first.
    const scroll = panel.scrollIntoView.bind(panel);
    panel.scrollIntoView = (arg?: boolean | ScrollIntoViewOptions) => { select(panel); scroll(arg); };
  }
  if (!items.length) return;
  view.classList.add("has-tabs");
  // Right above the sections (below the page's guide card, if it has one).
  let top: HTMLElement = items[0].panel;
  while (top.parentElement && top.parentElement !== view) top = top.parentElement;
  top.before(bar);
  sync();
}

/** Safe to call more than once. */
export function addChatWidgetTabs(root: Document) {
  addTabs(root, "view-chatwidget", CHAT_TABS, "Website chat sections");
  addTabs(root, "view-store", STORE_TABS.map((id) => [id]), "Store sections");
  // Activity: Audit log, System, Website enquiries, Outside services (its panels have no ids: taken in page order).
  const activity = root.getElementById("view-activity");
  if (activity) {
    const panels = [...activity.querySelectorAll<HTMLElement>(":scope > .activity-grid > .panel, :scope > .panel")];
    addTabs(root, "view-activity", panels.map((p) => [p]), "Activity sections");
  }
}
