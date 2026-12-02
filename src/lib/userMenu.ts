// User menu in the top bar: the name and photo (.me) open a dropdown with Help, FAQs, Support, Theme and Sign out.
// These are the SAME buttons that used to sit at the bottom of the side menu, moved here before app.js starts.
// They keep their ids and classes (#help-btn, .rail-btn[data-view="faqs"|"support"], #theme-btn, #logout-btn,
// #rail-support), so every existing handler, label, badge and active state works unchanged; this file only adds
// opening and closing the dropdown. Styles: src/app/(app)/user-menu.css.
const CARET = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10l5 5 5-5"/></svg>';

export function addUserMenu(root: Document) {
  if (root.getElementById("me-menu")) return; // already done (React dev runs layout effects twice)
  const me = root.querySelector<HTMLElement>(".topbar .me");
  const pick = (sel: string) => root.querySelector<HTMLElement>(`.rail ${sel}`);
  const groups = [
    [pick("#help-btn"), pick('.rail-btn[data-view="faqs"]'), pick('.rail-btn[data-view="support"]')],
    [pick("#theme-btn")],
    [pick("#logout-btn")],
  ].map((g) => g.filter((b): b is HTMLElement => Boolean(b)));
  if (!me || !groups.some((g) => g.length)) return;

  const wrap = root.createElement("div");
  wrap.className = "me-menu";
  wrap.id = "me-menu";
  const trigger = root.createElement("button");
  trigger.type = "button";
  trigger.className = "me-trigger";
  trigger.setAttribute("aria-haspopup", "menu");
  trigger.setAttribute("aria-expanded", "false");
  trigger.setAttribute("aria-controls", "me-dropdown");
  const menu = root.createElement("div");
  menu.className = "me-dropdown";
  menu.id = "me-dropdown";
  menu.setAttribute("role", "menu");
  menu.hidden = true;

  // Header: who is signed in (name and e-mail, filled in by app.js when it loads /api/me).
  const head = root.createElement("div");
  head.className = "me-head";
  head.innerHTML = '<strong id="me-menu-name"></strong><span id="me-menu-email"></span>';
  menu.append(head);

  me.replaceWith(wrap);
  const caret = root.createElement("span");
  caret.className = "me-caret";
  caret.innerHTML = CARET;
  trigger.append(me, caret);
  groups.forEach((g) => {
    if (g.length) menu.append(Object.assign(root.createElement("div"), { className: "me-sep", role: "separator" }));
    for (const btn of g) {
      btn.setAttribute("role", "menuitem");
      menu.append(btn);
    }
  });
  wrap.append(trigger, menu);

  const setOpen = (open: boolean) => {
    menu.hidden = !open;
    trigger.setAttribute("aria-expanded", String(open));
    wrap.classList.toggle("open", open);
  };
  trigger.addEventListener("click", () => setOpen(menu.hidden));
  // Choosing an item closes the menu; the item's own handler still runs (it is the same button as before).
  menu.addEventListener("click", (e) => { if ((e.target as Element).closest("button")) setOpen(false); });
  root.addEventListener("click", (e) => { if (!menu.hidden && !wrap.contains(e.target as Node)) setOpen(false); });
  root.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !menu.hidden) { setOpen(false); trigger.focus(); }
  });

  moveTopbarItemsOnPhones(root, head);
}

/**
 * Phones and tablets (≤860px) only: the top bar has room for the account picture alone, so the other top-bar items
 * (dealership picker, "Enable live calls", "Calls ready", connection status) move into this dropdown, under the
 * name and e-mail. They are the SAME elements (ids, handlers, hidden states unchanged), put back in their exact
 * place in the top bar when the window is desktop size again. Desktop never changes.
 */
function moveTopbarItemsOnPhones(root: Document, head: HTMLElement) {
  const items = [".topbar-right > .dealer-switch", "#enable-calls-btn", "#call-ready", "#conn"]
    .map((sel) => root.querySelector<HTMLElement>(sel))
    .filter((el): el is HTMLElement => Boolean(el));
  if (!items.length) return;
  const box = root.createElement("div");
  box.className = "me-extra";
  // Where each one goes back to.
  const marks = items.map((el) => {
    const mark = root.createComment("top-bar item");
    el.before(mark);
    return mark;
  });
  const phone = window.matchMedia("(max-width: 860px)");
  const place = () => {
    if (phone.matches) {
      box.append(...items);
      if (!box.isConnected) head.after(box);
    } else {
      items.forEach((el, i) => marks[i].after(el));
      box.remove();
    }
  };
  phone.addEventListener("change", place);
  place();
}
