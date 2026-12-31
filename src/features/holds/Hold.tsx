import { useEffect, useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { Link, useNavigate } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { toast } from 'sonner'
import { api, Problem, expired, taken, type Schema } from '@/lib/api/client'
import { changed, useActiveHolds } from '@/lib/api/queries'
import { useClock, useWait } from '@/hooks/useClock'
import { remaining, channels } from '@/lib/utils/time'
import { Summary } from '@/features/availability/Slots'
import { home, useSession } from '@/features/auth/session'
import { Button } from '@/components/ui/button'
import { Alert } from '@/components/ui/alert'
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { ErrorState, TextField } from '@/components/shared/Feedback'
import { receipt, storeReceipt, type Receipt } from './receipt'
const assisted = z.object({
  channel: z.enum(['call', 'whatsapp', 'walkin']),
  customer_name: z.string().trim().min(1).max(100),
  customer_phone: z.string().regex(/^\+?\d{10,15}$/, 'Enter 10 to 15 digits with an optional +'),
})
export function HoldCountdown({ seconds }: { seconds: number }) {
  const warning = seconds <= 60
  return (
    <div className="countdown" data-low={warning}>
      <svg viewBox="0 0 116 116" aria-hidden="true">
        <circle cx="58" cy="58" r="54" />
        <circle
          cx="58"
          cy="58"
          r="54"
          pathLength="300"
          strokeDasharray="300"
          strokeDashoffset={300 - Math.min(seconds, 300)}
        />
      </svg>
      <b role="timer" aria-label="Time remaining" aria-live="off">
        {String(Math.floor(seconds / 60)).padStart(2, '0')}:{String(seconds % 60).padStart(2, '0')}
      </b>
      <span role="status">
        {!seconds
          ? 'Time is up'
          : seconds <= 15
            ? '15 seconds or less'
            : warning
              ? 'Under a minute'
              : 'Time remaining'}
      </span>
    </div>
  )
}
function Active({ hold, uid }: { hold: Receipt; uid: number }) {
  const navigate = useNavigate()
  const [pending, setPending] = useState(hold.pending)
  const [releasing, setRelease] = useState(false)
  const {
    watch,
    register,
    setValue,
    handleSubmit,
    formState: { errors },
  } = useForm<z.infer<typeof assisted>>({
    resolver: zodResolver(assisted),
    defaultValues: { channel: 'walkin' },
  })
  const user = useSession().data!
  const active = useActiveHolds(uid)
  const personal = hold.personal ?? hold.back.startsWith('/venues/')
  const [terminal, stop] = useState('')
  const seconds = remaining(Date.parse(hold.expires_at), useClock())
  const back = (notice?: string) => {
    storeReceipt(uid, null)
    changed()
    navigate(hold.back, { replace: true, state: { notice } })
  }
  const confirm = useMutation({
    mutationFn: (body: Schema['ConfirmRequest']) => api.confirm(body, hold.key),
    onSuccess: (b) => {
      storeReceipt(uid, null)
      changed()
      navigate('/bookings/' + b.id, { replace: true, state: { confirmed: true, back: hold.back } })
    },
    onError: (e) => {
      if (receipt(uid)?.key !== hold.key) return
      if (e instanceof Problem) {
        if (e.taken) {
          back(taken)
          return
        }
        if (e.status === 410) {
          back(expired)
          return
        }
        if (
          (e.status === 422 && e.message.includes('Idempotency-Key')) ||
          e.message === 'Hold already confirmed'
        ) {
          stop(e.message)
          storeReceipt(uid, null)
          changed()
          return
        }
        if (e.status >= 500 || e.processing) return
      }
      setPending(undefined)
      storeReceipt(uid, { ...hold, pending: undefined })
    },
  })
  const release = useMutation({
    mutationFn: () => api.release(hold.hold_id),
    onSuccess: () => {
      toast.success('Slot released')
      back()
    },
    onError: (e) => {
      setRelease(false)
      if (e instanceof Problem && e.status === 410) back(expired)
    },
  })
  const error = confirm.error || release.error
  const wait = useWait(error)
  const busy = !!wait || confirm.isPending || release.isPending || releasing
  const { refetch } = active
  const resolved =
    active.isFetchedAfterMount &&
    active.isSuccess &&
    !active.isFetching &&
    !active.data.some((h) => h.hold_id === hold.hold_id)
  useEffect(() => {
    if (!terminal && !pending && !busy && resolved) {
      storeReceipt(uid, null)
      stop(seconds ? 'This reservation was released or confirmed elsewhere' : expired)
    }
  }, [resolved, seconds, pending, busy, uid, terminal])
  const checking = !seconds && !pending && !busy && !terminal
  useEffect(() => {
    if (checking) void refetch()
  }, [checking, refetch])
  function submit(body: Schema['ConfirmRequest']) {
    if (busy || (!pending && !seconds)) return
    setPending(body)
    storeReceipt(uid, { ...hold, pending: body })
    confirm.mutate(body)
  }
  if (checking)
    return active.error ? (
      <ErrorState error={active.error} retry={() => refetch()} />
    ) : (
      <p role="status">Checking reservation…</p>
    )
  if (terminal && terminal !== expired)
    return (
      <div className="panel stack receipt">
        <h1>Check booking status</h1>
        <Alert>{terminal}. Check your bookings before starting a new reservation.</Alert>
        <Button asChild>
          <Link replace to={user.role === 'user' ? '/bookings' : home(user) + '/bookings'}>
            Check bookings
          </Link>
        </Button>
        <Link className="textlink" replace to={hold.back}>
          Back to slots
        </Link>
      </div>
    )
  return (
    <div className="panel stack receipt">
      <h1>
        {pending ? 'Check confirmation' : terminal === expired ? 'Hold expired' : 'Slot on hold'}
      </h1>
      <HoldCountdown seconds={seconds} />
      {!terminal && !pending && (
        <p className="hold-note">
          Confirm before the timer ends. After that, the slot becomes available again.
        </p>
      )}
      <Summary
        venue={hold.venue}
        court={hold.court}
        slot={hold.slot}
        price={hold.quote.price_paise}
      />
      {terminal === expired ? (
        <>
          <Alert>{expired}</Alert>
          <Button onClick={() => back(expired)}>Select a slot</Button>
        </>
      ) : (
        <form
          className="stack"
          onSubmit={
            pending || personal
              ? (e) => {
                  e.preventDefault()
                  submit(pending ?? { hold_id: hold.hold_id, channel: 'app' })
                }
              : handleSubmit((data) => submit({ ...data, hold_id: hold.hold_id }))
          }
        >
          {!personal && !pending && (
            <FieldGroup>
              <Field>
                <FieldLabel>Booking channel</FieldLabel>
                <ToggleGroup
                  aria-label="Booking channel"
                  type="single"
                  value={watch('channel')}
                  onValueChange={(v) => {
                    if (v) setValue('channel', v as z.infer<typeof assisted>['channel'])
                  }}
                >
                  {(['walkin', 'call', 'whatsapp'] as const).map((c) => (
                    <ToggleGroupItem key={c} value={c}>
                      {channels[c]}
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
              </Field>
              <TextField
                label="Customer name"
                {...register('customer_name')}
                autoComplete="off"
                error={errors.customer_name?.message}
              />
              <TextField
                type="tel"
                autoComplete="off"
                label="Customer phone"
                {...register('customer_phone')}
                error={errors.customer_phone?.message}
              />
            </FieldGroup>
          )}
          {pending && !confirm.isPending && (
            <Alert>
              Confirmation is unresolved. Retry the original request to check the result.
            </Alert>
          )}
          {error && <ErrorState error={error} />}
          <Button disabled={busy} type="submit">
            {confirm.isPending ? 'Confirming…' : pending ? 'Retry confirmation' : 'Confirm booking'}
          </Button>
          {!pending && (
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => {
                setRelease(true)
                release.mutate()
              }}
            >
              Release slot
            </Button>
          )}
        </form>
      )}
    </div>
  )
}
export default function Hold() {
  const user = useSession().data!
  const [hold] = useState(() => receipt(user.id))
  return (
    <main id="main" className="page">
      {hold ? (
        <Active hold={hold} uid={user.id} />
      ) : (
        <div className="stack">
          <h1>No active hold</h1>
          <Link to={home(user)} className="textlink">
            Back to your account
          </Link>
        </div>
      )}
    </main>
  )
}
