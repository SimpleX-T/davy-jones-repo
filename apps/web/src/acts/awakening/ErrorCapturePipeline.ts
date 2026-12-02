// SandboxRunResult → ErrorBundle (awakening Req 2.1–2.7). Never null: a clean run is an
// empty-arrays bundle, and categories that could not be observed are named, not dropped.
import type { ErrorBundle } from '@djr/shared';
import type { SandboxRunResult, SmokeCheckResult } from './SandboxRunner';

export function collect(
  run: SandboxRunResult,
  round: number,
  checks: { smoke?: SmokeCheckResult; interaction?: SmokeCheckResult } = {},
): ErrorBundle {
  const smokeCheckFailures: ErrorBundle['smokeCheckFailures'] = [];
  if (checks.smoke && !checks.smoke.passed) {
    smokeCheckFailures.push({
      checkType: 'smoke',
      expected: checks.smoke.expected,
      actual: checks.smoke.actual,
    });
  }
  if (
    checks.interaction &&
    !checks.interaction.passed &&
    !run.captureUnavailable.includes('interactionCheck')
  ) {
    smokeCheckFailures.push({
      checkType: 'interaction',
      expected: checks.interaction.expected,
      actual: checks.interaction.actual,
    });
  }
  return {
    round,
    bundlerErrors: run.bundlerErrors,
    runtimeExceptions: run.runtimeExceptions,
    consoleErrors: run.consoleErrors,
    smokeCheckFailures,
    captureUnavailable: [...new Set(run.captureUnavailable)],
  };
}
