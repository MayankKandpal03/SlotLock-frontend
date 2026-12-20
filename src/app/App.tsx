import { lazy, Suspense, useEffect } from 'react'
import { Routes, Route, Link, Navigate, Outlet, useLocation } from 'react-router-dom'
import { motion } from 'motion/react'
import { ErrorState, Loading } from '@/components/shared/Feedback'
import { Header, SignOut } from '@/components/layout/Header'
import { home, useSession } from '@/features/auth/session'
import type { User } from '@/lib/api/client'
import Landing from '@/routes/Landing'
const Auth = lazy(() => import('@/features/auth/Auth'))
const Venues = lazy(() => import('@/features/venues/Venues'))
const Slots = lazy(() => import('@/features/availability/Slots'))
const Hold = lazy(() => import('@/features/holds/Hold'))
const BookingDetail = lazy(() => import('@/features/bookings/Bookings'))
const Bookings = lazy(() =>
  import('@/features/bookings/Bookings').then((m) => ({ default: m.Bookings })),
)
const Dashboard = lazy(() => import('@/features/owner/Dashboard'))
const Profile = lazy(() => import('@/features/staff/Access'))
function AfterLogin({ user }: { user: User }) {
  const next = new URLSearchParams(useLocation().search).get('next')
  const safe =
    next &&
    !next.includes('\\') &&
    (next === '/hold' ||
      /^\/bookings\/\d+($|\?)/.test(next) ||
      (user.role === 'user' && /^\/(venues|bookings|profile)([/?]|$)/.test(next)) ||
      (user.role !== 'user' && next.split('/')[1]?.split('?')[0] === user.role))
  return <Navigate replace to={safe ? next : home(user)} />
}
function Protected() {
  const { data: user } = useSession()
  const { pathname, search } = useLocation()
  if (!user) return <Navigate replace to={'/login?next=' + encodeURIComponent(pathname + search)} />
  if (pathname === '/hold' || pathname.startsWith('/bookings/'))
    return (
      <>
        <Header marketing={false} />
        <Outlet />
      </>
    )
  if (user.role !== 'user' && pathname.split('/')[1] === user.role) return <Dashboard user={user} />
  if (/^\/(owner|staff)(\/|$)/.test(pathname) || user.role !== 'user')
    return <Navigate replace to={home(user)} />
  return (
    <>
      <Header />
      <main id="main">
        <Outlet />
      </main>
    </>
  )
}
export default function App() {
  const { data: user, isPending, error, refetch } = useSession()
  const { pathname, hash } = useLocation()
  useEffect(() => {
    if (!hash) window.scrollTo(0, 0)
  }, [pathname, hash])
  const loading = (
    <div className="page">
      <Loading />
    </div>
  )
  if (isPending) return loading
  if (error && !user)
    return (
      <div className="page">
        <ErrorState error={error} retry={() => refetch()} />
      </div>
    )
  return (
    <>
      <a href="#main" className="skip">
        Skip to content
      </a>
      {error && <ErrorState error={error} retry={() => refetch()} />}
      <Suspense fallback={loading}>
        <motion.div
          key={pathname}
          initial={{ opacity: 0.85 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.25 }}
        >
          <Routes>
            <Route
              path="/"
              element={
                user && user.role !== 'user' ? <Navigate replace to={home(user)} /> : <Landing />
              }
            />
            <Route
              path="/list-venue"
              element={
                user ? (
                  <main id="main" className="page stack">
                    <h1>List Your Venue</h1>
                    <p>
                      Venue listings require an owner account. Sign out to register or sign in as an
                      owner.
                    </p>
                    <div className="row">
                      <SignOut /> Sign out
                    </div>
                    <Link to={home(user)} className="textlink">
                      Back to my account
                    </Link>
                  </main>
                ) : (
                  <Navigate to="/register?role=owner" replace />
                )
              }
            />
            <Route path="/login" element={user ? <AfterLogin user={user} /> : <Auth />} />
            <Route path="/forgot-password" element={<Auth recovery="forgot" />} />
            <Route path="/reset-password" element={<Auth recovery="reset" />} />
            <Route
              path="/register"
              element={user ? <AfterLogin user={user} /> : <Auth registering />}
            />
            <Route element={<Protected />}>
              <Route
                path="/profile"
                element={
                  <div className="page">
                    <Profile />
                  </div>
                }
              />
              <Route path="/owner/:section?" element={null} />
              <Route path="/staff/:section?" element={null} />
              <Route path="/venues" element={<Venues />} />
              <Route path="/venues/:id" element={<Slots />} />
              <Route path="/hold" element={<Hold />} />
              <Route path="/bookings" element={<Bookings />} />
              <Route path="/bookings/:id" element={<BookingDetail />} />
            </Route>
            <Route
              path="*"
              element={
                <main id="main" className="page stack">
                  <h1>Page not found</h1>
                  <Link className="textlink" to="/">
                    Back to SlotLock
                  </Link>
                </main>
              }
            />
          </Routes>
        </motion.div>
      </Suspense>
    </>
  )
}
