import { TZDate } from '@date-fns/tz'
import type { Booking, Schema, User, Venue } from '@/lib/api/client'
import { day, local } from '@/lib/utils/time'
import { scaledMultiplier } from '@/lib/validation/policy'
import { catalog } from './catalog'
type Receipt = Schema['HoldRequest'] & Schema['HoldResponse'] & { user: number; personal: boolean }
export type Db = {
  archivedVenues?: number[]
  archivedCourts?: number[]
  closures?: Schema['ClosureResponse'][]
  venues: Venue[]
  users: User[]
  credentials: Record<string, string>
  resets?: Record<string, { hash: string; expires: number }>
  members: Schema['StaffResponse'][]
  rules: Schema['RulesResponse'][]
  holds: Receipt[]
  bookings: Booking[]
  keys: Record<string, { body: string; booking: Booking }>
}
export const now = () => new Date().toISOString()
export const template: Schema['Policy'] = {
  pricing: {
    base_paise: 80000,
    peak: { days: ['fri', 'sat', 'sun'], from: '18:00', to: '22:00', multiplier: '1.5' },
  },
  cancellation: {
    refund_tiers: [
      { hours_before: 24, refund_pct: 100 },
      { hours_before: 6, refund_pct: 50 },
      { hours_before: 0, refund_pct: 0 },
    ],
  },
}
export function times(db: Db, v: Venue, id: number, date: string) {
  const c = v.courts.find((c) => c.id === id)!
  const rule = db.rules.find((r) => r.venue_id === v.id)
  if (!rule) return null
  const pricing = rule.body.pricing
  const rate = pricing.courts?.find((c) => c.court_id === id) ?? pricing
  const windows = [...(rate.peak ? [rate.peak] : []), ...(rate.windows ?? [])]
  const instant = (clock: string) =>
    new TZDate(
      ...([
        Number(date.slice(0, 4)),
        Number(date.slice(5, 7)) - 1,
        Number(date.slice(8)),
        ...clock.slice(0, 5).split(':').map(Number),
      ] as [number, number, number, number, number]),
      v.timezone,
    ).getTime()
  const slots: Schema['SlotResponse'][] = []
  const duration = c.slot_minutes * 60000
  const close = instant(c.closes_at)
  for (let t = instant(c.opens_at); duration > 0 && t + duration <= close; t += duration) {
    const start = new Date(t).toISOString(),
      end = new Date(t + duration).toISOString()
    const busy = db.bookings.some(
      (b) => b.court_id === id && b.status === 'CONFIRMED' && b.start === start,
    )
    const held = db.holds.find(
      (h) => h.court_id === id && h.start === start && Date.parse(h.expires_at) > Date.now(),
    )
    const closed = db.closures?.some(
      (block) =>
        block.venue_id === v.id &&
        (!block.court_id || block.court_id === id) &&
        (!block.start ||
          !block.end ||
          (Date.parse(block.start) < t + duration && Date.parse(block.end) > t)),
    )
    const clock = local(start, v.timezone, 'HH:mm')
    const weekday = local(start, v.timezone, 'EEE').toLowerCase()
    const base_paise = rate.weekday_paise?.[weekday] ?? rate.base_paise
    const peak = windows.find(
      (w) => w.days.some((d) => d === weekday) && clock >= w.from && clock < w.to,
    )
    slots.push({
      start,
      end,
      held_until: held?.expires_at,
      status: busy ? 'BOOKED' : held ? 'HELD' : closed ? 'CLOSED' : 'FREE',
      price_paise: peak
        ? Math.round((base_paise * scaledMultiplier(peak.multiplier)) / 10000)
        : base_paise,
    })
  }
  return { court_id: id, timezone: v.timezone, date, rule_version: rule.version, slots }
}
function seed(): Db {
  const users: User[] = (['user', 'owner', 'staff'] as const).map((role, i) => ({
    role,
    id: i + 1,
    username: ['Aarav', 'Mira', 'Kabir'][i],
    email: role + '@example.com',
  }))
  const db: Db = {
    venues: structuredClone(catalog),
    users,
    credentials: {},
    members: [{ venue_id: 1, user_id: 3, accepted_at: now() }],
    rules: catalog.map((v) => ({
      venue_id: v.id,
      published_by: v.owner_id,
      published_at: now(),
      version: 1,
      body: template,
    })),
    holds: [],
    bookings: [],
    keys: {},
  }
  const v = db.venues[0]
  for (const court of v.courts) {
    const grid = times(db, v, court.id, day(v.timezone))!
    const channels = ['call', 'whatsapp', 'walkin', 'app'] as const
    channels.forEach((channel, i) => {
      const { start, end, price_paise } = grid.slots[[1, 5, 9, 12][i] + court.id - 1]
      db.bookings.unshift({
        id: db.bookings.length + 1,
        venue_id: v.id,
        court_id: court.id,
        user_id: i === 3 ? 1 : null,
        customer_name: i === 3 ? null : ['Anika Rao', 'Rohan Das', 'Nisha Jain'][i],
        customer_phone: i === 3 ? null : '9000000000',
        start,
        end,
        status: 'CONFIRMED',
        channel,
        price_paise,
        refund_paise: null,
        rule_version: 1,
        created_by: i === 3 ? 1 : 3,
        created_at: now(),
        cancelled_at: null,
      })
    })
  }
  return db
}
const storage = 'slotlock.demo.v1'
export function save(db: Db) {
  localStorage.setItem(storage, JSON.stringify(db))
}
export function load(): Db {
  const data = localStorage.getItem(storage)
  if (data) {
    const db: Db = JSON.parse(data)
    for (const venue of db.venues) venue.timezone = 'Asia/Kolkata'
    return db
  }
  const db = seed()
  save(db)
  return db
}
