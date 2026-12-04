// lab-and-reveal task 33.4: keyboard reach, visible focus, modal focus trap, Skip orbit by Tab.
import { expect, hasFocusRing, tabTo, test } from './fixtures';

test('lab controls are reachable by Tab with a visible focus ring', async ({ page }) => {
  await page.goto('/lab/lab-lantern-01?mockSpeed=4');
  await page.getByTestId('diagnosis-dismiss').click({ timeout: 60_000 });
  for (const sel of ['.toe-tag__reroll', '[data-testid=organ-bar] [data-organ]']) {
    expect(await tabTo(page, sel, 60), sel).toBe(true);
    expect(await hasFocusRing(page), `${sel} focus ring`).toBe(true);
  }
});

test('reveal: Skip orbit reachable by Tab; download and stitch report focusable', async ({
  page,
}) => {
  await page.goto('/lab/lab-a11y/awakening/creature-lantern-01?mockSpeed=6');
  await expect(page.getByTestId('skip')).toBeVisible({ timeout: 180_000 });
  expect(await tabTo(page, '[data-testid=skip]')).toBe(true);
  expect(await hasFocusRing(page)).toBe(true);
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('project-view')).toBeVisible({ timeout: 30_000 });
  for (const sel of ['[data-tab=report]', '[data-testid=zip]']) {
    expect(await tabTo(page, sel, 60), sel).toBe(true);
    expect(await hasFocusRing(page), `${sel} focus ring`).toBe(true);
  }
});

test('the burn confirmation modal traps focus', async ({ page }) => {
  await page.goto('/wreck/drowned-fleet/lantern-cms?mockSpeed=4');
  await page.getByTestId('skip').click({ timeout: 90_000 });
  await page.locator('[data-choice=rest]').click();
  await page.getByTestId('burn').click();
  const modal = page.getByTestId('burn-modal');
  await expect(modal).toBeVisible();
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press('Tab');
    expect(await modal.evaluate((d) => d.contains(document.activeElement))).toBe(true);
  }
});
