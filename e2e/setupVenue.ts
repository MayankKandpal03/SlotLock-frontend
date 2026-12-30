import { expect, type Page } from '@playwright/test'

export async function setupVenue(page: Page) {
  await page.getByRole('link', { name: 'Venues', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Venues', exact: true })).toBeVisible()
  await page.getByLabel('Venue name').fill('Lakeside')
  await page.getByLabel('Address').fill('Saket, Delhi')
  await page.getByRole('button', { name: 'Create venue' }).click()
  await expect(page.getByRole('button', { name: /Lakeside.*Selected/ })).toBeVisible()
  await page.getByRole('link', { name: 'Courts', exact: true }).click()
  await page.getByLabel('Court name').fill('Indoor 1')
  await page.getByLabel('Sport', { exact: true }).fill('Tennis')
  await page.getByRole('button', { name: 'Add court' }).click()
  await expect(page.getByText('Indoor 1', { exact: true }).first()).toBeVisible()
  await page.getByRole('link', { name: 'Pricing & Refund Rules' }).click()
  await page.getByRole('button', { name: 'Load example' }).click()
  await page.getByRole('button', { name: 'Publish new version' }).click()
  await page.getByRole('button', { name: 'Confirm publication' }).click()
  await expect(page.getByText('Active version 1')).toBeVisible()
}
