import { useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { toast } from 'sonner'
import { api, Problem, transient, type Venue, type Schema } from '@/lib/api/client'
import { cache, changed } from '@/lib/api/queries'
import { local } from '@/lib/utils/time'
import { readPolicy, yamlFor } from '@/lib/validation/policy'
import { Button } from '@/components/ui/button'
import { Field, FieldLabel } from '@/components/ui/field'
import { ErrorState, Loading, Sheet } from '@/components/shared/Feedback'
import { useWait } from '@/hooks/useClock'
import { Refunds } from './Refunds'
import { Rates, RateSummary } from './Rates'
const activeKey = (id: number) => ['rules', id, 'active']
const example =
  'pricing:\n  base_paise: 80000\n  peak: {days: [fri, sat, sun], from: "18:00", to: "22:00", multiplier: 1.5}\ncancellation:\n  refund_tiers:\n    - {hours_before: 24, refund_pct: 100}\n    - {hours_before: 6, refund_pct: 50}\n    - {hours_before: 0, refund_pct: 0}\n'
function Editor({
  v,
  rule,
  active,
  draft,
  setDraft,
}: {
  v: Venue
  rule?: Schema['RulesResponse']
  active: number
  draft?: string
  setDraft: (value?: string) => void
}) {
  const next = active + 1
  const source = draft ?? (rule ? yamlFor(rule.body, next) : '')
  const [message, warn] = useState('')
  const [review, ask] = useState<number>()
  const publish = useMutation({
    mutationFn: () => api.publish(v.id, source),
    onSuccess: async (r) => {
      await cache.cancelQueries({ queryKey: activeKey(v.id) })
      cache.setQueryData(activeKey(v.id), r)
      setDraft()
      ask(undefined)
      changed()
      toast.success('Version ' + r.version + ' published')
    },
    onError: (error) => {
      ask(undefined)
      if (error instanceof Problem && error.status === 409)
        return cache.invalidateQueries({ queryKey: activeKey(v.id) })
    },
  })
  const wait = useWait(publish.error)
  function edit(value?: string) {
    warn('')
    if (!wait) publish.reset()
    setDraft(value)
  }
  function check() {
    try {
      const policy = readPolicy(source)
      if (policy.version !== next) {
        warn('Your draft is unchanged. Set version to ' + next + ' before publishing.')
        return
      }
      warn('')
      setDraft(source)
      ask(next)
    } catch (e) {
      warn(e instanceof Error ? e.message : 'Check the YAML format.')
    }
  }
  const [editor, setEditor] = useState<{
    mode: 'prices' | 'refunds'
    policy: Schema['Policy'] & { version: number }
  }>()
  function open(mode: 'prices' | 'refunds') {
    try {
      const parsed = readPolicy(source)
      setEditor({ mode, policy: { ...parsed, version: parsed.version ?? next } })
    } catch (error) {
      warn(error instanceof Error ? error.message : 'Check your draft')
    }
  }
  return (
    <div className="setup">
      <section className="stack">
        {rule ? (
          <>
            <h3>Version {rule.version}</h3>
            <p className="muted">
              Published {local(rule.published_at, v.timezone, 'd MMM yyyy, h:mm a')}
            </p>
            <RateSummary name="Venue defaults" rate={rule.body.pricing} />
            {rule.body.pricing.courts?.map((c) => (
              <RateSummary
                key={c.court_id}
                name={
                  v.courts.find((x) => x.id === c.court_id)?.name ?? 'Archived court #' + c.court_id
                }
                rate={c}
              />
            ))}
            <h3>Refund tiers</h3>
            {rule.body.cancellation.refund_tiers.map((t) => (
              <div className="row spread record" key={t.hours_before}>
                At least {t.hours_before}h before<strong>{t.refund_pct}%</strong>
              </div>
            ))}
          </>
        ) : (
          <>
            <h3>No published rules</h3>
            <p>
              A venue needs pricing before a slot can be quoted. Review the example amounts before
              using them.
            </p>
            <Button variant="outline" onClick={() => edit('version: 1\n' + example)}>
              Load example
            </Button>
          </>
        )}
      </section>
      <form
        className="stack panel"
        onSubmit={(e) => {
          e.preventDefault()
          check()
        }}
      >
        <Field data-invalid={!!message}>
          <div className="row">
            <Button
              type="button"
              variant="outline"
              disabled={!source || publish.isPending}
              onClick={() => open('prices')}
            >
              Edit prices
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={!source || publish.isPending}
              onClick={() => open('refunds')}
            >
              Edit refunds
            </Button>
          </div>
          <FieldLabel htmlFor="yaml">New version {next} · YAML</FieldLabel>
          <textarea
            id="yaml"
            rows={16}
            spellCheck={false}
            value={source}
            maxLength={16384}
            aria-invalid={!!message}
            aria-describedby={message ? 'policy-error' : undefined}
            readOnly={publish.isPending}
            onChange={(e) => edit(e.target.value)}
          />
        </Field>
        {message && (
          <p className="danger" role="alert" id="policy-error">
            {message}
          </p>
        )}
        {publish.error instanceof Problem && publish.error.status === 409 ? (
          <p role="alert">
            A newer version was published. Your draft is unchanged. Review the current rules and
            update the version number.
          </p>
        ) : (
          publish.error && <ErrorState error={publish.error} />
        )}
        {draft !== undefined && rule && (
          <Button
            type="button"
            variant="outline"
            disabled={publish.isPending}
            onClick={() => edit()}
          >
            Reset draft to version {rule.version}
          </Button>
        )}
        <Button disabled={publish.isPending || !!wait}>Publish new version</Button>
      </form>
      {editor?.mode === 'refunds' && (
        <Refunds policy={editor.policy} apply={edit} close={() => setEditor(undefined)} />
      )}
      {editor?.mode === 'prices' && (
        <Rates
          v={v}
          policy={editor.policy}
          version={editor.policy.version}
          apply={edit}
          close={() => setEditor(undefined)}
        />
      )}
      {review && (
        <Sheet
          title={'Publish version ' + review + '?'}
          description={
            'New quotes at ' +
            v.name +
            ' will use these rules. Existing bookings keep their original version.'
          }
          close={() => {
            if (!publish.isPending) ask(undefined)
          }}
        >
          {review !== next && (
            <p role="alert">The active version changed. Close this dialog and review your draft.</p>
          )}
          <Button disabled={publish.isPending || review !== next} onClick={() => publish.mutate()}>
            Confirm publication
          </Button>
        </Sheet>
      )}
    </div>
  )
}
export default function Rules({ v }: { v: Venue }) {
  const [version, set] = useState(0)
  const [draft, setDraft] = useState<string>()
  const active = useQuery({
    queryKey: activeKey(v.id),
    queryFn: async ({ signal }) => {
      try {
        return await api.rules(v.id, signal)
      } catch (e) {
        if (e instanceof Problem && e.status === 409) return null
        throw e
      }
    },
  })
  const previous = useQuery({
    queryKey: ['rules', v.id, version],
    enabled: !!version,
    queryFn: ({ signal }) => api.rules(v.id, signal, version),
  })
  const current = active.data?.version || 0
  const selected = version ? previous : active
  if (active.error && (active.data === undefined || !transient(active.error)))
    return <ErrorState error={active.error} retry={() => active.refetch()} />
  return (
    <div className="stack">
      {!!current && (
        <div className="row spread">
          <strong>Active version {current}</strong>
          <select aria-label="Rule version" value={version} onChange={(e) => set(+e.target.value)}>
            <option value="0">Current rules</option>
            {Array.from({ length: current - 1 }, (_, i) => (
              <option key={i} value={current - i - 1}>
                Version {current - i - 1}
              </option>
            ))}
          </select>
        </div>
      )}
      {active.error && <ErrorState error={active.error} retry={() => active.refetch()} />}
      {!!version && previous.error && (
        <ErrorState error={previous.error} retry={() => previous.refetch()} />
      )}
      {selected.isPending ? (
        <Loading />
      ) : (
        selected.data !== undefined &&
        (!selected.error || transient(selected.error)) && (
          <Editor
            v={v}
            rule={selected.data || undefined}
            active={current}
            draft={draft}
            setDraft={setDraft}
          />
        )
      )}
    </div>
  )
}
