// Settings page: an icon in front of each section button of the left menu (My account, AI replies, E-mails & alerts,
// Facebook & Instagram, AutoPulse site, and Billing / Subscription / Dealership when the app adds them). Display only: the buttons,
// their text and their click handling (app.js paintSettingsTabs) are unchanged. Styles: dashboard-square.css.
const svg = (paths: string) => `<svg class="stab-ico" viewBox="0 0 24 24" aria-hidden="true">${paths}</svg>`;

const ICONS: Record<string, string> = {
  account: svg('<circle cx="12" cy="8.5" r="3.5"/><path d="M5 19.5c1.2-3.4 3.8-5 7-5s5.8 1.6 7 5"/>'),
  ai: svg('<rect x="5" y="8" width="14" height="11" rx="2"/><path d="M12 4v4M9 13h.01M15 13h.01M9.5 16h5"/>'),
  emails: svg('<rect x="3.5" y="5.5" width="17" height="13" rx="1.5"/><path d="M4 7l8 6 8-6"/>'),
  channels: svg('<path d="M4 5h16v11H8l-4 4z"/><path d="M8 9.5h8M8 12.5h5"/>'),
  site: svg('<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.5 2.6 3.5 5.4 3.5 8.5s-1 5.9-3.5 8.5c-2.5-2.6-3.5-5.4-3.5-8.5s1-5.9 3.5-8.5z"/>'),
  billing: svg('<rect x="3.5" y="6" width="17" height="12" rx="1.5"/><path d="M3.5 10h17M7 14.5h4"/>'),
  features: svg('<path d="M12 4l2.4 5 5.4.6-4 3.7 1.1 5.4L12 16l-4.9 2.7 1.1-5.4-4-3.7 5.4-.6z"/>'),
  dealership: svg('<path d="M4 20V9l8-5 8 5v11"/><path d="M9 20v-6h6v6"/>'),
};
const FALLBACK = svg('<circle cx="12" cy="12" r="3"/><path d="M12 3.5v3M12 17.5v3M3.5 12h3M17.5 12h3"/>');

function decorate(tabs: Element) {
  for (const btn of tabs.querySelectorAll<HTMLElement>("[data-stab]")) {
    if (btn.querySelector(".stab-ico")) continue;
    btn.insertAdjacentHTML("afterbegin", ICONS[btn.dataset.stab ?? ""] ?? FALLBACK);
  }
}

/** Safe to call more than once. */
export function addSettingsNavIcons(root: Document) {
  const tabs = root.getElementById("settings-tabs");
  if (!tabs || tabs.dataset.icons) return;
  tabs.dataset.icons = "1";
  decorate(tabs);
  // Billing / Dealership buttons are added later by the app.
  new MutationObserver(() => decorate(tabs)).observe(tabs, { childList: true });
}
