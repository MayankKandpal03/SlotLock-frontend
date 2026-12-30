import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Sheet, TextField } from '@/components/shared/Feedback'
import type { Schema, Venue } from '@/lib/api/client'
import { money } from '@/lib/utils/time'
import { days, readPolicy, yamlFor } from '@/lib/validation/policy'

type Pricing = Schema['Pricing']
const windows = (p: Pricing) => [...(p.peak ? [p.peak] : []), ...(p.windows ?? [])]
export function RateSummary({ rate, name }: { rate: Pricing; name: string }) {
  return (
    <div className="record stack">
      <strong>{name}</strong>
      <div>
        Base price · <strong>{money(rate.base_paise)}</strong>
      </div>
      {Object.entries(rate.weekday_paise ?? {}).map(([day, amount]) => (
        <div className="row spread capitalize" key={day}>
          {day}
          <strong>{money(amount)}</strong>
        </div>
      ))}
      {windows(rate).map((w, i) => (
        <div className="row spread" key={i}>
          <span className="capitalize">
            {w.days.join(', ')} · {w.from} – {w.to}
          </span>
          <strong>{w.multiplier}×</strong>
        </div>
      ))}
    </div>
  )
}

export function Rates({
  v,
  policy,
  version,
  apply,
  close,
}: {
  v: Venue
  policy: Schema['Policy']
  version: number
  apply: (source: string) => void
  close: () => void
}) {
  const [id, select] = useState(0)
  const [message, warn] = useState('')
  const { pricing } = policy
  const rates = pricing.courts ?? []
  const selected = rates.find((c) => c.court_id === id)
  const initial = selected ?? pricing
  const [periods, setPeriods] = useState(windows(pricing))
  function save(rate?: Pricing) {
    const courts = rates.filter((c) => c.court_id !== id)
    if (id && rate) courts.push({ ...rate, court_id: id })
    const source = yamlFor(
      {
        cancellation: policy.cancellation,
        pricing: { ...(id ? pricing : rate!), courts },
      },
      version,
    )
    try {
      readPolicy(source)
      apply(source)
      close()
    } catch (error) {
      warn(error instanceof Error ? error.message : 'Invalid rates')
    }
  }
  return (
    <Sheet
      title="Edit prices"
      description="Changes go into your draft. Publish the new version to update future quotes."
      close={close}
    >
      <select
        value={id}
        aria-label="Pricing scope"
        onChange={(e) => {
          const next = Number(e.target.value)
          select(next)
          warn('')
          setPeriods(windows(rates.find((c) => c.court_id === next) ?? pricing))
        }}
      >
        <option value={0}>Venue defaults</option>
        {v.courts.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
        {rates
          .filter((c) => !v.courts.some((x) => x.id === c.court_id))
          .map((c) => (
            <option key={c.court_id} value={c.court_id}>
              Archived court #{c.court_id}
            </option>
          ))}
      </select>
      {id !== 0 && (
        <p className="muted">
          A court schedule replaces the venue prices and multipliers for this court.
        </p>
      )}
      <form
        key={id}
        className="stack"
        onSubmit={(e) => {
          e.preventDefault()
          const form = new FormData(e.currentTarget)
          const amount = (key: string) => Math.round(Number(form.get(key)) * 100)
          const weekday_paise: Record<string, number> = {}
          for (const day of days) if (form.get(day)) weekday_paise[day] = amount(day)
          // A court draft must not share YAML nodes with the venue schedule.
          save({ base_paise: amount('base'), weekday_paise, windows: structuredClone(periods) })
        }}
      >
        <TextField
          label="Base price (₹)"
          name="base"
          required
          type="number"
          min={0}
          step=".01"
          defaultValue={initial.base_paise / 100}
        />
        <p className="muted">Leave a weekday blank to use the base price.</p>
        <div className="rate-days">
          {days.map((d) => (
            <TextField
              key={d}
              name={d}
              label={d[0].toUpperCase() + d.slice(1) + ' (₹)'}
              min={0}
              type="number"
              step=".01"
              defaultValue={
                initial.weekday_paise?.[d] === undefined ? '' : initial.weekday_paise[d] / 100
              }
            />
          ))}
        </div>
        <h3>Time multipliers · IST</h3>
        {periods.map((w, i) => {
          const update = (fields: Partial<Schema['Peak']>) =>
            setPeriods(periods.map((p, n) => (i === n ? { ...p, ...fields } : p)))
          return (
            <fieldset key={i} className="stack record">
              <legend>Window {i + 1}</legend>
              <div className="row rate-checks">
                {days.map((d) => (
                  <label key={d}>
                    <input
                      type="checkbox"
                      checked={w.days.includes(d)}
                      onChange={(e) =>
                        update({
                          days: e.target.checked ? [...w.days, d] : w.days.filter((x) => x !== d),
                        })
                      }
                    />
                    {d}
                  </label>
                ))}
              </div>
              <div className="rate-days">
                <TextField
                  label="From"
                  required
                  type="time"
                  value={w.from}
                  onChange={(e) => update({ from: e.target.value })}
                />
                <TextField
                  label="To"
                  required
                  placeholder="24:00"
                  value={w.to}
                  onChange={(e) => update({ to: e.target.value })}
                />
                <TextField
                  label="Multiplier"
                  required
                  type="number"
                  min="0.0001"
                  step="0.0001"
                  value={w.multiplier}
                  onChange={(e) => update({ multiplier: e.target.value })}
                />
              </div>
              <Button
                type="button"
                variant="outline"
                onClick={() => setPeriods(periods.filter((_, j) => j !== i))}
              >
                Remove window
              </Button>
            </fieldset>
          )
        })}
        <Button
          type="button"
          variant="outline"
          onClick={() =>
            setPeriods([...periods, { days: [], from: '18:00', to: '22:00', multiplier: '1' }])
          }
        >
          Add window
        </Button>
        {message && (
          <p role="alert" className="danger">
            {message}
          </p>
        )}
        {selected && (
          <Button type="button" variant="outline" onClick={() => save()}>
            Use venue defaults
          </Button>
        )}
        <Button>Apply to draft</Button>
      </form>
    </Sheet>
  )
}
