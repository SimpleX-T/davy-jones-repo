// Dependency manifest parsing and the known-deprecated list (Requirements 1.5–1.6, Property 8).
// Pure: the server's GitHub client fetches the files and passes their text here.
import { outdatedRatio } from './signals';

export type Ecosystem = 'npm' | 'pypi' | 'cargo' | 'go' | 'maven';

export const MANIFEST_FILES: Record<string, Ecosystem> = {
  'package.json': 'npm',
  'requirements.txt': 'pypi',
  'Cargo.toml': 'cargo',
  'go.mod': 'go',
  'pom.xml': 'maven',
};

/**
 * Packages that are deprecated, unmaintained or superseded upstream. Deliberately conservative:
 * only packages whose maintainers (or registry) declared them dead. Matching is exact, except
 * entries ending in `*` which match by prefix.
 */
export const DEPRECATED_PACKAGES: Record<Ecosystem, readonly string[]> = {
  npm: [
    'request',
    'request-promise',
    'node-sass',
    'tslint',
    'gulp-util',
    'bower',
    'coffee-script',
    'istanbul',
    'jade',
    'nomnom',
    'phantomjs',
    'phantomjs-prebuilt',
    'babel-core',
    'babel-preset-es2015',
    'babel-preset-latest',
    'babel-polyfill',
    'core-js@2',
    'querystring',
    'left-pad',
    'natives',
    'mkdirp-promise',
    'har-validator',
    'uuid@3',
    'node-uuid',
    'react-addons-*',
    '@angular/http',
    'protractor',
    'karma',
    'enzyme',
    'moment',
    'tslint-*',
    'popper.js',
    'gulp-sass@4',
    'sass-loader@7',
    'circular-json',
    'graceful-fs@3',
  ],
  pypi: [
    'nose',
    'distribute',
    'pycrypto',
    'south',
    'sklearn',
    'pep8',
    'pyflakes@0',
    'mock',
    'futures',
    'enum34',
    'typing',
    'flask-script',
    'django-celery',
    'oauth2client',
    'pytest-runner',
    'imp',
    'asyncio',
    'tensorflow-gpu',
  ],
  cargo: [
    'rustc-serialize',
    'error-chain',
    'failure',
    'failure_derive',
    'tempdir',
    'quick-error@1',
    'term',
    'gcc',
    'time@0.1',
    'serde_codegen',
    'clap@2',
    'structopt',
  ],
  go: [
    'github.com/golang/protobuf',
    'github.com/dgrijalva/jwt-go',
    'github.com/pkg/errors',
    'github.com/satori/go.uuid',
    'github.com/golang/lint',
    'golang.org/x/lint',
    'github.com/go-kit/kit/log',
    'gopkg.in/yaml.v1',
    'github.com/coreos/etcd',
  ],
  maven: [
    'log4j:log4j',
    'commons-httpclient:commons-httpclient',
    'junit:junit@3',
    'com.google.code.findbugs:jsr305',
    'javax.servlet:servlet-api',
    'org.codehaus.jackson:*',
    'com.sun.jersey:*',
    'cglib:cglib',
  ],
};

export interface Dependency {
  name: string;
  /** Major version when it could be read (used by `name@major` list entries). */
  major: number | null;
}

const major = (spec: string | undefined): number | null => {
  const m = spec?.match(/(\d+)/);
  return m ? Number(m[1]) : null;
};

export function parsePackageJson(text: string): Dependency[] {
  let json: { dependencies?: Record<string, string>; devDependencies?: Record<string, string> };
  try {
    json = JSON.parse(text);
  } catch {
    return [];
  }
  const all = { ...json.dependencies, ...json.devDependencies };
  return Object.entries(all).map(([name, v]) => ({ name, major: major(String(v)) }));
}

export function parseRequirementsTxt(text: string): Dependency[] {
  return text
    .split('\n')
    .map((l) => l.replace(/#.*/, '').trim())
    .filter((l) => l && !l.startsWith('-'))
    .map((l) => {
      const m = l.match(/^([A-Za-z0-9._-]+)(?:\[.*?\])?\s*(?:[=<>!~]=?\s*([^\s,;]+))?/);
      return m ? { name: m[1]!.toLowerCase(), major: major(m[2]) } : null;
    })
    .filter((d): d is Dependency => d !== null);
}

export function parseCargoToml(text: string): Dependency[] {
  const deps: Dependency[] = [];
  let inDeps = false;
  for (const raw of text.split('\n')) {
    const line = raw.replace(/#.*/, '').trim();
    const section = line.match(/^\[(.+)\]$/);
    if (section) {
      const name = section[1]!.trim();
      inDeps = /(^|\.)(dev-|build-)?dependencies$/.test(name);
      const table = name.match(/(?:^|\.)(?:dev-|build-)?dependencies\.([A-Za-z0-9_-]+)$/);
      if (table) deps.push({ name: table[1]!, major: null });
      continue;
    }
    if (!inDeps) continue;
    const m = line.match(/^([A-Za-z0-9_-]+)\s*=\s*(.*)$/);
    if (m) {
      const version = m[2]!.match(/^"([^"]*)"/)?.[1] ?? m[2]!.match(/version\s*=\s*"([^"]*)"/)?.[1];
      deps.push({ name: m[1]!, major: major(version) });
    }
  }
  return deps;
}

export function parseGoMod(text: string): Dependency[] {
  const deps: Dependency[] = [];
  let inBlock = false;
  for (const raw of text.split('\n')) {
    const line = raw.replace(/\/\/.*/, '').trim();
    if (/^require\s*\($/.test(line)) {
      inBlock = true;
      continue;
    }
    if (inBlock && line === ')') {
      inBlock = false;
      continue;
    }
    const m = (inBlock ? line : line.replace(/^require\s+/, '')).match(/^(\S+)\s+v(\d+)/);
    if (m && (inBlock || /^require\s/.test(line))) deps.push({ name: m[1]!, major: Number(m[2]) });
  }
  return deps;
}

export function parsePomXml(text: string): Dependency[] {
  const deps: Dependency[] = [];
  for (const block of text.match(/<dependency>[\s\S]*?<\/dependency>/g) ?? []) {
    const g = block.match(/<groupId>\s*([^<]+?)\s*<\/groupId>/)?.[1];
    const a = block.match(/<artifactId>\s*([^<]+?)\s*<\/artifactId>/)?.[1];
    const v = block.match(/<version>\s*([^<]+?)\s*<\/version>/)?.[1];
    if (g && a) deps.push({ name: `${g}:${a}`, major: major(v) });
  }
  return deps;
}

const PARSERS: Record<Ecosystem, (text: string) => Dependency[]> = {
  npm: parsePackageJson,
  pypi: parseRequirementsTxt,
  cargo: parseCargoToml,
  go: parseGoMod,
  maven: parsePomXml,
};

export function isDeprecated(ecosystem: Ecosystem, dep: Dependency): boolean {
  return DEPRECATED_PACKAGES[ecosystem].some((entry) => {
    const [name, ver] = entry.split(/@(?=\d+$)/) as [string, string | undefined];
    const nameOk = name.endsWith('*') ? dep.name.startsWith(name.slice(0, -1)) : dep.name === name;
    return nameOk && (ver === undefined || dep.major === Number(ver));
  });
}

export interface ManifestAnalysis {
  total: number;
  outdated: number;
  outdatedNames: string[];
  ratio: number;
  files: string[];
}

/** Parse every given manifest (`{ 'package.json': text, … }`) and compute dep_outdated_ratio. */
export function analyseManifests(files: Record<string, string>): ManifestAnalysis {
  let total = 0;
  const outdatedNames: string[] = [];
  const seen: string[] = [];
  for (const [file, text] of Object.entries(files).sort(([a], [b]) => a.localeCompare(b))) {
    const eco = MANIFEST_FILES[file];
    if (!eco) continue;
    seen.push(file);
    for (const dep of PARSERS[eco](text)) {
      total++;
      if (isDeprecated(eco, dep)) outdatedNames.push(dep.name);
    }
  }
  return {
    total,
    outdated: outdatedNames.length,
    outdatedNames,
    ratio: outdatedRatio(outdatedNames.length, total),
    files: seen,
  };
}
