import { useState, useEffect } from 'react'
import { Link, NavLink } from 'react-router-dom'
import { Moon, Sun, Monitor, ArrowRight, Menu, LogOut } from 'lucide-react'
import { useMutation } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Sheet } from '@/components/shared/Feedback'
import { home, useSession } from '@/features/auth/session'
import { api, mock, type User } from '@/lib/api/client'
import { cn } from '@/lib/utils'
export function Brand() {
  return (
    <Link to="/" className="brand" aria-label="SlotLock home">
      <img src="/mark.svg" width="54" height="35" alt="" />
      SlotLock
    </Link>
  )
}
export function Theme() {
  const [choice, set] = useState(localStorage.getItem('theme') || 'system')
  const system = matchMedia('(prefers-color-scheme:dark)').matches ? 'dark' : 'light'
  const next =
    choice === 'system'
      ? system === 'light'
        ? 'dark'
        : 'light'
      : choice === system
        ? 'system'
        : system
  const Icon = next === 'light' ? Sun : next === 'dark' ? Moon : Monitor
  function change() {
    localStorage.setItem('theme', next)
    document.documentElement.dataset.theme = next
    set(next)
    toast.success('Theme set to ' + next)
  }
  return (
    <button
      type="button"
      className="icon"
      onClick={change}
      aria-label={'Theme: ' + choice + '. Switch to ' + next}
      title={'Use ' + next + ' theme'}
    >
      <Icon />
    </button>
  )
}
export function SignOut() {
  const logout = useMutation({
    mutationFn: api.logout,
    // A deliberate sign-out unloads the previous account's entire in-memory cache.
    onSuccess: () => window.location.replace('/'),
    onError: () => toast.error('Sign out failed. Please retry.'),
  })
  return (
    <button
      className="icon"
      title="Sign out"
      aria-label="Sign out"
      disabled={logout.isPending}
      onClick={() => logout.mutate()}
    >
      <LogOut />
    </button>
  )
}
export function Header({ marketing = false }: { marketing?: boolean }) {
  const { data: user } = useSession()
  const [solid, set] = useState(scrollY > 24)
  const [menu, toggle] = useState(false)
  useEffect(() => {
    if (!marketing) return
    const check = () => set(scrollY > 24)
    window.addEventListener('scroll', check)
    return () => window.removeEventListener('scroll', check)
  }, [marketing])
  const links =
    !marketing && user && user.role !== 'user' ? (
      <Link to={home(user)}>Back to schedule</Link>
    ) : marketing ? (
      <>
        <Link to="/venues">Explore Venues</Link>
        <a href="#how">How It Works</a>
        <a href="#owners">For Venue Owners</a>
      </>
    ) : (
      <>
        <NavLink to="/venues">Explore Venues</NavLink>
        <NavLink to="/bookings">My Bookings</NavLink>
        <NavLink to="/profile">Profile</NavLink>
      </>
    )
  const actions = user ? (
    <>
      {marketing && (
        <Button asChild variant="lime">
          <Link to={home(user)}>
            My account <ArrowRight />
          </Link>
        </Button>
      )}
      <SignOut />
    </>
  ) : (
    <>
      <Link to="/login">Sign In</Link>
      <Button asChild variant="lime">
        <Link to="/register">
          Get Started <ArrowRight />
        </Link>
      </Button>
    </>
  )
  return (
    <header className={cn('top', marketing && 'marketing', solid && 'solid')}>
      <div className="wrap topinner">
        <Brand />
        <nav>{links}</nav>
        <div className="tools">
          {!marketing && mock && <span className="mock">Demo</span>}
          <Theme />
          <div className="actions">{actions}</div>
          <button className="icon menu" aria-label="Open menu" onClick={() => toggle(true)}>
            <Menu />
          </button>
        </div>
      </div>
      {menu && (
        <Sheet title="SlotLock" description="One slot, one booking." close={() => toggle(false)}>
          <nav className="mobilelinks" onClick={() => toggle(false)}>
            {links}
            {actions}
          </nav>
        </Sheet>
      )}
    </header>
  )
}
export function OwnerLink({
  user,
  ...props
}: { user?: User | null } & Omit<React.ComponentProps<typeof Link>, 'to'>) {
  return (
    <Link
      {...props}
      to={user?.role === 'owner' ? '/owner/venues' : user ? '/list-venue' : '/register?role=owner'}
    >
      List Your Venue
    </Link>
  )
}
