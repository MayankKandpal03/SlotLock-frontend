import { useState, useRef, useLayoutEffect } from 'react'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  keepPreviousData,
  useQuery,
  useMutation,
  useIsMutating,
  type UseQueryResult,
} from '@tanstack/react-query'
import {
  ArrowLeft,
  Sunrise,
  Sun,
  Moon,
  Check,
  Clock,
  LockKeyhole,
  RefreshCw,
  MapPin,
} from 'lucide-react'
import { motion } from 'motion/react'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { Button } from '@/components/ui/button'
import { Alert } from '@/components/ui/alert'
import { Blank, Loading, ErrorState } from '@/components/shared/Feedback'
import {
  api,
  base,
  type Venue,
  type Slot,
  type Court,
  type Schema,
  Problem,
  taken,
} from '@/lib/api/client'
import { cache, useVenue, grid, changed, useActiveHolds } from '@/lib/api/queries'
import { changesOffset, local, day, money } from '@/lib/utils/time'
import { useClock, useWait } from '@/hooks/useClock'
import { useSession } from '@/features/auth/session'
import { photo } from '@/features/venues/Search'
import { receipt, storeReceipt } from '@/features/holds/receipt'
import { Resume } from '@/features/holds/Reservations'
import { DateStrip, validDate } from './DateStrip'
export const free = (slot: Slot, now: number) =>
  slot.status === 'FREE' && Date.parse(slot.start) > now
export function SlotButton({
  slot,
  active,
  zone,
  now,
  pick,
  offset,
}: {
  slot: Slot
  active: boolean
  zone: string
  now: number
  pick: () => void
  offset: boolean
}) {
  const past = Date.parse(slot.start) <= now
  const state = active
    ? 'Selected'
    : past
      ? 'Expired'
      : slot.status === 'FREE'
        ? 'Available'
        : slot.status === 'CLOSED'
          ? 'Closed'
          : slot.status === 'BOOKED'
            ? 'Booked'
            : 'Held'
  const Icon = active ? Check : slot.status === 'BOOKED' ? LockKeyhole : Clock
  return (
    <motion.button
      type="button"
      whileTap={{ scale: 0.97 }}
      className="slot"
      data-state={state}
      disabled={!free(slot, now)}
      aria-pressed={active}
      onClick={pick}
    >
      <strong>{local(slot.start, zone, offset ? 'h:mm a xxx' : 'h:mm a')}</strong>
      <span>
        {state !== 'Available' && <Icon />}
        {state}
      </span>
      <span>{money(slot.price_paise)}</span>
      {active && <motion.i layoutId="slot-select" transition={{ duration: 0.17 }} />}
    </motion.button>
  )
}
export function Summary({
  venue,
  court,
  slot,
  price,
}: {
  venue: Venue
  court: Court
  slot: Slot
  price: number
}) {
  return (
    <div className="summary">
      <strong>
        {venue.name} · {court.name}
      </strong>
      <p>{local(slot.start, venue.timezone, 'EEE, d MMM yyyy')}</p>
      <p className="time-range">
        {local(slot.start, venue.timezone)} – {local(slot.end, venue.timezone)} ·{' '}
        {court.slot_minutes} min
      </p>
      <p className="muted">IST</p>
      <div className="row spread">
        <span>Total</span>
        <strong>{money(price)}</strong>
      </div>
    </div>
  )
}
const periods = [
  ['Morning', Sunrise],
  ['Afternoon', Sun],
  ['Evening', Moon],
] as const
function AvailabilityGrid({
  venue,
  court,
  date,
  initial,
  availability,
}: {
  venue: Venue
  court: Court
  date: string
  initial: string | null
  availability: UseQueryResult<Schema['Availability']>
}) {
  const now = useClock(10000)
  const navigate = useNavigate()
  const location = useLocation()
  const user = useSession().data!
  const [start, choose] = useState(initial)
  const [notice, setNotice] = useState<string | undefined>(location.state?.notice)
  const switching =
    availability.isPlaceholderData ||
    (!!availability.data &&
      (availability.data.court_id !== court.id || availability.data.date !== date))
  const slots = availability.data?.slots ?? []
  const selected = switching ? undefined : slots.find((s) => s.start === start && free(s, now))
  const layout = useRef<HTMLDivElement>(null)
  const selectedStart = selected?.start
  useLayoutEffect(() => {
    if (!selectedStart || !layout.current) return
    const active = layout.current.querySelector<HTMLElement>('.slot[aria-pressed=true]')
    const summary = layout.current.querySelector<HTMLElement>('.bookingbar')
    if (!active || !summary) return
    const rect = active.getBoundingClientRect()
    const docked = getComputedStyle(summary).position === 'fixed'
    const bottom = docked ? summary.getBoundingClientRect().top : window.innerHeight
    // Keep the selection between the sticky navigation and the newly opened summary.
    if (rect.top < 88 || rect.bottom > bottom - 10) {
      window.scrollBy({
        top: rect.top - Math.max(88, (bottom + 80 - rect.height) / 2),
        behavior: 'instant',
      })
    }
  }, [selectedStart])
  // Switching days or courts remounts this grid while the reservation can still be in flight.
  const mutationKey = ['hold', user.id]
  const reserving = useIsMutating({ mutationKey }) > 0
  const hold = useMutation({
    mutationKey,
    mutationFn: async (slot: Slot) => {
      if (day(venue.timezone, slot.start) !== date)
        throw new Error('The schedule changed. Refresh availability and select your time again.')
      const result = await api.hold({ court_id: court.id, start: slot.start, end: slot.end })
      storeReceipt(user.id, {
        ...result,
        court,
        slot,
        date,
        venue,
        personal: user.role === 'user',
        key: crypto.randomUUID(),
        back: location.pathname + location.search,
      })
      return result
    },
    onSuccess: changed,
    onError: (error) => {
      if (error instanceof Problem && error.taken) {
        choose(null)
        setNotice(
          error.message === 'Slot is held'
            ? 'Someone is holding this slot. Here are the next available times.'
            : taken,
        )
        changed()
      }
    },
  })
  const deadline = Number(localStorage.getItem(base + '.cooldown.' + user.id))
  const issue = deadline > Date.now() ? new Problem(429, 'Too many requests', deadline) : hold.error
  const wait = useWait(issue)
  const saved = receipt(user.id)
  const holds = useActiveHolds(user.id)
  const active = holds.data?.filter((h) => Date.parse(h.expires_at) > now) ?? []
  const personal = user.role === 'user' && !reserving
  const pending =
    saved?.pending ||
    (personal &&
      saved &&
      Date.parse(saved.expires_at) > now &&
      (!holds.data || active.some((h) => h.hold_id === saved.hold_id)))
  const resumeOnly = pending || (personal && active.some((h) => h.personal))
  const zone = venue.timezone
  const offset = changesOffset(date, zone)
  const conflict =
    notice ||
    (start && !selected && availability.isSuccess
      ? 'This time is no longer available. Please select another slot.'
      : '')
  const pick = (s: Slot) => {
    if (!reserving && !switching) {
      choose(s.start)
      setNotice(undefined)
      if (!wait) hold.reset()
    }
  }
  return (
    <div className="slotlayout" ref={layout}>
      <section className="stack" aria-busy={switching}>
        <div className="row spread">
          <p className="muted">
            {court.sport} · {court.opens_at.slice(0, 5)} – {court.closes_at.slice(0, 5)} ·{' '}
            {court.slot_minutes} min · IST
          </p>
          <button
            className="icon refresh"
            aria-busy={availability.isFetching}
            aria-label="Refresh availability"
            disabled={availability.isFetching}
            onClick={() => availability.refetch()}
          >
            <RefreshCw />
          </button>
        </div>
        {availability.isPending && <Loading />}
        {availability.error && (
          <ErrorState error={availability.error} retry={() => availability.refetch()} />
        )}
        {switching && (
          <span className="sr-only" role="status">
            Updating times
          </span>
        )}
        {!switching && conflict && (
          <Alert>
            <p>{conflict}</p>
            <div className="row">
              {availability.isSuccess &&
                !availability.isFetching &&
                slots
                  .filter((s) => free(s, now))
                  .slice(0, 3)
                  .map((s) => (
                    <Button key={s.start} variant="outline" onClick={() => pick(s)}>
                      {local(s.start, zone)}
                    </Button>
                  ))}
            </div>
          </Alert>
        )}
        {!switching && availability.isSuccess && !slots.some((s) => free(s, now)) && (
          <Blank
            title={
              slots.length && slots.every((s) => s.status === 'CLOSED')
                ? 'Bookings paused'
                : 'No free times left'
            }
          >
            Try another date or court.
          </Blank>
        )}
        {periods.map(([name, Icon], i) => {
          const group = slots.filter((s) => {
            const h = Number(local(s.start, zone, 'H'))
            return (h < 12 ? 0 : h < 17 ? 1 : 2) === i
          })
          return group.length ? (
            <section key={name} inert={switching} aria-hidden={switching}>
              <h3 className="row">
                <Icon />
                {name}
              </h3>
              <div className="slots">
                {group.map((slot) => (
                  <SlotButton
                    key={slot.start}
                    slot={slot}
                    zone={zone}
                    active={selected === slot}
                    pick={() => pick(slot)}
                    now={now}
                    offset={offset}
                  />
                ))}
              </div>
            </section>
          ) : null
        })}
      </section>
      <aside
        className="panel stack bookingbar"
        data-chosen={!!selected || !!resumeOnly || reserving}
      >
        <h3>Booking summary</h3>
        <span className="sr-only" role="status">
          {selected && !resumeOnly
            ? court.name +
              ' · ' +
              local(selected.start, zone) +
              ' selected, ' +
              money(selected.price_paise)
            : ''}
        </span>
        {holds.error && <ErrorState error={holds.error} retry={() => holds.refetch()} />}
        {pending ? (
          <Button asChild>
            <Link to="/hold">
              {saved?.pending ? 'Check pending confirmation' : 'Resume reservation'}
            </Link>
          </Button>
        ) : (
          !reserving && active.map((h) => <Resume key={h.hold_id} hold={h} />)
        )}
        {!resumeOnly && (
          <>
            {selected ? (
              <Summary venue={venue} court={court} slot={selected} price={selected.price_paise} />
            ) : (
              <p className="muted">Select an available time to see your booking details.</p>
            )}
            {issue &&
              !(issue instanceof Problem && (issue.taken || (issue.status === 429 && !wait))) && (
                <ErrorState error={issue} />
              )}
            <Button
              disabled={!selected || reserving || !!wait || !!availability.error}
              onClick={() => {
                if (selected && !cache.isMutating({ mutationKey }))
                  hold.mutate(selected, { onSuccess: () => navigate('/hold') })
              }}
            >
              <LockKeyhole data-icon="inline-start" />
              {reserving ? 'Reserving…' : 'Hold Slot'}
            </Button>
            <p className="muted">Hold for up to 5 minutes, then confirm.</p>
          </>
        )}
      </aside>
    </div>
  )
}
export function CourtPicker({ venue }: { venue: Venue }) {
  const [params, setParams] = useSearchParams()
  const today = day(venue.timezone)
  const date = validDate(params.get('date'), today)
  const court = venue.courts.find((c) => c.id === Number(params.get('court'))) ?? venue.courts[0]
  // Keep the query observer across switches, but reset selection and hold state with the keyed grid.
  const availability = useQuery({
    ...grid(court?.id ?? 0, date),
    placeholderData: keepPreviousData,
  })
  const change = (d: string, id: number) =>
    setParams({ date: d, court: String(id) }, { replace: true })
  if (!court) return <Blank title="No courts listed" />
  return (
    <>
      <DateStrip value={date} select={(d) => change(d, court.id)} today={today} />
      <ToggleGroup
        type="single"
        value={String(court.id)}
        aria-label="Court"
        onValueChange={(v) => {
          if (v) change(date, Number(v))
        }}
      >
        {venue.courts.map((c) => (
          <ToggleGroupItem key={c.id} value={String(c.id)}>
            {c.name}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <AvailabilityGrid
        key={court.id + date}
        availability={availability}
        venue={venue}
        court={court}
        date={date}
        initial={params.get('start')}
      />
    </>
  )
}
export default function Slots() {
  const id = Number(useParams().id)
  const { data: v, error, refetch } = useVenue(id)
  return (
    <div className="page stack court-page">
      <Link className="row back-link" to="/venues">
        <ArrowLeft />
        Explore Venues
      </Link>
      {!Number.isInteger(id) || id <= 0 ? (
        <Blank title="Venue not found" />
      ) : error ? (
        <ErrorState error={error} retry={() => refetch()} />
      ) : !v ? (
        <Loading />
      ) : (
        <>
          <div className="venuehead">
            {photo(v)}
            <div className="stack">
              <h1>{v.name}</h1>
              <p className="row">
                <MapPin />
                {v.address}
              </p>
            </div>
          </div>
          <CourtPicker venue={v} />
        </>
      )}
    </div>
  )
}
