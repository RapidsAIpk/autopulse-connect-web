# AutoPulse Connect web: architecture

For developers working on the browser side of AutoPulse Connect. The system overview (processes, databases, message
flow, integrations, deploy rules) is in the API repo: **`autopulse-connect-api/docs/ARCHITECTURE.md`**. Read that first.

---

## 1. What this app is

A Next.js 16 / React 19 app (App Router) that serves:
- the public website at `/`;
- sign-in and public forms;
- legal pages;
- the **dashboard at `/admin`**;
- a few static documents.

It holds **no business logic or data**. Every `/api/*` call, the website chat script, car and dealer pages, webhooks and
the live socket go to the NestJS API, either through rewrites (`next.config.ts`) or straight through nginx on the server.

```
Browser ──► nginx ──► Next.js (port 3020)   pages, /admin, static files
                 └──► NestJS API            /api, /socket.io, /widget.js, /cars, /d, /media, /sheet, /webhook …
```

---

## 2. Routes

| URL | What | Source |
| --- | --- | --- |
| `/` | Public website: features, how it works, pricing (from Billing), FAQ, demo | `src/app/(site)/page.tsx`, `src/components/site/`, `public/assets/site.css` |
| `/admin` | The dashboard: inbox, leads, appointments, vehicles, visitors, team, pages, stores, settings, activity, billing, help | `src/app/(app)/admin/page.tsx` → `LegacyPage name="app"` → `src/legacy/*` |
| `/login`, `/signup`, `/forgot-password`, `/reset-password`, `/demo`, `/contact` | Sign-in and public forms | `src/app/(auth)/…` |
| `/privacy`, `/terms` | Legal | `src/app/(legal)/…` |
| `/widget-test` | Website chat test page | `src/app/(widget)/…` |
| `/manual` | User manual | `public/manual.html` (+ `public/manual/img`) |
| `/overview` | App overview | `public/overview.html` |
| `/scope/connect-features-sow1-7c4e9a` | Feature sheet vs SOW 1 for the client (unlisted, noindex) | `public/scope/…html`, **generated** by the API repo's `docs/client/build_feature_sheet.py`. Don't edit by hand |
| `/api/*`, `/widget.js`, `/cars/*`, `/d/*`, `/customer/*`, `/me/*`, `/media/*`, `/guide`, `/sheet/*`, `/webhook*` | Served by the API | `BACKEND_PATHS` in `next.config.ts` |

- **`src/proxy.ts`:** `/admin` without a live session goes to `/login`, and `/login` with one goes to `/admin`. It
  checks the session cookie against `GET /api/me`.
- **Old links:** links made before the dashboard moved (`/#view=`, `/#chat=`, `/#login-as=`, `/#billing=`) are
  forwarded from `/` to `/admin`.

---

## 3. The dashboard (`/admin`)

The dashboard is the original Connect Hub frontend, ported into Next.js. It is plain JavaScript modules that build the
screens with DOM calls, not React components.

- **`src/components/legacy/LegacyPage.tsx`:**
  - renders a page's body markup from `src/legacy/markup/<page>.ts`;
  - starts its screen code once;
  - adds the small React-era helpers from `src/lib/` (icons, user menu, mobile menu, settings sub-nav, row actions,
    password toggles);
  - loads the Twilio Voice SDK for calling.
- **`src/legacy/app.js`:** the main app: routing between views (`#view=…`), inbox, chat window, settings, `api()`
  helper, live events.
- **Feature modules:**

| File | Screen |
| --- | --- |
| `leads.js` | Leads and appointments |
| `stock.js` | Vehicles (feed / Connect tabs, own cars, CSV import, "AI suggests these cars") |
| `visitors.js` | Visitors (who is on the dealer's website) |
| `useractivity.js` | Inbox → chat header → **User Activity** (pages, cars, visits, clicks for a website visitor) |
| `clarity.js` | AI takeover countdown, who holds the chat, inbox states |
| `team.js` | Team page, roles, departments, online status and per-person activity |
| `stores.js` | AutoPulse admins: Stores, store controls, CRM connection form and actions |
| `activity.js` | AutoPulse admins: Activity (online now, journeys, audit, app logs, Errors & bugs, outside services) |
| `journey.js` | Records screens, actions and browser errors (batched to `POST /api/activity/journey`, `/client-error`) |
| `billing.js` | Settings → Billing and the admin Billing screens |
| `support.js` | Help → FAQs and Support |
| `profile.js`, `account.js` | Store details and the person's own account |
| `fbpage.js` | Facebook page and Instagram connection |
| `popups.js` | Website chat pop-ups |
| `site.js`, `signin.js` | AutoPulse site settings, LinkedIn sign-in |
| `start.js` | Dashboard "Get started" guidance |
| `charts.js`, `dashcharts.js` | Dashboard charts (SVG) |
| `form-check.js` | Field checks with the same rules as the API (`GET /api/form-rules.js`) |
| `tz.js`, `emoji.js` | Time display, emoji picker |
| `widget-test.js` | The widget test page |

- **Transport:**
  - **`src/lib/legacyFetch.ts`:** every request goes through RTK Query (`src/store/`) with the same headers (CSRF,
    session) as before.
  - **`src/lib/liveEvents.ts`:** opens the Socket.io connection and hands events to the screens with the old event names.
- **Styles:** `public/assets/styles.css` for the dashboard, plus CSS next to the routes (`src/app/(app)/*.css`).
- **Help:** `public/assets/help.js` holds every pop-up, ? icon and tour text. These texts are also the feature rows of
  the QA test sheet in the API repo, so update them when a screen changes.

**Editing:** edit the files in `src/legacy/` directly. The "PORTED by scripts/port-legacy.mjs … edit the port script"
header at the top of many files is historical. The old Connect Hub app is no longer the source, so **do not re-run
`scripts/port-legacy.mjs`**: it would overwrite later work.

---

## 4. Public assets served from `public/`

| Path | What |
| --- | --- |
| `public/assets/car-page.*`, `car-share.*`, `pages.*`, `explore.*` | Car pages, share pages, dealer and person pages (rendered by the API, styled here) |
| `public/assets/site.css`, `site/` | Public website |
| `public/assets/theme.js` | Light / dark theme |
| `public/assets/icon-*.svg`, `dp-*.svg`, logos | Channel icons, default avatars, logos |

---

## 5. Develop, check, deploy

```bash
yarn install                                        # CI uses yarn (yarn.lock)
API_ORIGIN=http://localhost:4009 yarn dev           # the API must be running on that port
yarn tsc --noEmit -p . && yarn lint && yarn build   # the same checks CI runs
```

- **Next.js 16 has breaking changes.** Read `AGENTS.md` and the guides in `node_modules/next/dist/docs/` before using
  framework APIs.
- **CI** (`.github/workflows/deploy.yml`): type check, lint and build on PRs into `main`. On `main` it also packages
  the standalone release and ships it **through AWS Systems Manager, with no SSH and no stored keys** (since
  23 Dec 2026): GitHub's OIDC token → IAM role `connect-deploy` → release to the private S3 bucket →
  `deploy/ssm-ship.sh` runs `deploy/remote-deploy.sh` on the server as `ubuntu`. Full guide: API repo
  `docs/DEPLOY-CI-CD.md`.
- **Deploy** (`deploy/remote-deploy.sh`):
  - the release goes into `/opt/autopulse-connect-web/releases/<id>`, with `current` pointing at it;
  - the last 5 releases are kept;
  - pm2 app `autopulse-connect-web` runs on port 3020;
  - health check `GET /login` (200 or 307), automatic rollback to the previous release if it fails.
- **Security headers:** `next.config.ts` adds HSTS, X-Frame-Options, nosniff, Referrer-Policy, Permissions-Policy and
  COOP to the pages Next serves, and hides `x-powered-by`. Paths forwarded to the API keep the API's own headers.
- **Server files:**
  - nginx config: `deploy/nginx/`;
  - first-time server setup: `deploy/server-setup.sh` (the server also needs an instance role with
    `AmazonSSMManagedInstanceCore`);
  - TLS / domain: `deploy/ensure-domain.sh`.
- Merging to `main` deploys to https://connect.autopulse.ai. Never merge while checks are failing.
