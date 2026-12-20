import { setupVenue } from './setupVenue'
import { test, expect, type Page } from '@playwright/test'
import { execFileSync } from 'node:child_process'
const api = process.env.RACE_API
test.skip(!api || !process.env.RACE_SOCKET, 'Only run via the disposable real-backend script')
async function register(page: Page, name: string, owner = false) {
  await page.goto(owner ? '/register?role=owner' : '/register')
  await page.getByLabel('Username').fill(name)
  await page.getByLabel('Phone').fill('9222222222')
  await page.getByLabel('Age').fill('25')
  await page.getByLabel('Email').fill(name + '@example.com')
  await page.getByLabel('Password', { exact: true }).fill(crypto.randomUUID())
  await page.getByRole('button', { name: 'Create account' }).click()
  await expect(page).toHaveURL(owner ? /owner$/ : /venues$/)
}

test('an owner publishes rules and assigns a receptionist who books and cancels by phone', async ({
  page,
  browser,
}) => {
  test.setTimeout(75000)
  await register(page, 'manager', true)
  const created = page.waitForResponse(
    (r) => r.url() === api + '/venues' && r.request().method() === 'POST',
  )
  await setupVenue(page)
  const venueId = (await (await created).json()).id
  await page.getByRole('button', { name: 'Publish new version' }).click()
  await page.getByRole('button', { name: 'Confirm publication' }).click()
  await expect(page.getByText('Active version 2')).toBeVisible()
  await page.getByLabel('Rule version').selectOption('1')
  await expect(page.getByRole('heading', { name: 'Version 1' })).toBeVisible()
  const desk = await browser.newPage({ baseURL: process.env.APP_URL })
  try {
    await register(desk, 'reception')
    await desk.goto('/venues/' + venueId)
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
    await desk.getByLabel('Venue ID').fill(String(venueId))
    await desk.getByRole('button', { name: 'Review venue' }).click()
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
  } finally {
    await desk.close()
  }
})

test('a competing rules publication keeps the draft and never requests version zero', async ({
  page,
  request,
}) => {
  await register(page, 'publisher', true)
  const initial = page.waitForRequest((r) => r.url().endsWith('/rules') && r.method() === 'POST')
  await setupVenue(page)
  const published = await initial
  const editor = page.getByLabel(/New version 2/)
  const source = await editor.inputValue()
  const draft = source.replace('80000', '97500')
  await editor.fill(draft)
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
  await page.getByRole('button', { name: 'Publish new version' }).click()
  await page.getByRole('button', { name: 'Confirm publication' }).click()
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
})

test('a slow hold stays unique across courts and discovery opens the remaining free court', async ({
  page,
  request,
}) => {
  const auth = page.waitForResponse((r) => r.url() === api + '/auth/login' && r.status() === 200)
  await register(page, 'discoveryowner', true)
  const headers = { Authorization: 'Bearer ' + (await (await auth).json()).access_token }
  const venue = await request.post(api + '/venues', {
    headers,
    data: { name: 'Two courts', address: 'Test court', timezone: 'Asia/Kolkata' },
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
  let release!: () => void
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  let attempts = 0
  await page.route(api + '/holds', async (route) => {
    attempts++
    const response = await route.fetch()
    await gate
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
    release()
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
  await expect(page.getByRole('button', { name: /9:00 AM Available/ })).toBeVisible()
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
    data: { name: 'Race court', timezone: 'Asia/Kolkata', address: 'Test venue' },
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
      expect(holdStatus.slice().sort()).toEqual(degraded ? [201, 201] : [201, 409])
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
