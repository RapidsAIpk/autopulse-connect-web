// Icons for the Inbox number cards (Messages today … Failed sends) and the Appointments page cards (Total bookings …
// Facebook conversion), shown in the top-right corner of each card,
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

  // Appointments page cards.
  // Total bookings: calendar with a tick
  "a-total": '<rect x="4" y="5.5" width="16" height="14" rx="2.5"/><path d="M8 3.5v4M16 3.5v4M4 10h16M9 14.5l2 2 4-4"/>',
  // This month: calendar with a marked day
  "a-month": '<rect x="4" y="5.5" width="16" height="14" rx="2.5"/><path d="M8 3.5v4M16 3.5v4M4 10h16"/><path d="M14.5 14h2v2h-2z"/>',
  // Facebook visits: the "f" mark
  "a-fb": '<path d="M14.5 4.5h-1.8A3.2 3.2 0 0 0 9.5 7.7v12.8M7 11h7"/>',
  // Facebook conversion: percent
  "a-rate": '<path d="M18 6L6 18"/><circle cx="7.5" cy="7.5" r="2.2"/><circle cx="16.5" cy="16.5" r="2.2"/>',

  // Conversations page cards.
  // Chats: two speech bubbles
  "c-chats": '<path d="M3.5 5h12v8h-6l-4 3v-3h-2z"/><path d="M18.5 9h2v8h-2v3l-4-3h-5v-1.5"/>',
  // Messages: chat bubble with lines
  "c-messages": '<path d="M4 5h16v10h-9l-5 4v-4H4z"/><path d="M8 9h8M8 12h5"/>',
  // Total session time: hourglass
  "c-session": '<path d="M7 3.5h10M7 20.5h10M8 3.5c0 4.5 8 4.5 8 8.5s-8 4-8 8.5M16 3.5c0 4.5-8 4.5-8 8.5s8 4 8 8.5"/>',
  // Average session: clock
  "c-average": '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  // Booked a visit: calendar with a tick
  "c-booked": '<rect x="4" y="5.5" width="16" height="14" rx="2.5"/><path d="M8 3.5v4M16 3.5v4M4 10h16M9 14.5l2 2 4-4"/>',
};

/** Safe to call more than once. */
export function addInboxStatIcons(root: ParentNode) {
  for (const card of root.querySelectorAll<HTMLElement>("#stats .stat, #view-appointments .stat, #view-conversations .stat")) {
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
