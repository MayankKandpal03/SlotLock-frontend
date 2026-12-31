import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { MapPin, TennisBall, Calendar, ChevronDown, Search } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { type Venue, mock } from '@/lib/api/client'
import { validDate } from '@/features/availability/DateStrip'
import { catalog } from '@/mocks/catalog'
export function VenueSearch({ sports = [], hero = false }: { sports?: string[]; hero?: boolean }) {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const [date, setDate] = useState(validDate(params.get('date'), ''))
  return (
    <form
      role="search"
      className="searchbar"
      onSubmit={(e) => {
        e.preventDefault()
        const query = new URLSearchParams()
        for (const [key, value] of new FormData(e.currentTarget))
          if (String(value).trim()) query.set(key, String(value).trim())
        navigate('/venues?' + query)
      }}
    >
      <label>
        <MapPin />
        <span>
          Location
          <input
            autoComplete="address-level2"
            name="q"
            type="search"
            placeholder="Enter city or area"
            defaultValue={params.get('q') || ''}
          />
        </span>
      </label>
      <label>
        <TennisBall />
        <span>
          Sport
          <input
            autoComplete="off"
            list="sports"
            name="sport"
            placeholder="All sports"
            defaultValue={params.get('sport') || ''}
          />
          <datalist id="sports">
            {[...new Set([...sports, ...catalog.map((v) => v.courts[0].sport)])].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </datalist>
        </span>
        <ChevronDown />
      </label>
      <label>
        <Calendar />
        <span>
          Date
          <span className="datebox">
            {date
              ? new Date(date + 'T12:00').toLocaleDateString('en-IN', {
                  day: 'numeric',
                  month: 'short',
                  year: 'numeric',
                })
              : 'Select date'}
            <input
              aria-label="Date"
              name="date"
              type="date"
              min="0002-01-01"
              max="9998-12-31"
              value={date}
              onClick={(e) => {
                if (e.isTrusted) e.currentTarget.showPicker?.()
              }}
              onChange={(e) => setDate(e.target.value)}
            />
          </span>
        </span>
        <ChevronDown />
      </label>
      <Button type="submit" variant={hero ? 'lime' : 'default'}>
        <Search data-icon="inline-start" /> Search
      </Button>
    </form>
  )
}

export function photo(venue: Venue) {
  if (!mock || !venue.courts.length || catalog[venue.id - 1]?.name !== venue.name) return null
  const sport = venue.courts[0].sport
  return (
    <img
      className="photo"
      alt={sport + ' court illustration for ' + venue.name}
      loading="lazy"
      src={'/images/' + sport.toLowerCase() + '.webp'}
    />
  )
}
