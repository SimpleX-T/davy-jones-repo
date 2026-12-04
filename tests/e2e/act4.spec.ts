// awakening-loop task 22: Act IV smoke test on the fixture awakening.
import { MILESTONE_ORDER } from '../../packages/shared/src/fusion';
import { expect, test } from './fixtures';
import type { E2EGlobals } from './fixtures';

test('milestones ascend to speaking, first words arrive, the creature narrates each round', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const seen: string[] = [];
    (globalThis as unknown as E2EGlobals).__milestones = seen;
    const lines = new Set<string>();
    (globalThis as unknown as E2EGlobals).__creatureLines = lines;
    new MutationObserver(() => {
      const m = document.querySelector('[data-milestone]')?.getAttribute('data-milestone');
      if (m && seen[seen.length - 1] !== m) seen.push(m);
      document
        .querySelectorAll('.subtitles__line--creature')
        .forEach((l) => lines.add(l.textContent ?? ''));
    }).observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
  });
  await page.goto('/lab/lab-e2e/awakening/creature-lantern-01?mockSpeed=3');
  await expect(page.getByTestId('first-words')).toHaveText(/\S/, { timeout: 180_000 });

  const seen = (await page.evaluate(
    () => (globalThis as unknown as E2EGlobals).__milestones,
  )) as string[];
  const order = seen.filter((m) => (MILESTONE_ORDER as readonly string[]).includes(m));
  expect(order, 'every milestone appears, in ascending order').toEqual([...MILESTONE_ORDER]);
  // Lines queue behind each other; the reveal follows the last one, so every line has played.
  await page.waitForURL(/\/creature\/creature-lantern-01/, { timeout: 120_000 });
  const lines = (await page.evaluate(() => [
    ...(globalThis as unknown as E2EGlobals).__creatureLines!,
  ])) as string[];
  expect(
    lines.filter((l) => l.trim()).length,
    'a creature line per repair round',
  ).toBeGreaterThanOrEqual(5);
});
