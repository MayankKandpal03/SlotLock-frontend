import { z } from 'zod'
import { parseDocument, stringify } from 'yaml'
import type { Schema } from '@/lib/api/client'
const integer = z.number().int().min(0).max(2147483647)
export const scaledMultiplier = (value: string) => Math.round(Number(value) * 10000)
const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Quote times as HH:MM')
const policy = z.strictObject({
  version: integer.positive().optional(),
  pricing: z
    .strictObject({
      base_paise: integer,
      peak: z
        .strictObject({
          days: z
            .array(z.enum(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']))
            .min(1)
            .max(7)
            .refine((a) => new Set(a).size === a.length, 'Use distinct days'),
          from: clock,
          to: clock,
          multiplier: z
            .union([z.number(), z.string()])
            .transform(String)
            .refine(
              (v) => /^\d+(?:\.\d{1,4}0*)?$/.test(v) && Number(v) > 0 && Number(v) < 10000,
              'Use a positive multiplier below 10,000 with up to four decimal places',
            ),
        })
        .refine((p) => p.from < p.to, 'Peak start must precede end')
        .nullish(),
    })
    .refine(
      ({ base_paise, peak }) =>
        !peak || base_paise * scaledMultiplier(peak.multiplier) <= 2147483647 * 10000,
      'Peak price exceeds the supported amount',
    ),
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
