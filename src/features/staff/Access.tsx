import { useRef, useState, type ReactNode } from 'react'
import { useQuery, useMutation } from '@tanstack/react-query'
import { toast } from 'sonner'
import { useNavigate } from 'react-router-dom'
import { api, base, mock, Problem, type User, type Venue } from '@/lib/api/client'
import { cache, useInvitations, useVenue } from '@/lib/api/queries'
import { roles } from '@/lib/utils/time'
import { useSession, signedIn } from '@/features/auth/session'
import { Sessions } from '@/features/auth/Sessions'
import { Button } from '@/components/ui/button'
import { TextField, Loading, ErrorState, Sheet } from '@/components/shared/Feedback'
const assigned = (user: User) => base + '.venue.' + user.id
export function StaffVenue({ user, children }: { user: User; children: (v: Venue) => ReactNode }) {
  const [id, set] = useState(
    Number(localStorage.getItem(assigned(user)) || (mock && user.id === 3 ? 1 : 0)),
  )
  const check = useQuery({
    queryKey: ['access', user.id, id],
    enabled: id > 0,
    staleTime: 0,
    refetchInterval: 30000,
    queryFn: async ({ signal }) => {
      try {
        await api.rules(id, signal)
      } catch (e) {
        if (!(
          e instanceof Problem &&
          e.status === 409 &&
          e.message === 'Venue has no published pricing rules'
        ))
          throw e
      }
      localStorage.setItem(assigned(user), String(id))
      return id
    },
  })
  const venue = useVenue(check.isSuccess ? id : 0)
  if (!id || check.isError)
    return (
      <form
        className="stack panel"
        onSubmit={(e) => {
          e.preventDefault()
          const next = Number(new FormData(e.currentTarget).get('venue'))
          if (next === id) check.refetch()
          else set(next)
        }}
      >
        <h2>Open assigned venue</h2>
        <p>Ask your venue owner for the venue ID. Only your accepted assignment can be opened.</p>
        <TextField label="Venue ID" name="venue" min={1} max={2147483647} type="number" required />
        {check.error && <ErrorState error={check.error} />}
        <Button>Check access</Button>
      </form>
    )
  if (venue.error) return <ErrorState error={venue.error} retry={() => venue.refetch()} />
  if (!venue.data || !check.isSuccess) return <Loading />
  return children(venue.data)
}
function Invitations({ user }: { user: User }) {
  const list = useInvitations(user.id)
  const [selected, setSelected] = useState<number>()
  const current = list.data?.find((v) => v.venue_id === selected)
  if (selected !== undefined && !current && list.isSuccess) setSelected(undefined)
  const heading = useRef<HTMLHeadingElement>(null)
  const navigate = useNavigate()
  const answer = useMutation({
    mutationFn: async ({ id, accept }: { id: number; accept: boolean }) => {
      if (!accept) return api.reject(id)
      // A committed role change can reach StaffVenue before the POST returns.
      localStorage.setItem(assigned(user), String(id))
      await api.accept(id)
      return api.me()
    },
    onSuccess: async (account) => {
      if (account) {
        signedIn(account)
        navigate('/staff', { replace: true })
      } else {
        await list.refetch()
        heading.current?.focus()
        toast.success('Invitation rejected')
      }
    },
    onError: async () => {
      setSelected(undefined)
      await cache.invalidateQueries({ queryKey: ['session'] })
      await list.refetch()
    },
  })
  return (
    <section className="stack panel">
      <h2 ref={heading} tabIndex={-1}>
        Staff invitations
      </h2>
      {list.isPending && <Loading />}
      <ErrorState error={list.error} retry={() => list.refetch()} />
      <ErrorState error={answer.error} />
      {list.isSuccess && !list.data.length && <p className="muted">No pending invitations.</p>}
      {list.isSuccess &&
        list.data.map(({ venue_id: id, name, address }) => (
          <article key={id} className="record row spread" aria-label={name}>
            <div>
              <h3>{name}</h3>
              <p className="muted">{address}</p>
              <p className="muted">Venue #{id}</p>
            </div>
            <div className="row">
              <Button
                disabled={answer.isPending}
                aria-label={'Accept ' + name}
                onClick={() => {
                  answer.reset()
                  setSelected(id)
                }}
              >
                Accept
              </Button>
              <Button
                disabled={answer.isPending}
                variant="outline"
                aria-label={'Reject ' + name}
                onClick={() => answer.mutate({ id, accept: false })}
              >
                Reject
              </Button>
            </div>
          </article>
        ))}
      {current && list.isSuccess && (
        <Sheet
          title="Join as staff?"
          description="Accepting changes this customer account to a staff account for this venue."
          close={() => {
            if (!answer.isPending) setSelected(undefined)
          }}
        >
          <strong>{current.name}</strong>
          <p>{current.address}</p>
          <Button
            disabled={answer.isPending}
            onClick={() => answer.mutate({ id: current.venue_id, accept: true })}
          >
            Accept invitation
          </Button>
        </Sheet>
      )}
    </section>
  )
}
export default function Profile() {
  const user = useSession().data!
  return (
    <div className="stack profile">
      <h1>Profile</h1>
      <section className="stack panel">
        <h2>{user.username}</h2>
        <p>{user.email}</p>
        <p>
          {roles[user.role]} · User ID #{user.id}
        </p>
      </section>
      {user.role === 'user' && <Invitations user={user} />}
      <Sessions userId={user.id} />
    </div>
  )
}
