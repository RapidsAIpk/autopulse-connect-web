// Placeholders for the legacy sign-up, request-a-demo and contact forms. Their markup is generated
// (src/legacy/markup), so LegacyPage adds these with addPlaceholders(). An input that already has one keeps it.

const PLACEHOLDERS: Record<string, Record<string, string>> = {
  "#signup-form": {
    name: "Enter your name",
    email: "Enter your work e-mail",
    phone: "Enter your phone number",
    password: "Create a password",
    confirm: "Re-enter your password",
    dealershipName: "Enter your dealership name",
  },
  '#enquiry-form[data-kind="demo"]': {
    name: "Enter your name",
    email: "Enter your work e-mail",
    phone: "Enter your phone number",
    company: "Enter your dealership name",
    website: "Enter your dealership website",
    message: "Enter your message",
  },
  '#enquiry-form[data-kind="contact"]': {
    name: "Enter your name",
    email: "Enter your e-mail",
    phone: "Enter your phone number",
    company: "Enter your dealership name",
    message: "Enter your message",
  },
};

/**
 * The new auth look hides the side panel (.login-brand), so its text is copied into the card under the heading.
 * Used on the contact page. Safe to call more than once.
 */
export function showBrandTextInCard(root: ParentNode) {
  const card = root.querySelector(".login-card");
  const heading = card?.querySelector("h1");
  const brand = root.querySelector(".login-brand");
  if (!card || !heading || !brand || card.querySelector(".auth-intro")) return;
  const intro = document.createElement("div");
  intro.className = "auth-intro";
  for (const node of brand.querySelectorAll(":scope > p")) intro.append(node.cloneNode(true));
  heading.after(intro);
}

export function addPlaceholders(root: ParentNode) {
  for (const [formSelector, fields] of Object.entries(PLACEHOLDERS)) {
    const form = root.querySelector(formSelector);
    if (!form) continue;
    for (const [name, text] of Object.entries(fields)) {
      const input = form.querySelector<HTMLInputElement | HTMLTextAreaElement>(`[name="${name}"]`);
      if (input && !input.placeholder) input.placeholder = text;
    }
  }
}
