import type { NextConfig } from "next";

const API = process.env.API_ORIGIN || "http://localhost:4009";

// Paths the NestJS backend keeps serving (API, its own rendered pages, webhooks, media, the widget).
// Next only forwards them, so the browser sees one origin exactly like the old single-server app.
const BACKEND_PATHS = [
  "/api/:path*",
  "/widget.js",
  "/cars/:path*",
  "/d/:path*",
  "/customer/:path*",
  "/me/:path*",
  "/media/:path*",
  "/guide",
  "/guide/:path*",
  "/sheet/:path*",
  "/webhook",
  "/webhook/meta/:path*", // Rapids AI Meta app: Messenger + Instagram webhooks (/webhook/meta/rapids, /webhook/meta/rapids-test)
  "/meta/connect/callback", // Connect Facebook Page: Facebook sends the dealer back here
  "/meta/instagram/callback", // Connect Instagram: Instagram (or Facebook Login for Business) sends the dealer back here
  "/twilio/:path*",
  "/verify-email",
  "/auth/google",
  "/auth/google/:path*",
  "/healthz",
  "/readyz",
];

// Security headers for the pages Next itself serves (website, /admin, /login, manual...). Paths forwarded to the API
// are left out: the API sets its own headers (and the website widget there must stay embeddable on dealer sites).
const SECURITY_HEADERS = [
  { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(self), geolocation=(), payment=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
];
const NOT_BACKEND =
  "/((?!api/|widget\\.js|cars/|d/|customer/|me/|media/|guide|sheet/|webhook|meta/connect/|meta/instagram/|twilio/|verify-email|auth/google|healthz|readyz).*)";

const nextConfig: NextConfig = {
  // The dev "N" badge sits on top of the rail's "Collapse menu" button.
  devIndicators: false,
  // Don't advertise the framework.
  poweredByHeader: false,
  async headers() {
    return [{ source: NOT_BACKEND, headers: SECURITY_HEADERS }];
  },
  // Self-contained server (.next/standalone) so the Contabo box only needs Node 22, no node_modules install.
  output: "standalone",
  async rewrites() {
    return [
      // The app overview (how the app works, every screen and the flow): a static page in public/.
      { source: "/overview", destination: "/overview.html" },
      // The user manual (every screen, step by step, with screenshots): a static page in public/.
      { source: "/manual", destination: "/manual.html" },
      // The feature sheet mapped to SOW 1, shared with the client by link (unlisted, noindex); built by the API repo's
      // docs/client/build_feature_sheet.py.
      { source: "/scope/connect-features-sow1-7c4e9a", destination: "/scope/connect-features-sow1-7c4e9a.html" },
      ...BACKEND_PATHS.map((source) => ({ source, destination: `${API}${source}` })),
    ];
  },
};

export default nextConfig;
