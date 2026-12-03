// WebContainers runner (awakening task 10.3): the creature runs as a real Node process. Process
// output is classified into the ErrorBundle categories; "rendered" means its server came up and
// stayed up. The preview is cross-origin, so the interaction check is reported unavailable.
import type { ConsoleEntry } from '@djr/shared';
import { requireIsolation } from '@/lib/isolation';
import { runCreature, type CreatureRun } from '@/lib/webcontainer';
import {
  BOOT_TIMEOUT_MS,
  type InteractionCheckResult,
  type SandboxRunner,
  type SandboxRunResult,
  type SmokeCheckResult,
} from './SandboxRunner';

const SETTLE_MS = 2500;
/** npm install can take a while on first boot. */
const WC_BOOT_TIMEOUT_MS = BOOT_TIMEOUT_MS * 3;

const BUNDLER = /SyntaxError|Cannot find module|ERR_MODULE_NOT_FOUND|Unexpected token|npm ERR!/;
const RUNTIME = /\b(\w*Error|Exception)\b[:\s]|Uncaught|UnhandledPromiseRejection/;
const WARN = /\bwarn(ing)?\b/i;

export function classifyLine(line: string, phase: 'install' | 'run', r: SandboxRunResult): void {
  const text = line.trim();
  if (!text) return;
  if (BUNDLER.test(text) || (phase === 'install' && /\berr(or)?\b/i.test(text))) {
    const at = /([\w./-]+\.[cm]?[jt]sx?):(\d+)(?::(\d+))?/.exec(text);
    r.bundlerErrors.push({
      message: text,
      file: at?.[1],
      line: at?.[2] ? Number(at[2]) : undefined,
      column: at?.[3] ? Number(at[3]) : undefined,
      isFatal: true,
    });
  } else if (RUNTIME.test(text)) {
    r.runtimeExceptions.push({ message: text, type: 'uncaught' });
  } else if (WARN.test(text)) {
    const e: ConsoleEntry = { level: 'warn', message: text, timestamp: Date.now() };
    r.consoleErrors.push(e);
  } else if (phase === 'run' && !r.firstOutput) {
    r.firstOutput = text;
  }
}

function empty(): SandboxRunResult {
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

export class WebContainersRunner implements SandboxRunner {
  private files: Record<string, string> = {};
  private run: CreatureRun | null = null;
  private result = empty();

  async load(files: Record<string, string>): Promise<void> {
    this.files = files;
  }

  async boot(): Promise<void> {
    await this.run?.stop();
    this.result = empty();
    if (requireIsolation() !== 'isolated') {
      this.result.captureUnavailable.push(
        'bundlerErrors',
        'runtimeExceptions',
        'consoleErrors',
        'smokeCheck',
        'interactionCheck',
      );
      throw new Error('cross_origin_isolation_unavailable');
    }
    let exited = false;
    this.run = await runCreature(this.files, {
      onLine: (line, phase) => classifyLine(line, phase, this.result),
      onExit: (code, phase) => {
        if (phase === 'run' || code !== 0) exited = true;
      },
    });
    const timeout = new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error('sandbox_init_timeout')), WC_BOOT_TIMEOUT_MS),
    );
    try {
      await Promise.race([this.run.ready, timeout]);
    } catch (err) {
      // A crash before the server came up is a result, not a runner failure.
      if (!exited) throw err;
    }
    await new Promise((r) => setTimeout(r, SETTLE_MS));
    this.result.didRender = !exited && this.result.bundlerErrors.length === 0;
  }

  async runSmokeCheck(description: string): Promise<SmokeCheckResult> {
    const passed = this.result.didRender && this.result.runtimeExceptions.length === 0;
    this.result.smokeCheckPassed = passed;
    return {
      passed,
      expected: description,
      actual: passed ? 'server up without a crash' : 'crashed or failed to start',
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
    void this.run?.stop();
    this.run = null;
  }
}
