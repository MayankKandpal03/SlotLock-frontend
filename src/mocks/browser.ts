import { http, HttpResponse } from 'msw'
import { setupWorker } from 'msw/browser'
import type { Booking, Schema, User } from '@/lib/api/client'
import { day } from '@/lib/utils/time'
import { readPolicy } from '@/lib/validation/policy'
import { load, save, times, now } from './data'

const ok = (value: unknown, status = 200) => HttpResponse.json(value as object, { status })
const error = (status: number, detail: string) =>
  HttpResponse.json(
    {
      type: 'about:blank',
      status,
      title: detail,
      detail,
      success: false,
      request_id: crypto.randomUUID(),
    },
    { status, headers: { 'Content-Type': 'application/problem+json' } },
  )
const missing = () => error(404, 'Resource not found')
const denied = () => error(403, 'Permission denied')
const empty = () => new HttpResponse(null, { status: 204 })
const demoSession = 'slotlock.demo.identity'
function session(user: User) {
  localStorage.setItem(demoSession, String(user.id))
  return ok({ user, access_token: 'demo-' + user.id, token_type: 'bearer' })
}
async function digest(input: string) {
  return btoa(
    String.fromCharCode(
      ...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input))),
    ),
  )
}

async function respond(request: Request) {
  const url = new URL(request.url)
  const q = url.searchParams
  const path = url.pathname.slice('/mock-api'.length)
  const [, resource, raw, action, child] = path.split('/')
  const id = Number(raw)
  const post = request.method === 'POST'
  const db = load()
  const commit = (value: Response) => {
    save(db)
    return value
  }
  const account = db.users.find((u) => u.id === Number(localStorage.getItem(demoSession)))
  if (path === '/auth/forgot_password') {
    const { email } = (await request.json()) as Schema['ForgotPasswordRequest']
    const user = db.users.find((u) => u.email === email.toLowerCase())
    sessionStorage.removeItem('slotlock.demo.resetLink')
    if (user) {
      const token = crypto.randomUUID()
      db.resets ??= {}
      db.resets[user.email] = { hash: await digest(token), expires: Date.now() + 900000 }
      sessionStorage.setItem('slotlock.demo.resetLink', '/reset-password?token=' + token)
    }
    return commit(ok({ message: 'If the account exists, a reset link will be sent' }, 202))
  }
  if (path === '/auth/reset_password') {
    const { token, new_password } = (await request.json()) as Schema['ResetPasswordRequest']
    const hash = await digest(token)
    const email = Object.entries(db.resets ?? {}).find(
      ([, r]) => r.hash === hash && r.expires > Date.now(),
    )?.[0]
    if (!email || !db.resets) return error(400, 'Invalid or expired reset link')
    db.credentials[email] = await digest(email + new_password)
    delete db.resets[email]
    sessionStorage.removeItem('slotlock.demo.resetLink')
    if (account?.email === email) localStorage.removeItem(demoSession)
    return commit(empty())
  }
  if (path === '/auth/register' || path === '/auth/login') {
    const body = (await request.json()) as Schema['RegisterRequest']
    const email = body.email.toLowerCase()
    const user = db.users.find((u) => u.email === email)
    const hash = await digest(email + body.password)
    if (raw === 'login') {
      if (
        !user ||
        (db.credentials[email]
          ? db.credentials[email] !== hash
          : user.id > 3 || body.password !== 'playdemo')
      )
        return error(401, 'Invalid email or password')
      return session(user)
    }
    if (user || db.users.some((u) => u.username === body.username))
      return error(409, 'User already exists')
    db.users.push({ id: db.users.length + 10, username: body.username, email, role: body.role })
    db.credentials[email] = hash
    return commit(ok({ message: 'Registration request received' }, 201))
  }
  if (path === '/auth/logout') {
    localStorage.removeItem(demoSession)
    return empty()
  }
  if (path === '/auth/refresh' && account) return session(account)
  if (!account || request.headers.get('Authorization') !== 'Bearer demo-' + account.id)
    return error(401, 'Invalid or expired session')
  if (path === '/me') return ok(account)
  // A single browser identity is shared by all tabs in the demo.
  if (path === '/auth/sessions' && !post) {
    const created = now()
    const expires = new Date(Date.now() + 86400000).toISOString()
    return ok([
      {
        id: 'demo',
        user_id: account.id,
        current: true,
        version: 1,
        created_at: created,
        expires_at: expires,
        sliding_expiry: expires,
      } satisfies Schema['RefreshSessionResponse'],
    ])
  }
  if (path === '/auth/logout_others' && post) return empty()
  const owner = (venue: number) =>
    account.role === 'owner' && db.venues.some((v) => v.id === venue && v.owner_id === account.id)
  const manages = (venue: number) =>
    owner(venue) ||
    db.members.some((m) => m.user_id === account.id && m.venue_id === venue && m.accepted_at)
  function page<T>(items: T[]) {
    const start = Number(q.get('cursor')),
      end = start + (Number(q.get('limit')) || 20)
    return ok({
      items: items.slice(start, end),
      next_cursor: end < items.length ? String(end) : null,
    })
  }
  if (path === '/venues') {
    if (!post)
      return page(
        db.venues
          .filter((v) => !db.archivedVenues?.includes(v.id) && (!q.has('mine') || owner(v.id)))
          .map((v) => ({
            id: v.id,
            owner_id: v.owner_id,
            name: v.name,
            address: v.address,
            timezone: v.timezone,
            created_at: v.created_at,
          })),
      )
    if (account.role !== 'owner') return denied()
    const body = (await request.json()) as Schema['VenueRequest']
    if (
      db.venues.some(
        (v) =>
          !db.archivedVenues?.includes(v.id) &&
          owner(v.id) &&
          v.name === body.name &&
          v.address === body.address,
      )
    )
      return error(409, 'Venue already exists')
    const result = {
      ...body,
      timezone: 'Asia/Kolkata',
      id: db.venues.length + 1,
      owner_id: account.id,
      created_at: now(),
    }
    db.venues.unshift({ ...result, courts: [] })
    return commit(ok(result, 201))
  }
  if (path === '/venues/staff/invitations' && request.method === 'GET') {
    if (account.role !== 'user') return denied()
    const pending = new Set(
      db.members.filter((m) => m.user_id === account.id && !m.accepted_at).map((m) => m.venue_id),
    )
    return ok(
      db.venues
        .filter((v) => pending.has(v.id) && !db.archivedVenues?.includes(v.id))
        .map(({ id, name, address }) => ({ venue_id: id, name, address }))
        .sort((a, b) => a.name.localeCompare(b.name) || a.venue_id - b.venue_id),
    )
  }
  if (resource === 'venues') {
    const venue = db.venues.find((v) => v.id === id)
    if (!venue) return missing()
    if (
      !action &&
      q.get('history') === 'true' &&
      (manages(id) || db.bookings.some((b) => b.user_id === account.id && b.venue_id === id))
    )
      return ok(venue)
    if (db.archivedVenues?.includes(id)) return missing()
    const courts = venue.courts.filter((c) => !db.archivedCourts?.includes(c.id))
    if (request.method === 'DELETE' && (!action || action === 'courts')) {
      if (!owner(id)) return denied()
      const targets = courts.filter((c) => !action || c.id === Number(child)).map((c) => c.id)
      if (action && !targets.length) return missing()
      if (
        db.holds.some(
          (h) => targets.includes(h.court_id) && Date.parse(h.expires_at) > Date.now(),
        ) ||
        db.bookings.some(
          (b) =>
            targets.includes(b.court_id) &&
            b.status === 'CONFIRMED' &&
            Date.parse(b.end) > Date.now(),
        )
      )
        return error(409, 'An active hold or an ongoing or future booking prevents deletion')
      db.archivedCourts = [...(db.archivedCourts ?? []), ...targets]
      db.closures = db.closures?.filter(
        (c) => c.venue_id !== id || (action && !targets.includes(c.court_id ?? 0)),
      )
      if (!action) {
        db.archivedVenues = [...(db.archivedVenues ?? []), id]
        for (const membership of db.members.filter((m) => m.venue_id === id && m.accepted_at)) {
          const staff = db.users.find((u) => u.id === membership.user_id)
          if (staff) staff.role = 'user'
        }
        db.members = db.members.filter((m) => m.venue_id !== id)
      }
      return commit(empty())
    }
    if (!action) return ok({ ...venue, courts })
    if (post && action === 'staff' && (child === 'accept' || child === 'reject')) {
      if (account.role !== 'user') return denied()
      const m = db.members.find((m) => m.user_id === account.id && m.venue_id === id)
      if (!m || m.accepted_at) return missing()
      if (child === 'reject') {
        db.members = db.members.filter((member) => member !== m)
        return commit(empty())
      }
      account.role = 'staff'
      m.accepted_at = now()
      return commit(ok(m))
    }
    if (action === 'rules' && !post) {
      if (!manages(id)) return denied()
      const rule = db.rules.find(
        (r) => r.venue_id === id && (!q.has('version') || r.version === Number(q.get('version'))),
      )
      return rule
        ? ok(rule)
        : q.has('version')
          ? missing()
          : error(409, 'Venue has no published pricing rules')
    }
    if (!owner(id)) return denied()
    if (action === 'closures') {
      const items = (db.closures ??= [])
      if (request.method === 'GET')
        return ok(
          items.filter((c) => c.venue_id === id && (!c.end || Date.parse(c.end) > Date.now())),
        )
      if (request.method === 'DELETE') {
        if (!items.some((c) => c.venue_id === id && c.id === Number(child))) return missing()
        db.closures = items.filter((c) => c.venue_id !== id || c.id !== Number(child))
        return commit(empty())
      }
      const body = (await request.json()) as Schema['ClosureRequest']
      const { court_id = null, start = null, end = null } = body
      if (start && !('court_id' in body)) return error(422, 'Choose a court or all courts')
      if (court_id !== null && !courts.some((c) => c.id === court_id)) return missing()
      const timestamp = (s: string) =>
        typeof s === 'string' &&
        /^\d{4}-\d\d-\d\d[Tt ].*(?:Z|[+-]\d\d:?\d\d)$/i.test(s) &&
        Number(s.slice(0, 4)) >= 2 &&
        Number(s.slice(0, 4)) <= 9998 &&
        Number.isFinite(Date.parse(s))
      if (
        (start !== null || end !== null) &&
        (!start ||
          !end ||
          !timestamp(start) ||
          !timestamp(end) ||
          Date.parse(start) >= Date.parse(end))
      )
        return error(422, 'Enter both times with the end after the start')
      if (end && Date.parse(end) <= Date.now())
        return error(422, 'Choose an end time in the future')
      const closure = {
        id: Math.max(0, ...items.map((c) => c.id)) + 1,
        venue_id: id,
        court_id,
        start,
        end,
      }
      items.push(closure)
      return commit(ok(closure, 201))
    }
    if (action === 'courts') {
      const body = (await request.json()) as Schema['CourtRequest']
      if (courts.some((c) => c.name === body.name))
        return error(409, 'Court name already in use at this venue')
      const result = { ...body, id: db.venues.flatMap((v) => v.courts).length + 1, venue_id: id }
      venue.courts.push(result)
      return commit(ok(result, 201))
    }
    if (action === 'staff') {
      if (request.method === 'GET')
        return ok(
          db.members
            .filter((m) => m.venue_id === id)
            .map((m) => ({ ...m, username: db.users.find((u) => u.id === m.user_id)?.username })),
        )
      const user_id = post
        ? ((await request.json()) as Schema['StaffRequest']).user_id
        : Number(child)
      const user = db.users.find((u) => u.id === user_id)
      if (!user) return missing()
      const m = db.members.find((m) => m.user_id === user_id && m.venue_id === id)
      if (!post) {
        if (!m) return missing()
        if (m.accepted_at) user.role = 'user'
        db.members = db.members.filter((x) => x !== m)
        return commit(empty())
      }
      if (m || user.role !== 'user')
        return error(409, 'Invite an existing customer without a pending invitation.')
      const result = { user_id, venue_id: id, accepted_at: null }
      db.members.push(result)
      return commit(ok(result, 201))
    }
    if (action === 'rules') {
      const { version, ...body } = readPolicy(await request.text())
      if (body.pricing.courts?.some((r) => !courts.some((c) => c.id === r.court_id)))
        return error(422, 'Choose active courts from this venue for pricing')
      const next = 1 + db.rules.filter((r) => r.venue_id === id).length
      if (version && version !== next) return error(409, 'Expected the next rule version')
      const result = {
        version: next,
        body,
        venue_id: id,
        published_by: account.id,
        published_at: now(),
      }
      db.rules.unshift(result)
      return commit(ok(result, 201))
    }
  }
  if (path === '/holds' && request.method === 'GET')
    return ok(
      db.holds
        .filter((h) => h.user === account.id && Date.parse(h.expires_at) > Date.now())
        .map((h) => ({
          ...h,
          venue_id: db.venues.find((v) => v.courts.some((c) => c.id === h.court_id))!.id,
        })),
    )
  if (resource === 'courts' || path === '/holds') {
    const body = post ? ((await request.json()) as Schema['HoldRequest']) : null
    const court = body?.court_id ?? id
    const v = db.venues.find((v) => v.courts.some((c) => c.id === court))
    if (!v || db.archivedVenues?.includes(v.id) || db.archivedCourts?.includes(court))
      return missing()
    const grid = times(db, v, court, body ? day(v.timezone, body.start) : q.get('date')!)
    if (!grid) return error(409, 'Venue has no published pricing rules')
    if (!body) return ok(grid)
    if (account.role !== 'user' && !manages(v.id)) return denied()
    const slot = grid.slots.find((s) => s.start === body.start && s.end === body.end)
    if (!slot || Date.parse(slot.start) <= Date.now())
      return error(422, 'Select a future slot from the court’s day grid')
    if (slot.status !== 'FREE') return error(409, 'Slot is ' + slot.status.toLowerCase())
    if (
      account.role === 'user' &&
      db.holds.some(
        (h) => h.personal && h.user === account.id && Date.parse(h.expires_at) > Date.now(),
      )
    )
      return error(409, 'Finish or release your existing reservation before holding another slot')
    const receipt = {
      hold_id: crypto.randomUUID(),
      expires_at: new Date(Math.min(Date.now() + 300000, Date.parse(slot.start))).toISOString(),
      quote: { price_paise: slot.price_paise, rule_version: grid.rule_version, reasons: ['base'] },
    }
    db.holds.push({ ...body, ...receipt, user: account.id, personal: account.role === 'user' })
    return commit(ok(receipt, 201))
  }
  const visible = db.bookings.filter((b) => b.user_id === account.id || manages(b.venue_id))
  const booking = visible.find((b) => b.id === id)
  if (resource === 'bookings' && !post) {
    if (raw) return booking ? ok(booking) : missing()
    const period = q.get('period')
    const now = Date.now()
    const matches = visible.filter(
      (b) =>
        (q.get('mine') !== 'true' || b.user_id === account.id) &&
        (!period || (period === 'upcoming' ? Date.parse(b.end) > now : Date.parse(b.end) <= now)) &&
        (!q.has('venue_id') || b.venue_id === Number(q.get('venue_id'))) &&
        (!q.has('court_id') || b.court_id === Number(q.get('court_id'))) &&
        (!q.has('status') || q.get('status') === b.status) &&
        (!q.has('date') ||
          q.get('date') === day(db.venues.find((v) => v.id === b.venue_id)!.timezone, b.start)),
    )
    if (period === 'upcoming')
      matches.sort((a, b) => Date.parse(a.start) - Date.parse(b.start) || a.id - b.id)
    return page(matches)
  }
  const body = path === '/confirm' ? ((await request.json()) as Schema['ConfirmRequest']) : null
  const key = account.id + ':' + request.headers.get('Idempotency-Key')
  const fingerprint = path + JSON.stringify(body)
  const saved = db.keys[key]
  if (saved) {
    if (saved.body !== fingerprint)
      return error(422, 'Idempotency-Key already used for a different request')
    return visible.some((b) => b.id === saved.booking.id)
      ? ok(saved.booking, body ? 201 : 200)
      : missing()
  }
  const record = (result: Booking) => {
    db.keys[key] = { body: fingerprint, booking: structuredClone(result) }
    return commit(ok(result, body ? 201 : 200))
  }
  if (action === 'cancel') {
    if (!booking) return missing()
    if (booking.status !== 'CONFIRMED' || Date.parse(booking.start) <= Date.now())
      return error(409, 'Booking is already cancelled or started')
    const rule = db.rules.find(
      (r) => r.venue_id === booking.venue_id && r.version === booking.rule_version,
    )!
    const tier = rule.body.cancellation.refund_tiers.find(
      (t) => Date.parse(booking.start) - Date.now() >= t.hours_before * 3600000,
    )!
    booking.refund_paise = Math.round((booking.price_paise * tier.refund_pct) / 100)
    booking.cancelled_at = now()
    booking.status = 'CANCELLED'
    return record(booking)
  }
  if (resource === 'holds' || body) {
    const h = db.holds.find((h) => h.hold_id === (body?.hold_id ?? raw))
    if (!h || Date.parse(h.expires_at) <= Date.now())
      return error(410, 'Hold expired or no longer available')
    if (h.user !== account.id) return denied()
    db.holds = db.holds.filter((x) => x !== h)
    if (!body) return commit(empty())
    const venue = db.venues.find((v) => v.courts.some((c) => c.id === h.court_id))!
    if ((h.personal ?? account.role === 'user') !== (body.channel === 'app')) return denied()
    if (body.channel !== 'app' && !manages(venue.id)) return denied()
    if (
      db.bookings.some(
        (b) => b.status === 'CONFIRMED' && b.start === h.start && b.court_id === h.court_id,
      )
    )
      return commit(error(409, 'Slot is already booked'))
    const result: Booking = {
      id: db.bookings.length + 1,
      venue_id: venue.id,
      court_id: h.court_id,
      start: h.start,
      end: h.end,
      user_id: body.channel === 'app' ? account.id : null,
      channel: body.channel,
      customer_name: body.customer_name ?? null,
      customer_phone: body.customer_phone ?? null,
      created_at: now(),
      created_by: account.id,
      cancelled_at: null,
      status: 'CONFIRMED',
      refund_paise: null,
      price_paise: h.quote.price_paise,
      rule_version: h.quote.rule_version,
    }
    db.bookings.unshift(result)
    return record(result)
  }
  return missing()
}
export const startMocks = () =>
  setupWorker(
    http.all('/mock-api/*', async ({ request }) =>
      navigator.locks
        ? navigator.locks.request('slotlock.fixtures', () => respond(request))
        : respond(request),
    ),
  ).start({ onUnhandledRequest: 'bypass', quiet: true })
