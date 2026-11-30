// Icons for the Inbox number cards (Messages today … Failed sends), shown in the top-right corner of each card,
// like the dashboard number cards (dashCardIcons.ts). The app markup is generated (src/legacy/markup), so
// LegacyPage adds them. Keyed by the card's number id; colours come from CSS (.stat-ico.<key>, dashboard-square.css).

const ICONS: Record<string, string> = {
  // Messages today: chat bubble
  "s-in": '<path d="M4 5h16v10h-9l-5 4v-4H4z"/>',
  // Replies today: reply arrow
  "s-out": '<path d="M10 7l-5 5 5 5"/><path d="M5 12h9a5 5 0 0 1 5 5v1"/>',
  // Unread: envelope
  "s-unread": '<rect x="3.5" y="5.5" width="17" height="13" rx="1.5"/><path d="M4 7l8 6 8-6"/>',
  // Unreplied: clock
  "s-unreplied": '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  // Promo / spam: blocked
  "s-promo": '<circle cx="12" cy="12" r="8.5"/><path d="M6 6l12 12"/>',
  // Needs human: person
  "s-human": '<circle cx="12" cy="8" r="3.5"/><path d="M5 20c.8-3.8 3.6-6 7-6s6.2 2.2 7 6"/>',
  // In queue: stacked lines
  "s-queue": '<path d="M5 7h14M5 12h14M5 17h9"/>',
  // Failed sends: warning triangle
  "s-failed": '<path d="M12 4l9 16H3z"/><path d="M12 10v4M12 17h.01"/>',
};

/** Safe to call more than once. */
export function addInboxStatIcons(root: ParentNode) {
  for (const card of root.querySelectorAll<HTMLElement>("#stats .stat")) {
    if (card.querySelector(".stat-ico")) continue;
    const id = card.querySelector("strong[id]")?.id;
    const paths = id ? ICONS[id] : undefined;
    if (!id || !paths) continue;
    const icon = document.createElement("i");
    icon.className = `stat-ico ${id}`;
    icon.setAttribute("aria-hidden", "true");
    icon.innerHTML = `<svg viewBox="0 0 24 24">${paths}</svg>`;
    card.append(icon);
  }
}
