# SlotLock

**One slot, one booking.** A customer can check prices, hold a court and confirm it. Owners and reception staff use the same inventory for online, phone, WhatsApp and walk-in bookings.

![SlotLock home page with a tennis player reaching for a forehand and a location, sport and date search](docs/redesign/home.webp)

See the [design system](DESIGN.md) and [redesign review](docs/redesign/README.md) for the screen comparisons, accessibility findings and performance measurements.

## Run locally

Use Node 24 and npm. This checkout was verified on Node 24.22.1 with npm 12.2.3. Run these commands inside `Frontend/`.

```sh
npm ci
npm run dev
```

Open [http://localhost:5173](http://localhost:5173). Development defaults to **real**. Start FastAPI first using the steps below. Customers, staff and owners must connect to the same database. Use separate browser profiles to test different accounts.

For an isolated demonstration, run `VITE_API_MODE=mock npm run dev`. Demo bookings are browser-local. They do not carry into the real API. In **Sign In**, choose Customer, Owner or Staff to fill the demo credentials, then submit. The three fictional accounts use `user@example.com`, `owner@example.com` and `staff@example.com` with the shared demo password `playdemo`. Use fictional data only. Clear site data for this origin to reset the demo.

Try **The Turf Club** as a customer. Select tomorrow, pick a time and hold it. Reload to check the original countdown, confirm, then open the booking. As staff, use **Quick booking** to enter the channel and caller details. As an owner, create a venue, add a court, then publish pricing before checking slots.

## Connect FastAPI

1. Follow the setup in the sibling `Backend/README.md`. The API needs PostgreSQL, migrations, Redis for authentication rate limits and a configured environment. Run `uv run --locked dev` there.
2. Allow the exact browser origin on the server, for example `CORS_ORIGINS=http://localhost:5173`. Use `COOKIE_SECURE=false` only on local HTTP. Use the same hostname on both sides to keep refresh cookies same-site.
3. Copy [the example](.env.example) to `.env.local` in this directory and set the following values. Restart Vite after changes.

```dotenv
VITE_API_MODE=real
VITE_API_URL=http://localhost:8000
```

For a one-off real run without editing the environment file, start the backend first and run the following from `Frontend/`.

```sh
curl -fsS --max-time 10 http://localhost:8000/readyz
VITE_API_MODE=real VITE_API_URL=http://localhost:8000 npm run dev -- --host localhost --port 5173 --strictPort
```

Check that `postgres` and `redis` both report `ok`. A degraded Redis result still returns HTTP 200, but sign-in requires Redis. Open [localhost:5173](http://localhost:5173) using the hostname configured in CORS.

**Password recovery** starts at **Sign In → Forgot password?** Set the backend's `APP_URL` to the frontend origin and configure SMTP. A missing SMTP host returns 503. Real reset links open `/reset-password` and are single use. The browser removes the token from the address bar, so reopen the email link if you reload the form. Avoid logging reset query strings at the web server. Demo mode offers a simulated link in the same tab and sends no mail.

Mock mode starts MSW on the same origin under `/mock-api`. It stores fictional data in browser storage and simulates responses for the UI. It cannot verify inter-process locking. Real mode calls FastAPI and surfaces outages. The app never switches to demo data in response to a failed real request.

For deployment, build with `VITE_API_MODE=real` and the correct HTTPS API URL. Vite embeds these public settings at build time. Keep secrets out of them. Serve `dist/` at the origin root, with SPA fallback to `index.html` for client routes. Use HTTPS with secure, same-site cookies and the deployed web origin in CORS. A build with neither variable set uses the real API on localhost. An explicit mock setting also applies to builds.

## Deploy on Vercel with a Railway API

Use the Vite preset, `npm run build` and output directory `dist`. Add the following production variables in Vercel. Replace the example origin with the Railway backend's public HTTPS origin, without a trailing slash or path.

```dotenv
VITE_API_MODE=real
VITE_API_URL=/api
VITE_SAME_ORIGIN_AUTH=true
RAILWAY_API_ORIGIN=https://your-backend.up.railway.app
```

[Vercel routes](vercel.json) use [environment variables in destinations](https://vercel.com/docs/project-configuration/vercel-json#using-environment-variables-in-routes) to forward `/auth/*` unchanged and strip `/api` from other API requests. This keeps the secure refresh cookie on the browser's origin at `/auth`. Other extensionless paths load the React app. Leave `VITE_SAME_ORIGIN_AUTH` unset for local development with a direct API URL.

On Railway, set `COOKIE_SECURE=true` and set both `APP_URL` and `CORS_ORIGINS` to your exact production frontend origin without a trailing slash. Keep the database, Redis, signing and mail credentials on Railway. Redeploy after changing variables. Check `/api/readyz` on the frontend domain, then sign in, reload `/profile` and sign out.

## Optional Docker frontend

Vercel continues to use the Vite build and [Vercel routes](vercel.json).
For a container deployment, the [Dockerfile](Dockerfile) builds the real
frontend with Node 24. Caddy serves the assets and React routes on `PORT`
(default `8080`). Supply `RAILWAY_API_ORIGIN` at runtime, without a trailing
slash or path. It defaults to `http://backend:8000` for a backend container
named `backend` on the same Docker network.

```sh
docker build -t slotlock-web .
docker run --rm --network slotlock -p 127.0.0.1:8080:8080 slotlock-web
```

For this local example, start the API on the existing `slotlock` network
with `CORS_ORIGINS=http://127.0.0.1:8080` and `APP_URL=http://127.0.0.1:8080`.
Use HTTPS and secure cookies in production. Check `/api/readyz` through the
frontend, sign in and reload `/profile`. The [Caddyfile](Caddyfile) forwards
`/auth/*` unchanged for the refresh cookie and strips `/api` for other
API calls. The image needs no custom start command, database credentials
or migration step.

## Where to look

| Area | Implementation |
| --- | --- |
| Routing and identity | [App](src/app/App.tsx), [session](src/features/auth/session.ts) and [transport](src/lib/api/client.ts). The backend role `user` maps to Customer. Registration supports customers and owners. |
| Booking | [Slots](src/features/availability/Slots.tsx), [hold](src/features/holds/Hold.tsx), [booking history and cancellation](src/features/bookings/Bookings.tsx). |
| Venue operations | [Schedule](src/features/owner/Calendar.tsx), [venue setup](src/features/owner/Setup.tsx), [staff access](src/features/staff/Access.tsx) and [rules](src/features/rules/Rules.tsx). |
| Design | [Design system](DESIGN.md), [tokens](src/styles/index.css), [shadcn and Radix components](src/components/ui), [scroll animation](src/lib/animation/story.ts) and [visual review](docs/redesign/README.md). |
| API | [OpenAPI snapshot](openapi.json), [generated types](src/types/api.ts), [Query cache](src/lib/api/queries.ts) and [MSW handlers](src/mocks/browser.ts). |

React Router loads feature screens on demand. TanStack Query owns server state. URLs hold filters, date and court selection. React Hook Form and Zod validate inputs. Motion handles selection, transitions and booking feedback. GSAP loads for the landing page and ScrollTrigger loads on scroll. The fonts, AVIF and WebP images are local.

### Booking guarantees

- The grid updates on committed events, at hold expiry and at least every 15 seconds while active. Stale data refreshes on focus. Mutations invalidate related queries. Only a successful hold supplies a reservation and a quote. Only a successful confirmation followed by confirmed booking data produces the success screen.
- All dates and schedules use Asia/Kolkata (IST), independent of the browser timezone. The timer uses the API's HTTP Date header to correct clock differences and checks active holds before discarding a receipt. Forward Date through the proxy. Prices and refunds stay in integer paise until INR formatting.
- An in-flight hold blocks another submission for that account in the same tab across court and day changes. Use **Resume reservation** to return to the original slot. A personal hold remains personal after staff promotion.
- The client stores the hold receipt and unresolved confirmation in per-tab session storage scoped to the API and user. Retry the original request in the same session. Sign-out, expiry and account changes clear unresolved assisted contact details across tabs. Check booking history before repeating an uncertain request. Closing the tab clears its recovery state.
- Confirmation and cancellation reuse their own `Idempotency-Key` after timeouts. A conflict refreshes the schedule and offers available alternatives. In-progress duplicates retain the original key. The client distinguishes the backend's current `about:blank` problems using their detail text where necessary.
- Ordinary requests time out after 15 seconds. Event streams reconnect within 60 seconds and have a 75-second client timeout. Requests use credentials for the HttpOnly refresh cookie. Access tokens stay in memory. Refresh shares one promise per tab and uses Web Locks where available for cross-tab serialization. Use a modern browser with Web Locks for multiple tabs. A stale 401 cannot replay a write under another signed-in identity.

### API boundaries

- The signed-out real homepage shows sport searches. Venue listing and detail require authentication. The list supports cursor and limit. Location, name and sport filter loaded pages, and the selected date drives court availability. Load more to search further. Card details trigger court reads as they enter view. Discovery limits concurrent detail and availability reads to four. Only complete court results contribute a starting price. Choose one of the next three start times to preselect a court, or use **View Slots** to compare all times. The grid rechecks availability before a hold.
- No venue photo field or gallery endpoint exists. Generated sports imagery illustrates marketing and labelled demo records. Real venue details show the address and actual courts. There are no invented reviews or metrics.
- Owners invite an existing customer by profile ID and can withdraw invitations from **Staff**. Customers see the pending count beside **Profile** and review each venue's name, address and ID there. **Reject** removes that invitation and the owner may invite them again. **Accept** asks for confirmation, changes the account to staff and opens the assigned venue. Other invitations remain pending while the account is staff. On another browser, staff enter the assigned venue ID. The client verifies access with the manager-only rules read. The server enforces access for each operation.
- **Profile → Active sessions** shows this browser and other sessions. Confirm signing out a device, or sign out all other devices together. Device activity uses the viewer’s local time. A failed request refreshes the list to check what happened.
- Owners can read current and numbered policies. Publishing uses raw `application/yaml` and the next version. A version conflict refreshes the active policy while keeping the draft for comparison. Review the changes and update the draft's version before resubmitting. Drafts remain in memory on the same venue's rules screen. Review example amounts before publishing. The backend determines quotes and refund amounts. Cancellation displays its calculation without implying that funds moved.
- Availability uses authenticated server-sent events with polling as a fallback. Payments, recurring bookings and venue media management remain outside the implemented scope.

### Refresh the generated contract

Run from `Frontend/` after configuring the sibling backend. Review the snapshot and generated changes together.

```sh
(cd ../Backend && .venv/bin/python -c 'import json; from app.main import app; print(json.dumps(app.openapi(), separators=(",", ":")))') > openapi.json
npm run api
npm run typecheck
```

## Live booking

Use **Dashboard** for staff, invitations, calendar, venue and court controls. Staff access covers every court in their assigned venue. Select **All venues, including archived** under **Bookings** to see prior reservations. Pause immediately or schedule an IST range. Deletion archives a listing and requires no active hold, ongoing booking or future confirmed booking. Use **Edit prices** in **Pricing & Refund Rules** to update a venue or override a court. Use **Edit refunds** to change cancellation tiers. Apply changes to the draft, review the version and publish.

Authenticated screens use `GET /events` and refetch after each relevant change. Configure proxies for streaming responses without buffering. Periodic reads and the refresh buttons are also available. Use **Resume reservation** on the customer home screen to recover an unexpired hold even after losing the original tab.

In the calendar, use the arrow keys to move between available times or confirmed bookings. Press Enter to inspect the booking or start assisted booking. On phones, switch courts above the timetable. **Quick booking** keeps the visible court and date.

Staff use **My Bookings** for personal reservations across venues and **Bookings** for the assigned venue. When scheduling a closure, select one court or **All courts**. If another tab removes that court, choose again. A temporary refresh failure keeps the pricing draft open and offers a retry.

## Verification

```sh
npm run typecheck
npm run lint
npm test
npx playwright install chromium
npm run e2e
npm run build
npm run preview
```

The browser suite launches its own Vite server in mock mode on port 5186. Leave `APP_URL` unset. CI runs these checks on pull requests and pushes to `frontend` and `main`. The real-service tests run separately with the sibling backend. To run them on Linux as a regular user, install Bash, curl, PostgreSQL with `pg_config`, `initdb`, `pg_ctl` and `btree_gist`, plus `redis-server` and `redis-cli` on PATH. Keep ports 5188 and 5810 free.

```sh
(cd ../Backend && uv sync --locked)
bash e2e/real.sh
```

The script runs migrations and starts two API workers with isolated PostgreSQL and Redis. It checks the running OpenAPI contract, competing writes, customer recovery, owner and staff workflows, and live updates. The last race stops its own Redis instance. The script cleans up its temporary services.

The **integration** CI job checks out the public `MayankKandpal03/SlotLock-backend` branch `slotlock-backend` alongside the frontend. Publish the matching backend changes first. The job requires the dashboard migration `d8a6bf957022`, personal booking filters, scheduled closure validation and per-account events. It checks generated types for drift and runs `bash e2e/real.sh`.

For a comparable mobile audit, start the real-mode production preview and run the following in another terminal with Chrome available.

```sh
npx lighthouse@13.9.1 http://localhost:4173/ --only-categories=performance,accessibility,best-practices,seo --chrome-flags="--headless" --output=html --output-path=/tmp/slotlock-lighthouse.html
```

### Local results on 31 December 2026

TypeScript, ESLint, Vitest (14), both builds, Playwright with MSW (34) and Playwright with FastAPI (14) passed. The [screen review](docs/redesign/README.md) includes before-and-after images, 63 axe scans, responsive checks and the measured Lighthouse results for public pages.

### Local results on 30 December 2026

TypeScript, ESLint, 14 Vitest tests and the production build passed. Chromium
passed 30 Demo and accessibility checks and 12 tests against two FastAPI
workers with temporary PostgreSQL and Redis. These covered delayed booking
reads on reconnect, cross-tab sign-out, hold recovery, pricing drafts and
archived courts. The running schema and generated types matched the checked-in
files. Hosted CI depends on the matching backend branch.

### Local results on 23 December 2026

TypeScript, ESLint, the production build and all 11 Vitest tests passed. Chromium
passed 27 Demo checks and six tests against FastAPI with temporary PostgreSQL
and Redis. The latter covered a shared hold across four signed-in screens, release
in a second tab, a delayed response during an owner pause, IST dates in another
browser timezone and access to archived booking history. In both booking races,
one hold succeeded, the other returned 409 and one booking was created.

### Earlier local results on 18 December 2026

| Check | Result |
| --- | --- |
| TypeScript, ESLint, production build | Passed. Rollup removed two misplaced optimization comments in Zod. |
| Vitest and React Testing Library | 10 passed, including peak rounding and repeated local times |
| Playwright with MSW | 21 passed, including sign-in retries, password recovery, discovery and validation errors. |
| Playwright with FastAPI, PostgreSQL and Redis | 4 passed. Coverage includes staff promotion with a personal hold, assisted booking, cancellation, competing rule updates, delayed holds and court selection. Each race produced one booking. With Redis disabled, both holds succeeded and one confirmation returned 409. |
| Layout and axe | Seven widths from 320 to 1920 px. No horizontal page overflow in the sweep. No automated violations on the audited light and dark screens. |
| Lighthouse 13.9.0 mobile, local production home before the audit fixes | Performance 97, accessibility 100, best practices 100, SEO 100. LCP 1.6 s, blocking time 180 ms, CLS 0. |

The final Lighthouse run followed an earlier 89 performance result and a change to defer ScrollTrigger. Lab scores vary with host load. Browser verification used Chromium. Manual assistive technology review, other browser engines, deployed network performance and production infrastructure remain unverified.
