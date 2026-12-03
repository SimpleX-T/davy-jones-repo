// WebContainers (StackBlitz) for `webcontainers` creatures: a real Node process in the browser.
// One WebContainer may be booted per page, so it is shared; each run tears its processes down.
// Needs a cross-origin isolated page (see lib/isolation.ts).
import type { FileSystemTree, WebContainer, WebContainerProcess } from '@webcontainer/api';

let booting: Promise<WebContainer> | null = null;

export function bootWebContainer(): Promise<WebContainer> {
  booting ??= import('@webcontainer/api').then(({ WebContainer }) =>
    WebContainer.boot({ coep: 'require-corp', workdirName: 'creature' }),
  );
  booting.catch(() => (booting = null));
  return booting;
}

/** Flat `path → contents` map to a WebContainer file tree. */
export function toFileTree(files: Record<string, string>): FileSystemTree {
  const root: FileSystemTree = {};
  for (const [rawPath, contents] of Object.entries(files)) {
    const parts = rawPath.replace(/^\/+/, '').split('/');
    let dir = root;
    parts.forEach((part, i) => {
      if (i === parts.length - 1) {
        dir[part] = { file: { contents } };
      } else {
        const next = (dir[part] ??= { directory: {} });
        if (!('directory' in next)) throw new Error(`${rawPath}: ${part} is a file`);
        dir = next.directory;
      }
    });
  }
  return root;
}

/** How the project starts: package.json scripts, else a conventional entry file. */
export function startCommand(files: Record<string, string>): {
  install: boolean;
  cmd: string;
  args: string[];
} {
  let pkg: { scripts?: Record<string, string>; dependencies?: object; devDependencies?: object } =
    {};
  try {
    pkg = JSON.parse(files['package.json'] ?? '{}') as typeof pkg;
  } catch {
    pkg = {};
  }
  const install =
    Object.keys(pkg.dependencies ?? {}).length + Object.keys(pkg.devDependencies ?? {}).length > 0;
  if (pkg.scripts?.dev) return { install, cmd: 'npm', args: ['run', 'dev'] };
  if (pkg.scripts?.start) return { install, cmd: 'npm', args: ['start'] };
  const entry = ['server.js', 'index.js', 'main.js', 'app.js'].find((f) => f in files);
  return { install, cmd: 'node', args: [entry ?? 'index.js'] };
}

// eslint-disable-next-line no-control-regex
const ANSI = /\u001b\[[0-9;?]*[A-Za-z]|\u001b\][^\u0007]*\u0007/g;
export const stripAnsi = (s: string) => s.replace(ANSI, '');

export interface RunHandlers {
  /** Each output line (ANSI stripped), with the phase it came from. */
  onLine?: (line: string, phase: 'install' | 'run') => void;
  onServerReady?: (url: string, port: number) => void;
  onExit?: (code: number, phase: 'install' | 'run') => void;
}

export interface CreatureRun {
  /** Resolves with the preview URL, or rejects if the process exits or install fails first. */
  ready: Promise<string>;
  stop: () => Promise<void>;
}

function pipeLines(proc: WebContainerProcess, phase: 'install' | 'run', h: RunHandlers): void {
  let buf = '';
  void proc.output.pipeTo(
    new WritableStream({
      write(chunk) {
        buf += stripAnsi(chunk).replace(/\r/g, '\n');
        const lines = buf.split('\n');
        buf = lines.pop() ?? '';
        for (const l of lines) if (l.trim()) h.onLine?.(l, phase);
      },
      close() {
        if (buf.trim()) h.onLine?.(buf, phase);
      },
    }),
  );
}

/** Mount the files, install if needed, start the project and wait for its server. */
export async function runCreature(
  files: Record<string, string>,
  h: RunHandlers = {},
): Promise<CreatureRun> {
  const wc = await bootWebContainer();
  const procs: WebContainerProcess[] = [];
  let unsubscribe: (() => void) | null = null;

  const stop = async () => {
    unsubscribe?.();
    procs.forEach((p) => p.kill());
    procs.length = 0;
  };

  const ready = (async () => {
    await wc.mount(toFileTree(files));
    const plan = startCommand(files);
    if (plan.install) {
      const install = await wc.spawn('npm', ['install', '--no-audit', '--no-fund']);
      procs.push(install);
      pipeLines(install, 'install', h);
      const code = await install.exit;
      h.onExit?.(code, 'install');
      if (code !== 0) throw new Error(`npm install exited with ${code}`);
    }
    return new Promise<string>((resolve, reject) => {
      unsubscribe = wc.on('server-ready', (port, url) => {
        h.onServerReady?.(url, port);
        resolve(url);
      });
      void wc.spawn(plan.cmd, plan.args).then((proc) => {
        procs.push(proc);
        pipeLines(proc, 'run', h);
        void proc.exit.then((code) => {
          h.onExit?.(code, 'run');
          reject(new Error(`${plan.cmd} ${plan.args.join(' ')} exited with ${code}`));
        });
      }, reject);
    });
  })();
  ready.catch(() => undefined);
  return { ready, stop };
}
