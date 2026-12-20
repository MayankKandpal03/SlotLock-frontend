import { useState, type ReactNode } from 'react'
import { useQuery, useMutation } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { api, base, mock, Problem, type User, type Venue } from '@/lib/api/client'
import { useVenue } from '@/lib/api/queries'
import { roles } from '@/lib/utils/time'
import { useSession, signedIn } from '@/features/auth/session'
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
        <p>Use the venue ID from your invitation. Only your accepted assignment can be opened.</p>
        <TextField label="Venue ID" name="venue" min={1} max={2147483647} type="number" required />
        {check.error && <ErrorState error={check.error} />}
        <Button>Check access</Button>
      </form>
    )
  if (venue.error) return <ErrorState error={venue.error} retry={() => venue.refetch()} />
  if (!venue.data || !check.isSuccess) return <Loading />
  return children(venue.data)
}
export default function Profile() {
  const user = useSession().data!
  const [id, set] = useState(0)
  const v = useVenue(id)
  const navigate = useNavigate()
  const join = useMutation({
    mutationFn: async () => {
      await api.accept(id)
      localStorage.setItem(assigned(user), String(id))
      return api.me()
    },
    onSuccess: (account) => {
      signedIn(account)
      navigate('/staff', { replace: true })
    },
  })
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
      {user.role === 'user' && (
        <form
          className="stack panel"
          onSubmit={(e) => {
            e.preventDefault()
            join.reset()
            set(Number(new FormData(e.currentTarget).get('venue')))
          }}
        >
          <h2>Staff invitation</h2>
          <p>Enter the venue ID shared by the owner to review your invitation.</p>
          <TextField
            name="venue"
            label="Venue ID"
            type="number"
            min={1}
            max={2147483647}
            required
          />
          <Button>Review venue</Button>
          {!!id && (
            <Sheet
              title="Join as staff?"
              description="Accepting changes this customer account to a staff account for this venue."
              close={() => set(0)}
            >
              {v.error ? (
                <ErrorState error={v.error} />
              ) : v.data ? (
                <>
                  <strong>{v.data.name}</strong>
                  <p>{v.data.address}</p>
                  {join.error && <ErrorState error={join.error} />}
                  <Button disabled={join.isPending} onClick={() => join.mutate()}>
                    Accept invitation
                  </Button>
                </>
              ) : (
                <Loading />
              )}
            </Sheet>
          )}
        </form>
      )}
    </div>
  )
}
