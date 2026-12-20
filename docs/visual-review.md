# SlotLock visual review

The [landing study](concepts/concept.webp) and [workflow study](concepts/system.webp) were internal design references created for this project. The build scope and API determine what the interface can say and do.

## Evidence

The [production homepage](landing.webp) was captured with Playwright Chromium at the landing study's native 1586 × 992 viewport. The comparison used the actual page after fonts and the hero entrance settled, followed by a scroll through sport search, the product demonstration and the owner preview. I inspected the reference and rendered captures with the image viewer. I also reviewed the registration, discovery, selected slot, timer, receipt, booking list, owner setup, calendar, staff and rules screens at 390, 768 and 1440 CSS pixels.

## Fidelity ledger

| Area | Study | Browser and decision |
| --- | --- | --- |
| Hero copy | Three short lines, one supporting sentence, two actions | The three lines, punctuation, sentence, Explore Venues and List Your Venue match. The navigation keeps Explore Venues, How It Works, For Venue Owners, Sign In and Get Started in order. No extra hero copy. |
| Composition | Racket and ball near center, player to the right, text on the shaded left | The final crop preserves the racket, player, diagonal lines and shadow. Phone layout positions the player above the headline. The top overlay improves white navigation contrast. |
| Lettering and brand | Heavy geometric headlines, a slanted court padlock and white wordmark | Local Montserrat and Inter give the three-line heading and compact operational labels. The vector mark stays sharp in the sidebar and header. The thinner outline moon is consistent with the Lucide controls. |
| Actions and search | Lime primary, outlined secondary, one white search bar across the hero | The desktop actions share a baseline. The search bar begins near y=750 at the reference size. Location, Sport, Date and Search preserve the study's order. Labels and values are separate, and the rail wraps to two columns on phones. |
| First section below the hero | Featured venues at the fold | The production guest view shows Explore by sport and an Explore Venues link because listings require a session. The authenticated customer and demo views use Featured venues. Demo cards have illustrations and no invented popularity, ratings or favorite buttons. |
| How It Works | Three steps and a dark time list with a lime court | The live example labels itself Product demo, uses the six requested times and changes 5 PM from available to held to confirmed. A click selects a step. The SVG court turns into a lock. Reduced motion leaves the steps operable without scroll playback. |
| Customer booking | Date strip, court choices, compact times, summary and a separate circular timer | The desktop grid includes price and state text on each slot. The phone summary stays above the safe area. The timer, release action and confirmed receipt are separate screens. Text and icons identify unavailable times in both themes. |
| Operations | Dark sidebar, court columns, channel blocks and timeline | A day table preserves court columns and times. Channel names accompany colors. The mobile view selects one court and opens details in a bottom sheet. The owner preview uses a labelled schedule. No unsupported week switch or customer directory. |

## Checks and limits

- The 320, 375, 390, 768, 1024, 1440 and 1920 px sweeps found no horizontal page overflow. The schedule and date strip have their own scrollable regions.
- A Playwright test uses 640 × 450 CSS pixels at device scale 2 to check the layout equivalent of a 1280 × 900 screen at 200% zoom, including keyboard booking. This is a reflow simulation.
- The light and dark axe sweep included the homepage, registration, discovery, slot picker, hold, confirmation, owner overview, pricing and staff management. The production guest page was checked separately. No automated violations were reported. A screen-reader audit and physical device testing remain useful release checks.
- The images are generated sports illustrations. No image is presented as evidence of the appearance of a real listed venue. The product uses live controls and text, with no screenshots embedded in the application.

## Audit follow-up

Reviewed recovery, discovery and rejected rule drafts at 320, 390, 768 and 1440 px. The welcome notification covered the first action on narrow phones, so sign-in now goes directly to the requested screen. The keyboard skip link stays hidden until focus. Light and dark axe checks also passed on both recovery forms.

For the six-venue fixture, initial catalogue requests fell from 25 to 10 at 390 × 844, 13 at 768 × 900 and 16 at 1440 × 900. Measurements include the list, venue details and visible court grids. Scrolling loads more grids. Real results depend on visible venues and court counts.
