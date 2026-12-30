import { format, addDays, parseISO, startOfDay, endOfDay } from 'date-fns'
import { tz } from '@date-fns/tz'

let offset = 0
let lastSample = 0
export function syncClock(header: string | null, started: number) {
  const time = Date.parse(header ?? '')
  if (!Number.isFinite(time) || started < lastSample) return
  lastSample = performance.now()
  offset = time - Date.now()
}
export const serverNow = () => Date.now() + offset

export const money = (paise: number) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: paise % 100 ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(paise / 100)
export function changesOffset(iso: string, zone: string) {
  const date = parseISO(iso, { in: tz(zone) })
  return startOfDay(date).getTimezoneOffset() !== endOfDay(date).getTimezoneOffset()
}
export const local = (
  iso: string,
  zone: string,
  pattern = changesOffset(iso, zone) ? 'h:mm a xxx' : 'h:mm a',
) => format(new Date(iso), pattern, { in: tz(zone) })
export const day = (zone: string, iso = new Date(serverNow()).toISOString()) =>
  local(iso, zone, 'yyyy-MM-dd')
export const shift = (date: string, days: number) =>
  format(addDays(parseISO(date), days), 'yyyy-MM-dd')
export const remaining = (deadline: number, now = serverNow()) =>
  Math.max(0, Math.ceil((deadline - now) / 1000))
export const channels = {
  app: 'Online',
  walkin: 'Walk-in',
  whatsapp: 'WhatsApp',
  call: 'Call',
} as const
export const roles = { user: 'Customer', staff: 'Staff', owner: 'Owner' } as const
