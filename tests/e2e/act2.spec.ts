// voyage-and-characters task 22: Act II on showcase content.
import { contrastRatio, expect, expectJourney, journeyState, tabTo, test } from './fixtures';
import type { E2EGlobals } from './fixtures';

test('three wreck stops: pass on → voyage, put to rest → rest, revive → lab', async ({ page }) => {
  await page.goto('/?mockSpeed=4');
  await page.getByRole('button', { name: 'Set sail' }).click();

  // Stop 1: narration has subtitles; Skip cinematic reaches the choice prompt.
  await expect(page.locator('.subtitles__line').first()).toHaveText(/\S/, { timeout: 90_000 });
  await page.getByTestId('skip').click();
  await expect(page.locator('[data-choice=pass]')).toBeVisible();

  // Tab/Enter reaches every choice; Enter on "pass" sails on.
  for (const id of ['revive', 'rest', 'pass'])
    expect(await tabTo(page, `[data-choice=${id}]`)).toBe(true);
  await page.keyboard.press('Enter');
  await expect.poll(() => journeyState(page)).toMatch(/^(voyage|wreck)$/);
  expect(
    await page.evaluate(
      () => (globalThis as unknown as E2EGlobals).__djrJourney!.getState().currentIndex,
    ),
  ).toBe(1);

  // Stop 2: put to rest.
  await page.getByTestId('skip').click({ timeout: 90_000 });
  await page.locator('[data-choice=rest]').click();
  await expectJourney(page, 'rest');
  await page.locator('[data-choice=wreath]').click();
  await page.getByTestId('wreath-close').click({ timeout: 60_000 });

  // Stop 3: revive.
  await page.getByTestId('skip').click({ timeout: 90_000 });
  await page.locator('[data-choice=revive]').click();
  await expectJourney(page, 'lab');
});

test('subtitles and choice labels meet WCAG AA contrast (4.5:1)', async ({ page }) => {
  await page.goto('/wreck/drowned-fleet/lantern-cms?mockSpeed=4');
  await expect(page.locator('.subtitles__line').first()).toHaveText(/\S/, { timeout: 90_000 });
  expect(await contrastRatio(page, '.subtitles__text, .subtitles__line')).toBeGreaterThanOrEqual(
    4.5,
  );
  await page.getByTestId('skip').click();
  for (const id of ['revive', 'rest', 'pass'])
    expect(await contrastRatio(page, `[data-choice=${id}]`), id).toBeGreaterThanOrEqual(4.5);
});
