// Cross-origin isolation, only where it is needed. WebContainers need SharedArrayBuffer, which
// needs COOP/COEP on the page, but COEP require-corp blocks third-party iframes such as Sandpack's
// bundler in Firefox and Safari. So only URLs under /iso/* are served isolated (vite.config.ts,
// render.yaml), and a creature that needs WebContainers reloads its page under that prefix.

export const ISO_PREFIX = '/iso';

export function isIsoPath(pathname: string): boolean {
  return pathname === ISO_PREFIX || pathname.startsWith(`${ISO_PREFIX}/`);
}

/** The app route without the /iso prefix. */
export function stripIso(pathname: string): string {
  return isIsoPath(pathname) ? pathname.slice(ISO_PREFIX.length) || '/' : pathname;
}

/** Keep the prefix when the current document is an isolated one. */
export function withIso(path: string, currentPathname: string): string {
  return isIsoPath(currentPathname)
    ? `${ISO_PREFIX}${path === '/' ? '' : path}` || ISO_PREFIX
    : path;
}

export type IsolationState = 'isolated' | 'reloading' | 'unavailable';

/**
 * Make sure the page is cross-origin isolated. Reloads the same route under /iso when it is not;
 * if it already is under /iso and still not isolated (headers missing, or the browser does not
 * support it), reports `unavailable` instead of looping.
 */
export function requireIsolation(
  loc: Pick<Location, 'pathname' | 'search' | 'hash' | 'replace'> = window.location,
): IsolationState {
  if (globalThis.crossOriginIsolated) return 'isolated';
  if (isIsoPath(loc.pathname)) {
    console.warn('[isolation] /iso page is not cross-origin isolated: check the COOP/COEP headers');
    return 'unavailable';
  }
  loc.replace(`${ISO_PREFIX}${loc.pathname === '/' ? '' : loc.pathname}${loc.search}${loc.hash}`);
  return 'reloading';
}
