# SlotLock

**One slot, one booking.** A customer can check prices, hold a court and confirm it. Owners and reception staff use the same inventory for online, phone, WhatsApp and walk-in bookings.

![The SlotLock home page with an overhead tennis court, search controls and the court-lock logo](docs/landing.webp)

## Run locally

Use Node 24 and npm. This checkout was verified on Node 24.22.1 with npm 12.2.3. Run these commands inside `Frontend/`.

```sh
npm ci
npm run dev
```

Open [http://localhost:5173](http://localhost:5173). Development defaults to **mock**. In **Sign In**, choose Customer, Owner or Staff to fill the demo credentials, then submit. The three fictional accounts use `user@example.com`, `owner@example.com` and `staff@example.com` with the shared demo password `playdemo`. Use fictional data only. Clear site data for this origin to reset the demo.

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

Mock mode starts MSW on the same origin under `/mock-api`. It stores fictional data in browser storage and simulates responses for the UI. It cannot verify inter-process locking. Real mode calls FastAPI directly and surfaces outages. The app never switches to demo data in response to a failed real request.

For deployment, build with `VITE_API_MODE=real` and the correct HTTPS API URL. Vite embeds these public settings at build time. Keep secrets out of them. Serve `dist/` at the origin root, with SPA fallback to `index.html` for client routes. Use HTTPS with secure, same-site cookies and the deployed web origin in CORS. A build with neither variable set uses the real API on localhost. An explicit mock setting also applies to builds.

## Where to look

| Area | Implementation |
| --- | --- |
| Routing and identity | [App](src/app/App.tsx), [session](src/features/auth/session.ts) and [transport](src/lib/api/client.ts). The backend role `user` maps to Customer. Registration supports customers and owners. |
| Booking | [Slots](src/features/availability/Slots.tsx), [hold](src/features/holds/Hold.tsx), [booking history and cancellation](src/features/bookings/Bookings.tsx). |
| Venue operations | [Schedule](src/features/owner/Calendar.tsx), [venue setup](src/features/owner/Setup.tsx), [staff access](src/features/staff/Access.tsx) and [rules](src/features/rules/Rules.tsx). |
| Design | [Tokens](src/styles/index.css), [shadcn and Radix components](src/components/ui), [scroll animation](src/lib/animation/story.ts) and [visual review](docs/visual-review.md). |
| API | [OpenAPI snapshot](openapi.json), [generated types](src/types/api.ts), [Query cache](src/lib/api/queries.ts) and [MSW handlers](src/mocks/browser.ts). |

React Router loads feature screens on demand. TanStack Query owns server state. URLs hold filters, date and court selection. React Hook Form and Zod validate inputs. Motion handles selection, transitions and booking feedback. GSAP loads for the landing page and ScrollTrigger loads on scroll. The fonts and WebP images are local.

### Booking guarantees

- The grid refreshes every 15 seconds while active and refreshes stale data on focus. Mutations invalidate related queries. Only a successful hold supplies a reservation and a quote. Only a successful confirmation followed by confirmed booking data produces the success screen.
- Times use the venue's IANA timezone. Clock-change days show UTC offsets to distinguish repeated hours. The timer compares `expires_at` to the current clock on each tick and on focus. Prices and refunds stay in integer paise until INR formatting.
- An in-flight hold blocks another submission for that account in the same tab across court and day changes. Use **Resume reservation** to return to the original slot. A personal hold remains personal after staff promotion.
- The client stores the hold receipt and an unresolved confirmation request in per-tab session storage, scoped to the API and user. For assisted bookings this can include the name and phone while the outcome is uncertain. A cancellation also retains its key until success. Retry the original request in the same tab. Closing the tab clears that recovery state. Check booking history before starting over.
- Confirmation and cancellation reuse their own `Idempotency-Key` after timeouts. A conflict refreshes the schedule and offers available alternatives. In-progress duplicates retain the original key. The client distinguishes the backend's current `about:blank` problems using their detail text where necessary.
- Requests time out after 15 seconds and use credentials for the HttpOnly refresh cookie. Access tokens stay in memory. Refresh shares one promise per tab and uses Web Locks where available for cross-tab serialization. Use a modern browser with Web Locks for multiple tabs. A stale 401 cannot replay a write under another signed-in identity.

### API boundaries

- The signed-out real homepage shows sport searches. Venue listing and detail require authentication. The list supports cursor and limit. Location, name and sport filter loaded pages, and the selected date drives court availability. Load more to search further. Card details trigger court reads as they enter view. Discovery limits concurrent detail and availability reads to four. Only complete court results contribute a starting price. **View Slots** prefers a court with a free matching time.
- No venue photo field or gallery endpoint exists. Generated sports imagery illustrates marketing and labelled demo records. Real venue details show the address and actual courts. There are no invented reviews or metrics.
- The service has no user directory, staff roster or assignment list. Invite an existing customer's profile ID. They review and accept the invitation by venue ID in **Profile**. On another browser, staff enter the assigned venue ID. The client verifies access with the manager-only rules read. The server enforces access for each operation.
- Owners can read current and numbered policies. Publishing uses raw `application/yaml` and the next version. A version conflict refreshes the active policy while keeping the draft for comparison. Review the changes and update the draft's version before resubmitting. Drafts remain in memory on the same venue's rules screen. Review example amounts before publishing. The backend determines quotes and refund amounts. Cancellation displays its calculation without implying that funds moved.
- Availability uses polling. A server push feed, payments, recurring bookings and venue media management are outside the implemented scope.

### Refresh the generated contract

Run from `Frontend/` after configuring the sibling backend. Review the snapshot and generated changes together.

```sh
(cd ../Backend && .venv/bin/python -c 'import json; from app.main import app; print(json.dumps(app.openapi()))') > openapi.json
npm run api
npm run typecheck
```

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

The browser suite launches its own Vite server in mock mode on port 5186. Leave `APP_URL` unset. CI runs these checks on pull requests and pushes to `frontend` and `main`. The four real-service tests run separately with the sibling backend. To run them on Linux as a regular user, install Bash, curl, PostgreSQL with `pg_config`, `initdb`, `pg_ctl` and `btree_gist`, plus `redis-server` and `redis-cli` on PATH. Keep ports 5188 and 5810 free.

```sh
(cd ../Backend && uv sync --locked)
bash e2e/real.sh
```

The script starts isolated services in a temporary directory, runs migrations and checks the owner and staff workflow. It then runs two races with independent signed-in browser contexts. It stops its own Redis instance for the second race. It checks HTTP results, the recovery UI and the booking count, then shuts down the temporary services. It does not target a project database.

For a comparable mobile audit, start the real-mode production preview and run the following in another terminal with Chrome available.

```sh
npx lighthouse@13.9.0 http://localhost:4173/ --only-categories=performance,accessibility,best-practices,seo --chrome-flags="--headless" --output=html --output-path=/tmp/slotlock-lighthouse.html
```

### Local results on 18 December 2026

| Check | Result |
| --- | --- |
| TypeScript, ESLint, production build | Passed. Rollup removed two misplaced optimization comments in Zod. |
| Vitest and React Testing Library | 10 passed, including peak rounding and repeated local times |
| Playwright with MSW | 21 passed, including sign-in retries, password recovery, discovery and validation errors. |
| Playwright with FastAPI, PostgreSQL and Redis | 4 passed. Coverage includes staff promotion with a personal hold, assisted booking, cancellation, competing rule updates, delayed holds and court selection. Each race produced one booking. With Redis disabled, both holds succeeded and one confirmation returned 409. |
| Layout and axe | Seven widths from 320 to 1920 px. No horizontal page overflow in the sweep. No automated violations on the audited light and dark screens. |
| Lighthouse 13.9.0 mobile, local production home before the audit fixes | Performance 97, accessibility 100, best practices 100, SEO 100. LCP 1.6 s, blocking time 180 ms, CLS 0. |

The final Lighthouse run followed an earlier 89 performance result and a change to defer ScrollTrigger. Lab scores vary with host load. Browser verification used Chromium. Manual assistive technology review, other browser engines, deployed network performance and production infrastructure remain unverified.
