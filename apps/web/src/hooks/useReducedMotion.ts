import { selectReducedMotion, useSettings } from '@/state/settings';

/** `prefers-reduced-motion`, unless the user overrode it in settings. */
export function useReducedMotion(): boolean {
  return useSettings(selectReducedMotion);
}
