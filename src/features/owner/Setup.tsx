import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { useMutation } from '@tanstack/react-query'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { toast } from 'sonner'
import { api, type Venue, type Schema } from '@/lib/api/client'
import { cache } from '@/lib/api/queries'
import { Button } from '@/components/ui/button'
import { FieldGroup } from '@/components/ui/field'
import { ErrorState, TextField, Blank, Sheet } from '@/components/shared/Feedback'
const name = z.string().trim().min(1).max(100)
const venueSchema = z.object({
  name,
  address: name.max(300),
  timezone: name.max(64).refine((v) => {
    try {
      new Intl.DateTimeFormat('en', { timeZone: v })
      return true
    } catch (e) {
      if (e instanceof RangeError) return false
      throw e
    }
  }, 'Enter an IANA time zone such as Asia/Kolkata'),
})
export function VenueForm({ select }: { select: (id: number) => void }) {
  const {
    handleSubmit,
    register,
    reset,
    formState: { errors },
  } = useForm<Schema['VenueRequest']>({
    resolver: zodResolver(venueSchema),
    defaultValues: { timezone: 'Asia/Kolkata' },
  })
  const mutation = useMutation({
    mutationFn: api.createVenue,
    onSuccess: async (v) => {
      await cache.invalidateQueries({ queryKey: ['venues'] })
      select(v.id)
      reset()
      toast.success('Venue created')
    },
  })
  return (
    <form className="stack panel" onSubmit={handleSubmit((v) => mutation.mutate(v))}>
      <h2>Create venue</h2>
      <FieldGroup>
        <TextField label="Venue name" {...register('name')} error={errors.name?.message} />
        <TextField label="Address" {...register('address')} error={errors.address?.message} />
        <TextField label="Timezone" {...register('timezone')} error={errors.timezone?.message} />
      </FieldGroup>
      {mutation.error && <ErrorState error={mutation.error} />}
      <Button disabled={mutation.isPending}>Create venue</Button>
    </form>
  )
}
const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Choose a time')
const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5))
const courtSchema = z
  .object({
    name,
    sport: name.max(50),
    opens_at: clock,
    closes_at: clock,
    slot_minutes: z.number().int().min(1).max(1439),
  })
  .refine((c) => minutes(c.closes_at) - minutes(c.opens_at) >= c.slot_minutes, {
    message: 'Hours must fit a complete slot on the same day',
    path: ['closes_at'],
  })
export function Courts({ v }: { v: Venue }) {
  const {
    handleSubmit,
    register,
    reset,
    formState: { errors },
  } = useForm<Schema['CourtRequest']>({
    resolver: zodResolver(courtSchema),
    defaultValues: { opens_at: '06:00', closes_at: '23:00', slot_minutes: 60 },
  })
  const add = useMutation({
    mutationFn: (data: Schema['CourtRequest']) => api.createCourt(v.id, data),
    onSuccess: () => {
      cache.invalidateQueries({ queryKey: ['venue', v.id] })
      reset()
      toast.success('Court added')
    },
  })
  return (
    <div className="setup">
      <div className="stack">
        <h3>Courts at this venue</h3>
        {v.courts.length ? (
          v.courts.map((c) => (
            <div className="record" key={c.id}>
              <strong>{c.name}</strong>
              <p>
                {c.sport} · {c.slot_minutes} minutes
              </p>
              <p className="muted">
                {c.opens_at.slice(0, 5)} – {c.closes_at.slice(0, 5)} · {v.timezone}
              </p>
            </div>
          ))
        ) : (
          <Blank title="Add your first court" />
        )}
      </div>
      <form className="stack panel" onSubmit={handleSubmit((data) => add.mutate(data))}>
        <h3>Add court</h3>
        <FieldGroup>
          <TextField label="Court name" {...register('name')} error={errors.name?.message} />
          <TextField label="Sport" {...register('sport')} error={errors.sport?.message} />
          <div className="pair hours">
            <TextField
              type="time"
              label="Opens at"
              {...register('opens_at')}
              error={errors.opens_at?.message}
            />
            <TextField
              type="time"
              label="Closes at"
              {...register('closes_at')}
              error={errors.closes_at?.message}
            />
          </div>
          <TextField
            type="number"
            label="Slot length (minutes)"
            {...register('slot_minutes', { valueAsNumber: true })}
            error={errors.slot_minutes?.message}
          />
        </FieldGroup>
        {add.error && <ErrorState error={add.error} />}
        <Button disabled={add.isPending}>Add court</Button>
      </form>
    </div>
  )
}
export function Staff({ v }: { v: Venue }) {
  const [id, set] = useState('')
  const [open, ask] = useState(false)
  const [result, show] = useState('')
  const action = useMutation({
    mutationFn: async (remove: boolean) => {
      const user = Number(id)
      if (remove) {
        await api.remove(v.id, user)
        return 'Access or invitation removed for user #' + user
      }
      const invite = await api.invite(v.id, user)
      return (
        'Invitation pending for user #' +
        invite.user_id +
        '. Ask them to accept venue #' +
        invite.venue_id +
        ' in Profile.'
      )
    },
    onSuccess: (s) => {
      show(s)
      ask(false)
      set('')
    },
    onError: () => ask(false),
  })
  return (
    <div className="setup">
      <div className="stack">
        <h3>Venue access</h3>
        <p>
          Staff can check this venue’s calendar, take bookings and cancel them. They cannot manage
          courts or publish rules.
        </p>
        <p className="muted">
          Ask the customer for the user ID in their profile. Access starts when they accept your
          invitation. The service does not provide a staff directory.
        </p>
      </div>
      <form
        className="panel stack"
        onSubmit={(e) => {
          e.preventDefault()
          show('')
          action.mutate(false)
        }}
      >
        <TextField
          label="Existing user ID"
          type="number"
          min={1}
          max={2147483647}
          required
          value={id}
          onChange={(e) => set(e.target.value)}
        />
        {result && (
          <p role="status" className="success">
            {result}
          </p>
        )}
        {action.error && <ErrorState error={action.error} />}
        <Button disabled={action.isPending}>Invite staff</Button>
        <Button
          type="button"
          variant="outline"
          disabled={!Number.isInteger(+id) || +id < 1 || action.isPending}
          onClick={() => ask(true)}
        >
          Remove access or invite
        </Button>
      </form>
      {open && (
        <Sheet
          close={() => ask(false)}
          title="Remove access?"
          description={
            'End access or withdraw the invitation for user #' + id + ' at ' + v.name + '?'
          }
        >
          <Button
            variant="destructive"
            disabled={action.isPending}
            onClick={() => action.mutate(true)}
          >
            Remove access
          </Button>
        </Sheet>
      )}
    </div>
  )
}
