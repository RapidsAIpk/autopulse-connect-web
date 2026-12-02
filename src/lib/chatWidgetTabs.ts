// Section tabs: a page's panels shown one at a time, picked from a menu of buttons at the top. Display only: the
// panels, their forms and their scripts stay as they are; the others are only hidden with a class (not the `hidden`
// attribute, which the page's own code uses). A panel the page's code hides (e.g. not for this account) also hides
// its button. Used on Website chat, Store, Team, Pages, and Settings → My account / AutoPulse site.
// Styles: src/app/(app)/dashboard-square.css (.cw-tabs).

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

type Options = {
  /** Extra attributes for the button bar (e.g. data-stab, so the Settings page shows it with its section). */
  barAttrs?: Record<string, string>;
  /** Panels the app adds later: a selector, re-checked whenever the view's children change. */
  later?: string;
};

function addTabs(root: Document, viewId: string, tabs: Array<[panel: HTMLElement | string, label?: string]>, label: string, opts: Options = {}) {
  const view = root.getElementById(viewId);
  if (!view || [...view.children].some((el) => el.classList.contains("cw-tabs") && el.getAttribute("aria-label") === label)) return;

  const bar = root.createElement("div");
  bar.className = "cw-tabs";
  bar.setAttribute("role", "tablist");
  bar.setAttribute("aria-label", label);
  for (const [k, v] of Object.entries(opts.barAttrs ?? {})) bar.setAttribute(k, v);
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
      else if (current) current.panel.classList.remove("cw-off");
    }
    for (const it of items) if (!it.btn.classList.contains("on")) it.panel.classList.add("cw-off");
    // No panel available (e.g. admin-only ones for other accounts): no bar either, so the Settings page does not count
    // it as something to show in that section.
    bar.hidden = !items.some((it) => !it.panel.hidden);
  };

  const add = (panel: HTMLElement, name?: string) => {
    if (items.some((it) => it.panel === panel)) return;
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
    // Same for a form inside it (e.g. the template dialog's "Edit" jumps to My template details and focuses a field).
    for (const form of panel.querySelectorAll("form")) {
      const scrollForm = form.scrollIntoView.bind(form);
      form.scrollIntoView = (arg?: boolean | ScrollIntoViewOptions) => { select(panel); scrollForm(arg); };
    }
  };

  for (const [ref, name] of tabs) {
    const panel = typeof ref === "string" ? root.getElementById(ref) : ref;
    if (panel) add(panel, name);
  }
  if (!items.length && !opts.later) return;
  view.classList.add("has-tabs");
  // Right above the sections (below the page's guide card, if it has one).
  let top: HTMLElement | null = items[0]?.panel ?? null;
  while (top?.parentElement && top.parentElement !== view) top = top.parentElement;
  if (top) top.before(bar);
  else view.append(bar);
  sync();

  if (opts.later) {
    const selector = opts.later;
    new MutationObserver(() => {
      const before = items.length;
      for (const panel of view.querySelectorAll<HTMLElement>(selector)) add(panel);
      if (items.length !== before) sync();
    }).observe(view, { childList: true });
  }
}

/** Safe to call more than once. */
export function addChatWidgetTabs(root: Document) {
  addTabs(root, "view-chatwidget", CHAT_TABS, "Website chat sections");
  addTabs(root, "view-store", STORE_TABS.map((id) => [id]), "Store sections");
  // Team: Team, Departments, What each role can do. Pages: Dealership page, My page. Named by their own headings.
  addTabs(root, "view-staff", ["team-panel", "departments-panel", "roles-panel"].map((id) => [id]), "Team sections");
  addTabs(root, "view-pages", ["store-page-panel", "my-page-panel"].map((id) => [id]), "Pages sections");
  // Settings → My account (My profile, Time zone, My template details, Change password) and AutoPulse site (Global
  // settings, App web address, Messaging permissions, plus Billing and LinkedIn sign-in that the app adds later), one
  // panel at a time. Each bar is an item of its section itself (data-stab), so it shows only on that section.
  const grid = root.getElementById("settings-grid");
  if (grid) {
    for (const [stab, label] of [["account", "My account sections"], ["site", "AutoPulse site sections"]]) {
      const selector = `:scope > .panel[data-stab="${stab}"]`;
      const panels = [...grid.querySelectorAll<HTMLElement>(selector)];
      addTabs(root, "settings-grid", panels.map((p) => [p]), label, { barAttrs: { "data-stab": stab }, later: selector });
    }
  }
  // Activity has its own tabs (Who's online, Errors & bugs, Audit log…): see legacy/activity.js.
}
