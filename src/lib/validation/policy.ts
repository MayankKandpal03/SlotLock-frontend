import { z } from 'zod'
import { isScalar, parseDocument, stringify, visit } from 'yaml'
import type { Schema } from '@/lib/api/client'
const integer = z.number().int().min(0).max(2147483647)
export const scaledMultiplier = (value: string) => Math.round(Number(value) * 10000)
const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Quote times as HH:MM')
export const days = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const
const weekday = z.enum(days)
const windowPrice = z
  .strictObject({
    days: z
      .array(weekday)
      .min(1)
      .max(7)
      .refine((a) => new Set(a).size === a.length, 'Use distinct days'),
    from: clock,
    to: z.union([clock, z.literal('24:00')]),
    multiplier: z
      .union([z.number(), z.string()])
      .transform(String)
      .refine(
        (v) => /^\d+(?:\.\d{1,4}0*)?$/.test(v) && Number(v) > 0 && Number(v) < 10000,
        'Use a positive multiplier below 10,000 with up to four decimal places',
      ),
  })
  .refine((p) => p.from < p.to, 'Peak start must precede end')
const schedule = {
  base_paise: integer,
  weekday_paise: z.partialRecord(weekday, integer).optional(),
  peak: windowPrice.nullish(),
  windows: z.array(windowPrice).optional(),
}
function validateSchedule(rate: Schema['Pricing'], ctx: z.RefinementCtx) {
  const windows = [...(rate.peak ? [rate.peak] : []), ...(rate.windows ?? [])].sort((a, b) =>
    a.from.localeCompare(b.from),
  )
  const last = new Map<string, string>()
  for (const w of windows)
    for (const d of w.days) {
      if ((last.get(d) ?? '') > w.from)
        ctx.addIssue({ code: 'custom', message: 'Pricing windows overlap on ' + d })
      last.set(d, w.to)
      const base = rate.weekday_paise?.[d] ?? rate.base_paise
      if (base * scaledMultiplier(w.multiplier) > 2147483647 * 10000)
        ctx.addIssue({ code: 'custom', message: 'Peak price exceeds the supported amount' })
    }
}
const court = z
  .strictObject({ court_id: integer.positive(), ...schedule })
  .superRefine(validateSchedule)
const policy = z.strictObject({
  version: integer.positive().optional(),
  pricing: z
    .strictObject({
      ...schedule,
      courts: z
        .array(court)
        .refine((a) => new Set(a.map((c) => c.court_id)).size === a.length, 'Enter each court once')
        .optional(),
    })
    .superRefine(validateSchedule),
  cancellation: z.strictObject({
    refund_tiers: z
      .array(z.strictObject({ hours_before: integer, refund_pct: integer.max(100) }))
      .min(1)
      .max(100)
      .refine(
        (a) =>
          a.at(-1)?.hours_before === 0 &&
          a.every((v, i) => !i || v.hours_before < a[i - 1].hours_before),
        'Use descending hour thresholds ending at zero',
      ),
  }),
})
export function readPolicy(source: string) {
  if (!source.trim() || source.length > 16384) throw Error('Enter 1 to 16,384 characters.')
  const doc = parseDocument(source)
  if (doc.errors.length || doc.warnings.length)
    throw Error((doc.errors[0] ?? doc.warnings[0]).message)
  // YAML converts padded numbers, exponents and 1000.0 to ordinary JS numbers.
  visit(doc, {
    Pair(_, { key, value }) {
      if (!isScalar(value) || typeof value.value !== 'number') return
      const multiplier = isScalar(key) && key.value === 'multiplier'
      const pattern = multiplier ? /^(0|[1-9]\d*)(\.\d+)?$/ : /^(0|[1-9]\d*)$/
      if (!pattern.test(value.source ?? ''))
        throw Error('Use plain numbers without leading zeros. Only multipliers can have decimals.')
    },
  })
  const parsed = policy.safeParse(doc.toJS({ maxAliasCount: 0 }))
  if (!parsed.success)
    throw Error(parsed.error.issues.map((e) => e.path.join('.') + ' — ' + e.message).join(' • '))
  return parsed.data
}
export function yamlFor(body: Schema['Policy'], version: number) {
  return stringify(
    { version, ...body },
    { defaultStringType: 'QUOTE_DOUBLE', defaultKeyType: 'PLAIN' },
  )
}
