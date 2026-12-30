import { test, expect } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
test('owner controls include their visible labels on mobile and desktop', async ({ page }) => {
  await page.goto('/login')
  await page.getByRole('button', { name: 'Owner', exact: true }).click()
  await page.getByRole('button', { name: 'Sign In', exact: true }).click()
  await expect(page.getByText('Pause bookings', { exact: true }).first()).toBeVisible()
  for (const [width, colorScheme] of [
    [320, 'dark'],
    [1440, 'light'],
  ] as const) {
    await page.setViewportSize({ width, height: 890 })
    await page.emulateMedia({ colorScheme })
    await expect(page.locator('html')).toHaveAttribute('data-mode', colorScheme)
    const audit = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze()
    expect.soft(audit.violations.map((v) => v.id)).toEqual([])
  }
})
test('public journey has no automated WCAG violations in light and dark themes', async ({
  page,
}) => {
  test.setTimeout(120000)
  for (const path of ['/', '/register', '/forgot-password', '/reset-password?token=fixture']) {
    await page.goto(path)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    for (const colorScheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme })
      await expect(page.locator('html')).toHaveAttribute('data-mode', colorScheme)
      await page.evaluate(() => document.fonts.ready)
      const audit = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
        .analyze()
      expect(audit.violations).toEqual([])
    }
  }
})

test('customers can manage multiple staff invitations by keyboard on a phone', async ({ page }) => {
  await page.goto('/profile')
  await page.getByRole('button', { name: 'Customer', exact: true }).click()
  await page.getByRole('button', { name: 'Sign In', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Profile' })).toBeVisible()
  await page.evaluate(() => {
    const key = 'slotlock.demo.v1'
    const db = JSON.parse(localStorage.getItem(key)!)
    db.members.push(...[1, 2].map((venue_id) => ({ user_id: 1, venue_id, accepted_at: null })))
    localStorage.setItem(key, JSON.stringify(db))
  })
  await page.reload()
  await expect(page.getByRole('link', { name: /Profile.*2 pending/ })).toBeVisible()
  await page.setViewportSize({ width: 320, height: 740 })
  const accept = page.getByRole('button', { name: 'Accept The Turf Club' })
  await accept.press('Enter')
  await page.keyboard.press('Escape')
  await expect(accept).toBeFocused()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  const audit = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
    .analyze()
  expect(audit.violations.map((v) => v.id)).toEqual([])
  await page.getByRole('button', { name: 'Reject Smash Court Arena' }).press('Enter')
  await expect(page.getByText('Smash Court Arena', { exact: true })).toHaveCount(0)
  await expect(accept).toBeVisible()
  await page.reload()
  await expect(accept).toBeVisible()
  await expect(page.getByRole('button', { name: /Reject/ })).toHaveCount(1)
})
