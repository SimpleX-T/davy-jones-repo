// Shared e2e fixtures: an LLM-call guard on every page, and helpers for state, contrast and focus.
import { test as base, expect, type Page } from '@playwright/test';

/** Hosts of every LLM provider the router can call (llm-router spec). */
const LLM_HOSTS = [
  'generativelanguage.googleapis.com',
  'api.groq.com',
  'api.cerebras.ai',
  'openrouter.ai',
  'api.openai.com',
  'api.anthropic.com',
];

export const test = base.extend<{ llmCalls: string[] }>({
  llmCalls: [
    async ({ page }, use) => {
      const calls: string[] = [];
      page.on('request', (r) => {
        const host = new URL(r.url()).hostname;
        if (LLM_HOSTS.some((h) => host === h || host.endsWith(`.${h}`))) calls.push(r.url());
      });
      await use(calls);
      expect(calls, 'no LLM provider may be contacted; responses come from fixtures').toEqual([]);
    },
    { auto: true },
  ],
});
export { expect };

export async function journeyState(page: Page): Promise<string> {
  return page.evaluate(() => {
    const store = (
      globalThis as unknown as { __djrJourney?: { getState: () => { current: string } } }
    ).__djrJourney;
    return store?.getState().current ?? 'unknown';
  });
}

export async function expectJourney(page: Page, state: string): Promise<void> {
  await expect.poll(() => journeyState(page), { timeout: 60_000 }).toBe(state);
}

/**
 * WCAG contrast of an element's text against its effective background. Translucent backgrounds
 * are composited over black and over white and the worse ratio is returned, since the canvas
 * behind them can be anything.
 */
export async function contrastRatio(page: Page, selector: string): Promise<number> {
  return page
    .locator(selector)
    .first()
    .evaluate((el) => {
      const parse = (c: string) => {
        const m = c.match(/rgba?\(([^)]+)\)/);
        const [r = 0, g = 0, b = 0, a = 1] = (m?.[1] ?? '0,0,0,0')
          .split(',')
          .map((v) => parseFloat(v));
        return { r, g, b, a: m?.[1]?.split(',').length === 4 ? a : 1 };
      };
      const lum = ({ r, g, b }: { r: number; g: number; b: number }) => {
        const f = (v: number) => {
          const s = v / 255;
          return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
        };
        return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
      };
      const over = (
        top: { r: number; g: number; b: number; a: number },
        under: { r: number; g: number; b: number },
      ) => ({
        r: top.r * top.a + under.r * (1 - top.a),
        g: top.g * top.a + under.g * (1 - top.a),
        b: top.b * top.a + under.b * (1 - top.a),
      });
      // Stack translucent ancestor backgrounds from the root down.
      const layers: ReturnType<typeof parse>[] = [];
      for (let n: Element | null = el; n; n = n.parentElement) {
        const bg = parse(getComputedStyle(n).backgroundColor);
        if (bg.a > 0) layers.unshift(bg);
        if (bg.a >= 1) break;
      }
      const fg = parse(getComputedStyle(el).color);
      const ratio = (base: { r: number; g: number; b: number }) => {
        const bg = layers.reduce((acc, l) => over(l, acc), base);
        const text = over(fg, bg);
        const [hi, lo] = [lum(text), lum(bg)].sort((a, b) => b - a) as [number, number];
        return (hi + 0.05) / (lo + 0.05);
      };
      return Math.min(ratio({ r: 0, g: 0, b: 0 }), ratio({ r: 255, g: 255, b: 255 }));
    });
}

/** Press Tab until `selector` has focus (or give up after `max` presses). */
export async function tabTo(page: Page, selector: string, max = 40): Promise<boolean> {
  for (let i = 0; i < max; i++) {
    if (
      await page
        .locator(selector)
        .first()
        .evaluate((el) => el === document.activeElement)
        .catch(() => false)
    )
      return true;
    await page.keyboard.press('Tab');
  }
  return page
    .locator(selector)
    .first()
    .evaluate((el) => el === document.activeElement)
    .catch(() => false);
}

/** The focused element shows a visible focus indicator (outline or box-shadow). */
export async function hasFocusRing(page: Page): Promise<boolean> {
  return page.evaluate(() => {
    const el = document.activeElement;
    if (!el || el === document.body) return false;
    const s = getComputedStyle(el);
    return (
      (s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0) ||
      (s.boxShadow !== 'none' && s.boxShadow !== '')
    );
  });
}

/** Dev-only globals the app and the tests' init scripts expose (see state/journey.ts, StageCanvas). */
export interface E2EGlobals {
  __djrJourney?: { getState: () => { current: string; currentIndex: number } };
  __djrScene?: { traverse: (fn: (o: { userData?: { suture?: string } }) => void) => void };
  __milestones?: string[];
  __creatureLines?: Set<string>;
}
