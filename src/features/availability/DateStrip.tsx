import { ChevronLeft, ChevronRight } from 'lucide-react'
import { format, parseISO, isValid } from 'date-fns'
import { shift } from '@/lib/utils/time'
import { useState } from 'react'
export function validDate(value: string | null, fallback: string) {
  return value &&
    /^\d{4}-\d\d-\d\d$/.test(value) &&
    isValid(parseISO(value)) &&
    value >= '0002-01-01' &&
    value <= '9998-12-31'
    ? value
    : fallback
}
export function DateStrip({
  value,
  select,
  today,
}: {
  value: string
  select: (v: string) => void
  today: string
}) {
  const [start, set] = useState(value)
  const change = (v: string) => {
    if (validDate(v, '') && v >= today) {
      select(v)
      set(v)
    }
  }
  return (
    <div className="dates">
      <div className="row spread">
        <h2>{format(parseISO(value), 'MMMM yyyy')}</h2>
        <input
          aria-label="Choose date"
          type="date"
          value={value}
          min={today}
          max="9998-12-31"
          onChange={(e) => change(e.target.value)}
        />
      </div>
      <div className="date-row">
        <button
          className="icon"
          aria-label="Previous day"
          disabled={value <= today}
          onClick={() => change(shift(value, -1))}
        >
          <ChevronLeft />
        </button>
        <div className="date-scroll">
          {Array.from({ length: 7 }, (_, i) => shift(start, i)).map((d, i) => (
            <button
              key={i}
              title={format(parseISO(d), 'EEEE, d MMMM yyyy')}
              aria-pressed={d === value}
              disabled={d < today || d > '9998-12-31'}
              onClick={() => select(d)}
            >
              {d === today ? 'Today' : format(parseISO(d), 'EEE')}{' '}
              <strong>{format(parseISO(d), 'd MMM')}</strong>
            </button>
          ))}
        </div>
        <button
          className="icon"
          aria-label="Next day"
          disabled={value === '9998-12-31'}
          onClick={() => change(shift(value, 1))}
        >
          <ChevronRight />
        </button>
      </div>
    </div>
  )
}
