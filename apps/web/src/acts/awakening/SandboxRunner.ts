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

export async function createSandboxRunner(
  runtime: 'sandpack' | 'webcontainers',
): Promise<SandboxRunner> {
  if (runtime === 'sandpack') {
    const { SandpackRunner } = await import('./SandpackRunner');
    return new SandpackRunner();
  }
  const { WebContainersRunner } = await import('./WebContainersRunner');
  return new WebContainersRunner();
}
