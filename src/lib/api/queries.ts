import { QueryClient, useQuery, useInfiniteQuery } from '@tanstack/react-query'
import { api, type Schema, type Filters } from './client'
import { serverNow } from '@/lib/utils/time'
export const cache = new QueryClient({
  defaultOptions: { queries: { retry: false, staleTime: 30000 }, mutations: { retry: false } },
})
export function useVenues(limit = 6, mine = false) {
  return useInfiniteQuery({
    queryKey: ['venues', limit, mine],
    queryFn: ({ pageParam, signal }) => api.venues(pageParam, signal, limit, mine),
    initialPageParam: null as string | null,
    getNextPageParam: (p) => p.next_cursor,
  })
}
export const detail = (id: number, history = false) => ({
  queryKey: history ? ['venue', id, 'history'] : ['venue', id],
  queryFn: ({ signal }: { signal: AbortSignal }) => api.venue(id, signal, history),
  enabled: id > 0,
})
export function useVenue(id: number, history = false) {
  return useQuery(detail(id, history))
}
export const grid = (id: number, date: string) => ({
  queryKey: ['availability', id, date],
  queryFn: ({ signal }: { signal: AbortSignal }) => api.grid(id, date, signal),
  enabled: id > 0 && !!date,
  staleTime: 5000,
  refetchInterval: ({ state }: { state: { data: Schema['Availability'] | undefined } }) => {
    let delay = 15000
    for (const slot of state.data?.slots ?? []) {
      if (slot.held_until) delay = Math.min(delay, Date.parse(slot.held_until) - serverNow() + 100)
    }
    return Math.max(1000, delay)
  },
})
export function useInvitations(userId?: number) {
  return useQuery({
    queryKey: ['invitations', userId],
    enabled: !!userId,
    queryFn: ({ signal }) => api.invitations(signal),
    staleTime: 0,
  })
}
export function useActiveHolds(userId: number) {
  return useQuery({
    queryKey: ['holds', userId],
    queryFn: ({ signal }) => api.holds(signal),
    refetchInterval: 15000,
    staleTime: 0,
  })
}
export function useBookings(filters: Filters) {
  return useInfiniteQuery({
    queryKey: ['bookings', filters],
    queryFn: ({ pageParam, signal }) => api.bookings({ ...filters, cursor: pageParam }, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (p) => p.next_cursor,
    staleTime: 0,
    refetchInterval: 30000,
  })
}
export function changed() {
  void cache.invalidateQueries({
    predicate: ({ queryKey: [key, , scope] }) => key === 'venue' && scope === 'history',
  })
  for (const key of ['availability', 'bookings', 'booking', 'holds'])
    void cache.invalidateQueries({ queryKey: [key] })
}
