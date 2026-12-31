import { useRef, useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { Monitor, Smartphone } from 'lucide-react'
import { toast } from 'sonner'
import { api, mock, type Schema } from '@/lib/api/client'
import { Button } from '@/components/ui/button'
import { ErrorState, Loading, Sheet } from '@/components/shared/Feedback'

type Session = Schema['RefreshSessionResponse']
const dateTime = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short' })

function device(session: Session) {
  const agent = session.user_agent || ''
  const mobile = /mobile|android|iphone|ipad/i.test(agent)
  const platform = /iPhone|iPad|Android|Windows|Macintosh|Linux/.exec(agent)?.[0]
  const browser = /Edg\//.test(agent) ? 'Edge' : /Firefox|Chrome|Safari/.exec(agent)?.[0]
  return { mobile, label: [browser, platform].filter(Boolean).join(' · ') || 'Other browser' }
}

export function Sessions({ userId }: { userId: number }) {
  const [target, select] = useState<Session | 'others'>()
  const heading = useRef<HTMLHeadingElement>(null)
  const list = useQuery({
    queryKey: ['sessions', userId],
    queryFn: ({ signal }) => api.sessions(signal),
    staleTime: 0,
  })
  const remove = useMutation({
    mutationFn: (item: Session | 'others') =>
      item === 'others' ? api.logoutOthers() : api.revokeSession(item.id),
    onSuccess: () =>
      toast.success('Signed out of ' + (target === 'others' ? 'other sessions' : 'session')),
    onSettled: async () => {
      select(undefined)
      await list.refetch()
      heading.current?.focus()
    },
  })
  const others = list.data?.filter((s) => !s.current) ?? []
  return (
    <section className="panel stack">
      <div className="row spread">
        <h2 ref={heading} tabIndex={-1}>
          Active sessions
        </h2>
        <Button variant="outline" onClick={() => list.refetch()} disabled={list.isFetching}>
          Refresh sessions
        </Button>
      </div>
      <ErrorState error={list.error} retry={() => list.refetch()} />
      <ErrorState error={remove.error} />
      {list.isPending && <Loading />}
      {list.isSuccess && !list.data.length && <p role="status">No active sessions found.</p>}
      <ul className="session-list">
        {list.data?.map((session) => {
          const { mobile, label } = device(session)
          const Icon = mobile ? Smartphone : Monitor
          const used = session.last_used_at || session.created_at
          return (
            <li key={session.id} className="row">
              <Icon aria-hidden="true" />
              <div>
                <strong>{session.current ? 'This browser' : label}</strong>
                <p className="muted">
                  {mock ? (
                    'Demo session'
                  ) : (
                    <>
                      {session.last_used_at ? 'Last used' : 'Started'}{' '}
                      <time dateTime={used}>{dateTime.format(new Date(used))}</time>
                    </>
                  )}
                </p>
              </div>
              {!session.current && (
                <Button
                  variant="outline"
                  disabled={remove.isPending}
                  onClick={() => select(session)}
                  aria-label={
                    'Sign out session on ' + label + ', ' + dateTime.format(new Date(used))
                  }
                >
                  Sign out session
                </Button>
              )}
            </li>
          )
        })}
      </ul>
      {others.length > 1 && (
        <Button variant="outline" disabled={remove.isPending} onClick={() => select('others')}>
          Sign out all other sessions
        </Button>
      )}
      {target && (
        <Sheet
          title={target === 'others' ? 'Sign out all other sessions?' : 'Sign out this session?'}
          description="This browser will stay signed in. Other tabs in this browser share your current session."
          close={() => {
            if (!remove.isPending) select(undefined)
          }}
        >
          {target !== 'others' && (
            <strong>
              {device(target).label} · {dateTime.format(new Date(target.created_at))}
            </strong>
          )}
          <Button
            variant="destructive"
            disabled={remove.isPending}
            onClick={() => remove.mutate(target)}
          >
            Confirm sign out
          </Button>
          <Button variant="outline" disabled={remove.isPending} onClick={() => select(undefined)}>
            Keep signed in
          </Button>
        </Sheet>
      )}
    </section>
  )
}
