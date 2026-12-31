import { useState, lazy, type ReactNode } from 'react'
import { Link, NavLink, useLocation, Navigate } from 'react-router-dom'
import {
  CalendarDays,
  UsersRound,
  NotebookText,
  LayoutGrid,
  MapPin,
  Trophy,
  UserRound,
  SlidersHorizontal,
  PanelLeft,
  Plus,
  Menu,
} from 'lucide-react'
import { useVenues, useVenue } from '@/lib/api/queries'
import { base, mock, transient, type User, type Venue } from '@/lib/api/client'
import { cn } from '@/lib/utils'
import { Refresh } from '@/components/shared/Refresh'
import { Button } from '@/components/ui/button'
import { Brand, SignOut, Theme } from '@/components/layout/Header'
import { Loading, ErrorState, Sheet, Blank } from '@/components/shared/Feedback'
import { CourtPicker } from '@/features/availability/Slots'
import { BookingList } from '@/features/bookings/Bookings'
import Profile, { StaffVenue } from '@/features/staff/Access'
import { VenueForm, Courts, Staff } from './Setup'
import { Management, Stats } from './Management'
import Calendar from './Calendar'
const Rules = lazy(() => import('@/features/rules/Rules'))
const sections = [
  ['', 'Dashboard', LayoutGrid],
  ['venues', 'Venues', MapPin],
  ['courts', 'Courts', Trophy],
  ['calendar', 'Booking Calendar', CalendarDays],
  ['quick', 'Quick booking', Plus],
  ['bookings', 'Bookings', NotebookText],
  ['personal', 'My Bookings', NotebookText],
  ['staff', 'Staff', UsersRound],
  ['rules', 'Pricing & Refund Rules', SlidersHorizontal],
  ['profile', 'Profile', UserRound],
] as const
function Operations({
  v,
  root,
  section,
  picker,
}: {
  v: Venue
  root: string
  section: string
  picker?: ReactNode
}) {
  const venue = (
    <div className="row spread venue-context">
      <h2>{v.name}</h2>
      <span className="muted">Venue #{v.id}</span>
    </div>
  )
  return (
    <div key={v.id} className="stack operations">
      {section !== 'calendar' &&
        (!section && picker ? <h2 className="sr-only">{v.name}</h2> : venue)}
      {section === 'courts' ? (
        <Courts v={v} />
      ) : section === 'rules' ? (
        <Rules v={v} />
      ) : section === 'staff' ? (
        <Staff v={v} />
      ) : section === 'quick' ? (
        <CourtPicker venue={v} />
      ) : section === 'bookings' ? (
        <BookingList venue={v} />
      ) : (
        <>
          {!section && root === '/owner' && <Stats v={v} />}
          <Calendar
            venue={v}
            root={root}
            overview={!section}
            context={section === 'calendar' && (picker || venue)}
          />
          {!section && root === '/owner' && <Management v={v} />}
        </>
      )}
    </div>
  )
}
function OwnerVenues({ user, section }: { user: User; section: string }) {
  const key = base + '.owner.' + user.id
  const [picked, choose] = useState(Number(localStorage.getItem(key)))
  const list = useVenues(100, true)
  const venues =
    list.data?.pages.flatMap((p) => p.items).filter((v) => v.owner_id === user.id) ?? []
  const current = venues.find((v) => v.id === picked) ?? venues[0]
  const [all, showAll] = useState(false)
  const history = section === 'bookings' && (all || !current)
  const active = useVenue(history ? 0 : current?.id || 0)
  function select(id: number) {
    choose(id)
    localStorage.setItem(key, String(id))
  }
  if (list.isPending) return <Loading />
  const listError = <ErrorState error={list.error} retry={() => list.refetch()} />
  if (list.error && (!list.data || !transient(list.error))) return listError
  const more = list.hasNextPage && (
    <Button disabled={list.isFetching} variant="outline" onClick={() => list.fetchNextPage()}>
      Load more venues
    </Button>
  )
  if (section === 'venues' || (!current && !history))
    return (
      <div className="setup">
        <div className="stack">
          {listError}
          {!venues.length && (
            <Blank title={more ? 'No owned venues on this page' : 'Create your first venue'}>
              Add a court and publish pricing before taking bookings.
            </Blank>
          )}
          {venues.map((v) => (
            <button
              className="record stack"
              key={v.id}
              onClick={() => select(v.id)}
              aria-pressed={current.id === v.id}
            >
              <strong>
                {v.name} · #{v.id}
              </strong>
              {v.address}
              <span className="muted">
                {v.timezone} {current.id === v.id ? '· Selected' : ''}
              </span>
            </button>
          ))}
          {more}
        </div>
        <VenueForm select={select} />
      </div>
    )
  const picker = (venues.length > 1 || more || section === 'bookings') && (
    <div className="row select-venue">
      <select
        aria-label="Current venue"
        value={history ? 0 : current.id}
        onChange={(e) => {
          const id = Number(e.target.value)
          showAll(!id)
          if (id) select(id)
        }}
      >
        {section === 'bookings' && <option value={0}>All venues, including archived</option>}
        {venues.map((v) => (
          <option value={v.id} key={v.id}>
            {v.name} · #{v.id}
          </option>
        ))}
      </select>
      {more}
    </div>
  )
  const canDisplay = active.data?.owner_id === user.id && (!active.error || transient(active.error))
  const inCalendar = section === 'calendar' && canDisplay
  return (
    <>
      {listError}
      {!inCalendar && picker}
      {!history && <ErrorState error={active.error} retry={() => active.refetch()} />}
      {history ? (
        <BookingList management />
      ) : active.isPending ? (
        <Loading />
      ) : (
        canDisplay &&
        active.data && (
          <Operations v={active.data} section={section} root="/owner" picker={picker} />
        )
      )}
    </>
  )
}
function Sidebar({
  children,
  collapsed,
  toggle,
}: {
  children: ReactNode
  collapsed: boolean
  toggle: () => void
}) {
  return (
    <aside className={cn('sidebar', collapsed && 'small')}>
      <div className="row spread">
        <Brand />
        <button
          className="icon"
          aria-label="Toggle sidebar"
          aria-expanded={!collapsed}
          onClick={toggle}
        >
          <PanelLeft />
        </button>
      </div>
      {children}
    </aside>
  )
}
export default function Dashboard({ user }: { user: User }) {
  const section = useLocation().pathname.split('/')[2] || ''
  const [collapsed, collapse] = useState(localStorage.getItem('compact') === 'true')
  const [open, menu] = useState(false)
  const owner = user.role === 'owner'
  const root = '/' + user.role
  const links = sections.filter(([s]) =>
    owner ? s !== 'personal' : !['venues', 'staff', 'rules', 'courts'].includes(s),
  )
  const title = links.find(([s]) => s === section)?.[1]
  if (!title) return <Navigate replace to={root} />
  const nav = (
    <nav className="dashnav" aria-label="Workspace">
      {links.map(([s, label, Icon]) => (
        <NavLink
          key={s}
          end
          to={root + (s ? '/' + s : '')}
          aria-label={label}
          title={label}
          onClick={() => menu(false)}
        >
          <Icon />
          <span>{label}</span>
        </NavLink>
      ))}
    </nav>
  )
  return (
    <div className="dashboard">
      <Sidebar
        collapsed={collapsed}
        toggle={() => {
          collapse(!collapsed)
          localStorage.setItem('compact', String(!collapsed))
        }}
      >
        {nav}
      </Sidebar>
      <main id="main" className="work">
        <div className="row spread worktop">
          <div className="row">
            <button
              className="icon menu"
              aria-label="Open menu"
              aria-expanded={open}
              aria-haspopup="dialog"
              onClick={() => menu(true)}
            >
              <Menu />
            </button>
            <strong>
              {owner ? 'Owner' : 'Staff'} {mock ? '· Demo' : ''}
            </strong>
          </div>
          <div className="tools">
            <Theme />
            <Link to={root + '/profile'} className="person">
              <UserRound aria-hidden="true" /> {user.username}
            </Link>
            <SignOut />
          </div>
        </div>
        <div className="stack workbody">
          {section === 'profile' ? (
            <Profile />
          ) : (
            <>
              <div className="row spread">
                <h1>{title}</h1>
                <Refresh
                  label={title.toLowerCase()}
                  queries={[
                    'bookings',
                    'booking',
                    'holds',
                    'availability',
                    'venues',
                    'venue',
                    'access',
                    'staff',
                    'closures',
                    'rules',
                  ]}
                />
              </div>
              {section === 'personal' ? (
                <BookingList />
              ) : owner ? (
                <OwnerVenues user={user} section={section} />
              ) : (
                <StaffVenue user={user}>
                  {(v) => <Operations section={section} root={root} v={v} />}
                </StaffVenue>
              )}
            </>
          )}
        </div>
      </main>
      {open && (
        <Sheet title="SlotLock" description={user.username} close={() => menu(false)}>
          {nav}
        </Sheet>
      )}
    </div>
  )
}
