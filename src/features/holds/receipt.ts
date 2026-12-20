import { base, type Court, type Schema, type Venue, type Slot } from '@/lib/api/client'
export type Receipt = Schema['HoldResponse'] & {
  venue: Venue
  court: Court
  slot: Slot
  date: string
  personal: boolean
  back: string
  key: string
  pending?: Schema['ConfirmRequest']
}
export const receiptKey = (id: number) => base + '.hold.' + id
export const receipt = (id: number): Receipt | null =>
  JSON.parse(sessionStorage.getItem(receiptKey(id)) || 'null')
export function storeReceipt(id: number, hold: Receipt | null) {
  if (hold) sessionStorage.setItem(receiptKey(id), JSON.stringify(hold))
  else sessionStorage.removeItem(receiptKey(id))
}
