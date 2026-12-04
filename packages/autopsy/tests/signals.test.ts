import { describe, expect, it } from 'vitest';
import {
  analyseManifests,
  commitFrequencyDecayed,
  detectSignals,
  parseCargoToml,
  parseGoMod,
  parsePomXml,
  parseRequirementsTxt,
  topContributorPct,
  unansweredIssuesRatio,
} from '../src';

describe('README signal detection (Requirement 1.7)', () => {
  it('matches literals case-insensitively and the two patterns', () => {
    expect(detectSignals('This repo has MOVED TO github.com/x. Use foo instead.')).toEqual([
      'moved to',
      'use X instead',
    ]);
    expect(detectSignals('See https://new.example for the rewrite')).toEqual(['see <url>']);
    expect(detectSignals('Acquired by Initech after a DMCA notice')).toEqual([
      'acquired by',
      'DMCA',
    ]);
  });
  it('only searches the first 2000 characters; empty/null → []', () => {
    const pad = 'x'.repeat(1995);
    expect(detectSignals(`${pad} moved to`)).toEqual([]);
    expect(detectSignals(`${'x'.repeat(1991)} moved to`)).toEqual(['moved to']);
    expect(detectSignals(null)).toEqual([]);
  });
});

describe('ratios', () => {
  it('unanswered issues = zero-comment ÷ open; 0 when none (Req 1.9)', () => {
    expect(unansweredIssuesRatio([0, 0, 3, 1])).toBe(0.5);
    expect(unansweredIssuesRatio([])).toBe(0);
  });
  it('top contributor = max ÷ total (Req 1.10)', () => {
    expect(topContributorPct([90, 5, 5])).toBe(0.9);
    expect(topContributorPct([])).toBe(0);
  });
  it('commit decay needs ≥ 26 weeks of history and a non-empty first quarter', () => {
    expect(commitFrequencyDecayed([1, 1, 1])).toBe(false);
    expect(commitFrequencyDecayed([...Array(13).fill(0), ...Array(12).fill(0), 1])).toBe(false);
  });
});

describe('manifests (Requirements 1.5–1.6)', () => {
  it('package.json: dependencies + devDependencies against the deprecated list', () => {
    const a = analyseManifests({
      'package.json': JSON.stringify({
        dependencies: { request: '^2.88.0', express: '^4.0.0', 'react-addons-test-utils': '15' },
        devDependencies: { tslint: '5', vitest: '1' },
      }),
    });
    expect(a).toMatchObject({ total: 5, outdated: 3, ratio: 0.6 });
    expect(a.outdatedNames).toEqual(['request', 'react-addons-test-utils', 'tslint']);
  });
  it('versioned entries match only that major', () => {
    expect(
      analyseManifests({ 'package.json': '{"dependencies":{"uuid":"^3.4.0"}}' }).outdated,
    ).toBe(1);
    expect(
      analyseManifests({ 'package.json': '{"dependencies":{"uuid":"^9.0.0"}}' }).outdated,
    ).toBe(0);
  });
  it('parses requirements.txt, Cargo.toml, go.mod and pom.xml', () => {
    expect(
      parseRequirementsTxt('# c\nnose==1.3.7\nrequests[socks]>=2\n-r other.txt\n').map(
        (d) => d.name,
      ),
    ).toEqual(['nose', 'requests']);
    expect(
      parseCargoToml(
        '[package]\nname="x"\n[dependencies]\nfailure = "0.1"\nserde = { version = "1" }\n[dependencies.tempdir]\nversion="0.3"\n',
      ).map((d) => d.name),
    ).toEqual(['failure', 'serde', 'tempdir']);
    expect(
      parseGoMod(
        'module x\nrequire (\n\tgithub.com/pkg/errors v0.9.1\n\tgolang.org/x/net v0.1.0 // indirect\n)\nrequire github.com/a/b v1.2.0\n',
      ).map((d) => d.name),
    ).toEqual(['github.com/pkg/errors', 'golang.org/x/net', 'github.com/a/b']);
    expect(
      parsePomXml(
        '<dependency><groupId>log4j</groupId><artifactId>log4j</artifactId><version>1.2.17</version></dependency>',
      ).map((d) => d.name),
    ).toEqual(['log4j:log4j']);
  });
  it('no manifests, or only current deps → ratio 0 (Req 1.6, 8.4)', () => {
    expect(analyseManifests({}).ratio).toBe(0);
    expect(
      analyseManifests({ 'README.md': 'x', 'package.json': '{"dependencies":{"zod":"3"}}' }),
    ).toMatchObject({ ratio: 0, files: ['package.json'] });
  });
});
