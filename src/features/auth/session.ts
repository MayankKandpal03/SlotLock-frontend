import { toast } from 'sonner'
import { useQuery } from '@tanstack/react-query'
import { api, refresh, sessionKey, Problem, type User } from '@/lib/api/client'
import { cache } from '@/lib/api/queries'
import { checkHistoryKey, clearAssistedReceipts } from '@/features/holds/receipt'
export function home(user?: User | null) {
  return user ? (user.role === 'user' ? '/venues' : '/' + user.role) : '/'
}
export function useSession() {
  return useQuery({
    queryKey: ['session'],
    initialData: () => (localStorage.getItem(sessionKey) ? undefined : null),
    queryFn: async ({ signal }) => {
      if (!localStorage.getItem(sessionKey)) return null
      try {
        if (!cache.getQueryData(['session'])) {
          await refresh()
          clearAssistedReceipts()
        }
        return await api.me(signal)
      } catch (e) {
        if (e instanceof Problem && e.status === 401) return null
        throw e
      }
    },
    staleTime: 60000,
    refetchOnWindowFocus: 'always',
  })
}
function changeSession(user: User | null) {
  // Keep the mounted observer connected, even if /auth/refresh just failed.
  cache.removeQueries({ predicate: (query) => query.queryKey[0] !== 'session' })
  if (!user || cache.getQueryData<User>(['session'])?.id !== user.id)
    cache.getMutationCache().clear()
  cache.setQueryData(['session'], user)
}
export function signedIn(user: User) {
  clearAssistedReceipts()
  changeSession(user)
  if (sessionStorage.getItem(checkHistoryKey(user.id))) {
    sessionStorage.removeItem(checkHistoryKey(user.id))
    toast.warning('Check booking history before repeating an unresolved assisted booking.')
  }
}
clearAssistedReceipts()
window.addEventListener('session-expired', () =>
  toast.error('Session expired. Sign in to continue.'),
)
window.addEventListener('session-ended', () => {
  clearAssistedReceipts()
  changeSession(null)
})
window.addEventListener('storage', (event) => {
  if (event.key === sessionKey && event.newValue !== event.oldValue) {
    clearAssistedReceipts()
    window.location.reload()
  }
})
