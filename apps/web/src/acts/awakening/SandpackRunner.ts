// Sandpack runner: the creature's files compile and run in a hidden Sandpack bundler iframe.
// Bundler errors, uncaught exceptions and console errors arrive over the Sandpack message
// channel. The preview is cross-origin, so the DOM cannot be inspected: the smoke check is
// "compiled and running with no crash", and the interaction check is reported unavailable.
import { loadSandpackClient, type SandpackClient } from '@codesandbox/sandpack-client';
import type { ConsoleEntry } from '@djr/shared';
import {
  BOOT_TIMEOUT_MS,
  type InteractionCheckResult,
  type SandboxRunner,
  type SandboxRunResult,
  type SmokeCheckResult,
} from './SandboxRunner';

const SETTLE_MS = 2500;

const INDEX_HTML =
  '<!DOCTYPE html><html><head><meta charset="UTF-8"><title>creature</title></head><body><div id="root"></div></body></html>';

/** The page is cross-origin isolated (COEP require-corp, for WebContainers); the Sandpack
 * bundler sends no COEP of its own, so its iframe must be `credentialless` to load. */
export function credentiallessFrame(): HTMLIFrameElement {
  const f = document.createElement('iframe');
  f.setAttribute('credentialless', '');
  return f;
}

export function withTemplate(files: Record<string, string>) {
  const out: Record<string, { code: string }> = {};
  for (const [path, code] of Object.entries(files))
    out[path.startsWith('/') ? path : `/${path}`] = { code };
  out['/public/index.html'] ??= { code: INDEX_HTML };
  const appPath =
    ['/src/App.tsx', '/src/App.jsx', '/src/App.js', '/App.tsx', '/App.jsx', '/App.js'].find(
      (p) => p in out,
    ) ?? null;
  if (!out['/index.js'] && !out['/src/index.js'] && !out['/src/index.tsx'] && appPath) {
    const importPath = '.' + appPath.replace(/\.(tsx|jsx|ts|js)$/, '');
    out['/index.js'] = {
      code: `import React from 'react';
import { createRoot } from 'react-dom/client';
import App from '${importPath}';
const root = document.getElementById('root');
if (root) createRoot(root).render(React.createElement(App));
`,
    };
  }
  out['/package.json'] ??= {
    code: JSON.stringify({
      main: out['/index.js'] ? '/index.js' : out['/src/index.tsx'] ? '/src/index.tsx' : '/src/index.js',
      dependencies: { react: '^18.2.0', 'react-dom': '^18.2.0', 'react-scripts': '^5.0.0' },
    }),
  };
  return out;
}

type Msg = Record<string, unknown> & { type?: string };

function text(v: unknown): string {
  if (typeof v === 'string') return v;
  try {
    return JSON.stringify(v);
  } catch {
    return String(v);
  }
}

export class SandpackRunner implements SandboxRunner {
  private iframe: HTMLIFrameElement | null = null;
  private client: SandpackClient | null = null;
  private files: Record<string, string> = {};
  private result: SandboxRunResult = SandpackRunner.empty();
  private compiled = false;
  private crashed = false;

  static empty(): SandboxRunResult {
    return {
      bundlerErrors: [],
      runtimeExceptions: [],
      consoleErrors: [],
      didRender: false,
      smokeCheckPassed: false,
      interactionCheckPassed: false,
      captureUnavailable: [],
      firstOutput: null,
    };
  }

  async load(files: Record<string, string>): Promise<void> {
    this.files = files;
  }

  async boot(): Promise<void> {
    this.result = SandpackRunner.empty();
    this.compiled = false;
    this.crashed = false;
    const setup = { files: withTemplate(this.files), template: 'create-react-app' as const };
    let resolveDone!: () => void;
    const done = new Promise<void>((r) => (resolveDone = r));

    if (!this.iframe) {
      this.iframe = credentiallessFrame();
      this.iframe.title = 'creature sandbox';
      this.iframe.setAttribute('aria-hidden', 'true');
      Object.assign(this.iframe.style, {
        position: 'fixed',
        left: '-10000px',
        width: '800px',
        height: '600px',
        border: '0',
      });
      document.body.appendChild(this.iframe);
    }
    if (!this.client) {
      this.client = (await loadSandpackClient(this.iframe, setup, {
        showOpenInCodeSandbox: false,
        showErrorScreen: false,
        showLoadingScreen: false,
      })) as unknown as SandpackClient;
      this.client.listen((m) => this.onMessage(m as unknown as Msg, resolveDone));
    } else {
      const unlisten = this.client.listen((m) => this.onMessage(m as unknown as Msg, resolveDone));
      this.client.updateSandbox(setup);
      void done.then(unlisten);
    }

    const timeout = new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error('sandbox_init_timeout')), BOOT_TIMEOUT_MS),
    );
    await Promise.race([done, timeout]);
    // Let runtime errors and first logs arrive after the first render.
    await new Promise((r) => setTimeout(r, SETTLE_MS));
    this.result.didRender = this.compiled && !this.crashed;
  }

  private onMessage(m: Msg, done: () => void): void {
    if (m.type === 'done') {
      this.compiled = !m.compilatonError;
      done();
    } else if (m.type === 'action' && m.action === 'show-error') {
      const message = `${text(m.title ?? '')} ${text(m.message ?? '')}`.trim();
      const isBundler = /module|compile|syntax|parse|import/i.test(message);
      if (isBundler) {
        this.result.bundlerErrors.push({
          message,
          file: typeof m.path === 'string' ? m.path.replace(/^\//, '') : undefined,
          line: typeof m.line === 'number' ? m.line : undefined,
          column: typeof m.column === 'number' ? m.column : undefined,
          isFatal: true,
        });
      } else {
        this.result.runtimeExceptions.push({ message, type: 'uncaught' });
      }
      this.crashed = true;
      done();
    } else if (m.type === 'console' && Array.isArray(m.log)) {
      for (const entry of m.log as { method?: string; data?: unknown[] }[]) {
        const line = (entry.data ?? []).map(text).join(' ').trim();
        if (entry.method === 'error' || entry.method === 'warn') {
          const e: ConsoleEntry = { level: entry.method, message: line, timestamp: Date.now() };
          this.result.consoleErrors.push(e);
        } else if (entry.method === 'log' && line && !this.result.firstOutput) {
          this.result.firstOutput = line;
        }
      }
    }
  }

  async runSmokeCheck(description: string): Promise<SmokeCheckResult> {
    const passed = this.result.didRender && this.result.runtimeExceptions.length === 0;
    this.result.smokeCheckPassed = passed;
    return {
      passed,
      expected: description,
      actual: passed ? 'rendered without a crash' : 'crashed or failed to compile',
    };
  }

  async runInteractionCheck(description: string): Promise<InteractionCheckResult> {
    if (!this.result.captureUnavailable.includes('interactionCheck'))
      this.result.captureUnavailable.push('interactionCheck');
    return {
      passed: false,
      expected: description,
      actual: 'interaction check unavailable (cross-origin preview)',
    };
  }

  collectResult(): SandboxRunResult {
    return { ...this.result, captureUnavailable: [...this.result.captureUnavailable] };
  }

  dispose(): void {
    this.client?.destroy();
    this.iframe?.remove();
    this.client = null;
    this.iframe = null;
  }
}
