// Client sandbox abstraction (awakening design § SandboxRunner). The creature's files run in the
// browser; what happened is collected into an ErrorBundle for the server's repair loop.
import type { BundlerError, ConsoleEntry, RuntimeException } from '@djr/shared';

export type { BundlerError, ConsoleEntry, RuntimeException };

export interface SmokeCheckResult {
  passed: boolean;
  expected: string;
  actual: string;
}
export type InteractionCheckResult = SmokeCheckResult;

export interface SandboxRunResult {
  bundlerErrors: BundlerError[];
  runtimeExceptions: RuntimeException[];
  consoleErrors: ConsoleEntry[];
  didRender: boolean;
  smokeCheckPassed: boolean;
  interactionCheckPassed: boolean;
  /** Categories that could not be observed. */
  captureUnavailable: string[];
  /** First non-empty console/rendered text. */
  firstOutput: string | null;
  /** Document title, for the first-words fallback. */
  title?: string | null;
}

export interface SandboxRunner {
  load(files: Record<string, string>): Promise<void>;
  boot(): Promise<void>;
  runSmokeCheck(smokeCheckDescription: string): Promise<SmokeCheckResult>;
  runInteractionCheck(description: string): Promise<InteractionCheckResult>;
  collectResult(): SandboxRunResult;
  dispose(): void;
}

export const BOOT_TIMEOUT_MS = 30_000;

/** WebContainers is not built in this pass: every category is reported as unavailable. */
class UnavailableRunner implements SandboxRunner {
  constructor(private readonly runtime: string) {
    console.warn(`[NOT BUILT] ${runtime} sandbox runner: errors cannot be captured on the client`);
  }
  async load(): Promise<void> {}
  async boot(): Promise<void> {}
  async runSmokeCheck(d: string): Promise<SmokeCheckResult> {
    return { passed: false, expected: d, actual: `${this.runtime} runner unavailable` };
  }
  async runInteractionCheck(d: string): Promise<InteractionCheckResult> {
    return { passed: false, expected: d, actual: `${this.runtime} runner unavailable` };
  }
  collectResult(): SandboxRunResult {
    return {
      bundlerErrors: [],
      runtimeExceptions: [],
      consoleErrors: [],
      didRender: false,
      smokeCheckPassed: false,
      interactionCheckPassed: false,
      captureUnavailable: [
        'bundlerErrors',
        'runtimeExceptions',
        'consoleErrors',
        'smokeCheck',
        'interactionCheck',
      ],
      firstOutput: null,
    };
  }
  dispose(): void {}
}

export async function createSandboxRunner(
  runtime: 'sandpack' | 'webcontainers',
): Promise<SandboxRunner> {
  if (runtime === 'sandpack') {
    const { SandpackRunner } = await import('./SandpackRunner');
    return new SandpackRunner();
  }
  return new UnavailableRunner(runtime);
}
