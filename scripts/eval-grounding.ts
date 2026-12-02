// pnpm eval:grounding — called by .kiro/hooks/narration-grounding.json when narration code or
// .kiro/steering/captain-voice.md changes.
//
// The narration service and its eval set are voyage-and-characters tasks 14 and 20. Until they
// exist this script reports that and exits 0, so the hook keeps working. Once
// apps/server/src/services/narration/grounding.eval.ts exists, it is run via vitest.
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname;
const EVAL = join(ROOT, 'apps/server/src/services/narration/grounding.eval.ts');

if (!existsSync(EVAL)) {
  console.log(
    '[eval:grounding] no narration grounding eval yet (voyage-and-characters tasks 14/20) — skipped',
  );
  process.exit(0);
}

execFileSync('pnpm', ['--filter', '@djr/server', 'exec', 'vitest', '--run', EVAL], {
  cwd: ROOT,
  stdio: 'inherit',
});
