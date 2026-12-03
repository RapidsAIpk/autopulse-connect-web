// Settings → left menu: under "My account" and "AutoPulse site", their own sections listed as sub-items (My profile,
// Time zone, My template details, Change password; Global settings, App web address, Messaging permissions, LinkedIn
// sign-in, Billing). The names are the section buttons' own names (src/lib/chatWidgetTabs.ts), which come from the
// panels' headings. Clicking a sub-item opens its main item (the app's own button) and then that section (its own
// button), so both menus always agree. A sub-item whose section is hidden for this account is hidden too.
// Display only; the sub-items carry no data-stab, so app.js never treats them as main items. Desktop only (phones
// and tablets keep their grid of buttons). Styles: src/app/(app)/dashboard-square.css (.stab-subs).
const SECTIONS = ["account", "site"];

export function addSettingsSubNav(root: Document) {
  const tabs = root.getElementById("settings-tabs");
  const grid = root.getElementById("settings-grid");
  if (!tabs || !grid || tabs.dataset.subnav) return;
  tabs.dataset.subnav = "1";
  // Open / closed sub-list per main item. Not set yet: open while that item is the open section.
  const expanded: Record<string, boolean> = {};
  // A click on My account / AutoPulse site: opens its section (the app's own handler) and opens its sub-list; a click
  // on the one already open opens / closes its sub-list. Read before the app's handler changes which one is open.
  tabs.addEventListener("click", (e) => {
    const main = (e.target as Element).closest<HTMLElement>("[data-stab]");
    const stab = main?.dataset.stab ?? "";
    if (!main || !SECTIONS.includes(stab)) return;
    const wasOn = main.classList.contains("active");
    expanded[stab] = wasOn ? !(expanded[stab] ?? true) : true;
    schedule();
  }, true);

  const schedule = () => requestAnimationFrame(render);
  const render = () => {
    for (const stab of SECTIONS) {
      const main = tabs.querySelector<HTMLElement>(`:scope > [data-stab="${stab}"]`);
      const bar = grid.querySelector<HTMLElement>(`:scope > .cw-tabs[data-stab="${stab}"]`);
      let list = tabs.querySelector<HTMLElement>(`:scope > .stab-subs[data-sub-of="${stab}"]`);
      if (!main || !bar) { list?.remove(); continue; }
      const subs = [...bar.querySelectorAll<HTMLButtonElement>(".cw-tab")];
      if (!list) {
        list = root.createElement("div");
        list.className = "stab-subs";
        list.dataset.subOf = stab;
        list.setAttribute("role", "group");
        list.setAttribute("aria-label", main.textContent?.trim() || stab);
      }
      if (main.nextElementSibling !== list) main.after(list);
      const mainOn = main.classList.contains("active");
      const open = expanded[stab] ?? mainOn;
      main.classList.add("has-subs");
      main.classList.toggle("subs-open", open);
      main.setAttribute("aria-expanded", String(open));
      const hide = main.hidden || !open || !subs.some((b) => !b.hidden);
      if (list.hidden !== hide) list.hidden = hide; // only on a change (an unchanged write still counts as a mutation)
      // Same items, same order as the section's buttons; rebuilt only when they change.
      const key = subs.map((b) => `${b.textContent}|${b.hidden ? 0 : 1}|${b.classList.contains("on") ? 1 : 0}`).join(";") + `|${mainOn}`;
      if (list.dataset.key === key) continue;
      list.dataset.key = key;
      list.replaceChildren(...subs.map((sub) => {
        const item = root.createElement("button");
        item.type = "button";
        item.className = "stab-sub";
        item.textContent = sub.textContent;
        item.hidden = sub.hidden;
        const on = mainOn && sub.classList.contains("on");
        item.classList.toggle("on", on);
        if (on) item.setAttribute("aria-current", "true");
        item.addEventListener("click", () => {
          if (!main.classList.contains("active")) main.click();
          sub.click();
          render();
        });
        return item;
      }));
    }
  };

  // Keep in step: the main items (active / hidden), the section buttons (chosen / hidden / added later).
  new MutationObserver(schedule).observe(tabs, { attributes: true, subtree: true, attributeFilter: ["class", "hidden"], childList: true });
  new MutationObserver(schedule).observe(grid, { attributes: true, subtree: true, attributeFilter: ["class", "hidden"], childList: true });
  render();
}
