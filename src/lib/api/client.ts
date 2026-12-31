import type { components, paths } from '@/types/api'
import { syncClock } from '@/lib/utils/time'
export type Schema = components['schemas']
export type User = Schema['UserResponse']
export type Venue = Schema['VenueDetail']
export type Court = Schema['CourtResponse']
export type Slot = Schema['SlotResponse']
export type Booking = Schema['BookingResponse']
export type Filters = NonNullable<paths['/bookings']['get']['parameters']['query']>
export const mock = import.meta.env.VITE_API_MODE === 'mock'
export const base = mock
  ? '/mock-api'
  : (import.meta.env.VITE_API_URL || 'http://localhost:8000').replace(/\/$/, '')
// The refresh cookie is scoped to /auth. Keep that path when the proxy preserves it.
const authBase = !mock && import.meta.env.VITE_SAME_ORIGIN_AUTH === 'true' ? '' : base
export const sessionKey = 'slotlock.session.' + base
export const expired = 'Your reservation has expired. Please select a slot again.'
export const taken = 'Someone just booked this slot. Here are the next available times.'

export class Problem extends Error {
  status: number
  until: number
  type: string
  constructor(status: number, detail: string, until = 0, type = 'about:blank', cause?: unknown) {
    super(detail, { cause })
    this.status = status
    this.until = until
    this.type = type
  }
  get processing() {
    return (
      this.status === 409 &&
      (this.type.endsWith('/idempotency-in-progress') ||
        this.message === 'Request with this key is in progress')
    )
  }
  get taken() {
    return (
      this.status === 409 &&
      !this.processing &&
      (this.type.endsWith('/slot-taken') ||
        ['Slot is booked', 'Slot is held', 'Slot is already booked'].includes(this.message))
    )
  }
}

export function transient(error: Error) {
  return error instanceof Problem && (error.status === 429 || error.status >= 500)
}

// Only login/logout change generation. Rotation within a session keeps it stable.
let generation = 0
let token = ''
let identity: number | undefined
let rotation: Promise<User> | undefined
type Options = {
  method?: 'GET' | 'DELETE' | 'POST'
  body?: unknown
  key?: string
  signal?: AbortSignal
  public?: boolean
}
async function send<T>(path: string, opts: Options = {}, retry = true): Promise<T> {
  const session = generation
  const checkSession = () => {
    if (!opts.public && session !== generation)
      throw new Problem(401, 'The account changed. Check the original account before retrying.')
  }
  const used = token
  const headers = new Headers()
  if (!opts.public && used) headers.set('Authorization', 'Bearer ' + used)
  if (opts.key) headers.set('Idempotency-Key', opts.key)
  const yaml = typeof opts.body === 'string'
  if (opts.body !== undefined)
    headers.set('Content-Type', yaml ? 'application/yaml' : 'application/json')
  const timeout = AbortSignal.timeout(path === '/events' ? 75000 : 15000)
  const signal = opts.signal ? AbortSignal.any([opts.signal, timeout]) : timeout
  let result: Response
  let data
  const started = performance.now()
  try {
    const prefix = path.startsWith('/auth/') ? authBase : base
    result = await fetch(prefix + path, {
      method: opts.method ?? (opts.body === undefined ? 'GET' : 'POST'),
      signal,
      credentials: 'include',
      headers,
      cache: 'no-store',
      body: yaml ? String(opts.body) : JSON.stringify(opts.body),
    })
    if (!mock) syncClock(result.headers.get('Date'), started)
    if (path === '/events' && result.ok) {
      checkSession()
      return result as T
    }
    const text = await result.text()
    data = text ? JSON.parse(text) : undefined
  } catch (cause) {
    if (opts.signal?.aborted) throw cause
    throw new Problem(
      503,
      timeout.aborted
        ? 'The request timed out. Check your connection and retry.'
        : 'Could not reach SlotLock. Check your connection and retry.',
      0,
      'about:blank',
      cause,
    )
  }
  checkSession()
  if (result.ok) return data as T
  if (result.status === 401 && !opts.public) {
    if (retry) {
      if (used === token) await refresh()
      checkSession()
      if (token) return send<T>(path, opts, false)
    }
    expire()
  }
  const after = result.headers.get('Retry-After')
  const until = after
    ? Number.isFinite(+after)
      ? Date.now() + Number(after) * 1000
      : Date.parse(after)
    : 0
  const fields = data?.errors
    ?.map((e: { field: string; message: string }) => e.field + ' — ' + e.message)
    .join('. ')
  throw new Problem(
    result.status,
    fields || data?.detail || 'Request failed. Please retry.',
    until,
    data?.type,
  )
}
function expire(signedOut = false) {
  if (!signedOut && localStorage.getItem(sessionKey))
    window.dispatchEvent(new Event('session-expired'))
  generation++
  token = ''
  identity = undefined
  localStorage.removeItem(sessionKey)
  window.dispatchEvent(new Event('session-ended'))
}
const serial = async <T>(fn: () => Promise<T>) =>
  navigator.locks ? navigator.locks.request(sessionKey, fn) : fn()
export function sessionFor(id: number) {
  const session = localStorage.getItem(sessionKey)
  return session?.startsWith(id + ':') ? session : null
}
function receive(auth: Schema['AccessTokenResponse'], login = false) {
  token = auth.access_token
  identity = auth.user.id
  // A tab away during logout can miss the storage event. Only a fresh login changes the marker.
  if (login || !sessionFor(identity))
    localStorage.setItem(sessionKey, identity + ':' + crypto.randomUUID())
  return auth.user
}
export function refresh() {
  const before = generation
  if (!rotation)
    rotation = serial(async () => {
      if (before !== generation) throw new Problem(401, 'The account changed.')
      try {
        const auth = await send<Schema['AccessTokenResponse']>('/auth/refresh', {
          public: true,
          method: 'POST',
        })
        if (identity && identity !== auth.user.id)
          throw new Problem(401, 'Account changed. Please sign in again.')
        return receive(auth)
      } catch (e) {
        if (e instanceof Problem && e.status === 401) expire()
        throw e
      }
    }).finally(() => {
      rotation = undefined
    })
  return rotation
}
function query(values: Record<string, unknown>) {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(values))
    if (value != null && value !== '') params.set(key, String(value))
  return params.size ? '?' + params : ''
}
const venuePath = (id: number) => '/venues/' + id
export const api = {
  events: (signal: AbortSignal) => send<Response>('/events', { signal }),
  register: (body: Schema['RegisterRequest']) =>
    send<Schema['MessageResponse']>('/auth/register', { public: true, body }),
  forgotPassword: (body: Schema['ForgotPasswordRequest']) =>
    send<Schema['MessageResponse']>('/auth/forgot_password', { public: true, body }),
  resetPassword: (body: Schema['ResetPasswordRequest']) =>
    send<void>('/auth/reset_password', { public: true, body }),
  login: (body: Schema['LoginRequest']) =>
    serial(async () => {
      const auth = await send<Schema['AccessTokenResponse']>('/auth/login', { public: true, body })
      generation++
      return receive(auth, true)
    }),
  logout: () =>
    serial(async () => {
      await send<void>('/auth/logout', { public: true, method: 'POST' })
      expire(true)
    }),
  me: (signal?: AbortSignal) => send<User>('/me', { signal }),
  sessions: (signal: AbortSignal) =>
    send<Schema['RefreshSessionResponse'][]>('/auth/sessions', { signal }),
  revokeSession: (id: string) =>
    send<void>('/auth/sessions/' + encodeURIComponent(id), { method: 'DELETE' }),
  logoutOthers: () => send<void>('/auth/logout_others', { method: 'POST' }),
  venues: (cursor: string | null, signal: AbortSignal, limit = 6, mine = false) =>
    send<Schema['VenuePage']>('/venues' + query({ cursor, limit, mine: mine || undefined }), {
      signal,
    }),
  venue: (id: number, signal: AbortSignal, history = false) =>
    send<Venue>(venuePath(id) + (history ? '?history=true' : ''), { signal }),
  createVenue: (body: Schema['VenueRequest']) => send<Schema['VenueResponse']>('/venues', { body }),
  createCourt: (id: number, body: Schema['CourtRequest']) =>
    send<Court>(venuePath(id) + '/courts', { body }),
  staff: (id: number, signal: AbortSignal) =>
    send<Schema['StaffMember'][]>(venuePath(id) + '/staff', { signal }),
  closures: (id: number, signal: AbortSignal) =>
    send<Schema['ClosureResponse'][]>(venuePath(id) + '/closures', { signal }),
  pause: (id: number, body: Schema['ClosureRequest']) =>
    send<Schema['ClosureResponse']>(venuePath(id) + '/closures', { body }),
  resume: (id: number, closure: number) =>
    send<void>(venuePath(id) + '/closures/' + closure, { method: 'DELETE' }),
  archive: (id: number, court?: number) =>
    send<void>(venuePath(id) + (court ? '/courts/' + court : ''), { method: 'DELETE' }),
  invite: (id: number, user_id: number) =>
    send<Schema['StaffResponse']>(venuePath(id) + '/staff', { body: { user_id } }),
  accept: (id: number) =>
    send<Schema['StaffResponse']>(venuePath(id) + '/staff/accept', { method: 'POST' }),
  invitations: (signal: AbortSignal) =>
    send<Schema['StaffInvitation'][]>('/venues/staff/invitations', { signal }),
  reject: (id: number) => send<void>(venuePath(id) + '/staff/reject', { method: 'POST' }),
  remove: (id: number, user: number) =>
    send<void>(venuePath(id) + '/staff/' + user, { method: 'DELETE' }),
  rules: (id: number, signal: AbortSignal, version?: number) =>
    send<Schema['RulesResponse']>(venuePath(id) + '/rules' + query({ version }), { signal }),
  publish: (id: number, body: string) =>
    send<Schema['RulesResponse']>(venuePath(id) + '/rules', { body }),
  grid: (court: number, date: string, signal: AbortSignal) =>
    send<Schema['Availability']>('/courts/' + court + '/availability' + query({ date }), {
      signal,
    }),
  holds: (signal: AbortSignal) => send<Schema['ActiveHold'][]>('/holds', { signal }),
  hold: async (body: Schema['HoldRequest']) => {
    const key = base + '.cooldown.' + identity
    const until = Number(localStorage.getItem(key))
    if (until > Date.now()) throw new Problem(429, 'Too many requests', until)
    try {
      return await send<Schema['HoldResponse']>('/holds', { body })
    } catch (e) {
      if (e instanceof Problem && e.status === 429) localStorage.setItem(key, String(e.until))
      throw e
    }
  },
  release: (id: string) => send<void>('/holds/' + id, { method: 'DELETE' }),
  confirm: (body: Schema['ConfirmRequest'], key: string) =>
    send<Booking>('/confirm', { body, key }),
  bookings: (filters: Filters, signal: AbortSignal) =>
    send<Schema['BookingPage']>('/bookings' + query(filters), { signal }),
  booking: (id: number, signal: AbortSignal) => send<Booking>('/bookings/' + id, { signal }),
  cancel: (id: number, key: string) =>
    send<Booking>('/bookings/' + id + '/cancel', { key, method: 'POST' }),
}
