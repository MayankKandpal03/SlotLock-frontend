# SlotLock
One slot, one booking.

Customers reserve a sports court on a phone. Reception staff enter a call, walk-in or WhatsApp booking while talking to a player. Owners manage access, courts and policies across venues. A delayed response must never make a user guess whether to submit twice.

The web client uses React, TypeScript and the adjacent FastAPI application. PostgreSQL decides conflicts, Redis offers advisory holds, and the service quotes integer paise and refunds. Venue-local times and explicit statuses must work with keyboards, screen readers, reduced motion and zoom. Aim for WCAG 2.2 AA.

The build scope and OpenAPI are the evidence for capabilities. Examples are marked. Do not imply payments, reviews, analytics or live push updates.
