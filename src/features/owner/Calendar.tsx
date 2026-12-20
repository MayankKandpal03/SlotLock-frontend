import { useEffect, useState, useRef } from 'react'
import { useQueries } from '@tanstack/react-query'
import { Link, useNavigate } from 'react-router-dom'
import { ChevronLeft, ChevronRight, Clock, Plus, LockKeyhole } from 'lucide-react'
import { grid, useBookings } from '@/lib/api/queries'
import type { Venue, Court, Slot, Booking } from '@/lib/api/client'
import { channels, changesOffset, money, local, day, shift } from '@/lib/utils/time'
import { useClock } from '@/hooks/useClock'
import { Button } from '@/components/ui/button'
import { Sheet, ErrorState, Blank, Loading } from '@/components/shared/Feedback'
import { validDate } from '@/features/availability/DateStrip'
type Cell = { court: Court; slot: Slot; booking?: Booking }
function useNarrow() {
  const [match, set] = useState(() => matchMedia('(max-width:700px)').matches)
  useEffect(() => {
    const media = matchMedia('(max-width:700px)')
    const update = () => set(media.matches)
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])
  return match
}
export default function Calendar({
  venue: v,
  root,
  overview,
}: {
  venue: Venue
  root: string
  overview: boolean
}) {
  const zone = v.timezone
  const today = day(zone)
  const [chosen, set] = useState('')
  const date = chosen || today
  const clock = changesOffset(date, zone) ? 'h:mm a xxx' : 'h:mm a'
  const narrow = useNarrow()
  const [id, select] = useState(v.courts[0]?.id)
  const courts = narrow ? v.courts.filter((c) => c.id === id) : v.courts
  const grids = useQueries({ queries: courts.map((c) => grid(c.id, date)) })
  const list = useBookings({ venue_id: v.id, date, status: 'CONFIRMED', limit: 100 })
  const bookings = list.data?.pages.flatMap((p) => p.items) ?? []
  const now = useClock(15000)
  const schedule = useRef<HTMLDivElement>(null)
  const loaded = grids.length > 0 && grids.every((g) => g.isSuccess)
  useEffect(() => {
    const el = schedule.current
    if (!el || !loaded) return
    const current = el.querySelector<HTMLElement>('[aria-current=time]')
    el.scrollTop = current
      ? (current.previousElementSibling instanceof HTMLElement
          ? current.previousElementSibling.offsetTop
          : current.offsetTop) - (el.querySelector('thead')?.clientHeight || 0)
      : 0
  }, [date, loaded, id])
  const [inspect, open] = useState<Cell>()
  const navigate = useNavigate()
  const times = new Set<number>()
  const rows = grids.map((g, i) => {
    const column = new Map<number, Cell>()
    for (const slot of g.data?.slots ?? []) {
      const t = Date.parse(slot.start)
      times.add(t)
      column.set(t, {
        slot,
        court: courts[i],
        booking: bookings.find((b) => b.court_id === courts[i].id && Date.parse(b.start) === t),
      })
    }
    return column
  })
  const starts = Array.from(times).sort((a, b) => a - b)
  const next = bookings
    .filter((b) => Date.parse(b.start) > now)
    .sort((a, b) => Date.parse(a.start) - Date.parse(b.start))[0]
  const change = (value: string) => set(validDate(value, date))
  const fail = grids.find((g) => g.isError)
  const quick = root + '/quick?date=' + date
  function cell(item: Cell | undefined) {
    if (!item) return null
    const { slot, court, booking: b } = item
    const past = Date.parse(slot.start) <= now
    const state =
      slot.status === 'FREE'
        ? past
          ? 'Expired'
          : 'Available'
        : slot.status === 'HELD'
          ? 'Held'
          : 'Booked'
    return (
      <button
        className="blocktime"
        data-state={state}
        data-source={b?.channel}
        disabled={state === 'Expired' || state === 'Held'}
        onClick={() =>
          state === 'Available'
            ? navigate(quick + '&court=' + court.id + '&start=' + encodeURIComponent(slot.start))
            : open(item)
        }
      >
        <span className="sr-only">
          {court.name} {local(slot.start, zone, clock)} {b?.customer_name ? 'Booked' : ''}
        </span>
        <strong>{b?.customer_name || state}</strong>
        <span>
          {b
            ? channels[b.channel] + ' · #' + b.id
            : state === 'Available'
              ? money(slot.price_paise)
              : ''}
        </span>
      </button>
    )
  }
  if (!v.courts.length)
    return (
      <Blank title="No courts yet">
        {root === '/owner' ? (
          <Link className="textlink" to="/owner/courts">
            Add a court
          </Link>
        ) : (
          'Ask the owner to add a court.'
        )}
      </Blank>
    )
  return (
    <div className="stack">
      <div className="row spread">
        <div>
          <h3>{date === today ? 'Today’s schedule' : 'Court schedule'}</h3>
          <p className="muted">{zone}</p>
        </div>
        <Button asChild>
          <Link to={quick}>
            <Plus data-icon="inline-start" />
            Quick booking
          </Link>
        </Button>
      </div>
      <div className="calendar panel stack">
        <div className="row spread">
          <div className="row caldate">
            <button
              className="icon"
              aria-label="Previous day"
              onClick={() => change(shift(date, -1))}
            >
              <ChevronLeft />
            </button>
            <input
              aria-label="Schedule date"
              type="date"
              value={date}
              onChange={(e) => change(e.target.value)}
            />
            <button className="icon" aria-label="Next day" onClick={() => change(shift(date, 1))}>
              <ChevronRight />
            </button>
            <Button variant="outline" disabled={date === today} onClick={() => set('')}>
              Today
            </Button>
          </div>
          <div className="row legend">
            <span>
              <Plus />
              Available
            </span>
            <span>
              <Clock />
              Held
            </span>
            <span>
              <LockKeyhole />
              Booked
            </span>
          </div>
        </div>
        {narrow && (
          <select value={id} onChange={(e) => select(+e.target.value)} aria-label="Choose court">
            {v.courts.map((c) => (
              <option value={c.id} key={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        )}
        {fail && <ErrorState error={fail.error} retry={() => grids.forEach((g) => g.refetch())} />}
        {list.error && <ErrorState error={list.error} retry={() => list.refetch()} />}
        {list.hasNextPage && (
          <Button variant="outline" disabled={list.isFetching} onClick={() => list.fetchNextPage()}>
            Load more booking details
          </Button>
        )}
        {grids.some((g) => g.isPending) ? (
          <Loading />
        ) : (
          !!starts.length && (
            <div
              className="schedule"
              ref={schedule}
              tabIndex={0}
              role="region"
              aria-label="Court schedule"
            >
              <table>
                <thead>
                  <tr>
                    <th>Time</th>
                    {courts.map((c) => (
                      <th key={c.id}>
                        {c.name}
                        <span>
                          {c.sport} · {c.slot_minutes} min
                        </span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {starts.map((t, i) => {
                    const instant = new Date(t).toISOString()
                    const until =
                      starts[i + 1] ??
                      Math.max(...rows.map((r) => Date.parse(r.get(t)?.slot.end ?? instant)))
                    return (
                      <tr key={t} aria-current={now >= t && now < until ? 'time' : undefined}>
                        <th>
                          {local(instant, zone, clock)}
                          {now >= t && now < until && <span>Now</span>}
                        </th>
                        {rows.map((column, j) => (
                          <td key={j}>{cell(column.get(t))}</td>
                        ))}
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )
        )}
      </div>
      {overview && next && !list.hasNextPage && (
        <Link className="row spread record" to={'/bookings/' + next.id}>
          <strong>Next booking · {local(next.start, zone)}</strong>
          {next.customer_name || '#' + next.id} · {channels[next.channel]} <ChevronRight />
        </Link>
      )}
      {inspect && (
        <Sheet
          title={inspect.court.name}
          description={
            local(inspect.slot.start, zone, 'EEE, d MMM') +
            ' · ' +
            local(inspect.slot.start, zone) +
            ' – ' +
            local(inspect.slot.end, zone)
          }
          close={() => open(undefined)}
        >
          {inspect.booking ? (
            <>
              <p>
                {channels[inspect.booking.channel]} ·{' '}
                {inspect.booking.customer_name || 'Booking #' + inspect.booking.id}
              </p>
              <p>{inspect.booking.customer_phone}</p>
              <strong>{money(inspect.booking.price_paise)}</strong>
              <Button asChild>
                <Link to={'/bookings/' + inspect.booking.id}>View booking</Link>
              </Button>
            </>
          ) : (
            <Link className="textlink" to={root + '/bookings'}>
              Check all bookings
            </Link>
          )}
        </Sheet>
      )}
    </div>
  )
}
