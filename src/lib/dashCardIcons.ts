// Icons for the dashboard number cards (Vehicles in stock, Car page views, Leads, Appointments, Chats).
// Each card shows the left menu's own icon for the page it opens, copied from that menu button, so the
// icons always match the menu. The app markup is generated (src/legacy/markup), so LegacyPage adds them.

const CARD_ICON_VIEW: Record<string, string> = {
  "d-vehicles": "vehicles",
  "d-views": "visitors",
  "d-leads": "leads",
  "d-appts": "appointments",
  "d-chats": "conversations",
};

/** Safe to call more than once. */
export function addDashCardIcons(root: ParentNode) {
  for (const card of root.querySelectorAll<HTMLElement>("#view-dashboard .dash-card")) {
    if (card.querySelector(".dash-card-ico")) continue;
    const value = card.querySelector("strong[id]");
    const view = value ? CARD_ICON_VIEW[value.id] : undefined;
    const svg = view ? root.querySelector(`.rail-btn[data-view="${view}"] svg`) : null;
    if (!svg) continue;
    const icon = document.createElement("i");
    icon.className = "dash-card-ico";
    icon.setAttribute("aria-hidden", "true");
    icon.append(svg.cloneNode(true));
    card.prepend(icon);
  }
}
