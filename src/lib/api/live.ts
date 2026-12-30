import { useEffect } from 'react'
import type { Query } from '@tanstack/react-query'
import { api, mock } from './client'
import { cache } from './queries'

function invalidate(venue: number, court: number, event?: string) {
  const personal = !event || event.startsWith('my-')
  const hold = event?.endsWith('hold')
  const matches = ({ queryKey: [key, id, scope], state }: Query) => {
    if (key === 'holds') return personal
    if (key === 'availability') return !court || id === court
    if (hold) return false
    if (key === 'bookings') {
      const filter = id as { venue_id?: number; mine?: boolean }
      if (filter.mine) return personal
      return !venue || !filter.venue_id || filter.venue_id === venue
    }
    if (key === 'booking')
      return !court || !state.data || (state.data as { court_id: number }).court_id === court
    if (court) return false
    if (key === 'invitations') return true
    if (key === 'venue' && scope === 'history') return !venue || id === venue
    if (key === 'venue' || key === 'staff' || key === 'closures' || key === 'rules')
      return !venue || id === venue
    return key === 'venues' || key === 'access' || (key === 'session' && !!venue)
  }
  // Invalidation alone reuses in-flight first reads, which can predate this commit.
  void cache.cancelQueries({
    fetchStatus: 'fetching',
    predicate: (q) => q.state.data === undefined && matches(q),
  })
  void cache.invalidateQueries({ predicate: matches })
}

// A streaming fetch uses the same bearer token and refresh path as other reads.
export function useLiveUpdates(userId?: number) {
  useEffect(() => {
    if (!userId || mock) return
    const controller = new AbortController()
    let retry: number | undefined
    let delay = 500
    async function connect() {
      try {
        const response = await api.events(controller.signal)
        if (!response.body || !response.headers.get('content-type')?.includes('text/event-stream'))
          throw new Error('Live updates unavailable')
        const reader = response.body.pipeThrough(new TextDecoderStream()).getReader()
        let pending = ''
        try {
          while (!controller.signal.aborted) {
            const { done, value } = await reader.read()
            if (done) break
            delay = 500
            const messages = (pending + value).split('\n\n')
            pending = messages.pop()!
            for (const message of new Set(messages)) {
              const match = /^(?:event: ((?:my-)?(?:hold|booking))\n)?data: (\d+),(\d+)$/.exec(
                message,
              )
              if (match && !controller.signal.aborted)
                invalidate(Number(match[2]), Number(match[3]), match[1])
            }
          }
        } finally {
          reader.releaseLock()
        }
      } catch (error) {
        if (controller.signal.aborted) return
        console.warn(
          'Live availability interrupted. Polling until reconnected.',
          error instanceof Error ? error.name : 'Network error',
        )
        delay = Math.min(delay * 2, 15000)
      }
      if (!controller.signal.aborted) retry = window.setTimeout(connect, delay)
    }
    void connect()
    return () => {
      controller.abort()
      clearTimeout(retry)
    }
  }, [userId])
}
