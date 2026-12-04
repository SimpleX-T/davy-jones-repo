// lab-and-reveal task 33.3: bury, and burn behind an exact typed confirmation.
import type { Page } from '@playwright/test';
import { expect, expectJourney, test } from './fixtures';
import type { E2EGlobals } from './fixtures';

async function toRest(page: Page) {
  await page.goto('/wreck/drowned-fleet/lantern-cms?mockSpeed=4');
  await page.getByTestId('skip').click({ timeout: 90_000 });
  await page.locator('[data-choice=rest]').click();
  await expectJourney(page, 'rest');
}

test('bury: "This can be undone", then back to the voyage', async ({ page }) => {
  await toRest(page);
  await page.getByTestId('bury').click();
  await expect(page.getByTestId('buried-note')).toContainText('This can be undone');
  await expect
    .poll(
      () =>
        page.evaluate(() => (globalThis as unknown as E2EGlobals).__djrJourney!.getState().current),
      {
        timeout: 30_000,
      },
    )
    .not.toBe('rest');
});

test('burn: confirm stays disabled until owner/repo matches exactly; then the pyre', async ({
  page,
}) => {
  await toRest(page);
  await page.getByTestId('burn').click();
  const input = page.getByTestId('burn-input');
  const confirm = page.getByTestId('burn-confirm');
  await expect(confirm).toBeDisabled();
  await input.fill('Drowned-Fleet/lantern-cms');
  await expect(confirm).toBeDisabled();
  await input.fill('drowned-fleet/lantern-cm');
  await expect(confirm).toBeDisabled();
  await input.fill('drowned-fleet/lantern-cms');
  await expect(confirm).toBeEnabled();
  await confirm.click();
  await expect(page.getByTestId('rest')).toHaveAttribute('data-stage', 'burning', {
    timeout: 30_000,
  });
  await expect(page.getByTestId('rest')).toHaveAttribute('data-stage', 'black', {
    timeout: 30_000,
  });
});
