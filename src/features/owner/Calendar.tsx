import { useEffect, useState, useRef, type ReactNode, type KeyboardEvent } from 'react'
import { useQueries } from '@tanstack/react-query'
import { Link, useNavigate } from 'react-router-dom'
import { ChevronLeft, ChevronRight, Clock, Plus, LockKeyhole } from 'lucide-react'
import { cache, grid, useBookings } from '@/lib/api/queries'
import type { Venue, Court, Slot, Booking, Schema } from '@/lib/api/client'
import { channels, changesOffset, money, local, day, shift } from '@/lib/utils/time'
import { useClock } from '@/hooks/useClock'
import { Button } from '@/components/ui/button'
import { Sheet, ErrorState, Blank, Loading } from '@/components/shared/Feedback'
import { validDate } from '@/features/availability/DateStrip'
type Cell = { court: Court; slot: Slot; booking?: Booking }
// Keep the native table semantics and tab order. Arrows skip unavailable actions.
function moveFocus(event: KeyboardEvent<HTMLTableElement>) {
  const target = event.target
  if (!(target instanceof HTMLButtonElement) || event.altKey || event.metaKey || event.ctrlKey)
    return
  const td = target.closest('td')
  const tr = td?.parentElement
  if (!td || !(tr instanceof HTMLTableRowElement)) return
  const dx = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0
  const dy = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0
  if (!dx && !dy) return
  event.preventDefault()
  const rows = event.currentTarget.rows
  for (let y = tr.rowIndex + dy, x = td.cellIndex + dx; rows[y]?.cells[x]; y += dy, x += dx) {
    const button = rows[y].cells[x].querySelector<HTMLButtonElement>('button:enabled')
    if (button) {
      button.focus()
      return
    }
  }
}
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
  context,
}: {
  venue: Venue
  root: string
  overview: boolean
  context: ReactNode
}) {
  const zone = v.timezone
  const today = day(zone)
  const [chosen, set] = useState('')
  const date = chosen || today
  const clock = changesOffset(date, zone) ? 'h:mm a xxx' : 'h:mm a'
  const narrow = useNarrow()
  const [id, select] = useState(v.courts[0]?.id)
  const selected = v.courts.find((c) => c.id === id) ?? v.courts[0]
  const courts = narrow && selected ? [selected] : v.courts
  const [previous, remember] = useState({ date, id })
  const grids = useQueries({ queries: courts.map((c) => grid(c.id, date)) })
  // Keep an entire day together while individual courts finish loading.
  const loading = grids.some((g) => g.isPending)
  const prior = loading
    ? courts.map((c) =>
        cache.getQueryData<Schema['Availability']>(
          grid(narrow ? previous.id : c.id, previous.date).queryKey,
        ),
      )
    : []
  const switching = loading && prior.every(Boolean)
  const list = useBookings({ venue_id: v.id, date, status: 'CONFIRMED', limit: 100 })
  const bookings = list.data?.pages.flatMap((p) => p.items) ?? []
  const now = useClock(15000)
  const schedule = useRef<HTMLDivElement>(null)
  const loaded = grids.length > 0 && !switching && grids.every((g) => g.isSuccess)
  const positioned = useRef(false)
  useEffect(() => {
    if (loaded && (previous.date !== date || previous.id !== id)) remember({ date, id })
  }, [loaded, previous, date, id])
  useEffect(() => {
    const el = schedule.current
    if (!el || !loaded || positioned.current) return
    positioned.current = true
    const current = el.querySelector<HTMLElement>('[aria-current=time]')
    const row = current?.previousElementSibling ?? current
    const head = el.querySelector('thead')
    if (row && head)
      el.scrollTop = Math.max(
        0,
        row.getBoundingClientRect().top - head.getBoundingClientRect().bottom,
      )
  }, [date, loaded, id])
  const [inspected, open] = useState<Cell>()
  const navigate = useNavigate()
  const times = new Set<number>()
  const rows = grids.map((g, i) => {
    const column = new Map<number, Cell>()
    const columnData = switching ? prior[i] : g.data
    for (const slot of columnData?.slots ?? []) {
      const t = Date.parse(slot.start)
      times.add(t)
      column.set(t, {
        slot,
        court: courts[i],
        booking:
          slot.status !== 'BOOKED'
            ? undefined
            : bookings.find((b) => b.court_id === courts[i].id && Date.parse(b.start) === t),
      })
    }
    return column
  })
  const inspect =
    inspected &&
    rows.find((_, i) => courts[i].id === inspected.court.id)?.get(Date.parse(inspected.slot.start))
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
        : slot.status === 'CLOSED'
          ? 'Closed'
          : slot.status === 'HELD'
            ? 'Held'
            : 'Booked'
    const Icon =
      state === 'Available'
        ? Plus
        : state === 'Booked'
          ? LockKeyhole
          : state === 'Held'
            ? Clock
            : null
    return (
      <button
        className="blocktime"
        data-state={state}
        data-source={b?.channel}
        disabled={switching || state === 'Closed' || state === 'Expired' || state === 'Held'}
        onClick={() =>
          state === 'Available'
            ? navigate(quick + '&court=' + court.id + '&start=' + encodeURIComponent(slot.start))
            : open(item)
        }
      >
        <span className="sr-only">
          {court.name} {local(slot.start, zone, clock)}
        </span>
        <strong>
          {Icon && <Icon aria-hidden="true" />}
          {b?.customer_name || state}
        </strong>
        <span>
          {b
            ? (b.customer_name ? 'Booked · ' : '') + channels[b.channel] + ' · #' + b.id
            : state === 'Available'
              ? money(slot.price_paise)
              : ''}
        </span>
      </button>
    )
  }
  if (!v.courts.length)
    return (
      <>
        {context}
        <Blank title="No courts yet">
          {root === '/owner' ? (
            <Link className="textlink" to="/owner/courts">
              Add a court
            </Link>
          ) : (
            'Ask the owner to add a court.'
          )}
        </Blank>
      </>
    )
  return (
    <div className="stack schedule-view">
      <div className="row spread schedule-header">
        {context || (
          <div>
            <h3>{date === today ? 'Today’s schedule' : 'Court schedule'}</h3>
            <p className="muted">All times in IST</p>
          </div>
        )}
        <Button asChild>
          <Link to={narrow && selected ? quick + '&court=' + selected.id : quick}>
            <Plus data-icon="inline-start" />
            Quick booking
          </Link>
        </Button>
      </div>
      <div className="calendar stack" aria-label="Daily availability" role="group">
        <div className="row spread">
          <div className="row caldate">
            <button
              className="icon"
              aria-label="Previous day"
              disabled={date === '0002-01-01'}
              onClick={() => change(shift(date, -1))}
            >
              <ChevronLeft />
            </button>
            <input
              aria-label="Schedule date"
              min="0002-01-01"
              max="9998-12-31"
              type="date"
              value={date}
              onChange={(e) => change(e.target.value)}
            />
            <button
              className="icon"
              aria-label="Next day"
              disabled={date === '9998-12-31'}
              onClick={() => change(shift(date, 1))}
            >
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
          <select
            value={selected?.id}
            onChange={(e) => select(+e.target.value)}
            aria-label="Choose court"
          >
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
        {loading && !switching ? (
          <Loading />
        ) : (
          !!starts.length && (
            <div
              className="schedule"
              aria-busy={switching}
              ref={schedule}
              tabIndex={0}
              role="region"
              aria-label="Court schedule"
              aria-describedby="schedule-help"
            >
              <span id="schedule-help" className="sr-only">
                Use arrow keys between selectable times. Enter opens a booking or starts a new one.
              </span>
              <table onKeyDown={moveFocus} inert={switching} aria-hidden={switching}>
                <thead>
                  <tr>
                    <th scope="col">
                      Time <span>IST</span>
                    </th>
                    {courts.map((c) => (
                      <th scope="col" key={c.id}>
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
                      <tr key={i} aria-current={now >= t && now < until ? 'time' : undefined}>
                        <th scope="row">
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
          <span>
            {v.courts.find((c) => c.id === next.court_id)?.name || 'Court #' + next.court_id}
            {' · '}
            {next.customer_name || '#' + next.id} · {channels[next.channel]}
          </span>
          <ChevronRight />
        </Link>
      )}
      {inspect && inspect.slot.status === 'BOOKED' && !switching && (
        <Sheet
          title={inspect.court.name}
          description={
            local(inspect.slot.start, zone, 'EEE, d MMM') +
            ' · ' +
            local(inspect.slot.start, zone) +
            ' – ' +
            local(inspect.slot.end, zone) +
            ' IST'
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
