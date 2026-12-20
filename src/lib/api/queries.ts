import { QueryClient, useQuery, useInfiniteQuery } from '@tanstack/react-query'
import { api, type Filters } from './client'
export const cache = new QueryClient({
  defaultOptions: { queries: { retry: false, staleTime: 30000 }, mutations: { retry: false } },
})
export function useVenues(limit = 6) {
  return useInfiniteQuery({
    queryKey: ['venues', limit],
    queryFn: ({ pageParam, signal }) => api.venues(pageParam, signal, limit),
    initialPageParam: null as string | null,
    getNextPageParam: (p) => p.next_cursor,
  })
}
export const detail = (id: number) => ({
  queryKey: ['venue', id],
  queryFn: ({ signal }: { signal: AbortSignal }) => api.venue(id, signal),
  enabled: id > 0,
})
export function useVenue(id: number) {
  return useQuery(detail(id))
}
export const grid = (id: number, date: string) => ({
  queryKey: ['availability', id, date],
  queryFn: ({ signal }: { signal: AbortSignal }) => api.grid(id, date, signal),
  enabled: id > 0 && !!date,
  staleTime: 5000,
  refetchInterval: 15000,
})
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
  for (const key of ['availability', 'bookings', 'booking'])
    void cache.invalidateQueries({ queryKey: [key] })
}
