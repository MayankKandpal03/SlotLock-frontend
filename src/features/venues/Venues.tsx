import { useRef } from 'react'
import { useInView } from 'motion/react'
import { photo, VenueSearch } from './Search'
import { useSearchParams, Link } from 'react-router-dom'
import { useQueries } from '@tanstack/react-query'
import { ArrowRight } from 'lucide-react'
import { Upcoming } from '@/features/bookings/Bookings'
import { Reservations } from '@/features/holds/Reservations'
import { Refresh } from '@/components/shared/Refresh'
import { Button } from '@/components/ui/button'
import { ErrorState, Loading, Blank } from '@/components/shared/Feedback'
import type { Venue } from '@/lib/api/client'
import { day, money } from '@/lib/utils/time'
import { useVenues, grid, detail } from '@/lib/api/queries'
import { validDate } from '@/features/availability/DateStrip'
import { catalog } from '@/mocks/catalog'
import { useClock } from '@/hooks/useClock'

// Limit background catalogue work without queueing an opened court or a booking behind it.
const waiting: (() => void)[] = []
let running = 0
function discovery<T>(query: {
  queryKey: readonly unknown[]
  queryFn: (ctx: { signal: AbortSignal }) => Promise<T>
}) {
  return {
    ...query,
    queryFn: async ({ signal }: { signal: AbortSignal }) => {
      if (running < 4) running++
      else await new Promise<void>((resolve) => waiting.push(resolve))
      try {
        signal.throwIfAborted()
        return await query.queryFn({ signal })
      } finally {
        const next = waiting.shift()
        if (next) next()
        else running--
      }
    },
  }
}

function VenueCard({
  venue,
  date = '',
  sport = '',
  preview = false,
}: {
  venue: Venue
  date?: string
  sport?: string
  preview?: boolean
}) {
  const when = validDate(date, day(venue.timezone))
  const courts = venue.courts.filter((c) => c.sport.toLowerCase().includes(sport))
  const details = useRef<HTMLDivElement>(null)
  const visible = useInView(details)
  const prices = useQueries({
    queries: preview
      ? []
      : courts.map((c) => ({ ...discovery(grid(c.id, when)), enabled: visible })),
  })
  const now = useClock(30000)
  let available: number | undefined
  let minimum = Infinity
  for (const result of prices) {
    if (!result.isSuccess) continue
    for (const slot of result.data.slots) {
      if (slot.status !== 'FREE' || Date.parse(slot.start) <= now) continue
      available ??= result.data.court_id
      minimum = Math.min(minimum, slot.price_paise)
    }
  }
  const complete = prices.length > 0 && prices.every((p) => p.isSuccess)
  const court = available ?? courts[0]?.id
  const path = '/venues/' + venue.id + '?date=' + when + (court ? '&court=' + court : '')
  return (
    <article className="venuecard">
      {photo(venue)}
      <div ref={details} className="stack">
        <h2>{venue.name}</h2>
        <p className="muted">{venue.address}</p>
        <p>{[...new Set(venue.courts.map((c) => c.sport))].join(' · ') || 'No courts listed'}</p>
        {!preview && !!courts.length && (
          <div className="row spread">
            {available ? (
              <>
                <span className="success">Slots available</span>
                {complete && <strong>From {money(minimum)}</strong>}
              </>
            ) : complete ? (
              'No free times'
            ) : prices.some((p) => p.isError) ? (
              'Availability unavailable'
            ) : (
              'Checking times…'
            )}
          </div>
        )}
        <Button asChild>
          <Link to={path}>
            View Slots <ArrowRight data-icon="inline-end" />
          </Link>
        </Button>
      </div>
    </article>
  )
}
export function Featured() {
  return (
    <section className="wrap featured">
      <div className="row spread">
        <h2>Featured venues</h2>
        <Link className="textlink" to="/venues">
          Explore Venues <ArrowRight />
        </Link>
      </div>
      <p className="muted">Demo venues · Sign in to check availability</p>
      <div className="cards">
        {catalog.slice(0, 3).map((venue) => (
          <VenueCard key={venue.id} venue={venue} preview />
        ))}
      </div>
    </section>
  )
}
function Results() {
  const [params] = useSearchParams()
  const list = useVenues()
  const venues = list.data?.pages.flatMap((p) => p.items) ?? []
  const q = (params.get('q') || '').toLowerCase(),
    sport = (params.get('sport') || '').toLowerCase()
  const details = useQueries({
    queries: venues
      .filter((v) => (v.name + ' ' + v.address).toLowerCase().includes(q))
      .map((v) => discovery(detail(v.id))),
  })
  const loaded = details.flatMap((d) => (d.data ? [d.data] : []))
  const filtered = loaded.filter(
    (v) => !sport || v.courts.some((c) => c.sport.toLowerCase().includes(sport)),
  )
  const failed = details.find((d) => d.isError)
  const pending = list.isPending || details.some((d) => d.isPending)
  return (
    <>
      <VenueSearch
        key={params.toString()}
        sports={loaded.flatMap((v) => v.courts.map((c) => c.sport))}
      />
      <div className="row spread">
        <p className="muted">Search covers loaded venues. All times are in IST.</p>
        {params.size > 0 && (
          <Link className="textlink" to="/venues">
            Clear filters
          </Link>
        )}
      </div>
      {!params.size && <Upcoming />}
      {list.error && <ErrorState error={list.error} retry={() => list.refetch()} />}
      {failed && <ErrorState error={failed.error} retry={() => failed.refetch()} />}
      <div className="cards">
        {filtered.map((v) => (
          <VenueCard key={v.id} venue={v} date={params.get('date') || ''} sport={sport} />
        ))}
      </div>
      {pending ? (
        <Loading />
      ) : (
        !list.error &&
        !failed &&
        !filtered.length && (
          <Blank title={list.hasNextPage ? 'No matches in loaded venues' : 'No matching venues'}>
            Try another area or sport.
          </Blank>
        )
      )}
      {list.hasNextPage && (
        <Button variant="outline" onClick={() => list.fetchNextPage()} disabled={list.isFetching}>
          Load more venues
        </Button>
      )}
    </>
  )
}
export default function Venues() {
  return (
    <div className="page stack">
      <div className="row spread">
        <h1>Explore Venues</h1>
        <Refresh
          label="venues"
          queries={['venues', 'venue', 'availability', 'bookings', 'holds']}
        />
      </div>
      <Reservations />
      <Results />
    </div>
  )
}
