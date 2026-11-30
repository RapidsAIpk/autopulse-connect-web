// Show/hide button for password inputs. The login page uses the React <PasswordInput>; the legacy pages
// (sign-up, reset password) render generated markup, so LegacyPage adds the button with addPasswordToggles().

export const EYE_SVG =
  '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
export const EYE_OFF_SVG =
  '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.7 5.1A10.4 10.4 0 0 1 12 5c6.4 0 10 7 10 7a17.6 17.6 0 0 1-2.2 3.1M6.6 6.6A17.3 17.3 0 0 0 2 12s3.6 7 10 7a9.7 9.7 0 0 0 5.4-1.6"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/><path d="M2 2l20 20"/></svg>';

/** Wraps every password input under `root` with a show/hide button. Safe to call more than once. */
export function addPasswordToggles(root: ParentNode) {
  for (const input of root.querySelectorAll<HTMLInputElement>('input[type="password"]')) {
    if (input.parentElement?.classList.contains("password-wrap")) continue;
    const wrap = document.createElement("span");
    wrap.className = "password-wrap";
    input.replaceWith(wrap);
    wrap.append(input);

    const button = document.createElement("button");
    button.type = "button";
    button.className = "password-toggle";
    const render = () => {
      const shown = input.type === "text";
      button.innerHTML = shown ? EYE_OFF_SVG : EYE_SVG;
      button.setAttribute("aria-label", shown ? "Hide password" : "Show password");
      button.setAttribute("aria-pressed", String(shown));
    };
    button.addEventListener("click", () => {
      input.type = input.type === "password" ? "text" : "password";
      render();
      input.focus();
    });
    render();
    wrap.append(button);
  }
}
