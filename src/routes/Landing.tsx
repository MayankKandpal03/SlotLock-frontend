import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useReducedMotion } from 'motion/react'
import { ArrowUpRight, Check, LockKeyhole, Clock3, Plus } from 'lucide-react'
import { Brand, Header } from '@/components/layout/Header'
import { Button } from '@/components/ui/button'
import { VenueSearch } from '@/features/venues/Search'
import { mock } from '@/lib/api/client'

const Featured = lazy(() =>
  import('@/features/venues/Venues').then((m) => ({ default: m.Featured })),
)
const steps = [
  ['Find a venue', 'Choose an area, sport and date. Sign in to see courts.', 'Court available'],
  ['Pick a time', 'Check the court, start time and price before you hold.', '6:00 PM selected'],
  ['Hold your slot', 'A hold lasts up to five minutes. Confirm before it expires.', 'Held · 05:00'],
  ['Confirm', 'Look for your booking reference before heading to the court.', 'Demo confirmed'],
] as const

function Hero() {
  return (
    <section className="hero">
      <picture className="hero-frame">
        <source media="(max-width: 680px)" type="image/avif" srcSet="/images/serve-phone.avif" />
        {(['avif', 'webp'] as const).map((type) => (
          <source
            key={type}
            type={'image/' + type}
            srcSet={[640, 960, 1254]
              .map((n) => '/images/serve-' + n + '.' + type + ' ' + n + 'w')
              .join(', ')}
            sizes="(max-width: 680px) 100vw, 53vw"
          />
        ))}
        <img
          className="hero-photo"
          src="/images/serve-960.webp"
          width="1254"
          height="1254"
          alt="Tennis player stretching for a forehand on a green court"
          fetchPriority="high"
        />
      </picture>
      <div className="wrap herobody">
        <div className="headline">
          <h1>
            One slot.
            <br />
            One booking
            <span aria-hidden="true" className="ball" />
            <span className="sr-only">.</span>
          </h1>
          <p>Find a court, hold your time and confirm your booking.</p>
        </div>
        <VenueSearch hero />
      </div>
    </section>
  )
}

function PublicSports() {
  return (
    <section className="wrap featured">
      <div className="row spread">
        <h2>Explore by sport</h2>
        <Link className="textlink" to="/venues">
          Explore Venues <ArrowUpRight />
        </Link>
      </div>
      <div className="cards sports">
        {['Football', 'Badminton', 'Tennis'].map((sport) => (
          <Link key={sport} to={'/venues?sport=' + sport}>
            <img
              width="800"
              height="600"
              loading="lazy"
              alt=""
              src={'/images/play-' + sport.toLowerCase() + '.webp'}
            />
            <span>
              {sport} <ArrowUpRight />
            </span>
          </Link>
        ))}
      </div>
      <p className="muted">Sign in to see venues, prices and available times.</p>
    </section>
  )
}

function Demo() {
  const [step, set] = useState(0)
  const Icon = [Plus, Clock3, LockKeyhole, Check][step]
  return (
    <section id="how" tabIndex={-1} aria-labelledby="demo-heading">
      <div className="wrap split">
        <div className="steps">
          <h2 id="demo-heading">How It Works</h2>
          {steps.map(([title, description], i) => (
            <button key={title} aria-pressed={step === i} onClick={() => set(i)}>
              <b>0{i + 1}</b>
              <span>
                <strong>{title}</strong>
                {step === i && <span>{description}</span>}
              </span>
              <ArrowUpRight />
            </button>
          ))}
        </div>
        <div className="demo">
          <div className="row spread">
            <h3>Demo · Centre Court</h3>
            <strong>₹800</strong>
          </div>
          <div className="court-demo" aria-hidden="true">
            <svg viewBox="0 0 600 300" fill="none" stroke="currentColor" strokeWidth="3">
              <defs>
                <pattern id="net" width="100" height="40" patternUnits="userSpaceOnUse" y="10">
                  <path d="M0 0H100V40" strokeWidth="1" opacity=".48" />
                </pattern>
              </defs>
              <path className="net" fill="url(#net)" stroke="none" d="M36 30H564V270H36Z" />
              <path
                className="lines"
                pathLength="1"
                strokeDasharray="1"
                d="M3 3H597V297H3ZM3 30H597M3 270H597M36 30V270M564 30V270M300 3V297M3 150H36M564 150H597"
              />
            </svg>
            <div className="demo-time" data-step={step}>
              <i />
              <span key={step}>
                <Icon />
              </span>
            </div>
          </div>
          <div className="demo-scale" aria-hidden="true">
            <span>5 PM</span>
            <span>6 PM</span>
            <span>7 PM</span>
          </div>
          <p role="status">{steps[step][2]}</p>
        </div>
      </div>
    </section>
  )
}

const schedule = [
  ['5 PM', 'Walk-in', 'Available', 'Call'],
  ['6 PM', 'Online', 'WhatsApp', 'Available'],
  ['7 PM', 'Available', 'Online', 'Held'],
]
function Owners() {
  return (
    <section id="owners" tabIndex={-1} aria-labelledby="owners-heading" className="wrap split">
      <div className="stack">
        <h2 id="owners-heading">For Venue Owners</h2>
        <p>
          See online bookings, calls, WhatsApp and walk-ins on one schedule. Give your reception
          team access and set prices and refund rules for each venue.
        </p>
        <Button asChild>
          <Link to="/register?role=owner">
            List Your Venue <ArrowUpRight />
          </Link>
        </Button>
      </div>
      <table className="preview">
        <caption>
          Booking Calendar <span>Example</span>
        </caption>
        <thead>
          <tr>
            {['Time', 'Turf 1', 'Turf 2', 'Turf 3'].map((h) => (
              <th key={h} scope="col">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {schedule.map(([hour, ...slots]) => (
            <tr key={hour}>
              <th scope="row">{hour}</th>
              {slots.map((s) => (
                <td key={s} data-channel={s}>
                  {s}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}

export default function Landing() {
  const ref = useRef<HTMLDivElement>(null)
  const reduced = useReducedMotion()
  useEffect(() => {
    if (reduced) return
    let cleanup: (() => void) | undefined
    let active = true
    import('@/lib/animation/story')
      .then(({ story }) => {
        if (active && ref.current) cleanup = story(ref.current)
      })
      .catch((error) => console.warn('Landing animation unavailable', error))
    return () => {
      active = false
      cleanup?.()
    }
  }, [reduced])
  return (
    <div ref={ref} className="landing">
      <Header marketing />
      <main id="main">
        <Hero />
        <PublicSports />
        {mock && (
          <Suspense fallback={null}>
            <Featured />
          </Suspense>
        )}
        <Demo />
        <Owners />
      </main>
      <footer>
        <div className="wrap">
          <Brand />
          <nav aria-label="Footer">
            <Link to="/venues">Explore Venues</Link>
            <a href="#how">How It Works</a>
            <a href="#owners">For Venue Owners</a>
            <Link to="/register">Create account</Link>
          </nav>
          <span>One slot, one booking.</span>
        </div>
      </footer>
    </div>
  )
}
