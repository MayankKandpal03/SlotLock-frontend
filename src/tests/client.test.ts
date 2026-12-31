import { test, expect, vi, afterEach } from 'vitest'
import { api, Problem } from '@/lib/api/client'
import { day, money, remaining } from '@/lib/utils/time'
afterEach(() => vi.unstubAllGlobals())
test.each([
  ['real', 'true', '/auth/sessions', '/api/me'],
  ['real', 'false', '/api/auth/sessions', '/api/me'],
  ['mock', 'true', '/mock-api/auth/sessions', '/mock-api/me'],
])('routes %s requests with same-origin auth set to %s', async (mode, sameOrigin, sessions, me) => {
  vi.resetModules()
  vi.stubEnv('VITE_API_MODE', mode)
  vi.stubEnv('VITE_API_URL', '/api')
  vi.stubEnv('VITE_SAME_ORIGIN_AUTH', sameOrigin)
  try {
    const { api: client } = await import('@/lib/api/client')
    const paths: string[] = []
    vi.stubGlobal('fetch', async (url: string) => {
      paths.push(url)
      return Response.json({})
    })
    await client.sessions(new AbortController().signal)
    await client.me()
    expect(paths).toEqual([sessions, me])
  } finally {
    vi.unstubAllEnvs()
    vi.resetModules()
  }
})
test('paise and venue day do not depend on device settings', () => {
  expect(money(102550)).toBe('₹1,025.50')
  expect(day('Asia/Kolkata', '2027-01-01T21:30:00Z')).toBe('2027-01-02')
})
test('deadline is absolute and clamps at zero', () => {
  expect(remaining(5000, 3900)).toBe(2)
  expect(remaining(5000, 7000)).toBe(0)
})
test.each([-6, 6])('server deadlines ignore a clock skew of %i minutes', async (minutes) => {
  const fixed = Date.parse('2030-01-02T18:29:00Z')
  const clock = vi.spyOn(Date, 'now').mockReturnValue(fixed + minutes * 60000)
  try {
    vi.stubGlobal('fetch', async () =>
      Response.json({ id: 1 }, { headers: { Date: new Date(fixed).toUTCString() } }),
    )
    await api.me()
    expect(remaining(fixed + 300000)).toBe(300)
    expect(day('Asia/Kolkata')).toBe('2030-01-02')
  } finally {
    clock.mockRestore()
  }
})
test('one rotation covers simultaneous 401s', async () => {
  let count = 0
  const user = { id: 1, role: 'user' }
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, opts: RequestInit) => {
      if (url.endsWith('/auth/refresh')) {
        count++
        return Response.json({ access_token: 'rotated', user })
      }
      if (new Headers(opts.headers).has('Authorization')) return Response.json(user)
      return Response.json({ detail: 'Unauthorized' }, { status: 401 })
    }),
  )
  const users = await Promise.all([api.me(), api.me()])
  expect(users).toEqual([user, user])
  expect(count).toBe(1)
})
test('separates in-flight and slot conflicts', () => {
  expect(new Problem(409, 'Request with this key is in progress').taken).toBe(false)
  expect(new Problem(409, 'Slot is already booked').taken).toBe(true)
})
test('a late 401 cannot replay a write as the next account', async () => {
  let calls = 0
  let respond!: (res: Response) => void
  const late = new Promise<Response>((resolve) => {
    respond = resolve
  })
  vi.stubGlobal('fetch', async (url: string) => {
    if (url.endsWith('/auth/logout')) return new Response(null, { status: 204 })
    if (url.endsWith('/auth/login')) return Response.json({ access_token: 'next', user: { id: 2 } })
    calls++
    return late
  })
  const old = api.cancel(1, 'retry')
  await api.logout()
  await api.login({ email: 'b@example.org', password: 'placeholder' })
  respond(Response.json({ detail: 'Expired' }, { status: 401 }))
  await expect(old).rejects.toThrow()
  expect(calls).toBe(1)
})
