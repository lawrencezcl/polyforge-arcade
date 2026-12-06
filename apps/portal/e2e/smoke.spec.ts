import { expect, test, type Page } from '@playwright/test';

/**
 * Collect console errors and failed network responses for a page load.
 * The portal must boot clean: no runtime errors, no 404 assets.
 */
async function trackHealth(page: Page, path: string): Promise<{ consoleErrors: string[]; failed: string[] }> {
  const consoleErrors: string[] = [];
  const failed: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text());
  });
  page.on('requestfailed', (request) => failed.push(`${request.failure()?.errorText} ${request.url()}`));
  page.on('response', (response) => {
    if (response.status() >= 400) failed.push(`${response.status()} ${response.url()}`);
  });
  await page.goto(path);
  return { consoleErrors, failed };
}

test('portal home opens cleanly', async ({ page }) => {
  const { consoleErrors, failed } = await trackHealth(page, '/next/');
  await expect(page.getByRole('heading', { level: 1, name: 'Polyforge Arcade' })).toBeVisible();
  expect(consoleErrors).toEqual([]);
  expect(failed).toEqual([]);
});

test('games catalog opens', async ({ page }) => {
  const { consoleErrors, failed } = await trackHealth(page, '/next/games');
  await expect(page.getByRole('heading', { level: 1, name: /all games|polyforge/i })).toBeVisible();
  expect(consoleErrors).toEqual([]);
  expect(failed).toEqual([]);
});

test('unknown route renders the 404 page', async ({ page }) => {
  await page.goto('/next/definitely-not-a-page');
  await expect(page.getByRole('heading', { name: /page not found/i })).toBeVisible();
});
