import { Link } from 'react-router-dom'
import { type Schema } from '@/lib/api/client'
import { day, local } from '@/lib/utils/time'
import { useActiveHolds, useVenue } from '@/lib/api/queries'
import { useClock } from '@/hooks/useClock'
import { useSession } from '@/features/auth/session'
import { receipt, storeReceipt } from './receipt'

export function Resume({ hold }: { hold: Schema['ActiveHold'] }) {
  const user = useSession().data!
  const { data: venue } = useVenue(hold.venue_id)
  const court = venue?.courts.find((c) => c.id === hold.court_id)
  if (!venue || !court) return null
  const date = day(venue.timezone, hold.start)
  const path = user.role === 'user' ? '/venues/' + venue.id : '/' + user.role + '/quick'
  return (
    <Link
      className="textlink"
      to="/hold"
      onClick={() => {
        if (receipt(user.id)?.hold_id === hold.hold_id) return
        storeReceipt(user.id, {
          ...hold,
          venue,
          court,
          date,
          key: crypto.randomUUID(),
          slot: {
            start: hold.start,
            end: hold.end,
            status: 'HELD',
            price_paise: hold.quote.price_paise,
          },
          back: path + '?date=' + date + '&court=' + court.id,
        })
      }}
    >
      Resume reservation · {venue.name} · {court.name} ·{' '}
      {local(hold.start, venue.timezone, 'd MMM, h:mm a')}
    </Link>
  )
}

export function Reservations() {
  const user = useSession().data!
  const saved = receipt(user.id)
  const now = useClock()
  const holds = useActiveHolds(user.id)
  if (saved?.pending)
    return (
      <Link className="textlink" to="/hold">
        Check pending confirmation
      </Link>
    )
  if (holds.isError)
    return (
      <button className="textlink" onClick={() => holds.refetch()}>
        Retry loading reservations
      </button>
    )
  return holds.data
    ?.filter((h) => Date.parse(h.expires_at) > now)
    .map((h) => <Resume key={h.hold_id} hold={h} />)
}
