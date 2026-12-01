// Icons for the Visitors page number cards (Visitors, Identified, Unverified, Anonymous, Came back, Looked at cars),
// in the top-right corner of each card, like the Inbox / Appointments / Conversations cards (inboxStatIcons.ts).
// visitors.js rebuilds these cards on every load, so a watcher adds the icons again whenever the cards are redrawn.
// Keyed by the card's label; each icon takes its card's own colour (--card-c). Styles: dashboard-square.css.

const ICONS: Record<string, string> = {
  // Visitors: eye
  Visitors: '<path d="M2.5 12s3.5-6.5 9.5-6.5S21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
  // Identified: person with a tick
  Identified: '<circle cx="10" cy="8" r="3.4"/><path d="M3.5 19.5c.7-3.6 3.3-5.6 6.5-5.6 1.2 0 2.3.3 3.2.8"/><path d="M15 17.5l2 2 4-4"/>',
  // Unverified: person with a question mark
  Unverified: '<circle cx="10" cy="8" r="3.4"/><path d="M3.5 19.5c.7-3.6 3.3-5.6 6.5-5.6 1.2 0 2.3.3 3.2.8"/><path d="M16 14.5a2 2 0 1 1 2.6 1.9c-.4.2-.6.5-.6.9v.4M18 20.5h.01"/>',
  // Anonymous: person outline with a dashed head
  Anonymous: '<circle cx="12" cy="8" r="3.5" stroke-dasharray="2.2 1.8"/><path d="M5 20c.8-3.8 3.6-6 7-6s6.2 2.2 7 6"/>',
  // Came back: returning arrow
  "Came back": '<path d="M4 12a8 8 0 1 0 2.4-5.7"/><path d="M4 4.5v4h4"/>',
  // Looked at cars: car
  "Looked at cars": '<path d="M4 16v-4l2-5h12l2 5v4M4 16h16M4 16v2h3v-2M17 16v2h3v-2"/><path d="M7.5 13h.01M16.5 13h.01"/>',
};

function paint(box: Element) {
  for (const card of box.querySelectorAll<HTMLElement>(".dash-card")) {
    if (card.querySelector(".vis-card-ico")) continue;
    const label = card.querySelector("span")?.textContent?.trim() ?? "";
    const paths = ICONS[label];
    if (!paths) continue;
    const icon = document.createElement("i");
    icon.className = "vis-card-ico";
    icon.setAttribute("aria-hidden", "true");
    icon.innerHTML = `<svg viewBox="0 0 24 24">${paths}</svg>`;
    card.append(icon);
  }
}

// The table's "View" button shows the same eye icon as the other tables' View buttons. It stays the same button (same
// click handler); its name moves to aria-label / title so screen readers and hover still say "View".
const EYE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.5 12s3.5-6.5 9.5-6.5S21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM12 9a3 3 0 1 1 0 6 3 3 0 0 1 0-6z"/></svg>';

function paintViewButtons(body: Element) {
  for (const btn of body.querySelectorAll<HTMLButtonElement>("td.records-actions > button.btn")) {
    if (btn.classList.contains("vis-view-ico")) continue;
    const label = btn.textContent?.trim() || "View";
    btn.setAttribute("aria-label", label);
    btn.title = label;
    btn.classList.add("vis-view-ico");
    btn.innerHTML = EYE;
  }
}

/** Safe to call more than once. */
export function addVisitorCardIcons(root: Document) {
  const box = root.getElementById("visitors-stats");
  if (box && !box.dataset.icons) {
    box.dataset.icons = "1";
    paint(box);
    // Only the card list itself (not inside the cards), so adding an icon does not trigger the watcher again.
    new MutationObserver(() => paint(box)).observe(box, { childList: true });
  }
  const body = root.getElementById("visitors-body");
  if (body && !body.dataset.icons) {
    body.dataset.icons = "1";
    paintViewButtons(body);
    new MutationObserver(() => paintViewButtons(body)).observe(body, { childList: true });
  }
}
