import { setupVenue } from './setupVenue'
import { test, expect, type Page } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import schema from '../openapi.json' with { type: 'json' }
const api = process.env.RACE_API
test.skip(!api || !process.env.RACE_SOCKET, 'Only run via the disposable real-backend script')
function deferred() {
  let resolve!: () => void
  const promise = new Promise<void>((done) => {
    resolve = done
  })
  return { promise, resolve }
}
async function register(page: Page, name: string, owner = false) {
  const password = crypto.randomUUID()
  await page.goto(owner ? '/register?role=owner' : '/register')
  await page.getByLabel('Username').fill(name)
  await page.getByLabel('Phone').fill('9222222222')
  await page.getByLabel('Age').fill('25')
  await page.getByLabel('Email').fill(name + '@example.com')
  await page.getByLabel('Password', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Create account' }).click()
  await expect(page).toHaveURL(owner ? /owner$/ : /venues$/)
  return password
}

test('the checked-in contract matches the running API', async ({ request }) => {
  const response = await request.get(api + '/openapi.json')
  expect(response.status()).toBe(200)
  expect(await response.json()).toEqual(schema)
})

test('review and revoke other browser sessions without losing the current login', async ({
  page,
  request,
}) => {
  const password = await register(page, 'sessionplayer')
  const login = async () => {
    const response = await request.post(api + '/auth/login', {
      data: { email: 'sessionplayer@example.com', password },
    })
    expect(response.ok()).toBeTruthy()
    return { Authorization: 'Bearer ' + (await response.json()).access_token }
  }
  const first = await login()
  await page.goto('/profile')
  await expect(page.getByText('This browser')).toBeVisible()
  const remove = page.getByRole('button', { name: /Sign out session on/ })
  await remove.click()
  await page.keyboard.press('Escape')
  await expect(remove).toBeFocused()
  await remove.click()
  await page.getByRole('button', { name: 'Confirm sign out' }).click()
  await expect(remove).toHaveCount(0)
  expect((await request.get(api + '/me', { headers: first })).status()).toBe(401)
  const other = await login()
  await login()
  await page.getByRole('button', { name: 'Refresh sessions' }).click()
  await page.getByRole('button', { name: 'Sign out all other sessions' }).click()
  await page.getByRole('button', { name: 'Confirm sign out' }).click()
  await expect(remove).toHaveCount(0)
  expect((await request.get(api + '/me', { headers: other })).status()).toBe(401)
  await page.reload()
  await expect(page.getByText('This browser')).toBeVisible()
})

test('only one concurrent confirmation and one cancellation commit', async ({ page, request }) => {
  await register(page, 'raceowner', true)
  await setupVenue(page)
  await page.goto('/owner/quick?date=2035-01-02')
  await page.getByRole('button', { name: /6:00 AM Available/ }).click()
  const held = page.waitForResponse((r) => r.url() === api + '/holds' && r.status() === 201)
  await page.getByRole('button', { name: 'Hold Slot' }).click()
  const hold = await held
  const authorization = (await hold.request().allHeaders()).authorization
  async function race(path: string, success: number, data?: object) {
    const results = await Promise.all(
      Array.from({ length: 12 }, () =>
        request.post(api + path, {
          headers: { authorization, 'Idempotency-Key': crypto.randomUUID() },
          data,
        }),
      ),
    )
    expect(results.map((r) => r.status()).sort()).toEqual([success, ...Array(11).fill(409)])
    return results.find((r) => r.status() === success)!.json()
  }
  const booking = await race('/confirm', 201, {
    hold_id: (await hold.json()).hold_id,
    channel: 'walkin',
    customer_name: 'Test Visitor',
    customer_phone: '9000000000',
  })
  const cancelled = await race('/bookings/' + booking.id + '/cancel', 200)
  expect(cancelled.status).toBe('CANCELLED')
  const list = await request.get(api + '/bookings', { headers: { authorization } })
  expect((await list.json()).items).toEqual([cancelled])
})

test('logout clears an unresolved assisted confirmation in both tabs', async ({ page }) => {
  const password = await register(page, 'recoveryowner', true)
  await setupVenue(page)
  await page.goto('/owner/quick?date=2035-01-02')
  await page.getByRole('button', { name: /6:00 AM Available/ }).click()
  await page.getByRole('button', { name: 'Hold Slot' }).click()
  await page.getByLabel('Customer name').fill('Test Visitor')
  await page.getByLabel('Customer phone').fill('9876543210')
  await page.route(api + '/confirm', async (route) => {
    const response = await route.fetch()
    expect(response.status()).toBe(201)
    await route.abort()
  })
  await page.getByRole('button', { name: 'Confirm booking' }).click()
  await expect(page.getByText(/Confirmation is unresolved/)).toBeVisible()
  const popup = page.waitForEvent('popup')
  await page.evaluate(() => {
    window.open('/hold')
  })
  const sibling = await popup
  await expect(sibling.getByText(/Confirmation is unresolved/)).toBeVisible()
  // A tab away from the app misses the storage event, even for the same account.
  const away = page.waitForEvent('popup')
  await page.evaluate(() => {
    window.open('/mark.svg')
  })
  const parked = await away
  await parked.waitForLoadState()
  const stored = (tab: Page) => tab.evaluate(() => JSON.stringify(sessionStorage))
  for (const tab of [page, sibling, parked]) expect(await stored(tab)).toContain('9876543210')
  await sibling.getByRole('button', { name: 'Sign out' }).click()
  await expect(sibling).toHaveURL('/')
  await expect(page).toHaveURL(/\/login/)
  for (const tab of [page, sibling]) {
    await expect.poll(() => stored(tab)).not.toMatch(/Test Visitor|9876543210/)
  }
  await sibling.close()
  await page.goto('/login')
  await page.getByLabel('Email').fill('recoveryowner@example.com')
  await page.getByLabel('Password', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Sign In' }).click()
  await expect(page.getByText(/Check booking history/)).toBeVisible()
  await parked.goto('/owner')
  await expect(parked.getByRole('heading', { name: 'Dashboard' })).toBeVisible()
  expect(await stored(parked)).not.toMatch(/Test Visitor|9876543210/)
  await parked.close()
})

test('late invitation reads cannot undo withdrawal or follow a customer across accounts', async ({
  page,
  browser,
  request,
}) => {
  const owner = await browser.newPage({ baseURL: process.env.APP_URL })
  await register(owner, 'inviteowner', true)
  const created = owner.waitForResponse((r) => r.url() === api + '/venues' && r.status() === 201)
  await setupVenue(owner)
  const response = await created
  const headers = { Authorization: (await response.request().allHeaders()).authorization }
  const staff = api + '/venues/' + (await response.json()).id + '/staff'
  await owner.close()
  await register(page, 'invited')
  await page.goto('/profile')
  const user_id = Number((await page.getByText(/User ID #/).innerText()).split('#')[1])
  const invite = async () => {
    expect((await request.post(staff, { headers, data: { user_id } })).status()).toBe(201)
  }
  const withdraw = async () => {
    expect((await request.delete(staff + '/' + user_id, { headers })).status()).toBe(204)
  }
  const join = page.getByRole('button', { name: 'Accept Lakeside' })
  const empty = page.getByText('No pending invitations.')
  await invite()
  await join.click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await withdraw()
  await expect(empty).toBeVisible()
  await invite()
  await expect(join).toBeVisible()
  await expect(page.getByRole('dialog')).toBeHidden()
  for (const changeAccount of [false, true]) {
    const gate = deferred()
    const reading = deferred()
    await page.route(
      api + '/venues/staff/invitations',
      async (route) => {
        const response = await route.fetch()
        reading.resolve()
        await gate.promise
        await route.fulfill({ response })
      },
      { times: 1 },
    )
    await page.reload()
    try {
      await reading.promise
      if (changeAccount) {
        await page.getByRole('button', { name: 'Sign out' }).click()
        await expect(page).toHaveURL('/')
        await register(page, 'uninvited')
        await page.getByRole('link', { name: 'Profile' }).click()
      } else {
        await withdraw()
      }
      await expect(empty).toBeVisible()
    } finally {
      gate.resolve()
    }
    await expect(join).toBeHidden()
    if (!changeAccount) {
      await invite()
      await expect(join).toBeVisible()
    }
  }
})

test('an owner publishes rules and assigns a receptionist who books and cancels by phone', async ({
  page,
  browser,
  request,
}) => {
  test.setTimeout(75000)
  await register(page, 'manager', true)
  const created = page.waitForResponse(
    (r) => r.url() === api + '/venues' && r.request().method() === 'POST',
  )
  await setupVenue(page)
  const response = await created
  const headers = { Authorization: (await response.request().allHeaders()).authorization }
  const personal = await request.post(api + '/venues', {
    headers,
    data: { name: 'Other venue', address: 'Delhi' },
  })
  const path = '/venues/' + (await personal.json()).id
  const court = await request.post(api + path + '/courts', {
    headers,
    data: {
      name: 'Private court',
      sport: 'Tennis',
      opens_at: '06:00',
      closes_at: '08:00',
      slot_minutes: 60,
    },
  })
  expect(court.status()).toBe(201)
  const rules = await request.post(api + path + '/rules', {
    headers: { ...headers, 'Content-Type': 'application/yaml' },
    data: 'pricing: {base_paise: 10000}\ncancellation: {refund_tiers: [{hours_before: 0, refund_pct: 0}]}',
  })
  expect(rules.status()).toBe(201)
  await page.getByRole('button', { name: 'Publish new version' }).click()
  await page.getByRole('button', { name: 'Confirm publication' }).click()
  await expect(page.getByText('Active version 2')).toBeVisible()
  await page.getByLabel('Rule version').selectOption('1')
  await expect(page.getByRole('heading', { name: 'Version 1' })).toBeVisible()
  const desk = await browser.newPage({ baseURL: process.env.APP_URL })
  try {
    await register(desk, 'reception')
    await desk.goto(path)
    await desk.getByRole('button', { name: 'Next day' }).click()
    await expect(desk.getByRole('button', { name: 'Previous day' })).toBeEnabled()
    await desk.getByRole('button', { name: /6:00 AM Available/ }).click()
    await desk.getByRole('button', { name: 'Hold Slot' }).click()
    await expect(desk.getByRole('timer')).toBeVisible()
    await desk.getByRole('link', { name: 'Profile' }).click()
    const id = (await desk.getByText(/User ID #/).innerText()).split('#')[1]
    await page.getByRole('link', { name: 'Staff', exact: true }).click()
    await page.getByLabel('Existing user ID').fill(id)
    await page.getByRole('button', { name: 'Invite staff' }).click()
    await expect(page.getByText(/Invitation pending/)).toBeVisible()
    await desk.getByRole('button', { name: 'Reject Lakeside' }).click()
    await expect(desk.getByText('No pending invitations.')).toBeVisible()
    await expect(page.getByText('No staff or outstanding invitations.')).toBeVisible()
    await page.getByLabel('Existing user ID').fill(id)
    await page.getByRole('button', { name: 'Invite staff' }).click()
    await desk.getByRole('button', { name: 'Accept Lakeside' }).click()
    // The role change can arrive on the stream even if the write reply gets lost.
    await desk.route('**/staff/accept', async (route) => {
      const accepted = await route.fetch()
      expect(accepted.status()).toBe(200)
      await route.abort()
    })
    await desk.getByRole('button', { name: 'Accept invitation' }).click()
    await expect(desk.getByRole('heading', { name: 'Lakeside' })).toBeVisible()
    await desk.goto('/hold')
    await expect(desk.getByLabel('Customer phone')).toHaveCount(0)
    await desk.getByRole('button', { name: 'Confirm booking' }).click()
    await expect(desk.getByText('Booking confirmed')).toBeVisible()
    await expect(desk.getByText('Online', { exact: true })).toBeVisible()
    await desk.goto('/staff')
    await desk.getByRole('link', { name: 'Quick booking' }).first().click()
    await desk.getByRole('button', { name: 'Next day' }).click()
    await expect(desk.getByRole('button', { name: 'Previous day' })).toBeEnabled()
    await desk
      .getByRole('button', { name: /Available/ })
      .first()
      .click()
    await desk.getByRole('button', { name: 'Hold Slot' }).click()
    await desk.getByText('Call', { exact: true }).click()
    await desk.getByLabel('Customer name').fill('Ravi')
    await desk.getByLabel('Customer phone').fill('9000000000')
    await desk.getByRole('button', { name: 'Confirm booking' }).click()
    await expect(desk.getByText('Booking confirmed')).toBeVisible()
    await expect(desk.getByText('Call', { exact: true })).toBeVisible()
    await desk.getByRole('link', { name: 'View booking' }).click()
    await desk.getByRole('button', { name: 'Cancel booking' }).click()
    await desk.getByRole('button', { name: 'Yes, cancel' }).click()
    await expect(desk.getByText('Refund amount')).toBeVisible()
    await expect(desk.getByText('Cancelled', { exact: true })).toBeVisible()
    await desk.goto('/staff')
    await desk.getByRole('link', { name: 'My Bookings', exact: true }).click({ timeout: 4000 })
    await expect(desk.getByText('Other venue · Private court')).toBeVisible()
    await desk.getByText('Other venue · Private court').click()
    await expect(desk.getByRole('button', { name: 'Cancel booking' })).toBeEnabled()
    await desk.getByRole('link', { name: 'My Bookings' }).click()
    await desk.getByText('Cancelled', { exact: true }).click()
    await expect(desk.getByText('No bookings here')).toBeVisible()
  } finally {
    await desk.close()
  }
})

for (const live of [true, false]) {
  test(
    'a competing rules publication keeps the draft ' +
      (live ? 'with live updates' : 'after a server conflict'),
    async ({ page, request }) => {
      if (!live) await page.route(api + '/events', (route) => route.abort())
      await register(page, live ? 'publisher' : 'offlinepublisher', true)
      const initial = page.waitForRequest(
        (r) => r.url().endsWith('/rules') && r.method() === 'POST',
      )
      await setupVenue(page)
      const published = await initial
      const editor = page.getByLabel(/New version 2/)
      const source = await editor.inputValue()
      let draft = source.replace('80000', '97500')
      await editor.fill(draft)
      if (live) {
        await page.getByRole('button', { name: 'Edit prices' }).click()
        await expect(page.getByLabel('Base price (₹)')).toHaveValue('975')
      }
      const competing = await request.post(published.url(), {
        headers: {
          Authorization: (await published.allHeaders()).authorization,
          'Content-Type': 'application/yaml',
        },
        data: source.replace('80000', '65000'),
      })
      expect(competing.status()).toBe(201)
      let zero = false
      page.on('request', (r) => {
        if (r.url().includes('/rules?version=0')) zero = true
      })
      if (live) {
        await expect(page.getByText('Active version 2')).toBeVisible()
        await page.getByRole('button', { name: 'Apply to draft' }).click()
        draft = await page.getByLabel(/New version 3/).inputValue()
        expect(draft).toContain('version: 2')
        expect(draft).toContain('97500')
      }
      await page.getByRole('button', { name: 'Publish new version' }).click()
      if (!live) await page.getByRole('button', { name: 'Confirm publication' }).click()
      await expect(page.getByText(/Your draft is unchanged/)).toBeVisible()
      await expect(page.getByText('Active version 2')).toBeVisible()
      const retained = page.getByLabel(/New version 3/)
      await expect(retained).toHaveValue(draft)
      expect(zero).toBe(false)
      await page.getByLabel('Rule version').selectOption('1')
      await expect(page.getByRole('heading', { name: 'Version 1' })).toBeVisible()
      await expect(retained).toHaveValue(draft)
      await page.getByLabel('Rule version').selectOption('0')
      await retained.fill(draft.replace('version: 2', 'version: 3'))
      await page.getByRole('button', { name: 'Publish new version' }).click()
      await page.getByRole('button', { name: 'Confirm publication' }).click()
      await expect(page.getByText('Active version 3')).toBeVisible()
      await expect(page.getByText('₹975', { exact: true })).toBeVisible()
    },
  )
}

test('a slow hold stays unique across courts and discovery opens the remaining free court', async ({
  page,
  request,
}) => {
  const auth = page.waitForResponse((r) => r.url() === api + '/auth/login' && r.status() === 200)
  await register(page, 'discoveryowner', true)
  const headers = { Authorization: 'Bearer ' + (await (await auth).json()).access_token }
  const venue = await request.post(api + '/venues', {
    headers,
    data: { name: 'Two courts', address: 'Test court' },
  })
  expect(venue.status()).toBe(201)
  const path = '/venues/' + (await venue.json()).id
  for (const name of ['North', 'South']) {
    const court = await request.post(api + path + '/courts', {
      headers,
      data: { name, sport: 'Tennis', opens_at: '09:00', closes_at: '10:00', slot_minutes: 60 },
    })
    expect(court.status()).toBe(201)
  }
  const rules = await request.post(api + path + '/rules', {
    headers: { ...headers, 'Content-Type': 'application/yaml' },
    data: 'pricing: {base_paise: 10250}\ncancellation: {refund_tiers: [{hours_before: 0, refund_pct: 0}]}',
  })
  expect(rules.status()).toBe(201)
  await page.getByRole('button', { name: 'Sign out' }).click()
  await expect(page.getByRole('link', { name: 'Sign In' })).toBeVisible()
  await register(page, 'player')
  await page.goto(path)
  await page.getByRole('button', { name: 'Next day' }).click()
  await expect(page.getByRole('button', { name: 'Previous day' })).toBeEnabled()
  const date = await page.getByLabel('Choose date').inputValue()
  const gate = deferred()
  let attempts = 0
  await page.route(api + '/holds', async (route) => {
    if (route.request().method() !== 'POST') return route.continue()
    attempts++
    const response = await route.fetch()
    await gate.promise
    await route.fulfill({ response })
  })
  await page.getByRole('button', { name: /9:00 AM Available/ }).click()
  await page.getByRole('button', { name: 'Hold Slot' }).click()
  try {
    await expect.poll(() => attempts).toBe(1)
    await page.getByText('South', { exact: true }).click()
    await expect(page.getByRole('button', { name: /9:00 AM Available/ })).toBeVisible()
    await expect(page.getByRole('button', { name: /Reserving/ })).toBeDisabled()
    await page.getByRole('button', { name: 'Next day' }).click()
    await expect(page.getByRole('button', { name: /Reserving/ })).toBeDisabled()
  } finally {
    gate.resolve()
  }
  await page.getByRole('link', { name: 'Resume reservation' }).click()
  await expect(page.getByText('Two courts · North')).toBeVisible()
  await page.reload()
  await expect(page.getByText('Two courts · North')).toBeVisible()
  expect(attempts).toBe(1)
  await page.getByRole('button', { name: 'Confirm booking' }).click()
  await expect(page.getByText('Booking confirmed')).toBeVisible()
  await page.goto('/venues?q=Two+courts&sport=Tennis&date=' + date)
  const card = page.getByRole('article').filter({ hasText: 'Two courts' })
  await expect(card.getByText('Slots available')).toBeVisible()
  await card.getByRole('link', { name: 'View Slots' }).click()
  await expect(page.getByLabel('Choose date')).toHaveValue(date)
  await expect(page.getByText('South', { exact: true })).toHaveAttribute('data-state', 'on')
  await page.getByRole('button', { name: /9:00 AM Available/ }).click()
  await page.getByRole('button', { name: 'Hold Slot' }).click()
  await page.getByRole('button', { name: 'Confirm booking' }).click()
  await expect(page.getByText('Booking confirmed')).toBeVisible()
  await expect(page.getByText('South', { exact: true })).toBeVisible()
})

test('archiving a selected court never changes a closure to all courts', async ({ page }) => {
  await register(page, 'closureowner', true)
  await setupVenue(page)
  await page.goto('/owner')
  const target = page.getByLabel('Close bookings for')
  await target.selectOption({ label: 'Indoor 1' })
  await page.getByLabel('Close from').fill('2035-01-02T06:30')
  await page.getByLabel('Reopen at').fill('2035-01-02T07:00')
  const other = await page.context().newPage()
  await other.goto('/owner')
  await other.getByRole('button', { name: 'Delete court Indoor 1' }).click()
  await other.getByRole('button', { name: 'Delete court', exact: true }).click()
  await expect(target.locator('option', { hasText: 'Indoor 1' })).toHaveCount(0)
  await other.close()
  await expect(target).toHaveValue('')
  await expect(page.getByRole('button', { name: 'Schedule closure' })).toBeDisabled()
  await expect(page.getByLabel('Reopen at')).toHaveValue('2035-01-02T07:00')
  await target.selectOption({ label: 'All courts' })
  await page.getByRole('button', { name: 'Schedule closure' }).click()
  await expect(page.getByRole('button', { name: 'Remove closure' })).toBeVisible()
})

for (const reconnect of [false, true]) {
  const mode = reconnect ? 'reconnected' : 'live'
  test(`a cancellation replaces a delayed first booking read (${mode})`, async ({
    page,
    browser,
    request,
  }) => {
    const owner = await browser.newPage({ baseURL: process.env.APP_URL })
    await register(owner, 'lateowner' + mode, true)
    const created = owner.waitForResponse((r) => r.url() === api + '/venues' && r.status() === 201)
    await setupVenue(owner)
    const response = await created
    const headers = { Authorization: (await response.request().allHeaders()).authorization }
    const venue = (await response.json()).id
    await owner.close()
    await register(page, 'latereader' + mode)
    const stream = deferred()
    if (reconnect)
      await page.route(api + '/events', async (route) => {
        await stream.promise
        await route.continue()
      })
    await page.goto('/venues/' + venue + '?date=2035-01-02')
    await page.getByRole('button', { name: /6:00 AM Available/ }).click()
    await page.getByRole('button', { name: 'Hold Slot' }).click()
    const gate = deferred()
    let detail = ''
    await page.route(/\/bookings\/\d+$/, async (route) => {
      if (detail) return route.continue()
      const response = await route.fetch()
      detail = response.url()
      await gate.promise
      await route.fulfill({ response })
    })
    await page.getByRole('button', { name: 'Confirm booking' }).click()
    try {
      await expect.poll(() => detail).toMatch(/\/bookings\/\d+$/)
      const cancelled = await request.post(detail + '/cancel', {
        headers: { ...headers, 'Idempotency-Key': crypto.randomUUID() },
      })
      expect(cancelled.status()).toBe(200)
      stream.resolve()
      await expect(page.getByText('Cancelled', { exact: true })).toBeVisible({ timeout: 4000 })
    } finally {
      stream.resolve()
      gate.resolve()
    }
    await expect(page.getByText('Booking confirmed')).toHaveCount(0)
  })
}

test('holds, releases, confirmations and cancellations reach three other signed-in screens', async ({
  page,
  browser,
}) => {
  test.setTimeout(90000)
  await register(page, 'liveowner', true)
  const created = page.waitForResponse(
    (r) => r.url() === api + '/venues' && r.request().method() === 'POST',
  )
  await setupVenue(page)
  const venueId = (await (await created).json()).id
  const staff = await browser.newPage({ baseURL: process.env.APP_URL })
  const customerContext = await browser.newContext({
    baseURL: process.env.APP_URL,
    timezoneId: 'America/Los_Angeles',
  })
  const customer = await customerContext.newPage()
  await customer.addInitScript(() => {
    const now = Date.now
    Date.now = () => now() + 360000
  })
  const other = await browser.newPage({ baseURL: process.env.APP_URL })
  try {
    await register(staff, 'livestaff')
    await staff.goto('/profile')
    const staffId = (await staff.getByText(/User ID #/).innerText()).split('#')[1]
    await page.goto('/owner/staff')
    await page.getByLabel('Existing user ID').fill(staffId)
    await page.getByRole('button', { name: 'Invite staff' }).click()
    await expect(page.getByText(/Invitation pending/).first()).toBeVisible()
    await staff.getByRole('button', { name: 'Accept Lakeside' }).click()
    await staff.getByRole('button', { name: 'Accept invitation' }).click()
    await expect(staff.getByRole('heading', { name: 'Lakeside' })).toBeVisible()
    await register(customer, 'livecustomer')
    await register(other, 'othercustomer')
    const date = '2035-01-02'
    for (const [view, role] of [
      [page, 'owner'],
      [staff, 'staff'],
    ] as const) {
      await view.goto('/' + role + '/calendar')
      await view.getByLabel('Schedule date').fill(date)
      await expect(view.locator('.blocktime').first()).toHaveAttribute('data-state', 'Available')
    }
    for (const view of [other, customer]) {
      await view.goto('/venues/' + venueId + '?date=' + date)
      await expect(view.getByRole('button', { name: /6:00 AM Available/ })).toBeEnabled()
    }
    const check = async (state: string) => {
      await Promise.all(
        [page, staff, other].map((view) =>
          expect(view.locator(view === other ? '.slot' : '.blocktime').first()).toHaveAttribute(
            'data-state',
            state,
            { timeout: 4000 },
          ),
        ),
      )
    }
    let unrelated = 0
    other.on('request', (r) => {
      if (r.url() === api + '/holds' || r.url().startsWith(api + '/bookings?')) unrelated++
    })
    for (const action of ['Release slot', 'Confirm booking']) {
      await customer.getByRole('button', { name: /6:00 AM Available/ }).click()
      await customer.getByRole('button', { name: 'Hold Slot' }).click()
      await expect(customer.getByRole('timer')).toBeVisible()
      await expect(customer.getByRole('timer')).toHaveText(/^(05:0[01]|04:[0-5]\d)$/)
      await check('Held')
      if (action === 'Release slot') {
        const sibling = await customerContext.newPage()
        try {
          await sibling.addInitScript(() => {
            const now = Date.now
            Date.now = () => now() - 360000
          })
          await sibling.goto('/venues')
          await sibling.getByRole('link', { name: /Resume reservation/ }).click()
          await expect(sibling.getByRole('timer')).toHaveText(/^(05:0[01]|04:[0-5]\d)$/)
          await sibling.getByRole('button', { name: action }).click()
          await check('Available')
          await expect(customer.getByText('Check booking status')).toBeVisible({ timeout: 4000 })
          await customer.getByRole('link', { name: 'Back to slots' }).click()
        } finally {
          await sibling.close()
        }
      } else {
        await customer.getByRole('button', { name: action }).click()
        await check('Booked')
      }
    }
    expect(unrelated).toBe(0)
    await expect(customer.getByText(/2 Jan 2035/)).toBeVisible()
    await customer.getByRole('link', { name: 'View booking' }).click()
    await customer.getByRole('button', { name: 'Cancel booking' }).click()
    await customer.getByRole('button', { name: 'Yes, cancel' }).click()
    await check('Available')
    await page.goto('/owner')
    // Hold back the first response for a fresh date until a newer change has committed.
    await other.evaluate(() => {
      const fetch = window.fetch
      let delayed = false
      window.fetch = async (url, options) => {
        const response = await fetch(url, options)
        if (!delayed && String(url).includes('/availability?date=2035-01-03')) {
          delayed = true
          document.body.dataset.grid = 'delayed'
          await new Promise<void>((resolve) =>
            window.addEventListener('release-grid', () => resolve(), { once: true }),
          )
        }
        return response
      }
    })
    await other.getByRole('button', { name: 'Next day' }).click()
    await expect(other.locator('body')).toHaveAttribute('data-grid', 'delayed')
    await page.getByRole('button', { name: 'Pause bookings for Indoor 1' }).click()
    await expect(staff.locator('.blocktime').first()).toHaveAttribute('data-state', 'Closed', {
      timeout: 4000,
    })
    await other.evaluate(() => window.dispatchEvent(new Event('release-grid')))
    await expect(other.locator('.slot').first()).toHaveAttribute('data-state', 'Closed', {
      timeout: 4000,
    })
    await page.getByRole('button', { name: 'Delete venue Lakeside' }).click()
    await page.getByRole('button', { name: 'Delete venue', exact: true }).click()
    await expect(page.getByText('Create your first venue')).toBeVisible()
    await expect(staff).toHaveURL(/venues$/)
    await page.getByRole('link', { name: 'Bookings', exact: true }).click()
    await expect(page.getByLabel('Current venue')).toHaveValue('0')
    await expect(page.locator('.bookingrow')).toContainText('Lakeside · Indoor 1')
    await expect(page.locator('.bookingrow')).toContainText('Cancelled')
  } finally {
    await Promise.all([customerContext.close(), other.close(), staff.close()])
  }
})

// Keep the outage last. Authentication requires Redis.
test('two independent customers compete for a real court with and without Redis', async ({
  browser,
  request,
}) => {
  test.setTimeout(90000)
  const password = crypto.randomUUID()
  const names = ['operator', 'first', 'second']
  for (const name of names) {
    const result = await request.post(api + '/auth/register', {
      data: {
        email: name + '@example.com',
        password,
        username: name,
        age: 21,
        contact: '9000000000',
        role: name === 'operator' ? 'owner' : 'user',
      },
    })
    expect(result.status()).toBe(201)
  }
  const auth = await request.post(api + '/auth/login', {
    data: { email: 'operator@example.com', password },
  })
  const headers = { Authorization: 'Bearer ' + (await auth.json()).access_token }
  const result = await request.post(api + '/venues', {
    headers,
    data: { name: 'Race court', address: 'Test venue' },
  })
  expect(result.status()).toBe(201)
  const venuePath = '/venues/' + (await result.json()).id
  const path = api + venuePath
  expect(
    (
      await request.post(path + '/courts', {
        headers,
        data: {
          name: 'Court 1',
          sport: 'Tennis',
          opens_at: '06:00',
          closes_at: '23:00',
          slot_minutes: 60,
        },
      })
    ).status(),
  ).toBe(201)
  expect(
    (
      await request.post(path + '/rules', {
        headers: { ...headers, 'Content-Type': 'application/yaml' },
        data: 'pricing: {base_paise: 80000}\ncancellation: {refund_tiers: [{hours_before: 0, refund_pct: 0}]}',
      })
    ).status(),
  ).toBe(201)
  const pages = await Promise.all(
    names.slice(1).map(async (name) => {
      const page = await browser.newPage({ baseURL: process.env.APP_URL })
      await page.goto(venuePath)
      await page.getByLabel('Email').fill(name + '@example.com')
      await page.getByLabel('Password', { exact: true }).fill(password)
      await page.getByRole('button', { name: 'Sign In' }).click()
      await page.getByRole('button', { name: 'Next day' }).click()
      await expect(page.getByRole('button', { name: 'Previous day' })).toBeEnabled()
      await expect(page.getByRole('button', { name: /6:00 AM Available/ })).toBeVisible()
      await page.reload()
      await expect(page.getByRole('button', { name: /6:00 AM Available/ })).toBeVisible()
      return page
    }),
  )
  try {
    for (const degraded of [false, true]) {
      if (degraded)
        execFileSync('redis-cli', ['-s', process.env.RACE_SOCKET!, 'shutdown', 'nosave'], {
          timeout: 5000,
        })
      const target = degraded ? /7:00 AM Available/ : /6:00 AM Available/
      await Promise.all(pages.map((p) => p.getByRole('button', { name: target }).click()))
      const holdStatus = await Promise.all(
        pages.map(async (p) => {
          const response = p.waitForResponse(
            (r) => r.url() === api + '/holds' && r.request().method() === 'POST',
          )
          await p.getByRole('button', { name: 'Hold Slot' }).click()
          return (await response).status()
        }),
      )
      expect(holdStatus.slice().sort()).toEqual([201, 409])
      const results = await Promise.all(
        pages.map(async (p, i) => {
          if (holdStatus[i] !== 201) return 409
          const response = p.waitForResponse(
            (r) => r.url() === api + '/confirm' && r.request().method() === 'POST',
          )
          await p.getByRole('button', { name: 'Confirm booking' }).click()
          return (await response).status()
        }),
      )
      expect(results.slice().sort()).toEqual([201, 409])
      const winner = pages[results.indexOf(201)],
        loser = pages[results.indexOf(409)]
      await expect(winner.getByText('Booking confirmed')).toBeVisible()
      await expect(loser.getByText(/next available times/)).toBeVisible()
      const list = await request.get(api + '/bookings', { headers })
      expect((await list.json()).items).toHaveLength(degraded ? 2 : 1)
      if (!degraded) {
        await winner.getByRole('link', { name: 'Explore Venues' }).click()
        await winner
          .getByRole('article')
          .filter({ hasText: 'Race court' })
          .getByRole('link', { name: 'View Slots' })
          .click()
        await winner.getByRole('button', { name: 'Next day' }).click()
        await expect(winner.getByRole('button', { name: 'Previous day' })).toBeEnabled()
      }
    }
  } finally {
    await Promise.all(pages.map((p) => p.close()))
  }
})
