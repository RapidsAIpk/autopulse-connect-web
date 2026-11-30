"use client";

// Password input with a show/hide (eye) button. Same markup and classes as addPasswordToggles() in
// src/lib/passwordToggle.ts, which does this for the legacy sign-up and reset pages.
import { forwardRef, useState } from "react";
import { EYE_OFF_SVG, EYE_SVG } from "@/lib/passwordToggle";

type Props = Omit<React.InputHTMLAttributes<HTMLInputElement>, "type">;

export const PasswordInput = forwardRef<HTMLInputElement, Props>(function PasswordInput(props, ref) {
  const [shown, setShown] = useState(false);
  return (
    <span className="password-wrap">
      <input {...props} ref={ref} type={shown ? "text" : "password"} />
      <button
        type="button"
        className="password-toggle"
        aria-label={shown ? "Hide password" : "Show password"}
        aria-pressed={shown}
        onClick={() => setShown((s) => !s)}
        dangerouslySetInnerHTML={{ __html: shown ? EYE_OFF_SVG : EYE_SVG }}
      />
    </span>
  );
});
