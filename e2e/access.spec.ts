import { test, expect } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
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
