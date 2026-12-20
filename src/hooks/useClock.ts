import { useState, useEffect } from 'react'
import { Problem } from '@/lib/api/client'
import { remaining } from '@/lib/utils/time'
export function useClock(interval = 1000) {
  const [now, set] = useState(Date.now)
  useEffect(() => {
    const tick = () => set(Date.now())
    const timer = window.setInterval(tick, interval)
    window.addEventListener('focus', tick)
    document.addEventListener('visibilitychange', tick)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', tick)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [interval])
  return now
}
export function useWait(error: Error | null) {
  const until = error instanceof Problem ? error.until : 0
  const now = useClock(until ? 1000 : 60000)
  return remaining(until, now)
}
