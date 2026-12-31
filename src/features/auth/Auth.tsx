import { useEffect, useState, type ComponentProps } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Eye, EyeOff, ArrowRight } from 'lucide-react'
import { useMutation } from '@tanstack/react-query'
import { cache } from '@/lib/api/queries'
import { api, mock, Problem } from '@/lib/api/client'
import { roles } from '@/lib/utils/time'
import { useWait } from '@/hooks/useClock'
import { signedIn } from './session'
import { TextField, ErrorState } from '@/components/shared/Feedback'
import { Button } from '@/components/ui/button'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { FieldGroup, Field, FieldLabel } from '@/components/ui/field'
import { Brand, Theme } from '@/components/layout/Header'
const login = z.object({
  email: z.email().max(100),
  password: z.string().min(8, 'Use at least 8 characters'),
})
const signup = login.extend({
  role: z.enum(['user', 'owner']),
  username: z.string().trim().min(2).max(50),
  contact: z
    .string()
    .max(15)
    .regex(/^\+?\d{10,15}$/, 'Enter 10–15 digits with an optional +'),
  age: z.number().int().min(13).max(2147483647),
})
const fields = signup.partial({ role: true, username: true, age: true, contact: true })
type Values = z.infer<typeof fields>
function PasswordField(props: ComponentProps<typeof TextField>) {
  const [show, set] = useState(false)
  return (
    <TextField {...props} type={show ? 'text' : 'password'}>
      <button
        type="button"
        className="icon eye"
        aria-label={show ? 'Hide password' : 'Show password'}
        onClick={() => set(!show)}
      >
        {show ? <EyeOff /> : <Eye />}
      </button>
    </TextField>
  )
}
type RecoveryMode = 'forgot' | 'reset'
export default function Auth({
  registering = false,
  recovery,
}: {
  registering?: boolean
  recovery?: RecoveryMode
}) {
  return (
    <main id="main" className="auth">
      <aside>
        <Brand />
        <p>
          One slot.
          <br />
          One booking.
        </p>
      </aside>
      <div className="authbody">
        <div className="row spread">
          <Brand />
          <Theme />
        </div>
        {recovery ? <Recovery mode={recovery} /> : <SignIn signupPage={registering} />}
      </div>
    </main>
  )
}

function SignIn({ signupPage }: { signupPage: boolean }) {
  const [params] = useSearchParams()
  const next = params.get('next')
  const search = next?.startsWith('/venues?') ? new URLSearchParams(next.slice(8)) : null
  const selection = ['q', 'sport', 'date']
    .map((key) => search?.get(key)?.trim())
    .filter(Boolean)
    .join(' · ')
  const [created, markCreated] = useState(false)
  const registering = signupPage && !created
  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors },
  } = useForm<Values>({
    resolver: zodResolver(
      fields.superRefine((data, ctx) => {
        if (registering) {
          const check = signup.safeParse(data)
          if (!check.success)
            for (const issue of check.error.issues)
              ctx.addIssue({ code: 'custom', path: issue.path, message: issue.message })
        }
      }),
    ),
    defaultValues: { role: params.get('role') === 'owner' ? 'owner' : 'user' },
  })
  const action = useMutation({
    gcTime: 0,
    mutationFn: async (data: Values) => {
      if (registering) {
        await api.register(signup.parse(data))
        markCreated(true)
      }
      return api.login({ email: data.email, password: data.password })
    },
    onSuccess: signedIn,
  })
  const wait = useWait(action.error)
  const title = registering ? 'Create an account' : 'Sign in to SlotLock'
  return (
    <form
      className="stack"
      onSubmit={handleSubmit((data) => {
        if (!action.isPending && !wait) action.mutate(data)
      })}
      noValidate
    >
      <h1>{title}</h1>
      {search && (
        <div className="search-context">
          {selection && <strong>{selection}</strong>}
          <p>Continue to court availability after {registering ? 'registration' : 'sign-in'}.</p>
        </div>
      )}
      {mock && <p className="muted">Demo mode · Use fictional details only.</p>}
      <FieldGroup>
        {registering && (
          <>
            <Field>
              <FieldLabel>Account type</FieldLabel>
              <ToggleGroup
                type="single"
                aria-label="Account type"
                value={watch('role')}
                onValueChange={(v) => {
                  if (v) setValue('role', v as Values['role'])
                }}
              >
                <ToggleGroupItem value="user">Customer</ToggleGroupItem>
                <ToggleGroupItem value="owner">Venue owner</ToggleGroupItem>
              </ToggleGroup>
            </Field>
            <TextField
              label="Username"
              autoComplete="username"
              {...register('username')}
              error={errors.username?.message}
            />
            <div className="pair">
              <TextField
                label="Phone"
                type="tel"
                autoComplete="tel"
                {...register('contact')}
                error={errors.contact?.message}
              />
              <TextField
                label="Age"
                type="number"
                min="13"
                {...register('age', { valueAsNumber: true })}
                error={errors.age?.message}
              />
            </div>
          </>
        )}
        <TextField
          label="Email"
          type="email"
          autoComplete={registering ? 'email' : 'username'}
          {...register('email')}
          error={errors.email?.message}
        />
        <PasswordField
          label="Password"
          autoComplete={registering ? 'new-password' : 'current-password'}
          {...register('password')}
          error={errors.password?.message}
        />
      </FieldGroup>
      {created && !action.isPending && <p role="status">Account created. Sign in to continue.</p>}
      {action.error && <ErrorState error={action.error} />}
      <Button disabled={action.isPending || !!wait}>
        {action.isPending ? 'Please wait…' : registering ? 'Create account' : 'Sign In'}
        <ArrowRight data-icon="inline-end" />
      </Button>
      {!registering && (
        <Link className="textlink" to="/forgot-password">
          Forgot password?
        </Link>
      )}
      {!created && (
        <Link className="textlink" to={(registering ? '/login?' : '/register?') + params}>
          {registering ? 'Already registered? Sign in' : 'New to SlotLock? Create an account'}
        </Link>
      )}
      {mock && !registering && (
        <div className="stack">
          <p className="muted">Fill a demo account</p>
          <div className="row">
            {(['user', 'owner', 'staff'] as const).map((r) => (
              <Button
                key={r}
                type="button"
                variant="outline"
                onClick={() => {
                  setValue('email', r + '@example.com')
                  setValue('password', 'playdemo')
                }}
              >
                {roles[r]}
              </Button>
            ))}
          </div>
        </div>
      )}
    </form>
  )
}

function Recovery({ mode }: { mode: RecoveryMode }) {
  const reset = mode === 'reset'
  const [params, setParams] = useSearchParams()
  const [token] = useState(() => params.get('token') ?? '')
  useEffect(() => {
    if (reset && params.has('token')) setParams({}, { replace: true })
  }, [params, reset, setParams])
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<{ value: string }>({
    resolver: zodResolver(z.object({ value: reset ? login.shape.password : login.shape.email })),
  })
  const action = useMutation({
    gcTime: 0,
    mutationFn: async (value: string) => {
      if (!reset) return (await api.forgotPassword({ email: value })).message
      await api.resetPassword({ token, new_password: value })
      void cache.invalidateQueries({ queryKey: ['session'] })
      return 'Your password has been updated. Sign in with your new password.'
    },
  })
  const wait = useWait(action.error)
  const invalid =
    reset &&
    (!token ||
      token.length > 128 ||
      (action.error instanceof Problem && action.error.status === 400))
  const demoLink =
    mock && !reset && action.isSuccess && sessionStorage.getItem('slotlock.demo.resetLink')
  return (
    <form
      className="stack"
      noValidate
      onSubmit={handleSubmit(({ value }) => {
        if (!wait && !action.isPending && !action.isSuccess && !invalid) action.mutate(value)
      })}
    >
      <h1>{reset ? 'Reset your password' : 'Forgot password?'}</h1>
      {mock && (
        <p className="muted">Demo mode · Use fictional details only. No email will be sent.</p>
      )}
      {action.isSuccess ? (
        <>
          <p role="status">
            {mock && !reset
              ? demoLink
                ? 'Your demo reset link is ready.'
                : 'No demo account matches this email.'
              : action.data}
          </p>
          {demoLink && (
            <Link className="textlink" to={demoLink}>
              Open demo reset link
            </Link>
          )}
        </>
      ) : invalid ? (
        <>
          <p role="alert">This reset link is invalid or has expired.</p>
          <Link className="textlink" to="/forgot-password">
            Request a new link
          </Link>
        </>
      ) : (
        <>
          {reset ? (
            <PasswordField
              label="New password"
              autoComplete="new-password"
              {...register('value')}
              error={errors.value?.message}
            />
          ) : (
            <>
              <p>
                Enter your account email to request a reset link. The link expires in 15 minutes.
              </p>
              <TextField
                label="Email"
                type="email"
                autoComplete="email"
                {...register('value')}
                error={errors.value?.message}
              />
            </>
          )}
          {action.error && <ErrorState error={action.error} />}
          <Button disabled={!!wait || action.isPending}>
            {action.isPending ? 'Please wait…' : reset ? 'Update password' : 'Send reset link'}
          </Button>
        </>
      )}
      <Link className="textlink" to="/login">
        Back to sign in
      </Link>
    </form>
  )
}
