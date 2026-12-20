import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { motion, useReducedMotion } from 'motion/react'
import { ArrowRight } from 'lucide-react'
import { Brand, Header, OwnerLink } from '@/components/layout/Header'
import { Button } from '@/components/ui/button'
import { useSession } from '@/features/auth/session'
import { VenueSearch } from '@/features/venues/Search'
import { mock } from '@/lib/api/client'
const Featured = lazy(() =>
  import('@/features/venues/Venues').then((m) => ({ default: m.Featured })),
)
const steps = [
  ['Discover your court', 'Choose a venue, court and time. Check the price before you reserve.'],
  ['Hold your slot', 'Review your quote while the timer runs. A hold lasts up to five minutes.'],
  ['Confirm and play', 'Wait for a booking reference before you head to the court.'],
]
function PublicSports() {
  return (
    <section className="wrap featured">
      <div className="row spread">
        <h2>Explore by sport</h2>
        <Link className="textlink" to="/venues">
          Explore Venues <ArrowRight />
        </Link>
      </div>
      <p className="muted">Sign in to browse venues and check current availability.</p>
      <div className="cards sports">
        {['Football', 'Badminton', 'Tennis'].map((sport) => (
          <Link key={sport} to={'/venues?sport=' + sport}>
            <img
              className="photo"
              loading="lazy"
              alt=""
              src={'/images/' + sport.toLowerCase() + '.webp'}
            />
            <span>
              {sport}
              <ArrowRight />
            </span>
          </Link>
        ))}
      </div>
    </section>
  )
}
function Demo({ step, set }: { step: number; set: (n: number) => void }) {
  return (
    <section id="how" className="wrap split">
      <div className="steps">
        <h2>How It Works</h2>
        {steps.map(([title, description], i) => (
          <button key={title} aria-pressed={step === i} onClick={() => set(i)}>
            <b>0{i + 1}</b>
            <span>
              <strong>{title}</strong>
              {description}
            </span>
          </button>
        ))}
      </div>
      <div className="demo">
        <div className="row spread">
          <h3>Slot availability</h3>
          <span>Product demo</span>
        </div>
        <svg
          viewBox="0 0 160 90"
          fill="none"
          stroke="currentColor"
          strokeWidth="3"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <motion.path
            pathLength="1"
            strokeDasharray="1"
            animate={{
              d: step
                ? 'M52 38 L108 38 L108 80 L52 80 Z M62 38 L62 25 Q80 -7 98 25 L98 38 M80 53 L80 65'
                : 'M8 8 L152 8 L152 82 L8 82 Z M8 23 L152 23 Q152 45 152 67 L8 67 M80 8 L80 82',
            }}
            transition={{ duration: 0.55 }}
          />
        </svg>
        {['Available', 'Booked', 'Booked', 'Held', 'Available', 'Available'].map((s, i) => (
          <div className="demo-row" key={i}>
            <span>{i + 5}:00 PM</span>
            <motion.b key={i ? 0 : step} initial={{ opacity: 0.6 }} animate={{ opacity: 1 }}>
              {i ? s : ['Available', 'Held · 05:00', 'Confirmed'][step]}
            </motion.b>
          </div>
        ))}
      </div>
    </section>
  )
}
export default function Landing() {
  const ref = useRef<HTMLDivElement>(null)
  const [step, set] = useState(0)
  const reduced = useReducedMotion()
  const { data: user } = useSession()
  useEffect(() => {
    if (reduced) return
    let cleanup: (() => void) | undefined
    let alive = true
    import('@/lib/animation/story').then(({ story }) => {
      if (alive && ref.current) cleanup = story(ref.current, set)
    })
    return () => {
      alive = false
      cleanup?.()
    }
  }, [reduced])
  return (
    <div ref={ref}>
      <Header marketing />
      <main id="main">
        <section className="hero">
          <img
            className="hero-photo"
            src="/images/court-1586.webp"
            srcSet="/images/court-800.webp 800w, /images/court-1586.webp 1586w"
            sizes="100vw"
            alt=""
            fetchPriority="high"
          />
          <svg className="court-lines" viewBox="0 0 1586 992" aria-hidden="true">
            <path
              pathLength="1"
              strokeDasharray="1"
              d="M1000 909L1586 562M1230 0L710 245"
              stroke="currentColor"
              strokeWidth="3"
            />
          </svg>
          <div className="wrap herobody">
            <div>
              <h1>
                Your game.
                <br />
                Your time.
                <br />
                <em>Locked in.</em>
              </h1>
              <p>Find a court, reserve your slot and play without booking clashes.</p>
              <div className="row">
                <Button asChild variant="lime">
                  <Link to="/venues">
                    Explore Venues <ArrowRight data-icon="inline-end" />
                  </Link>
                </Button>
                <Button asChild variant="glass">
                  <OwnerLink user={user} />
                </Button>
              </div>
            </div>
            <VenueSearch />
          </div>
        </section>
        {user || mock ? (
          <Suspense
            fallback={
              <section className="wrap featured">
                <h2>Featured venues</h2>
              </section>
            }
          >
            <Featured />
          </Suspense>
        ) : (
          <PublicSports />
        )}
        <Demo step={step} set={set} />
        <section id="owners">
          <div className="wrap split">
            <div className="stack">
              <h2>For Venue Owners</h2>
              <p>
                Keep walk-ins, calls, WhatsApp and online bookings in one register. Check every
                court before you confirm a time.
              </p>
              <p>Invite reception staff and publish your own pricing and refund rules.</p>
              <Button asChild variant="lime">
                <OwnerLink user={user} />
              </Button>
            </div>
            <div className="preview">
              <div className="row spread">
                <h3>Booking Calendar</h3>
                <span>Preview</span>
              </div>
              <div className="previewgrid">
                {[
                  'Time',
                  'Turf 1',
                  'Turf 2',
                  'Turf 3',
                  '5 PM',
                  'Walk-in',
                  'Available',
                  'Call',
                  '6 PM',
                  'Online',
                  'WhatsApp',
                  'Available',
                  '7 PM',
                  'Available',
                  'Online',
                  'Held',
                ].map((v, i) => (
                  <span key={i} data-channel={v}>
                    {v}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </section>
        <section className="wrap closecta">
          <h2>Less coordination. More play.</h2>
          <Button asChild>
            <Link to="/venues">
              Explore Venues <ArrowRight />
            </Link>
          </Button>
        </section>
      </main>
      <footer>
        <div className="wrap row spread">
          <Brand />
          <span>One slot, one booking.</span>
          <a href="#how">How It Works</a>
          <a href="#owners">For Venue Owners</a>
        </div>
      </footer>
    </div>
  )
}
