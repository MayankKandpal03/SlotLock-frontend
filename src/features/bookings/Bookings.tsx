import { useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { Link, useLocation, useParams } from 'react-router-dom'
import { motion, AnimatePresence, useReducedMotion } from 'motion/react'
import { ChevronRight } from 'lucide-react'
import { toast } from 'sonner'
import { api, base, type Booking, type Filters, type Venue } from '@/lib/api/client'
import { useBookings, useVenue, changed } from '@/lib/api/queries'
import { channels, local, money } from '@/lib/utils/time'
import { useClock, useWait } from '@/hooks/useClock'
import { home, useSession } from '@/features/auth/session'
import { Refresh } from '@/components/shared/Refresh'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { Blank, Loading, ErrorState, Sheet } from '@/components/shared/Feedback'
function Status({ b }: { b: Booking }) {
  return (
    <Badge variant="secondary" data-status={b.status}>
      {b.status === 'CONFIRMED' ? 'Confirmed' : 'Cancelled'}
    </Badge>
  )
}
function BookingRow({ b }: { b: Booking }) {
  const { data: v } = useVenue(b.venue_id, true)
  return (
    <motion.li layout initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <Link className="bookingrow" to={'/bookings/' + b.id}>
        <div>
          <strong>
            {v?.name ?? 'Venue #' + b.venue_id} ·{' '}
            {v?.courts.find((c) => c.id === b.court_id)?.name ?? 'Court #' + b.court_id}
          </strong>
          <p>
            {v
              ? local(b.start, v.timezone, 'EEE, d MMM yyyy') + ' · ' + local(b.start, v.timezone)
              : local(b.start, 'Asia/Kolkata', 'EEE, d MMM yyyy · h:mm a')}
          </p>
        </div>
        <div>
          {b.customer_name || 'Booking #' + b.id}
          <p className="muted">
            {channels[b.channel]} {b.customer_phone}
          </p>
        </div>
        <strong>{money(b.price_paise)}</strong>
        <Status b={b} />
        <ChevronRight />
      </Link>
    </motion.li>
  )
}
export function BookingList({
  venue,
  management = !!venue,
}: {
  venue?: Venue
  management?: boolean
}) {
  const [tab, set] = useState(management ? 'All' : 'Upcoming')
  const { data: user } = useSession()
  const [date, select] = useState('')
  const now = useClock(30000)
  const filters: Filters = {
    mine: management ? undefined : true,
    venue_id: venue?.id,
    period: tab === 'Upcoming' ? 'upcoming' : tab === 'Past' ? 'past' : undefined,
    date: date || undefined,
    status: tab === 'Cancelled' ? 'CANCELLED' : tab === 'All' ? undefined : 'CONFIRMED',
  }
  const list = useBookings(filters)
  const rows = (list.data?.pages.flatMap((p) => p.items) ?? []).filter((b) =>
    tab === 'Upcoming' ? Date.parse(b.end) > now : tab === 'Past' ? Date.parse(b.end) <= now : true,
  )
  return (
    <div className="stack">
      <div className="row spread">
        <ToggleGroup
          aria-label="Booking status"
          type="single"
          value={tab}
          onValueChange={(v) => {
            if (v) set(v)
          }}
        >
          {[...(management ? ['All'] : []), 'Upcoming', 'Past', 'Cancelled'].map((t) => (
            <ToggleGroupItem key={t} value={t}>
              {t}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        {management && (
          <input
            type="date"
            aria-label="Booking date"
            value={date}
            onChange={(e) => select(e.target.value)}
          />
        )}
      </div>
      {list.isPending ? (
        <Loading />
      ) : list.error ? (
        <ErrorState error={list.error} retry={() => list.refetch()} />
      ) : rows.length ? (
        <ul>
          <AnimatePresence initial={false}>
            {rows.map((b) => (
              <BookingRow key={b.id} b={b} />
            ))}
          </AnimatePresence>
        </ul>
      ) : (
        <Blank title={list.hasNextPage ? 'No matches on these pages' : 'No bookings here'}>
          {management ? (
            'Change your filters to check another day.'
          ) : user?.role === 'staff' ? (
            'Your personal bookings appear here.'
          ) : (
            <Link className="textlink" to="/venues">
              Explore Venues
            </Link>
          )}
        </Blank>
      )}
      {list.hasNextPage && (
        <Button disabled={list.isFetching} variant="outline" onClick={() => list.fetchNextPage()}>
          Load more bookings
        </Button>
      )}
    </div>
  )
}
export function Upcoming() {
  const list = useBookings({ mine: true, status: 'CONFIRMED', period: 'upcoming', limit: 3 })
  const now = useClock(30000)
  const entries = (list.data?.pages.flatMap((p) => p.items) ?? []).filter(
    (b) => Date.parse(b.end) > now,
  )

  return (
    <section className="customer-summary stack">
      <div className="row spread">
        <h2>Upcoming bookings</h2>
        <Link className="textlink" to="/bookings">
          View all bookings
        </Link>
      </div>
      {list.error ? (
        <ErrorState error={list.error} retry={() => list.refetch()} />
      ) : list.isPending ? (
        <p>Checking bookings…</p>
      ) : entries.length ? (
        <>
          <ul>
            <BookingRow b={entries[0]} />
          </ul>
          {entries.length > 1 && (
            <details className="more-bookings">
              <summary>Show {entries.length - 1} more</summary>
              <ul>
                {entries.slice(1).map((b) => (
                  <BookingRow key={b.id} b={b} />
                ))}
              </ul>
            </details>
          )}
        </>
      ) : (
        <p className="muted">No upcoming bookings.</p>
      )}
    </section>
  )
}

export function Bookings() {
  return (
    <div className="page stack">
      <div className="row spread">
        <h1>My Bookings</h1>
        <Refresh label="bookings" queries={['bookings', 'booking']} />
      </div>
      <BookingList />
    </div>
  )
}
function Cancel({ booking }: { booking: Booking }) {
  const [open, set] = useState(false)
  const user = useSession().data!
  const key = base + '.cancel.' + user.id + '.' + booking.id
  const cancel = useMutation({
    mutationFn: () => {
      const value = sessionStorage.getItem(key) || crypto.randomUUID()
      sessionStorage.setItem(key, value)
      return api.cancel(booking.id, value)
    },
    onSuccess: () => {
      sessionStorage.removeItem(key)
      set(false)
      toast.success('Booking cancelled')
    },
    onSettled: changed,
  })
  const wait = useWait(cancel.error)
  return (
    <>
      <Button variant="destructive" onClick={() => set(true)}>
        Cancel booking
      </Button>
      {open && (
        <Sheet
          title="Cancel booking?"
          description="This releases the court. Your refund amount will be calculated using the rules saved at booking."
          close={() => {
            if (!cancel.isPending) set(false)
          }}
        >
          {cancel.error && <ErrorState error={cancel.error} />}
          <p className="cancel-summary">
            {local(booking.start, 'Asia/Kolkata', 'EEE, d MMM yyyy · h:mm a')} IST ·{' '}
            {money(booking.price_paise)}
          </p>
          <Button
            variant="destructive"
            onClick={() => cancel.mutate()}
            disabled={cancel.isPending || !!wait}
          >
            Yes, cancel
          </Button>
          <Button variant="outline" disabled={cancel.isPending} onClick={() => set(false)}>
            Keep booking
          </Button>
        </Sheet>
      )}
    </>
  )
}
function Details({ b, v }: { b: Booking; v: Venue }) {
  const location = useLocation()
  const [success, set] = useState(!!location.state?.confirmed)
  const reduced = useReducedMotion()
  const user = useSession().data!
  const now = useClock(15000)
  const confirmed = b.status === 'CONFIRMED'
  const personal = b.user_id === user.id
  const court = v.courts.find((c) => c.id === b.court_id)
  const lines = [
    ['Reference', '#' + b.id],
    ['Venue', v.name],
    ['Court', court?.name ?? 'Court #' + b.court_id],
    ['Date', local(b.start, v.timezone, 'EEE, d MMM yyyy')],
    ['Time', local(b.start, v.timezone) + ' – ' + local(b.end, v.timezone) + ' IST'],
    ['Channel', channels[b.channel]],
    ['Customer', b.customer_name],
    ['Phone', b.customer_phone],
    ['Confirmed price', money(b.price_paise)],
    ['Rule version', String(b.rule_version)],
    ['Refund amount', b.refund_paise === null ? null : money(b.refund_paise)],
  ]
  return (
    <div className="receipt panel stack">
      {success && confirmed && (
        <svg aria-hidden="true" viewBox="0 0 64 64" width="58" className="mx-auto">
          <circle cx="32" cy="32" r="32" fill="var(--lime)" />
          <motion.path
            d="M17 33l10 10 20-22"
            stroke="#101612"
            strokeWidth="5"
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
            initial={{ pathLength: reduced ? 1 : 0 }}
            animate={{ pathLength: 1 }}
          />
        </svg>
      )}
      <h1>{success && confirmed ? 'Booking confirmed' : 'Booking details'}</h1>
      {(!success || !confirmed) && <Status b={b} />}
      <dl className="stack">
        {lines.map(
          ([k, val]) =>
            val && (
              <div key={k} data-field={k} className="row spread">
                <dt>{k}</dt>
                <dd>{val}</dd>
              </div>
            ),
        )}
      </dl>
      {b.refund_paise !== null && (
        <p className="muted">This amount is a calculation. No money has been transferred.</p>
      )}
      {success && confirmed ? (
        <Button asChild>
          <Link to={location.pathname} replace onClick={() => set(false)}>
            View booking
          </Link>
        </Button>
      ) : (
        confirmed && Date.parse(b.start) > now && <Cancel booking={b} />
      )}
      <Link className="textlink" to={personal ? '/bookings' : home(user)}>
        {personal ? 'My Bookings' : 'Back to schedule'}
      </Link>
    </div>
  )
}
export default function BookingDetail() {
  const id = Number(useParams().id)
  const booking = useQuery({
    queryKey: ['booking', id],
    queryFn: ({ signal }) => api.booking(id, signal),
    staleTime: 0,
  })
  const venue = useVenue(booking.data?.venue_id || 0, true)
  return (
    <main id="main" className="page">
      {booking.error || venue.error ? (
        <ErrorState
          error={booking.error || venue.error}
          retry={() => (booking.error ? booking.refetch() : venue.refetch())}
        />
      ) : booking.data && venue.data ? (
        <Details b={booking.data} v={venue.data} />
      ) : (
        <Loading />
      )}
    </main>
  )
}
