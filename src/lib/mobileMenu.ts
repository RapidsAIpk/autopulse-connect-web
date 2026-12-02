// Phones and tablets (≤860px): instead of the side-scrolling bottom bar, a ☰ menu button at the left of the top bar
// opens the SAME side menu as a drawer (every item with its icon and name, badges included). Choosing an item, tapping
// outside, Escape or growing the window to desktop closes it. The menu's buttons and their handlers are unchanged;
// this only adds the open / close. A dot on ☰ shows when a menu badge (unread, leads, support) is showing.
// Desktop (wider) is not affected: the button is hidden there. Styles: src/app/(app)/sidebar.css.
const BARS = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>';
const PHONE = "(max-width: 860px)";

export function addMobileMenu(root: Document) {
  const app = root.querySelector<HTMLElement>(".app");
  const rail = app?.querySelector<HTMLElement>(":scope > .rail");
  const topbar = app?.querySelector<HTMLElement>(".topbar");
  if (!app || !rail || !topbar || root.getElementById("mnav-btn")) return;

  rail.id ||= "main-menu";
  const btn = root.createElement("button");
  btn.type = "button";
  btn.id = "mnav-btn";
  btn.className = "mnav-btn";
  btn.setAttribute("aria-label", "Menu");
  btn.setAttribute("aria-controls", rail.id);
  btn.setAttribute("aria-expanded", "false");
  btn.innerHTML = BARS;
  topbar.prepend(btn);

  const backdrop = root.createElement("div");
  backdrop.className = "mnav-backdrop";
  backdrop.setAttribute("aria-hidden", "true");
  app.append(backdrop);

  const setOpen = (open: boolean) => {
    app.classList.toggle("mnav-open", open);
    btn.setAttribute("aria-expanded", String(open));
  };
  btn.addEventListener("click", () => setOpen(!app.classList.contains("mnav-open")));

  // ✕ at the top of the drawer (phones and tablets only, like the drawer itself).
  const close = root.createElement("button");
  close.type = "button";
  close.className = "mnav-close";
  close.setAttribute("aria-label", "Close menu");
  close.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
  close.addEventListener("click", () => { setOpen(false); btn.focus(); });
  rail.prepend(close);
  backdrop.addEventListener("click", () => setOpen(false));
  // A menu item was chosen (its own handler still runs): close the drawer.
  rail.addEventListener("click", (e) => {
    if ((e.target as Element).closest(".rail-btn") && window.matchMedia(PHONE).matches) setOpen(false);
  });
  root.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && app.classList.contains("mnav-open")) { setOpen(false); btn.focus(); }
  });
  window.matchMedia(PHONE).addEventListener("change", (e) => { if (!e.matches) setOpen(false); });

  // Dot on ☰ while any menu badge is showing (the badges themselves stay in the menu).
  const badges = [...rail.querySelectorAll<HTMLElement>(".rail-badge")];
  const syncDot = () => btn.classList.toggle("has-badge", badges.some((b) => !b.hidden && b.textContent?.trim() !== "0"));
  for (const b of badges) new MutationObserver(syncDot).observe(b, { attributes: true, attributeFilter: ["hidden"], childList: true, characterData: true, subtree: true });
  syncDot();
}
