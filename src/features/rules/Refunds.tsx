import { useState } from 'react'
import { Sheet, TextField } from '@/components/shared/Feedback'
import { Button } from '@/components/ui/button'
import type { Schema } from '@/lib/api/client'
import { readPolicy, yamlFor } from '@/lib/validation/policy'

export function Refunds({
  policy,
  apply,
  close,
}: {
  policy: Schema['Policy'] & { version: number }
  apply: (value: string) => void
  close: () => void
}) {
  const [rows, setRows] = useState(() => policy.cancellation.refund_tiers.map((_, i) => i))
  const [error, setError] = useState('')
  return (
    <Sheet
      title="Edit refunds"
      description="Start with the longest notice. End with zero hours. These changes apply to the draft until you publish."
      close={close}
    >
      <form
        className="stack"
        onSubmit={(event) => {
          event.preventDefault()
          const form = new FormData(event.currentTarget)
          const tiers = rows.map((id) => ({
            hours_before: Number(form.get('hours' + id)),
            refund_pct: Number(form.get('percent' + id)),
          }))
          try {
            const result = yamlFor(
              { ...policy, cancellation: { refund_tiers: tiers } },
              policy.version,
            )
            readPolicy(result)
            apply(result)
            close()
          } catch (cause) {
            setError(cause instanceof Error ? cause.message : 'Check your refund tiers.')
          }
        }}
      >
        {rows.map((id, i) => {
          const tier = policy.cancellation.refund_tiers[id]
          return (
            <fieldset key={id} className="stack record">
              <legend>Tier {i + 1}</legend>
              <div className="pair hours">
                <TextField
                  label="Hours before"
                  name={'hours' + id}
                  type="number"
                  min={0}
                  step={1}
                  defaultValue={tier?.hours_before}
                  required
                />
                <TextField
                  label="Refund (%)"
                  name={'percent' + id}
                  type="number"
                  min={0}
                  max={100}
                  step={1}
                  defaultValue={tier?.refund_pct}
                  required
                />
              </div>
              {rows.length > 1 && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setRows(rows.filter((n) => n !== id))}
                >
                  Remove tier {i + 1}
                </Button>
              )}
            </fieldset>
          )
        })}
        <Button
          type="button"
          variant="outline"
          disabled={rows.length >= 100}
          onClick={() =>
            setRows([...rows, Math.max(...rows, policy.cancellation.refund_tiers.length - 1) + 1])
          }
        >
          Add tier
        </Button>
        {error && (
          <p role="alert" className="danger">
            {error}
          </p>
        )}
        <Button>Apply refunds to draft</Button>
      </form>
    </Sheet>
  )
}
