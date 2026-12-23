import { setupVenue } from './setupVenue'
import { test, expect, type Page } from '@playwright/test'
async function login(page: Page, role = 'Customer') {
  await page.getByRole('button', { name: role, exact: true }).click()
  await page.getByRole('button', { name: 'Sign In', exact: true }).click()
}
test('search survives authentication and sign out', async ({ page }) => {
  await page.goto('/')
  await page.getByPlaceholder('Enter city or area').fill('Whitefield')
  await page.getByRole('button', { name: 'Search' }).click()
  await login(page)
  await expect(page.getByRole('article')).toHaveCount(1)
  await expect(page.getByText('The Turf Club')).toBeVisible()
  await page.getByRole('button', { name: 'Sign out' }).click()
  await expect(page.getByRole('link', { name: 'Sign In' })).toBeVisible()
})
async function pick(page: Page) {
  await page.goto('/venues/1')
  await login(page)
  await page.getByRole('button', { name: 'Next day' }).click()
  await expect(page.getByRole('button', { name: 'Previous day' })).toBeEnabled()
  const slot = page.getByRole('button', { name: /Available/ }).first()
  await slot.press('Enter')
  await expect(page.getByRole('button', { name: /Selected/, pressed: true })).toBeVisible()
  await page.getByRole('button', { name: 'Hold Slot' }).click()
  await expect(page.getByRole('timer')).toBeVisible()
}
test('keyboard hold survives reload, confirm once, cancel with refund', async ({ page }) => {
  await pick(page)
  await page.reload()
  await expect(page.getByRole('timer')).toBeVisible()
  let submits = 0
  page.on('request', (r) => {
    if (r.url().endsWith('/confirm')) submits++
  })
  await page.getByRole('button', { name: 'Confirm booking' }).dblclick()
  await page.getByRole('link', { name: 'View booking' }).click()
  expect(submits).toBe(1)
  await page.getByRole('button', { name: 'Cancel booking' }).click()
  await page.getByRole('button', { name: 'Yes, cancel' }).click()
  await expect(page.getByText('Refund amount')).toBeVisible()
})
test('owner creates venue, court and pricing', async ({ page }) => {
  await page.goto('/login')
  await login(page, 'Owner')
  await setupVenue(page)
})
test('staff makes an assisted booking on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/login')
  await login(page, 'Staff')
  await page.getByRole('link', { name: 'Quick booking' }).first().click()
  await page.getByRole('button', { name: 'Next day' }).click()
  await expect(page.getByRole('button', { name: 'Previous day' })).toBeEnabled()
  await page
    .getByRole('button', { name: /Available/ })
    .first()
    .click()
  await page.getByRole('button', { name: 'Hold Slot' }).click()
  await page.getByText('WhatsApp', { exact: true }).click()
  await page.getByLabel('Customer name').fill('Anil')
  await page.getByLabel('Customer phone').fill('9999999999')
  await page.getByRole('button', { name: 'Confirm booking' }).click()
  await expect(page.getByText('Booking confirmed')).toBeVisible()
  await expect(page.getByText('WhatsApp', { exact: true })).toBeVisible()
  await page.setViewportSize({ width: 320, height: 720 })
  await expect(page.getByText('Demo', { exact: true })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  await page.getByRole('link', { name: 'SlotLock home' }).click()
  await expect(page).toHaveURL(/\/staff$/)
  await expect(page.getByRole('heading', { name: 'The Turf Club' })).toBeVisible()
})
test('validates registration and restricts customer navigation', async ({ page }) => {
  await page.goto('/register')
  await page.getByRole('button', { name: 'Create account' }).click()
  await expect(page.getByText('Use at least 8 characters')).toBeVisible()
  await page.getByLabel('Username').fill('Player')
  await page.getByLabel('Phone').fill('9222222222')
  await page.getByLabel('Age').fill('25')
  await page.getByLabel('Email').fill('player@example.org')
  await page.getByLabel('Password', { exact: true }).fill('fixture1')
  await page.getByRole('button', { name: 'Create account' }).click()
  await expect(page).toHaveURL(/venues$/)
  await page.goto('/owner/rules')
  await expect(page).toHaveURL(/venues$/)
  await page.getByRole('button', { name: 'Load more venues' }).click()
  await expect(page.getByRole('article')).toHaveCount(8)
})
test('retrying a failed automatic login only signs in and keeps the intended destination', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const fetch = window.fetch
    let firstLogin = true
    window.fetch = async (input, options) => {
      if (firstLogin && String(input).endsWith('/auth/login')) {
        firstLogin = false
        return Response.json({ detail: 'Service unavailable' }, { status: 503 })
      }
      return fetch(input, options)
    }
  })
  let registrations = 0
  page.on('request', (r) => {
    if (r.url().endsWith('/auth/register')) registrations++
  })
  await page.goto('/register?next=/venues/1')
  await page.getByLabel('Username').fill('Retry')
  await page.getByLabel('Phone').fill('9222222222')
  await page.getByLabel('Age').fill('25')
  await page.getByLabel('Email').fill('retry@example.org')
  await page.getByLabel('Password', { exact: true }).fill('fixture1')
  await page.getByRole('button', { name: 'Create account' }).click()
  await expect(page.getByText(/Account created/)).toBeVisible()
  await expect(page.getByText('Service unavailable')).toBeVisible()
  await page.getByRole('button', { name: 'Sign In' }).click()
  await expect(page).toHaveURL(/venues\/1$/)
  expect(registrations).toBe(1)
})
test('a demo password reset is single-use and removes the token from the address bar', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 720 })
  await page.goto('/login')
  await page.getByRole('link', { name: 'Forgot password?' }).click()
  await page.getByLabel('Email').fill('user@example.com')
  await page.getByRole('button', { name: 'Send reset link' }).click()
  const inbox = page.getByRole('link', { name: 'Open demo reset link' })
  const link = await inbox.getAttribute('href')
  await inbox.click()
  await expect(page).toHaveURL(/\/reset-password$/)
  const field = page.getByLabel('New password', { exact: true })
  await field.fill('short')
  const submit = page.getByRole('button', { name: 'Update password' })
  await submit.click()
  await expect(page.getByText('Use at least 8 characters')).toBeVisible()
  await field.fill('replacement')
  await submit.click()
  await expect(page.getByText(/password has been updated/)).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  await page.goto(link!)
  await field.fill('secondreset')
  await submit.click()
  await expect(page.getByText(/invalid or has expired/)).toBeVisible()
  await page.getByRole('link', { name: 'Back to sign in' }).click()
  await page.getByLabel('Email').fill('user@example.com')
  await page.getByLabel('Password', { exact: true }).fill('replacement')
  await page.getByRole('button', { name: 'Sign In' }).click()
  await expect(page).toHaveURL(/venues$/)
})
test('discovery limits simultaneous reads and leaves offscreen times unloaded', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 720 })
  await page.addInitScript(() => {
    const fetch = window.fetch
    let active = 0,
      peak = 0
    window.fetch = async (input, options) => {
      if (!/\/(venues|courts)\/\d+/.test(String(input))) return fetch(input, options)
      active++
      peak = Math.max(active, peak)
      sessionStorage.setItem('peak', String(peak))
      try {
        await new Promise((resolve) => setTimeout(resolve, 50))
        return await fetch(input, options)
      } finally {
        active--
      }
    }
  })
  const grids = new Set<string>()
  page.on('request', (r) => {
    if (r.url().includes('/availability?')) grids.add(r.url())
  })
  await page.goto('/venues?date=2035-01-01')
  await login(page)
  const cards = page.getByRole('article')
  await expect(cards).toHaveCount(6)
  await expect(cards.first().getByText(/From ₹/)).toBeVisible()
  expect(grids.size).toBeLessThan(18)
  expect(await page.evaluate(() => Number(sessionStorage.getItem('peak')))).toBeLessThanOrEqual(4)
  await cards.last().scrollIntoViewIfNeeded()
  await expect(cards.last().getByText(/From ₹/)).toBeVisible()
})
test('a server validation failure leaves pricing YAML editable', async ({ page }) => {
  await page.addInitScript(() => {
    const fetch = window.fetch
    window.fetch = async (input, options) =>
      String(input).endsWith('/rules') && options?.method === 'POST'
        ? Response.json({ detail: 'Invalid policy' }, { status: 422 })
        : fetch(input, options)
  })
  await page.goto('/owner/rules')
  await login(page, 'Owner')
  const editor = page.getByLabel(/New version 2/)
  const draft = (await editor.inputValue()).replace('80000', '95000')
  await editor.fill(draft)
  await page.getByRole('button', { name: 'Publish new version' }).click()
  await page.getByRole('button', { name: 'Confirm publication' }).click()
  await expect(page.getByText('Invalid policy')).toBeVisible()
  await expect(editor).toHaveValue(draft)
  await expect(editor).toBeEditable()
})
test('expires after a tab sleeps and offers a new selection', async ({ page }) => {
  await page.clock.install()
  await pick(page)
  await page.clock.fastForward(301000)
  await expect(
    page.getByText('Your reservation has expired. Please select a slot again.'),
  ).toBeVisible()
  await page.getByRole('button', { name: 'Select a slot' }).click()
  await expect(page.getByRole('button', { name: 'Hold Slot' })).toBeDisabled()
})
test('429 disables resubmission and release frees the slot', async ({ page }) => {
  await page.addInitScript(() => {
    const fetch = window.fetch
    let limit = true
    window.fetch = async (input, options) => {
      if (limit && String(input).endsWith('/holds')) {
        limit = false
        return Response.json(
          { detail: 'Too many requests' },
          { status: 429, headers: { 'Retry-After': '2' } },
        )
      }
      return fetch(input, options)
    }
  })
  await page.goto('/venues/1')
  await login(page)
  await page.getByRole('button', { name: 'Next day' }).click()
  await expect(page.getByRole('button', { name: 'Previous day' })).toBeEnabled()
  const first = page.getByRole('button', { name: /6:00 AM Available/ })
  await first.click()
  const hold = page.getByRole('button', { name: 'Hold Slot' })
  await hold.click()
  await expect(page.getByText(/Retry in/)).toBeVisible()
  await expect(hold).toBeDisabled()
  await hold.click()
  await page.getByRole('button', { name: 'Release slot' }).click()
  await expect(first).toBeEnabled()
})
test('lost response retries with the same key after reload', async ({ page }) => {
  await page.addInitScript(() => {
    const fetch = window.fetch
    window.fetch = async (input, options) => {
      const result = await fetch(input, options)
      if (String(input).endsWith('/confirm') && !sessionStorage.getItem('dropped')) {
        sessionStorage.setItem('dropped', 'true')
        throw new TypeError('Simulated lost response')
      }
      return result
    }
  })
  const keys: string[] = []
  page.on('request', (r) => {
    if (r.url().endsWith('/confirm')) keys.push(r.headers()['idempotency-key'])
  })
  await pick(page)
  await page.getByRole('button', { name: 'Confirm booking' }).click()
  await expect(page.getByText(/Confirmation is unresolved/)).toBeVisible()
  await page.reload()
  await page.getByRole('button', { name: 'Retry confirmation' }).click()
  await expect(page.getByText('Booking confirmed')).toBeVisible()
  expect(keys).toHaveLength(2)
  expect(keys[0]).toBeTruthy()
  expect(keys[1]).toBe(keys[0])
})
test('responsive layout and reduced motion', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  for (const width of [320, 375, 390, 768, 1024, 1440, 1920]) {
    await page.setViewportSize({ width, height: 850 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
  }
  await page.getByRole('button', { name: /Hold your slot/ }).click()
  await expect(page.getByText('Held · 05:00')).toBeVisible()
  expect(await page.locator('.hero-photo').evaluate((el) => getComputedStyle(el).transform)).toBe(
    'none',
  )
})
test('a key mismatch offers recovery instead of endless retries', async ({ page }) => {
  await page.addInitScript(() => {
    const fetch = window.fetch
    window.fetch = async (input, opts) =>
      String(input).endsWith('/confirm')
        ? Response.json(
            { detail: 'Idempotency-Key already used for a different request' },
            { status: 422 },
          )
        : fetch(input, opts)
  })
  await pick(page)
  await page.getByRole('button', { name: 'Confirm booking' }).click()
  await expect(page.getByText(/Check your bookings before/)).toBeVisible()
  await page.getByRole('link', { name: 'Check bookings' }).click()
  await expect(page).toHaveURL(/bookings$/)
  await page.goto('/hold')
  await expect(page.getByText('No active hold')).toBeVisible()
})
test('cooldown follows the account when switching courts', async ({ page }) => {
  await page.addInitScript(() => {
    const fetch = window.fetch
    window.fetch = async (input, opts) =>
      String(input).endsWith('/holds')
        ? Response.json(
            { detail: 'Too many requests' },
            { status: 429, headers: { 'Retry-After': '30' } },
          )
        : fetch(input, opts)
  })
  await page.goto('/venues/1')
  await login(page)
  await page.getByRole('button', { name: 'Next day' }).click()
  await expect(page.getByRole('button', { name: 'Previous day' })).toBeEnabled()
  await page
    .getByRole('button', { name: /Available/ })
    .first()
    .click()
  const submit = page.getByRole('button', { name: 'Hold Slot' })
  await submit.click()
  await expect(page.getByText(/Retry in/)).toBeVisible()
  await page.getByText('Turf 2', { exact: true }).click()
  await page
    .getByRole('button', { name: /Available/ })
    .first()
    .click()
  await expect(submit).toBeDisabled()
})
test('keeps an assisted draft through a transient session check failure', async ({ page }) => {
  await page.addInitScript(() => {
    const fetch = window.fetch
    window.fetch = async (input, opts) =>
      String(input).endsWith('/me') && sessionStorage.getItem('offline')
        ? Response.json({ detail: 'Service unavailable' }, { status: 503 })
        : fetch(input, opts)
  })
  await page.goto('/login')
  await login(page, 'Staff')
  await page.getByRole('link', { name: 'Quick booking' }).first().click()
  await page.getByRole('button', { name: 'Next day' }).click()
  await expect(page.getByRole('button', { name: 'Previous day' })).toBeEnabled()
  await page
    .getByRole('button', { name: /Available/ })
    .first()
    .click()
  await page.getByRole('button', { name: 'Hold Slot' }).click()
  await page.getByLabel('Customer name').fill('Test Customer')
  await page.evaluate(() => {
    sessionStorage.setItem('offline', 'true')
    window.dispatchEvent(new Event('visibilitychange'))
  })
  await expect(page.getByText('Service unavailable')).toBeVisible()
  await expect(page.getByLabel('Customer name')).toHaveValue('Test Customer')
})
test('staff invitation, acceptance, assignment and removal', async ({ page }) => {
  await page.goto('/login')
  await login(page, 'Owner')
  await page.getByRole('link', { name: 'Staff', exact: true }).click()
  await page.getByLabel('Existing user ID').fill('1')
  await page.getByRole('button', { name: 'Invite staff' }).click()
  await expect(page.getByText(/Invitation pending/)).toBeVisible()
  await page.getByRole('button', { name: 'Sign out' }).click()
  await page.getByRole('link', { name: 'Sign In' }).click()
  await login(page)
  await page.getByRole('link', { name: 'Profile' }).click()
  await page.getByLabel('Venue ID').fill('1')
  await page.getByRole('button', { name: 'Review venue' }).click()
  await page.getByRole('button', { name: 'Accept invitation' }).click()
  await expect(page.getByRole('heading', { name: 'The Turf Club' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Pricing & Refund Rules' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Sign out' }).click()
  await page.getByRole('link', { name: 'Sign In' }).click()
  await login(page, 'Owner')
  await page.getByRole('link', { name: 'Staff', exact: true }).click()
  await page.getByLabel('Existing user ID').fill('1')
  await page.getByRole('button', { name: 'Remove access or invite' }).click()
  await page.getByRole('button', { name: 'Remove access', exact: true }).click()
  await expect(page.getByText(/removed for user/)).toBeVisible()
})
test('expired refresh returns to sign in and preserves the protected route', async ({ page }) => {
  await page.goto('/venues/1')
  await login(page)
  await expect(page.getByText('The Turf Club').first()).toBeVisible()
  await page.evaluate(() => localStorage.removeItem('slotlock.demo.identity'))
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Sign in to SlotLock' })).toBeVisible()
  await login(page)
  await expect(page.getByText('The Turf Club').first()).toBeVisible()
})

test('200% reflow and keyboard booking at 1280 physical pixels', async ({ browser }) => {
  const page = await browser.newPage({
    baseURL: test.info().project.use.baseURL,
    viewport: { width: 640, height: 450 },
    deviceScaleFactor: 2,
    reducedMotion: 'reduce',
  })
  const canReflow = async () => {
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(640)
  }
  try {
    await page.goto('/venues/1')
    await expect(page.getByLabel('Email')).toBeVisible()
    await canReflow()
    const press = async (name: string | RegExp) => {
      const item = page.getByRole('button', { name, exact: typeof name === 'string' }).first()
      await item.focus()
      await page.keyboard.press('Enter')
    }
    await press('Customer')
    await press('Sign In')
    await press('Next day')
    await expect(page.getByRole('button', { name: 'Previous day' })).toBeEnabled()
    await press(/Available/)
    await expect(page.getByRole('button', { name: 'Hold Slot' })).toBeEnabled()
    await canReflow()
    await press('Hold Slot')
    await expect(page.getByRole('timer')).toBeVisible()
    await canReflow()
    await press('Confirm booking')
    await expect(page.getByText('Booking confirmed')).toBeVisible()
    await canReflow()
  } finally {
    await page.close()
  }
})

test('can select system, dark and light on a dark device', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.goto('/')
  for (const choice of ['light', 'dark', 'system']) {
    await page.getByRole('button', { name: new RegExp('Switch to ' + choice) }).click()
    await expect(page.locator('html')).toHaveAttribute(
      'data-mode',
      choice === 'system' ? 'dark' : choice,
    )
  }
})

test('changing day or court keeps the time grid steady and clears the old selection', async ({
  page,
}) => {
  await page.goto('/venues/1?date=2035-01-01')
  await login(page)
  const layout = page.locator('.slotlayout')
  const refresh = page.getByRole('button', { name: 'Refresh availability' })
  const hold = page.getByRole('button', { name: 'Hold Slot' })
  const available = page.getByRole('button', { name: /6:00 AM Available/ })
  await expect(available).toBeEnabled()
  await page.evaluate(() => {
    const fetch = window.fetch
    window.fetch = async (input, options) => {
      if (String(input).includes('/availability?'))
        await new Promise<void>((resolve) =>
          window.addEventListener('release-grid', () => resolve(), { once: true }),
        )
      return fetch(input, options)
    }
  })
  for (const change of [
    page.getByRole('button', { name: 'Next day' }),
    page.getByText('Turf 2', { exact: true }),
  ]) {
    await available.click()
    await expect(hold).toBeEnabled()
    const height = await layout.evaluate((el) => el.getBoundingClientRect().height)
    await change.click()
    await expect(refresh).toBeDisabled()
    expect(await layout.evaluate((el) => el.getBoundingClientRect().height)).toBe(height)
    await expect(hold).toBeDisabled()
    await expect(available).toHaveCount(0)
    await page.evaluate(() => window.dispatchEvent(new Event('release-grid')))
    await expect(refresh).toBeEnabled()
    await expect(available).toBeEnabled()
    await expect(hold).toBeDisabled()
  }
})
