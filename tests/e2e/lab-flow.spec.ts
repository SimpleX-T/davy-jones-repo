// lab-and-reveal task 33.1: diagnosis, keyboard attach, lever, stitch → awakening.
import { ORGANS } from '../../packages/shared/src';
import { expect, test } from './fixtures';
import type { E2EGlobals } from './fixtures';

test('diagnosis lists all organs; keyboard attach; lever lights; stitch reaches the awakening', async ({
  page,
}) => {
  await page.goto('/lab/lab-lantern-01?mockSpeed=4');
  const panel = page.getByTestId('diagnosis');
  for (const organ of ORGANS)
    await expect(panel.locator(`[data-organ=${organ}]`)).toBeVisible({ timeout: 60_000 });
  await page.getByTestId('diagnosis-dismiss').click();

  const bar = page.getByTestId('organ-bar');
  const attachable = bar.locator('[data-organ]');
  await expect(attachable.first()).toBeVisible();
  const organs = await attachable.evaluateAll((els) =>
    els.map((e) => e.getAttribute('data-organ')),
  );
  for (const organ of organs) {
    const row = bar.locator(`[data-organ=${organ}]`);
    if (await row.isDisabled().catch(() => false)) continue;
    await row.focus();
    if ((await row.getAttribute('aria-label'))?.includes('Press Enter to attach')) {
      await page.keyboard.press('Space');
      await expect(row).toHaveAttribute('aria-label', /attached/, { timeout: 15_000 });
    }
  }
  const lever = page.getByTestId('lever');
  await expect(lever).toBeEnabled({ timeout: 30_000 });
  await lever.focus();
  await page.keyboard.press('Enter');

  // Sutures change from idle as organ_attached events arrive.
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const states = new Set<string>();
          (globalThis as unknown as E2EGlobals).__djrScene?.traverse(
            (o) => o.userData?.suture && states.add(o.userData.suture),
          );
          return [...states].some((s) => s !== 'idle');
        }),
      { timeout: 60_000 },
    )
    .toBe(true);
  await page.waitForURL(/\/awakening\//, { timeout: 120_000 });
});
