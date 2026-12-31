import { useState, useRef } from 'react'
import { Link, NavLink } from 'react-router-dom'
import { Moon, Sun, Monitor, ArrowUpRight, Menu, LogOut } from 'lucide-react'
import { useMutation } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Sheet } from '@/components/shared/Feedback'
import { home, useSession } from '@/features/auth/session'
import { api, mock } from '@/lib/api/client'
import { useInvitations } from '@/lib/api/queries'
import { cn } from '@/lib/utils'
export function Brand() {
  return (
    <Link to="/" className="brand" aria-label="SlotLock home">
      <img src="/mark.svg" width="50" height="48" alt="" />
      <span>SlotLock</span>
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
  const invitations = useInvitations(user?.role === 'user' ? user.id : undefined)
  const count = invitations.isSuccess ? invitations.data.length : 0
  const [menu, toggle] = useState(false)
  const destination = useRef<HTMLElement | null>(null)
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
        <NavLink to="/profile">
          Profile
          {count > 0 && (
            <span className="ml-2 bg-limebrand text-ink rounded-md px-2 py-1">
              {count}
              <span className="sr-only"> pending staff invitations</span>
            </span>
          )}
        </NavLink>
      </>
    )
  const actions = user ? (
    <SignOut />
  ) : (
    <>
      <Link to="/login">Sign In</Link>
      <Button asChild>
        <Link to="/register">
          Get Started <ArrowUpRight />
        </Link>
      </Button>
    </>
  )
  return (
    <header className={cn('top', marketing && 'marketing')}>
      <div className="wrap topinner">
        <Brand />
        <nav aria-label="Main">{links}</nav>
        <div className="tools">
          {!marketing && mock && <span className="mock">Demo</span>}
          <Theme />
          <div className="actions">{actions}</div>
          <button
            className="icon menu"
            aria-label="Open menu"
            aria-haspopup="dialog"
            aria-expanded={menu}
            onClick={() => {
              destination.current = null
              toggle(true)
            }}
          >
            <Menu />
          </button>
        </div>
      </div>
      {menu && (
        <Sheet
          title="SlotLock"
          description="One slot, one booking."
          focusAfterClose={() => destination.current}
          close={() => toggle(false)}
        >
          <nav
            aria-label="Mobile"
            className="mobilelinks"
            onClick={(event) => {
              const link = event.target instanceof Element && event.target.closest('a')
              if (link && link.hash)
                destination.current = document.getElementById(link.hash.slice(1))
              toggle(false)
            }}
          >
            {links}
            {actions}
          </nav>
        </Sheet>
      )}
    </header>
  )
}
