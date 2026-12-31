---
name: SlotLock
description: One slot, one booking.
colors:
  ink: "#071b14"
  forest: "#003c2a"
  paper: "#f8f7f0"
  surface: "#ffffff"
  muted: "#526058"
  tennis: "#e0f638"
  line: "#cdd3cb"
  input: "#78877c"
  focus: "#006648"
  confirmed: "#176236"
  held: "#825000"
  danger: "#ad2525"
typography:
  display:
    fontFamily: "Anton, Impact, sans-serif"
    fontWeight: 400
    lineHeight: 1.015
    letterSpacing: "-0.042em"
  body:
    fontFamily: "Geist, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: "-0.015em"
  heading:
    fontFamily: "Geist, sans-serif"
    fontWeight: 735
    lineHeight: 1.12
    letterSpacing: "-0.043em"
rounded:
  control: "6px"
  panel: "8px"
spacing:
  xs: "4px"
  sm: "8px"
  field: "12px"
  md: "16px"
  lg: "24px"
  xl: "32px"
components:
  primary-action:
    backgroundColor: "{colors.forest}"
    textColor: "{colors.surface}"
    rounded: "{rounded.control}"
    padding: "10px 19px"
  search-action:
    backgroundColor: "{colors.tennis}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
---

# SlotLock

## Overview

SlotLock lets a player choose a time and lets a receptionist book that same court while taking a call. The two views must agree about what is free, what is being held and what the server has confirmed. Use the house phrase “One slot, one booking.” for discovery. In the working product, show the venue, court, time, cost and action before any supporting copy.

The identity comes from a slanted lock cut with service lines, an overhead forehand and the small ball that ends the headline. The horizontal search bar joins the headline and photograph. A drawn court contracts into a selectable time in the instructional demo. Carry the court lines into the timetable with fine rules and aligned numbers.

## Colors

Use the tokens in [index.css](src/styles/index.css) through semantic Tailwind and shadcn names. Reserve lime for a decisive action, the selected time, the demo and confirmation. Pair it with dark ink. Secondary actions use a neutral outline. Quiet greens denote bookable or confirmed times, amber denotes a hold and red marks cancellation or errors. An icon, label or both must accompany every state. Provide alternatives when a slot is taken.

Respect the saved preference, then the system setting. Dark screens use graphite #101612, a #19221d surface, light text and a lime focus ring. Keep a three-pixel visible outline and a separate surface gap around controls. Check contrast after changing either side of a pair.

## Typography

Use self-hosted Latin WOFF2 from Fontsource. [Anton](https://github.com/google/fonts/blob/main/ofl/anton/OFL.txt) and [Geist](https://github.com/google/fonts/blob/main/ofl/geist/OFL.txt) are licensed under the SIL Open Font License. Preserve the licenses distributed with the packages. The wordmark uses Geist at a heavy weight, with a small forward slant.

Anton belongs on the large public headlines, sport names and the discovery title. Size the first two lines together with the width of the image split. Keep the punctuation ball on the last baseline. A phone uses the whole text column above the image. Interface headings scale with clamp(), use sentence case for instructions and reserve a single h1 for the route. Geist handles all controls and dense schedules. Set tabular numbers for time, price and countdown. Show rupees using the API's integer paise amounts. Keep the IST label visible. Device activity uses the viewer’s local clock.

## Layout

Start on a four-pixel spacing scale. The outer gutter follows clamp(16px, 3.3vw, 72px). The public canvas stops expanding at 1792px. Reading and booking areas stop at 1240px and receipts at 570px. Keep actionable information closest to the control. Separate related groups with rules, then space. A large surface is warranted for forms, a quote or a modal.

| Viewport threshold | Behavior |
| --- | --- |
| 600–610px | Compact timetable, small receipt spacing and bottom-aligned dialogs |
| 680px | Place the photograph between the headline and search. Stack the location field over sport and date |
| 700px | Switch the timetable to a single selectable court |
| 800px | Stack the demonstration and owner compositions |
| 920px | Dock the selected booking summary. Keep the active time in view above it |
| 940px | Replace the rail and desktop navigation with a dialog. Center the auth form |
| 960px | Two discovery columns and reduced scroll work |
| 1100px | Stack split setup forms and compact the workspace |

The media queries live beside their components in [landing.css](src/styles/landing.css), [booking.css](src/styles/booking.css), [dashboard.css](src/styles/dashboard.css) and the shared stylesheet. The calendar’s JS query matches its 700px threshold so only the visible court loads on a phone. Allow natural page scrolling. Confine horizontal scrolling to the seven-day strip and wide timetables.

## Elevation and shapes

Align forms and schedules to the grid. Use the 1px line token between rows, 6px corners on actions and 8px on sheets of related content. The search crossing the photo seam has a small shadow for separation. Reserve circles for the timer, ball and compact controls. Shared stacking levels are 20 for the header, 25 for the dock, 50 for Radix dialogs and 100 for the skip link.

## Components and behavior

- **Search** keeps arbitrary sport names, location and date through authentication. Use real availability for the returned date. The public photo categories are illustrations. The real API supplies no venue photographs.
- **Discovery** shows the next three distinct available starts from fetched courts and the lowest matching quote for each. The starting price requires complete court results. Selecting a time opens a preselected court. Recheck the grid before allowing a hold.
- **Time cells** show state in words. Available cells show a price, selected cells show a check, held cells a clock, booked cells a lock and expired cells a struck-through time. Closures retain a label. A hold is provisional. Announce timer milestones and keep the ticking number quiet. Use the success check only after a confirmed server result.
- **Operations** uses a collapsible rail, a day selector, a current-time line and court headers. Enter opens a reservation or starts assisted entry. Arrow keys move to the next actionable cell along the same row or column. Keep the booking channel readable. Pricing and refund controls edit the versioned draft. Publication requires explicit review.
- **Account** lists pending invitations only for customers. Keep acceptance separate from rejection, confirm the role change and recheck venue access. Distinguish this browser from other sessions and confirm revocation. Keep tokens and session identifiers out of the interface.
- **Feedback** uses the shared alert, loading skeleton and Radix sheet. Focus the first invalid field, preserve the form on recoverable failures, and restore the invoking control on dismissal. Navigation from a sheet moves focus to the requested section.

## Motion

Use the shared 180ms action and 260ms entrance timings and cubic-bezier(0.22, 0.72, 0.22, 1) for routine transitions. The entrance bounce references the ball in the wordmark composition. The demonstration is the one extended interaction. Draw the court on approach and contract the highlighted interval to the selected time. Users control the steps. Keep the whole composition legible without JavaScript animation.

The [landing controller](src/lib/animation/story.ts) loads ScrollTrigger after scrolling and scopes effects with GSAP context. Revert on unmount. Limit photo movement to large fine-pointer screens. Motion follows the user preference and CSS disables nonessential transitions in reduced motion. Keep the live booking flow immediate and the scheduler still.

## Reference points

The player journey was checked against [Playtomic’s reservation flow](https://playerhelp.playtomic.com/hc/en-gb/articles/19831881490449-How-to-make-a-reservation-in-Playtomic-app) and the day grid against [Playtomic Manager’s schedule](https://helpmanager.playtomic.com/hc/en-gb/articles/20560058451985-Schedule-basics). [Linear](https://linear.app/) informed the separation of operational controls and navigation. The concept studies, photography and court graphic were made for this project.

## Review guardrails

Keep real venue names, prices and statuses in the authenticated product. Clearly label every example. Never add reviews, analytics or claims of payment without data. Test phone portrait, short landscape, both themes, 200% reflow, keyboard input, failed requests, slow replies and reduced motion after changing shared components.
