import { useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { cache } from '@/lib/api/queries'

export function Refresh({ label, queries }: { label: string; queries: string[] }) {
  const [pending, set] = useState(false)
  async function reload() {
    set(true)
    try {
      await cache.invalidateQueries({
        predicate: ({ queryKey }) => queries.includes(String(queryKey[0])),
      })
    } finally {
      set(false)
    }
  }
  return (
    <button
      type="button"
      title={'Refresh ' + label}
      aria-label={'Refresh ' + label}
      aria-busy={pending}
      disabled={pending}
      className="icon refresh"
      onClick={reload}
    >
      <RefreshCw />
    </button>
  )
}
