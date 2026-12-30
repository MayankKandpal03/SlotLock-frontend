import { base, sessionFor, type Court, type Schema, type Venue, type Slot } from '@/lib/api/client'
export type Receipt = Schema['HoldResponse'] & {
  venue: Venue
  court: Court
  slot: Slot
  date: string
  personal: boolean
  back: string
  key: string
  session?: string
  pending?: Schema['ConfirmRequest']
}
const prefix = base + '.hold.'
const receiptKey = (id: number) => prefix + id
export const checkHistoryKey = (id: number) => base + '.check-bookings.' + id
export const receipt = (id: number): Receipt | null =>
  JSON.parse(sessionStorage.getItem(receiptKey(id)) || 'null')
export function storeReceipt(id: number, hold: Receipt | null) {
  if (!hold) return sessionStorage.removeItem(receiptKey(id))
  const session = sessionFor(id)
  if (!session || (hold.session && hold.session !== session)) return
  const assisted = hold.pending && hold.pending.channel !== 'app'
  sessionStorage.setItem(
    receiptKey(id),
    JSON.stringify({ ...hold, session: assisted ? session : undefined }),
  )
}

export function clearAssistedReceipts() {
  for (const key of Object.keys(sessionStorage)) {
    if (!key.startsWith(prefix)) continue
    const id = Number(key.slice(prefix.length))
    const saved = receipt(id)
    if (saved?.pending && saved.pending.channel !== 'app' && saved.session !== sessionFor(id)) {
      sessionStorage.removeItem(key)
      sessionStorage.setItem(checkHistoryKey(id), '1')
    }
  }
}
