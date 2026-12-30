import { test, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HoldCountdown } from '@/features/holds/Hold'
import { SlotButton } from '@/features/availability/Slots'
import { readPolicy, yamlFor } from '@/lib/validation/policy'
import { load, template, times } from '@/mocks/data'
import { changesOffset, local } from '@/lib/utils/time'

test('timer announces milestones, not individual ticks', () => {
  const { rerender } = render(<HoldCountdown seconds={286} />)
  expect(screen.getByRole('timer')).toHaveTextContent('04:46')
  expect(screen.getByRole('status')).toHaveTextContent('Time remaining')
  rerender(<HoldCountdown seconds={45} />)
  expect(screen.getByRole('status')).toHaveTextContent('Under a minute')
  rerender(<HoldCountdown seconds={0} />)
  expect(screen.getByRole('status')).toHaveTextContent('Time is up')
})
test('keyboard selection cannot activate held, booked or expired times', async () => {
  const user = userEvent.setup()
  let calls = 0
  const slot = { start: '2027-01-01T07:00:00Z', end: '2027-01-01T08:00:00Z', price_paise: 50000 }
  const props = { active: false, now: 0, zone: 'Asia/Kolkata', pick: () => calls++, offset: false }
  render(
    <>
      {(['HELD', 'BOOKED', 'FREE'] as const).map((status) => (
        <SlotButton key={status} {...props} slot={{ ...slot, status }} />
      ))}
      <SlotButton {...props} slot={{ ...slot, status: 'FREE' }} now={Date.parse(slot.start)} />
    </>,
  )
  for (const name of [/Held/, /Booked/, /Expired/])
    expect(screen.getByRole('button', { name })).toBeDisabled()
  await user.tab()
  expect(screen.getByRole('button', { name: /Available/ })).toHaveFocus()
  await user.keyboard('{Enter}')
  expect(calls).toBe(1)
})
test('pricing validates the original integer tokens before YAML converts them', () => {
  const source = (price: string) =>
    `pricing: {base_paise: ${price}}\ncancellation: {refund_tiers: [{hours_before: 0, refund_pct: 0}]}`
  for (const value of ['01000', '1e3', '1000.0', '0x20', '+5'])
    expect(() => readPolicy(source(value)), value).toThrow()
  for (const value of ['0', '1000'])
    expect(readPolicy(source(value)).pricing.base_paise).toBe(Number(value))
  expect(() => readPolicy(source('0').replace('refund_pct: 0', 'refund_pct: 10.0'))).toThrow()
})
test('published rules round-trip and invalid refund tiers are rejected', () => {
  expect(readPolicy(yamlFor(template, 3))).toEqual({ ...template, version: 3 })
  expect(() =>
    readPolicy(
      yamlFor(
        { ...template, cancellation: { refund_tiers: [{ hours_before: 1, refund_pct: 90 }] } },
        2,
      ),
    ),
  ).toThrow(/ending at zero/)
})
test('peak pricing enforces server precision and rounds a half paise up in demo mode', () => {
  const policy = structuredClone(template)
  policy.pricing.base_paise = 10250
  const peak = policy.pricing.peak!
  for (const multiplier of ['1.00001', '10000']) {
    peak.multiplier = multiplier
    expect(() => readPolicy(yamlFor(policy, 1))).toThrow(/multiplier/)
  }
  peak.multiplier = '1.15'
  const db = load()
  db.rules[0].body = policy
  const grid = times(db, db.venues[0], 1, '2027-01-01')!
  expect(grid.slots.find((s) => s.start === '2027-01-01T12:30:00.000Z')?.price_paise).toBe(11788)
  policy.pricing.base_paise = 2147483647
  expect(() => readPolicy(yamlFor(policy, 1))).toThrow(/Peak price/)
})
test('repeated times have distinct offsets on the venue clock-change day', () => {
  const zone = 'America/New_York'
  expect(changesOffset('2027-11-07', zone)).toBe(true)
  expect(local('2027-11-07T05:00:00Z', zone)).toBe('1:00 AM -04:00')
  expect(local('2027-11-07T01:00:00-05:00', zone)).toBe('1:00 AM -05:00')
  expect(local('2027-11-08T06:00:00Z', zone)).toBe('1:00 AM')
  expect(local('2027-11-07T05:00:00Z', 'Asia/Kolkata')).toBe('10:30 AM')
})

test('weekday prices and court windows use the same half-up rounding and reject overlaps', () => {
  const source = `pricing:
  base_paise: 50000
  weekday_paise: {fri: 60000}
  courts:
    - court_id: 1
      base_paise: 25000
      weekday_paise: {fri: 1501}
      windows:
        - {days: [fri], from: "18:00", to: "24:00", multiplier: 2.5}
cancellation:
  refund_tiers: [{hours_before: 0, refund_pct: 0}]`
  const db = load()
  db.rules[0].body = readPolicy(source)
  expect(times(db, db.venues[0], 1, '2027-01-01')!.slots[12].price_paise).toBe(3753)
  expect(times(db, db.venues[0], 2, '2027-01-01')!.slots[12].price_paise).toBe(60000)
  expect(() =>
    readPolicy(
      source.replace(
        'cancellation:',
        '        - {days: [fri], from: "19:00", to: "20:00", multiplier: 2}\ncancellation:',
      ),
    ),
  ).toThrow(/overlap/i)
})
