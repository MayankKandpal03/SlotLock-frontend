# SlotLock redesign review

31 December 2026 · Chromium · local production previews and development test suites

## Screens

| Flow | Before | After |
| --- | --- | --- |
| Landing | [Full page](before-home-1280.webp) | [Full page](after-home-1280.webp) · [First viewport](home.webp) · [Held time demo](demo-hold.webp) |
| Discovery | [Search results](before-discovery-1280.webp) | [Open times by venue](after-discovery-1280.webp) |
| Mobile selection | [Original court](before-court-375.webp) | [Selected slot and summary](after-court-375.webp) |
| Owner | [Day calendar](before-owner-calendar-1280.webp) | [Day calendar](after-owner-calendar-1280.webp) |
| Reception | [Mobile schedule](before-staff-375.webp) | [Mobile schedule](after-staff-375.webp) |

[Two pending invitations on a phone](invitations.webp) show the decision a customer can make for each venue. Public captures use the real-mode build. Authenticated images show explicit demo data. Scheduled dates, availability and folds differ between captures. The phone selection capture shows the active viewport to record the sticky header and dock.

## Design review

The baseline review covered 29 screens and states. The most consequential issues were loss of search context on sign-in, a summary obscuring the selected slot on phones, and a calendar that put court selection and date controls too far down the screen.

### 1. Creative direction

The project combines an athletic public page with restrained working screens. The court diagram is the one extended interaction. Users can inspect any stage or go directly to search. The [design guide](../../DESIGN.md) records the tokens, motion, asset provenance and design references.

| Detail | 1536 × 1024 concept and production comparison |
| --- | --- |
| Composition | The photo starts at x=724 in both. The search panel spans the split near y=642. |
| Typography | Two condensed lines and a ball on the final baseline. Anton sets the promise and Geist handles inputs and schedule figures. |
| Photography | An original, generated forehand faces the headline. The player reaches higher than in the study. The separate mobile crop keeps the ball and racquet visible. |
| Controls | A tennis ball marks Sport. Location accepts text and Sport accepts suggestions or arbitrary names. Date uses a native calendar. |
| Content | The next section begins at the bottom of the viewport. Production sport links use football, badminton and tennis. The calendar example uses actual supported channels. |

The navigation labels, “One slot. One booking.”, the supporting sentence, all three search labels, “Search” and “Explore by sport” match the concept. Live availability requires sign-in. The next step is explicit on the sport links and the account form. Impeccable's source scan flagged two Geist declarations. The family stays for legibility in data-heavy screens. Anton and the drawn identity carry the public display type.

### 2. Booking and venue work

- Search retains the location, sport and date through authentication. Each venue links to the earliest three distinct openings with court and price in the accessible name. A new grid check precedes any hold.
- With a Los Angeles browser clock, the demo still showed the venue’s 6 AM IST start. After another user held that slot, the customer could choose 7, 8 or 9 AM. The selected time stays above the phone summary. The timer explains what happens at expiry and announces milestones. Confirmation still needs the server result. Delayed or lost responses keep the existing recovery path.
- The phone dashboard shows the day controls, court picker and first rows together. The next venue reservation includes its court. Quick booking carries the visible court and date. The arrow keys skip disabled cells. Enter opens a booking or starts assisted entry.
- The refund editor uses the existing policy validator and version check. Changing the draft has no effect until the owner publishes. The profile lists active sessions and confirms sign-out on other devices.

### 3. Polish and accessibility

| Check | Finding and outcome |
| --- | --- |
| Responsive | 314 layout cases across 29 states. Light mode covered 320, 375, 390, 430, 768, 1024, 1280, 1440 and 1920 px plus 844 × 390 landscape. Eight core states also ran in dark mode at 375, 768 and 1280 px. No page overflow or broken images. The overflow probe also flagged a visually hidden heading. The owner picker visibly names the venue. |
| Interaction | Playwright keyboard walkthroughs covered skip navigation, menu containment, Escape, hash navigation, demo buttons, failed validation, invitation choices, the booking flow and keyboard scheduling. A short 375 × 380 viewport simulated a keyboard taking up space. The browser suite also tested 200% reflow. |
| Motion | Reviewed normal and reduced motion. Corrected the menu focus destination, retained the fully visible text in the demo buttons' accessible names and fixed a two-pixel shift when changing dates. |
| Automated accessibility | 58 axe scans across 29 states, in 1280 px light and 375 px dark, using WCAG 2.0 and 2.1 A/AA and 2.2 AA tags. Five additional 390 px scans covered loading, a competing hold, expiry, an empty search and a missing venue. All 63 scans reported zero violations. The browser suite separately covers the two-invitation profile at 320 px. |
| Scope | Bundled Playwright Chromium ran the checks. The browser MCP launch was unavailable. No physical phone keyboard, assistive technology session, other browser engine or formal WCAG conformance assessment was performed. |

## Verification

| Command from Frontend | Result |
| --- | --- |
| `npm run typecheck` and `npm run lint` | Passed |
| `npm run test` | 14 passed |
| `npm run build` and explicit MSW demo build | Passed. Rollup stripped two misplaced annotation comments in Zod. |
| `npm run e2e` | 34 passed. The 14 real-service tests are guarded here. |
| `bash e2e/real.sh` | 14 passed separately against two FastAPI workers, temporary PostgreSQL and Redis. Includes contract drift, session revocation, invitations, competing confirmations, closure updates and reconnects. |

## Performance

| Page | Performance | Accessibility | Best practices | SEO | LCP | CLS | TBT | Transfer |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Home before | 99 | 100 | 100 | 100 | 1.67 s | 0 | 113 ms | 679 KiB |
| Home | 99 | 100 | 100 | 100 | 1.97 s | 0 | 76 ms | 531 KiB |
| Home desktop | 100 | 100 | 100 | 100 | 0.58 s | 0 | 0 ms | 578 KiB |
| Sign in | 100 | 100 | 100 | 100 | 0.91 s | 0 | 69 ms | 268 KiB |
| Register | 98 | 100 | 100 | 100 | 0.91 s | 0 | 158 ms | 268 KiB |
| Forgot password | 100 | 100 | 100 | 100 | 0.91 s | 0 | 70 ms | 268 KiB |
| Reset without token | 100 | 100 | 100 | 100 | 0.91 s | 0 | 44 ms | 268 KiB |

Lighthouse 13.9.1 measured a local Vite production preview in headless Chromium with simulated mobile throttling or the desktop preset. Each row is a single run. Password reset used the token-free error state. No field INP or deployed network measurements were available. Scores will vary with device, network and host load.

The first redesign pass measured 2.64 s mobile LCP on home and 3.36 s on sign-in. A separate phone AVIF avoids downloading hidden parts of the square photograph. Shared page, dialog, toggle and demo transitions use CSS. Motion still handles booking feedback and slot selection. Loading the account screens with the entry removes a second request chain on direct sign-in. Other feature screens stay split. The final entry costs 126 KB gzip, up from 114.5 KB at the first pass. The shared React bundle is a separate 69 KB gzip.

## Implementation map

| Files | Responsibility |
| --- | --- |
| `index.html`, `public/mark*.svg`, `public/images`, `package*.json`, `src/styles` | Identity, local font packages, responsive art, tokens and responsive layout |
| `src/app/App.tsx`, `src/components`, `src/routes/Landing.tsx`, `src/lib/animation/story.ts` | Route loading, navigation, reusable controls, dialog focus, demonstration and GSAP cleanup |
| `src/features/{auth,staff}`, `src/lib/api/client.ts`, `src/mocks/browser.ts` | Search context, profile, invitations and session revocation using existing authenticated endpoints |
| `src/features/{venues,availability,holds,bookings}` | Availability links, state labels, summary positioning, countdown and booking history |
| `src/features/{owner,rules}` | Calendar, management, staff workflows, pricing and cancellation policy drafts |
| `e2e/{access,app,race}.spec.ts`, `DESIGN.md`, `README.md` and this directory | Regressions, setup, design guidance and visual evidence |

## Limitations and follow-up

1. The API requires authentication to list venues, supports cursor pagination and has no venue media field. Search filters loaded pages. Future API work could add server-side location and sport filtering, public discovery and owner-managed images.
2. A staff member on a new browser may need the assigned venue ID. The existing permissions check verifies that ID. An authenticated assignment lookup would remove that step.
3. The backend computes cancellation amounts. No money is transferred here. The interface makes no payment claim.
4. Before broader rollout, check VoiceOver and TalkBack with real touch keyboards, Safari and Firefox. Measure field LCP, CLS and INP on actual connections and monitor the cost of the account forms as they grow.
