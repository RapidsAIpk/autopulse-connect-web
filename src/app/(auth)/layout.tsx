import type { Viewport } from "next";
import "../globals.css";
import "./auth-reference.css";
import { PageShell } from "@/components/site/PageShell";

export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover" };

// Marks sign-in, sign-up, request-a-demo and contact before the first paint, so their dark look
// (auth-reference.css) shows at once. The page content itself only renders after the store loads in the browser.
const AUTH_DARK = `if(/^\\/(login|signup|demo|contact)\\/?$/.test(location.pathname))document.documentElement.classList.add("auth-dark")`;

// Sign-in, sign-up, forgot/reset password, demo and contact: <body class="login-page"> in the old app.
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <PageShell bodyClass="login-page" headScript={AUTH_DARK}>
      {children}
    </PageShell>
  );
}
