import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQuery } from '@tanstack/react-query'
import { toast } from 'sonner'
import { api, type Venue, type Court, type Schema } from '@/lib/api/client'
import { cache, changed } from '@/lib/api/queries'
import { local } from '@/lib/utils/time'
import { Button } from '@/components/ui/button'
import { ErrorState, Sheet, TextField } from '@/components/shared/Feedback'

function useStaff(id: number) {
  return useQuery({
    queryKey: ['staff', id],
    queryFn: ({ signal }) => api.staff(id, signal),
    refetchInterval: 30000,
  })
}
function useClosures(id: number) {
  return useQuery({
    queryKey: ['closures', id],
    queryFn: ({ signal }) => api.closures(id, signal),
    refetchInterval: 30000,
  })
}
function refreshVenue(id: number) {
  for (const key of ['staff', 'closures', 'venue'])
    void cache.invalidateQueries({ queryKey: [key, id] })
  void cache.invalidateQueries({ queryKey: ['venues'] })
  changed()
}

export function Stats({ v }: { v: Venue }) {
  const staff = useStaff(v.id)
  const counts = [
    ['Courts', v.courts.length, 'courts'],
    ['Active staff', staff.data?.filter((m) => m.accepted_at).length, 'staff'],
    ['Pending invitations', staff.data?.filter((m) => !m.accepted_at).length, 'staff'],
  ] as const
  return (
    <div className="dashboard-stats">
      {counts.map(([label, n, path]) => (
        <Link key={label} className="panel" to={'/owner/' + path}>
          <strong>{n ?? '–'}</strong>
          {label}
        </Link>
      ))}
    </div>
  )
}

function ConfirmAction({
  label,
  target,
  description,
  perform,
  done,
}: {
  label: string
  target: string
  description: string
  perform: () => Promise<void>
  done: () => void
}) {
  const [open, set] = useState(false)
  const action = useMutation({
    mutationFn: perform,
    onSuccess: () => {
      set(false)
      done()
      toast.success(target + ' updated')
    },
  })
  return (
    <>
      <Button
        variant="destructive"
        aria-label={label + ' ' + target}
        onClick={() => {
          action.reset()
          set(true)
        }}
      >
        {label}
      </Button>
      {open && (
        <Sheet
          title={label + ' ' + target + '?'}
          description={description}
          close={() => {
            if (!action.isPending) set(false)
          }}
        >
          <ErrorState error={action.error} />
          <Button variant="destructive" disabled={action.isPending} onClick={() => action.mutate()}>
            {label}
          </Button>
          <Button variant="outline" disabled={action.isPending} onClick={() => set(false)}>
            Cancel
          </Button>
        </Sheet>
      )}
    </>
  )
}

export function StaffList({ v }: { v: Venue }) {
  const staff = useStaff(v.id)
  return (
    <section className="stack">
      <div className="row spread">
        <h3>Staff and invitations</h3>
        <Link className="textlink" to="/owner/staff">
          Invite staff
        </Link>
      </div>
      <ErrorState error={staff.error} retry={() => staff.refetch()} />
      {staff.data?.length === 0 && <p className="muted">No staff or outstanding invitations.</p>}
      {staff.data?.map((m) => (
        <div key={m.user_id} className="record row spread">
          <div>
            <strong>{m.username}</strong> · #{m.user_id}
            <p className="muted">{m.accepted_at ? 'Active · All courts' : 'Pending invitation'}</p>
          </div>
          <ConfirmAction
            label={m.accepted_at ? 'Remove staff' : 'Revoke invitation'}
            target={m.username}
            description={
              m.accepted_at
                ? 'End staff access to all courts at ' + v.name + '?'
                : 'Withdraw this invitation to ' + v.name + '?'
            }
            perform={() => api.remove(v.id, m.user_id)}
            done={() => void staff.refetch()}
          />
        </div>
      ))}
    </section>
  )
}

function Controls({ v, court }: { v: Venue; court?: Court }) {
  const closures = useClosures(v.id)
  const pause = closures.data?.find((c) => c.court_id === (court?.id ?? null) && !c.start)
  const venuePaused = closures.data?.some((c) => !c.court_id && !c.start)
  const action = useMutation({
    mutationFn: async () => {
      if (pause) await api.resume(v.id, pause.id)
      else await api.pause(v.id, { court_id: court?.id })
    },
    onSuccess: () => refreshVenue(v.id),
  })
  const name = court?.name ?? v.name
  return (
    <div className="record stack">
      <div>
        <strong>{name}</strong> · {court ? court.sport + ' · #' + court.id : 'Entire venue'}
        <p className="muted">
          {!closures.data
            ? 'Checking status…'
            : pause
              ? 'Bookings paused'
              : venuePaused
                ? 'Paused by venue'
                : 'Open outside scheduled closures'}
        </p>
      </div>
      <div className="row">
        <Button
          variant="outline"
          aria-label={(pause ? 'Resume ' : 'Pause bookings for ') + name}
          disabled={
            action.isPending ||
            closures.isFetching ||
            !closures.data ||
            !!(court && venuePaused && !pause)
          }
          onClick={() => action.mutate()}
        >
          {pause ? 'Resume' : 'Pause bookings'}
        </Button>
        <ConfirmAction
          label={court ? 'Delete court' : 'Delete venue'}
          target={name}
          description={
            'Remove this ' +
            (court ? 'court' : 'venue, all its courts and staff assignments') +
            ' from active listings. Booking history is kept. Active holds and ongoing or future bookings prevent deletion.'
          }
          perform={() => api.archive(v.id, court?.id)}
          done={() => refreshVenue(v.id)}
        />
      </div>
      <ErrorState error={action.error} />
    </div>
  )
}

function SchedulePause({ v }: { v: Venue }) {
  const closures = useClosures(v.id)
  const [issue, report] = useState('')
  const [target, select] = useState('')
  const valid = target === 'all' || v.courts.some((c) => c.id === Number(target))
  const action = useMutation({
    mutationFn: async (data: Schema['ClosureRequest'] | number) => {
      if (typeof data === 'number') return api.resume(v.id, data)
      await api.pause(v.id, data)
    },
    onSuccess: () => {
      refreshVenue(v.id)
      toast.success('Schedule updated')
    },
  })
  return (
    <section className="stack">
      <h3>Scheduled closures</h3>
      <p className="muted">Times are in IST. Existing bookings and holds are honoured.</p>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault()
          if (!valid || action.isPending) return
          const form = e.currentTarget
          const data = new FormData(form)
          if (String(data.get('end')) <= String(data.get('start'))) {
            report('End must be after start.')
            return
          }
          report('')
          action.mutate(
            {
              court_id: target === 'all' ? null : Number(target),
              start: data.get('start') + ':00+05:30',
              end: data.get('end') + ':00+05:30',
            },
            {
              onSuccess: () => {
                select('')
                form.reset()
              },
            },
          )
        }}
      >
        <select
          aria-label="Close bookings for"
          required
          value={valid ? target : ''}
          onChange={(e) => select(e.target.value)}
        >
          <option value="" disabled>
            {target && !valid ? 'Court unavailable. Choose again' : 'Choose a court'}
          </option>
          <option value="all">All courts</option>
          {v.courts.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <div className="closure-dates">
          <TextField name="start" type="datetime-local" label="Close from" required />
          <TextField name="end" type="datetime-local" label="Reopen at" required />
        </div>
        {issue && (
          <p role="alert" className="danger">
            {issue}
          </p>
        )}
        <Button disabled={!valid || action.isPending}>Schedule closure</Button>
      </form>
      <ErrorState error={action.error} />
      <ErrorState error={closures.error} retry={() => closures.refetch()} />
      {closures.data?.map(
        (c) =>
          c.start &&
          c.end && (
            <div key={c.id} className="record row spread">
              <div>
                <strong>{v.courts.find((x) => x.id === c.court_id)?.name ?? 'All courts'}</strong>
                <p>
                  {local(c.start, v.timezone, 'd MMM yyyy, h:mm a')} –{' '}
                  {local(c.end, v.timezone, 'd MMM yyyy, h:mm a')}
                </p>
              </div>
              <Button
                variant="outline"
                disabled={action.isPending}
                onClick={() => action.mutate(c.id)}
              >
                Remove closure
              </Button>
            </div>
          ),
      )}
    </section>
  )
}
export function Management({ v }: { v: Venue }) {
  return (
    <div className="management">
      <section className="panel stack">
        <h3>Venue and courts</h3>
        <p className="muted">{v.address}</p>
        <Controls v={v} />
        {v.courts.map((c) => (
          <Controls key={c.id} court={c} v={v} />
        ))}
        <Link className="textlink" to="/owner/courts">
          Add a court
        </Link>
      </section>
      <div className="stack">
        <div className="panel">
          <StaffList v={v} />
        </div>
        <div className="panel">
          <SchedulePause v={v} />
        </div>
      </div>
    </div>
  )
}
