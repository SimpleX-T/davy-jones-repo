// lab-and-reveal task 33.2: Project_View, provenance, live preview, stitch report, ZIP.
import { readFileSync } from 'node:fs';
import { expect, test } from './fixtures';

test('project view: provenance in Monaco, preview wakes, stitch report, ZIP has CREDITS.md', async ({
  page,
}) => {
  await page.goto('/creature/creature-lantern-01');
  const skip = page.getByTestId('skip');
  if (await skip.isVisible().catch(() => false)) await skip.click();
  await expect(page.getByTestId('project-view')).toBeVisible({ timeout: 60_000 });

  await page.locator('.file-tree__item', { hasText: 'App.js' }).click();
  await expect(page.locator('.provenance-annotation').first()).toBeVisible({ timeout: 60_000 });

  await expect(page.getByTestId('preview')).toHaveAttribute('data-rendered', 'true', {
    timeout: 90_000,
  });
  await expect(page.getByText('Waking the creature…')).toHaveCount(0);

  await page.locator('[data-tab=report]').click();
  const report = page.getByTestId('stitch-report');
  await expect(report).toContainText('drowned-fleet/lantern-cms');
  await expect(report.locator('tbody tr')).toHaveCount(7);

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByTestId('zip').click(),
  ]);
  const zip = readFileSync((await download.path())!);
  expect(zip.subarray(0, 2).toString()).toBe('PK');
  expect(zip.includes(Buffer.from('CREDITS.md'))).toBe(true);
});
