// Curated showcase datasets: Infamous Wrecks, Lost Startups, and the Hero Pre-Seeded Creature.
// Every showcase wreck has a complete deterministic Autopsy + CharacterTraits so the showcase
// works instantaneously with zero GitHub rate-limit risk, while live GitHub repos run on demand.
import { runAutopsyFromStartup } from '@djr/autopsy';
import {
  mapTraitsFromAutopsy,
  type Autopsy,
  type CharacterTraits,
  type CreatureData,
  type DonorAssignment,
} from '@djr/shared';

export interface ShowcaseEntry {
  owner: string;
  repo: string;
  title: string;
  tagline: string;
  kind: 'wreck' | 'startup';
  language: string;
  stars: number;
  years: string;
  autopsy: Autopsy;
  traits: CharacterTraits;
}

const INFAMOUS_WRECK_DEFS: Array<{
  owner: string;
  repo: string;
  title: string;
  tagline: string;
  language: string;
  stars: number;
  contributors: number;
  years: string;
  autopsy: Autopsy;
}> = [
  {
    owner: 'facebook',
    repo: 'prepack',
    title: 'Facebook Prepack',
    tagline: 'A partial evaluator for JavaScript that dreamed of rewriting bundles at compile time.',
    language: 'JavaScript',
    stars: 14700,
    contributors: 74,
    years: '2017–2021',
    autopsy: {
      repoId: 'facebook/prepack',
      lastCommitSha: 'a01d4f88c2b91e04',
      hash: '7e4c19a2f0b531d8',
      cause: 'Scuttled',
      contributingFactors: ['AbandonedCrew', 'HullRot'],
      seaMetaphor: 'Sank their own ship on purpose',
      evidence: [
        {
          label: 'Archived',
          value: 'true (archived Jun 2021)',
          sourceUrl: 'https://github.com/facebook/prepack',
        },
        {
          label: 'Last commit',
          value: '2021-06-15',
          sourceUrl: 'https://github.com/facebook/prepack/commits',
        },
        {
          label: 'Stars',
          value: '14,700',
          sourceUrl: 'https://github.com/facebook/prepack/stargazers',
        },
        {
          label: 'Open issues',
          value: '348 open, 72% unanswered',
          sourceUrl: 'https://github.com/facebook/prepack/issues',
        },
        {
          label: 'Crew',
          value: '74 contributors',
          sourceUrl: 'https://github.com/facebook/prepack/graphs/contributors',
        },
      ],
      dates: {
        created: '2017-04-28T00:00:00.000Z',
        lastPush: '2021-06-15T00:00:00.000Z',
        lastCommit: '2021-06-15T00:00:00.000Z',
        diedAt: '2021-06-15T00:00:00.000Z',
      },
      confidence: 'high',
    },
  },
  {
    owner: 'bower',
    repo: 'bower',
    title: 'Bower',
    tagline: 'The front-end package manager that sailed the early web before npm swallowed the sea.',
    language: 'JavaScript',
    stars: 15100,
    contributors: 215,
    years: '2012–2020',
    autopsy: {
      repoId: 'bower/bower',
      lastCommitSha: '5c8e12b7d40a319f',
      hash: '2b9a40e8d1c735f4',
      cause: 'AbandonedForNewVessel',
      contributingFactors: ['HullRot', 'AbandonedCrew'],
      seaMetaphor: 'Jumped ship for a younger vessel',
      evidence: [
        {
          label: 'README notice',
          value: 'Recommend migrating to Yarn and Webpack',
          sourceUrl: 'https://github.com/bower/bower#readme',
        },
        {
          label: 'Last commit',
          value: '2020-08-19',
          sourceUrl: 'https://github.com/bower/bower/commits',
        },
        {
          label: 'Stars',
          value: '15,100',
          sourceUrl: 'https://github.com/bower/bower/stargazers',
        },
        {
          label: 'Crew',
          value: '215 contributors',
          sourceUrl: 'https://github.com/bower/bower/graphs/contributors',
        },
      ],
      dates: {
        created: '2012-09-05T00:00:00.000Z',
        lastPush: '2020-08-19T00:00:00.000Z',
        lastCommit: '2020-08-19T00:00:00.000Z',
        diedAt: '2020-08-19T00:00:00.000Z',
      },
      confidence: 'high',
    },
  },
  {
    owner: 'atom',
    repo: 'atom',
    title: 'Atom Editor',
    tagline: 'The hackable text editor for the 21st century — scuttled in favor of VS Code.',
    language: 'JavaScript',
    stars: 60400,
    contributors: 488,
    years: '2012–2022',
    autopsy: {
      repoId: 'atom/atom',
      lastCommitSha: 'd8f11e42c0b9a77e',
      hash: '9f3e12c8a4b076d2',
      cause: 'Scuttled',
      contributingFactors: ['Mutiny'],
      seaMetaphor: 'Sank their own ship on purpose',
      evidence: [
        {
          label: 'Archived',
          value: 'true (sunset Dec 2022)',
          sourceUrl: 'https://github.com/atom/atom',
        },
        {
          label: 'Last commit',
          value: '2022-12-15',
          sourceUrl: 'https://github.com/atom/atom/commits',
        },
        {
          label: 'Stars',
          value: '60,400',
          sourceUrl: 'https://github.com/atom/atom/stargazers',
        },
        {
          label: 'Crew',
          value: '488 contributors',
          sourceUrl: 'https://github.com/atom/atom/graphs/contributors',
        },
        {
          label: 'Active forks',
          value: 'Pulsar Edit sailed on after sunset',
          sourceUrl: 'https://github.com/atom/atom/network/members',
        },
      ],
      dates: {
        created: '2012-01-20T00:00:00.000Z',
        lastPush: '2022-12-15T00:00:00.000Z',
        lastCommit: '2022-12-15T00:00:00.000Z',
        diedAt: '2022-12-15T00:00:00.000Z',
      },
      confidence: 'high',
    },
  },
  {
    owner: 'googlearchive',
    repo: 'code-prettify',
    title: 'Google Code Prettify',
    tagline: 'Once painted syntax across half the internet; left to rust in the archive bay.',
    language: 'JavaScript',
    stars: 7600,
    contributors: 42,
    years: '2011–2020',
    autopsy: {
      repoId: 'googlearchive/code-prettify',
      lastCommitSha: '453bd5f7576a8c12',
      hash: '4c81e0a3b9d257f6',
      cause: 'Scuttled',
      contributingFactors: ['HullRot'],
      seaMetaphor: 'Sank their own ship on purpose',
      evidence: [
        {
          label: 'Archived',
          value: 'true (archived Apr 2020)',
          sourceUrl: 'https://github.com/googlearchive/code-prettify',
        },
        {
          label: 'Last commit',
          value: '2020-04-06',
          sourceUrl: 'https://github.com/googlearchive/code-prettify/commits',
        },
        {
          label: 'Stars',
          value: '7,600',
          sourceUrl: 'https://github.com/googlearchive/code-prettify/stargazers',
        },
        {
          label: 'Crew',
          value: '42 contributors',
          sourceUrl: 'https://github.com/googlearchive/code-prettify/graphs/contributors',
        },
      ],
      dates: {
        created: '2011-05-01T00:00:00.000Z',
        lastPush: '2020-04-06T00:00:00.000Z',
        lastCommit: '2020-04-06T00:00:00.000Z',
        diedAt: '2020-04-06T00:00:00.000Z',
      },
      confidence: 'high',
    },
  },
  {
    owner: 'airbnb',
    repo: 'enzyme',
    title: 'Airbnb Enzyme',
    tagline: 'Tested a million React components before React 18 tore its rigging apart.',
    language: 'JavaScript',
    stars: 20100,
    contributors: 390,
    years: '2015–2021',
    autopsy: {
      repoId: 'airbnb/enzyme',
      lastCommitSha: 'b3c91a04e2f7891a',
      hash: '6d2f88c1e4a905b3',
      cause: 'HullRot',
      contributingFactors: ['AbandonedCrew'],
      seaMetaphor: 'Rotted from the inside',
      evidence: [
        {
          label: 'Last commit',
          value: '2021-12-03',
          sourceUrl: 'https://github.com/airbnb/enzyme/commits',
        },
        {
          label: 'Open issues',
          value: '512 open, 68% unanswered',
          sourceUrl: 'https://github.com/airbnb/enzyme/issues',
        },
        {
          label: 'Stars',
          value: '20,100',
          sourceUrl: 'https://github.com/airbnb/enzyme/stargazers',
        },
        {
          label: 'Crew',
          value: '390 contributors',
          sourceUrl: 'https://github.com/airbnb/enzyme/graphs/contributors',
        },
      ],
      dates: {
        created: '2015-11-10T00:00:00.000Z',
        lastPush: '2021-12-03T00:00:00.000Z',
        lastCommit: '2021-12-03T00:00:00.000Z',
        diedAt: '2021-12-03T00:00:00.000Z',
      },
      confidence: 'high',
    },
  },
];

export const SHOWCASE_WRECKS: ShowcaseEntry[] = INFAMOUS_WRECK_DEFS.map((w) => ({
  owner: w.owner,
  repo: w.repo,
  title: w.title,
  tagline: w.tagline,
  kind: 'wreck',
  language: w.language,
  stars: w.stars,
  years: w.years,
  autopsy: w.autopsy,
  traits: mapTraitsFromAutopsy({
    autopsy: w.autopsy,
    language: w.language,
    stars: w.stars,
    contributors: w.contributors,
  }),
}));

interface StartupDef {
  slug: string;
  name: string;
  tagline: string;
  pitch: string;
  years: string;
  causeOfFailure: string;
  language: string;
  fundingStarsEquivalent: number;
  sources: string[];
}

const LOST_STARTUP_DEFS: StartupDef[] = [
  {
    slug: 'quibi',
    name: 'Quibi',
    tagline: '$1.75B mobile-only 10-minute cinema that sank in six months.',
    pitch: 'Quick-bites mobile streaming platform with Turnstyle vertical/horizontal video rotation.',
    years: '2018-2020',
    causeOfFailure: 'Ran out of funding and shut down after 6 months in a pandemic storm.',
    language: 'Swift',
    fundingStarsEquivalent: 17500,
    sources: ['https://en.wikipedia.org/wiki/Quibi'],
  },
  {
    slug: 'vine',
    name: 'Vine',
    tagline: 'Six-second looping video magic shut down by its parent flagship.',
    pitch: 'Six-second looping mobile video creation and discovery network.',
    years: '2012-2017',
    causeOfFailure: 'Shut down by parent company acquisition and strategic pivot.',
    language: 'Ruby',
    fundingStarsEquivalent: 25000,
    sources: ['https://en.wikipedia.org/wiki/Vine_(service)'],
  },
  {
    slug: 'juicero',
    name: 'Juicero',
    tagline: 'A $400 Wi-Fi DRM juice press defeated by bare human hands.',
    pitch: 'IoT Wi-Fi-connected cold-press juicer using QR-verified subscription produce packs.',
    years: '2013-2017',
    causeOfFailure: 'Ran out of funding after reporters squeezed the bags by hand.',
    language: 'C++',
    fundingStarsEquivalent: 1200,
    sources: ['https://en.wikipedia.org/wiki/Juicero'],
  },
  {
    slug: 'pebble',
    name: 'Pebble',
    tagline: 'Beloved e-paper smartwatch swallowed whole by acquisition.',
    pitch: 'Open-SDK e-paper smartwatch with week-long battery and developer watchface store.',
    years: '2012-2016',
    causeOfFailure: 'Shut down after Fitbit acquisition absorbed the hardware line.',
    language: 'C',
    fundingStarsEquivalent: 10300,
    sources: ['https://en.wikipedia.org/wiki/Pebble_(watch)'],
  },
  {
    slug: 'stadia',
    name: 'Google Stadia',
    tagline: 'Cloud-streamed AAA gaming sunk by its own admiral.',
    pitch: 'Zero-download cloud game streaming platform directly in Chrome.',
    years: '2019-2023',
    causeOfFailure: 'Shut down by Google in January 2023 after missing user targets.',
    language: 'Go',
    fundingStarsEquivalent: 8400,
    sources: ['https://en.wikipedia.org/wiki/Google_Stadia'],
  },
];

export const SHOWCASE_STARTUPS: ShowcaseEntry[] = LOST_STARTUP_DEFS.map((s) => {
  const autopsy = runAutopsyFromStartup({
    name: s.name,
    pitch: s.pitch,
    years: s.years,
    cause: s.causeOfFailure.toLowerCase().includes('funding') ? 'Storm' : 'TheNavy',
    notes: s.causeOfFailure,
    sources: s.sources,
  });
  const normalizedAutopsy: Autopsy = {
    ...autopsy,
    repoId: `startup/${s.slug}`,
  };
  return {
    owner: 'startup',
    repo: s.slug,
    title: s.name,
    tagline: s.tagline,
    kind: 'startup',
    language: s.language,
    stars: s.fundingStarsEquivalent,
    years: s.years,
    autopsy: normalizedAutopsy,
    traits: mapTraitsFromAutopsy({
      autopsy: normalizedAutopsy,
      language: s.language,
      stars: s.fundingStarsEquivalent,
      contributors: 18,
    }),
  };
});

export function findShowcaseEntry(repoId: string): ShowcaseEntry | null {
  const target = repoId.toLowerCase();
  return (
    SHOWCASE_WRECKS.find((w) => `${w.owner}/${w.repo}`.toLowerCase() === target) ??
    SHOWCASE_STARTUPS.find((s) => `${s.owner}/${s.repo}`.toLowerCase() === target) ??
    null
  );
}

// ─── Hero Pre-Seeded Creature (works instantaneously in Act IV & V) ─────────

export const HERO_CREATURE_ID = 'creature-showcase-prepack';

function makeDonor(
  organ: DonorAssignment['organ'],
  repoId: string,
  primaryLanguage: string,
  lastCommitYear: number,
  spdxLicense: string,
  semanticDistance: number,
  hash: string,
): DonorAssignment {
  const autopsy: Autopsy = {
    repoId,
    lastCommitSha: hash,
    hash,
    cause: 'LoneSailor',
    contributingFactors: [],
    seaMetaphor: 'Starved alone at the wheel',
    evidence: [],
    dates: {
      created: `${lastCommitYear - 2}-01-01T00:00:00.000Z`,
      lastPush: `${lastCommitYear}-06-01T00:00:00.000Z`,
      lastCommit: `${lastCommitYear}-06-01T00:00:00.000Z`,
    },
    confidence: 'high',
  };
  return {
    organ,
    repoId,
    repoName: repoId.split('/')[1] ?? repoId,
    primaryLanguage,
    lastCommitYear,
    spdxLicense,
    semanticDistance,
    characterTraits: mapTraitsFromAutopsy({ autopsy, language: primaryLanguage, stars: 180, contributors: 3 }),
  };
}

const HERO_DONORS: DonorAssignment[] = [
  makeDonor('Face', 'tidal-labs/tide-charts-ui', 'TypeScript', 2020, 'MIT', 0.91, '1122334455667788'),
  makeDonor('Heart', 'clockwork-vault/sqlite-journal', 'JavaScript', 2019, 'Apache-2.0', 0.88, '2233445566778899'),
  makeDonor('Voice', 'brass-choir/morse-synth', 'JavaScript', 2018, 'ISC', 0.94, '33445566778899aa'),
  makeDonor('Arms', 'storm-watch/barometer-feed', 'Python', 2019, 'MIT', 0.89, '445566778899aabb'),
];

const HERO_APP_TSX = `// ORGAN: Face | DONOR: tidal-labs/tide-charts-ui (MIT)
// SKELETON: facebook/prepack — partial evaluator reborn as an absurd Storm-Tide Code Oracle
import React, { useMemo, useState } from 'react';
import { foldExpression } from './brain';
import { useLedger } from './heart';
import { speakMorse } from './voice';

const SAMPLES = [
  'const tide = 6 * 7; const wind = 14 + 9; tide + wind',
  'const crew = 48 / 4; const rations = crew * 3; rations - 5',
  'const depth = 120 * 2; const pressure = depth / 8; pressure + 12',
];

export default function App() {
  const [code, setCode] = useState(SAMPLES[0]);
  const [stormPressure, setStormPressure] = useState(988);
  const { entries, record, clear } = useLedger();
  const [voiceActive, setVoiceActive] = useState(false);

  const folded = useMemo(() => foldExpression(code, stormPressure), [code, stormPressure]);

  const handleEvaluate = () => {
    record({ expression: code, result: folded.summary, pressure: stormPressure });
    setVoiceActive(true);
    speakMorse(folded.summary, () => setVoiceActive(false));
  };

  return (
    <div style={{
      minHeight: '100vh',
      background: 'radial-gradient(circle at 50% 0%, #162238, #060910 75%)',
      color: '#e6edf7',
      fontFamily: 'Georgia, serif',
      padding: '24px',
      boxSizing: 'border-box',
    }}>
      <header style={{ borderBottom: '1px solid #2b3c58', paddingBottom: '14px', marginBottom: '20px' }}>
        <div style={{ fontSize: '11px', letterSpacing: '0.2em', textTransform: 'uppercase', color: '#4dffd2' }}>
          Resurrected Creature · Prepack × Barometer × Morse Synth
        </div>
        <h1 style={{ margin: '6px 0 4px', fontSize: '26px', color: '#f5d284' }}>
          The Storm-Tide Code Oracle
        </h1>
        <p style={{ margin: 0, color: '#9ab0c8', fontSize: '14px' }}>
          Partially folds JavaScript constants weighted by live barometric storm pressure, and sings the verdict in Morse code.
        </p>
      </header>

      <div style={{ display: 'grid', gap: '16px', maxWidth: '720px' }}>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          {SAMPLES.map((s, i) => (
            <button
              key={i}
              type="button"
              onClick={() => setCode(s)}
              style={{
                background: code === s ? '#1e3a5f' : '#101827',
                color: '#d7e6f5',
                border: '1px solid #385075',
                borderRadius: '6px',
                padding: '6px 12px',
                cursor: 'pointer',
                fontSize: '12px',
              }}
            >
              Incantation #{i + 1}
            </button>
          ))}
        </div>

        <textarea
          aria-label="Expression to fold"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          rows={3}
          style={{
            width: '100%',
            boxSizing: 'border-box',
            background: '#0a101d',
            color: '#9ee8ff',
            border: '1px solid #2d4363',
            borderRadius: '8px',
            padding: '12px',
            fontFamily: 'ui-monospace, monospace',
            fontSize: '14px',
          }}
        />

        <label style={{ display: 'flex', alignItems: 'center', gap: '12px', fontSize: '13px', color: '#b4c6dc' }}>
          <span>Barometric Pressure: <strong>{stormPressure} hPa</strong> ({stormPressure < 995 ? 'Gale' : 'Calm'})</span>
          <input
            type="range"
            min={960}
            max={1030}
            value={stormPressure}
            onChange={(e) => setStormPressure(Number(e.target.value))}
            style={{ flex: 1 }}
          />
        </label>

        <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
          <button
            type="button"
            onClick={handleEvaluate}
            style={{
              background: 'linear-gradient(135deg, #0077cc, #00aaff)',
              color: '#04101d',
              fontWeight: 700,
              border: 'none',
              borderRadius: '6px',
              padding: '10px 18px',
              cursor: 'pointer',
              fontSize: '14px',
            }}
          >
            {voiceActive ? 'Transmitting Morse…' : 'Fold & Broadcast'}
          </button>
          <span style={{ fontFamily: 'ui-monospace, monospace', fontSize: '13px', color: '#4dffd2' }}>
            Output: {folded.summary}
          </span>
        </div>

        <section style={{ background: 'rgba(8,14,24,0.85)', border: '1px solid #22324c', borderRadius: '8px', padding: '14px' }}>
          <div style={{ fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.14em', color: '#8ba4c0', marginBottom: '8px' }}>
            Prepack Residual Reduction
          </div>
          <pre style={{ margin: 0, fontFamily: 'ui-monospace, monospace', fontSize: '13px', color: '#f5d284', whiteSpace: 'pre-wrap' }}>
            {folded.residual}
          </pre>
        </section>

        <section style={{ background: 'rgba(8,14,24,0.85)', border: '1px solid #22324c', borderRadius: '8px', padding: '14px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
            <span style={{ fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.14em', color: '#8ba4c0' }}>
              Ship&apos;s Ledger ({entries.length})
            </span>
            {entries.length > 0 && (
              <button
                type="button"
                onClick={clear}
                style={{ background: 'none', border: 'none', color: '#8ba4c0', cursor: 'pointer', fontSize: '12px' }}
              >
                Clear
              </button>
            )}
          </div>
          {entries.length === 0 ? (
            <p style={{ margin: 0, color: '#6b7e96', fontSize: '13px', fontStyle: 'italic' }}>
              Press &ldquo;Fold &amp; Broadcast&rdquo; to etch a verdict into the ledger.
            </p>
          ) : (
            <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: '6px' }}>
              {entries.map((entry, idx) => (
                <li key={idx} style={{ fontSize: '12px', fontFamily: 'ui-monospace, monospace', color: '#c6d6e8' }}>
                  [{entry.pressure} hPa] {entry.result}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
`;

const HERO_BRAIN_TS = `// ORGAN: Brain | DONOR: facebook/prepack (MIT) — constant-folding partial evaluator
export interface FoldResult {
  residual: string;
  summary: string;
}

export function foldExpression(source: string, pressureHpa: number): FoldResult {
  const env: Record<string, number> = {};
  const lines = source
    .split(/[;\\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const evalArith = (expr: string): number => {
    const substituted = expr.replace(/\\b[a-zA-Z_]\\w*\\b/g, (id) =>
      id in env ? String(env[id]) : '0',
    );
    const tokens = substituted.match(/\\d+(?:\\.\\d+)?|[+\\-*/]/g) ?? [];
    if (!tokens.length) return 0;
    let acc = Number(tokens[0] ?? 0);
    for (let i = 1; i < tokens.length; i += 2) {
      const op = tokens[i];
      const rhs = Number(tokens[i + 1] ?? 0);
      if (op === '+') acc += rhs;
      else if (op === '-') acc -= rhs;
      else if (op === '*') acc *= rhs;
      else if (op === '/' && rhs !== 0) acc /= rhs;
    }
    return Math.round(acc * 100) / 100;
  };

  let last = 0;
  const steps: string[] = [];
  for (const line of lines) {
    const decl = line.match(/^(?:const|let|var)\\s+([a-zA-Z_]\\w*)\\s*=\\s*(.+)$/);
    if (decl) {
      const val = evalArith(decl[2]!);
      env[decl[1]!] = val;
      steps.push(\`// folded \${decl[1]} -> \${val}\`);
      last = val;
    } else {
      last = evalArith(line);
      steps.push(\`export const verdict = \${last};\`);
    }
  }
  const stormDrift = Number(((1013 - pressureHpa) * 0.25).toFixed(2));
  const adjusted = Number((last + stormDrift).toFixed(2));
  steps.push(\`// barometric drift (\${pressureHpa} hPa): \${stormDrift >= 0 ? '+' : ''}\${stormDrift}\`);
  steps.push(\`// final oracle constant: \${adjusted}\`);
  return {
    residual: steps.join('\\n'),
    summary: \`FOLDED \${adjusted} (STORM DRIFT \${stormDrift >= 0 ? '+' : ''}\${stormDrift})\`,
  };
}
`;

const HERO_HEART_TS = `// ORGAN: Heart | DONOR: clockwork-vault/sqlite-journal (Apache-2.0) — persistent ledger
import { useState } from 'react';

export interface LedgerEntry {
  expression: string;
  result: string;
  pressure: number;
}

export function useLedger() {
  const [entries, setEntries] = useState<LedgerEntry[]>([]);
  return {
    entries,
    record: (entry: LedgerEntry) => setEntries((prev) => [entry, ...prev].slice(0, 8)),
    clear: () => setEntries([]),
  };
}
`;

const HERO_VOICE_TS = `// ORGAN: Voice | DONOR: brass-choir/morse-synth (ISC) — Web Audio Morse emitter
export function speakMorse(text: string, onDone?: () => void): void {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) {
      onDone?.();
      return;
    }
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const pulses = Math.min(8, Math.max(3, text.length % 7 + 3));
    for (let i = 0; i < pulses; i++) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = 540 + (i % 3) * 60;
      gain.gain.setValueAtTime(0.001, now + i * 0.14);
      gain.gain.linearRampToValueAtTime(0.06, now + i * 0.14 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.14 + 0.1);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now + i * 0.14);
      osc.stop(now + i * 0.14 + 0.11);
    }
    setTimeout(() => {
      void ctx.close();
      onDone?.();
    }, pulses * 150 + 120);
  } catch {
    onDone?.();
  }
}
`;

export function buildHeroCreature(sessionId = 'showcase-prepack'): CreatureData {
  const prepack = SHOWCASE_WRECKS[0]!;
  return {
    creatureId: HERO_CREATURE_ID,
    sessionId,
    runtime: 'sandpack',
    autopsy: prepack.autopsy,
    characterTraits: prepack.traits,
    donors: HERO_DONORS,
    fusionPlan: {
      creatureConcept:
        'The Storm-Tide Code Oracle: Facebook Prepack’s constant-folding brain fused with a tide-chart UI, a ship’s ledger heart, a barometric pressure feed, and a Morse code audio synthesizer.',
      runtime: 'sandpack',
      smokeCheck: 'Renders the Storm-Tide Code Oracle heading and folds an expression on button click.',
      files: [
        {
          path: 'src/App.tsx',
          organ: 'Face',
          donorId: 'tidal-labs/tide-charts-ui',
          donorFilePaths: ['src/components/TidePanel.tsx'],
        },
        {
          path: 'src/brain.ts',
          organ: 'Brain',
          donorId: 'facebook/prepack',
          donorFilePaths: ['src/evaluators/BinaryExpression.js'],
        },
        {
          path: 'src/heart.ts',
          organ: 'Heart',
          donorId: 'clockwork-vault/sqlite-journal',
          donorFilePaths: ['src/journal.ts'],
        },
        {
          path: 'src/voice.ts',
          organ: 'Voice',
          donorId: 'brass-choir/morse-synth',
          donorFilePaths: ['src/morse.js'],
        },
      ],
    },
    sourceFiles: [
      {
        path: 'src/App.tsx',
        content: HERO_APP_TSX,
        primaryOrgan: 'Face',
        provenanceRegions: [
          {
            startLine: 1,
            endLine: 145,
            organ: 'Face',
            donorRepo: 'tidal-labs/tide-charts-ui',
            donorFilePath: 'src/components/TidePanel.tsx',
            spdxLicense: 'MIT',
          },
        ],
      },
      {
        path: 'src/brain.ts',
        content: HERO_BRAIN_TS,
        primaryOrgan: 'Brain',
        provenanceRegions: [
          {
            startLine: 1,
            endLine: 55,
            organ: 'Brain',
            donorRepo: 'facebook/prepack',
            donorFilePath: 'src/evaluators/BinaryExpression.js',
            spdxLicense: 'MIT',
          },
        ],
      },
      {
        path: 'src/heart.ts',
        content: HERO_HEART_TS,
        primaryOrgan: 'Heart',
        provenanceRegions: [
          {
            startLine: 1,
            endLine: 18,
            organ: 'Heart',
            donorRepo: 'clockwork-vault/sqlite-journal',
            donorFilePath: 'src/journal.ts',
            spdxLicense: 'Apache-2.0',
          },
        ],
      },
      {
        path: 'src/voice.ts',
        content: HERO_VOICE_TS,
        primaryOrgan: 'Voice',
        provenanceRegions: [
          {
            startLine: 1,
            endLine: 34,
            organ: 'Voice',
            donorRepo: 'brass-choir/morse-synth',
            donorFilePath: 'src/morse.js',
            spdxLicense: 'ISC',
          },
        ],
      },
    ],
    awakeningSession: {
      sessionId,
      creatureId: HERO_CREATURE_ID,
      runtime: 'sandpack',
      currentRound: 2,
      currentMilestone: 'speaking',
      maxRounds: 5,
      status: 'complete',
      repairHistory: [
        {
          round: 1,
          errorBundle: {
            round: 1,
            bundlerErrors: [],
            runtimeExceptions: [
              {
                message: 'AudioContext suspended before user gesture',
                type: 'uncaught',
              },
            ],
            consoleErrors: [],
            smokeCheckFailures: [],
            captureUnavailable: [],
          },
          patch: {
            entries: [
              {
                path: 'src/voice.ts',
                content: HERO_VOICE_TS,
                reason: 'Wrap AudioContext creation inside try/catch with safe callback fallback.',
              },
            ],
          },
          narrationText: 'Voice... caught in throat. Wrapped voice in iron. Voice sings now.',
          milestoneReached: 'standing',
        },
        {
          round: 2,
          errorBundle: {
            round: 2,
            bundlerErrors: [],
            runtimeExceptions: [],
            consoleErrors: [],
            smokeCheckFailures: [],
            captureUnavailable: [],
          },
          patch: null,
          narrationText: 'FOLDED 65. I was pieces. Dead things. Now I stand, and I speak.',
          milestoneReached: 'speaking',
        },
      ],
    },
  };
}

// ─── Tailored Showcase Creatures (for Lost Startups & non-Prepack fallback) ─

interface ShowcaseBlueprint {
  title: string;
  subtitle: string;
  concept: string;
  accent: string;
  buttonLabel: string;
  metricLabel: string;
  metricUnit: string;
  metricMin: number;
  metricMax: number;
  metricDefault: number;
  presets: Array<{ label: string; prompt: string }>;
  verdictPrefix: string;
}

const SHOWCASE_BLUEPRINTS: Record<string, ShowcaseBlueprint> = {
  'startup/quibi': {
    title: 'Quibi Reborn — The Turnstile Pocket Cinema',
    subtitle: 'Rotates 6-second micro-drama scripts between Portrait & Landscape while scoring dramatic tension in Morse.',
    concept:
      'The Turnstile Pocket Cinema: Quibi’s short-form mobile cinema resurrected with a live orientation-flipping storyboard, dramatic tension dial, and brass theatre-chime synthesizer.',
    accent: '#ff6b9d',
    buttonLabel: 'Roll 6-Second Take',
    metricLabel: 'Turnstile Rotation',
    metricUnit: 'deg',
    metricMin: 0,
    metricMax: 90,
    metricDefault: 45,
    presets: [
      { label: 'Pilot Episode', prompt: 'A $1.75B yacht hits an iceberg of vertical video.' },
      { label: 'Cliffhanger', prompt: 'Rotate the phone! The villain only exists in landscape.' },
      { label: 'Director Cut', prompt: 'Six seconds left before the subscription expires.' },
    ],
    verdictPrefix: 'TAKE ROLLED',
  },
  'startup/vine': {
    title: 'Vine Reborn — The Six-Second Loop Loom',
    subtitle: 'Weaves hypnotic 6-second beat loops and remixes punchlines with zero algorithmic feed.',
    concept:
      'The Six-Second Loop Loom: Vine’s iconic 6-second creative constraint fused with a live Web Audio step-beat synthesizer and remix ledger.',
    accent: '#00e6a8',
    buttonLabel: 'Loop 6s Reel',
    metricLabel: 'Loop Tempo',
    metricUnit: 'BPM',
    metricMin: 70,
    metricMax: 160,
    metricDefault: 118,
    presets: [
      { label: 'Classic Loop', prompt: 'Do it for the Vine — 6 beats, 1 unforgettable punchline.' },
      { label: 'Remix Cut', prompt: 'Jump-cut every 0.75 seconds until the crowd cheers.' },
      { label: 'Ghost Reel', prompt: 'Resurrected from 2017 archive tape with fresh chords.' },
    ],
    verdictPrefix: 'LOOPED',
  },
  'startup/juicero': {
    title: 'Juicero Reborn — The Un-DRM’d Hand-Press Oracle',
    subtitle: 'Calculates exact bare-hand squeeze force vs. $400 Wi-Fi DRM pack verification (always approves!).',
    concept:
      'The Un-DRM’d Hand-Press Oracle: Juicero’s infamous Wi-Fi juice press liberated with a manual grip-force calculator, QR-bypass ledger, and celebratory chime.',
    accent: '#7cff5b',
    buttonLabel: 'Squeeze By Hand',
    metricLabel: 'Bare-Hand Grip Force',
    metricUnit: 'N',
    metricMin: 20,
    metricMax: 400,
    metricDefault: 185,
    presets: [
      { label: 'Kale Pack', prompt: 'Bypass Wi-Fi QR check; extract 240ml cold-pressed kale.' },
      { label: 'Expired Pouch', prompt: 'DRM says no — two human hands say delicious.' },
      { label: 'Citrus Press', prompt: 'Zero cloud servers required for orange juice.' },
    ],
    verdictPrefix: 'PRESSED',
  },
  'startup/pebble': {
    title: 'Pebble Reborn — The E-Ink Tide Watch',
    subtitle: 'High-contrast 1-bit e-paper watchface designer with week-long battery simulation and tactile chirps.',
    concept:
      'The E-Ink Tide Watch: Pebble’s beloved open-SDK e-paper smartwatch revived with a live monochrome watchface composer, 7-day battery estimator, and piezo beep voice.',
    accent: '#4dffd2',
    buttonLabel: 'Flash Watchface',
    metricLabel: 'Refresh Cadence',
    metricUnit: 'sec',
    metricMin: 1,
    metricMax: 60,
    metricDefault: 15,
    presets: [
      { label: 'Tide Dial', prompt: 'HIGH TIDE 14:20 · BATTERY 94% · 6 DAYS LEFT' },
      { label: 'Hacker Mono', prompt: 'COMMITS: 42 · BUILD: GREEN · SUNLIGHT READABLE' },
      { label: 'Lighthouse', prompt: 'FOG HORN READY · NO CHARGER NEEDED ALL WEEK' },
    ],
    verdictPrefix: 'FLASHED',
  },
  'startup/stadia': {
    title: 'Stadia Reborn — The Local-First Arcade Cabinet',
    subtitle: 'Zero-latency local browser arcade controller testbed that keeps your saves even when the cloud sinks.',
    concept:
      'The Local-First Arcade Cabinet: Google Stadia’s instant-play vision stitched onto a local browser state ledger, frame-latency simulator, and retro arcade synth.',
    accent: '#ff8a4c',
    buttonLabel: 'Insert Coin & Play',
    metricLabel: 'Simulated Ping',
    metricUnit: 'ms',
    metricMin: 1,
    metricMax: 120,
    metricDefault: 12,
    presets: [
      { label: 'Speedrun', prompt: '0ms local render — no cloud server can shut this down.' },
      { label: 'Couch Co-op', prompt: 'Save file exported straight to your ship ledger.' },
      { label: 'Boss Rush', prompt: '60 FPS locked inside a single browser tab.' },
    ],
    verdictPrefix: 'PLAYABLE',
  },
};

export function showcaseCreatureIdFor(repoId: string): string {
  const norm = repoId.toLowerCase();
  if (norm === 'facebook/prepack') return HERO_CREATURE_ID;
  return `creature-showcase-${norm.replace(/[^a-z0-9]+/g, '-')}`;
}

export function buildShowcaseCreature(repoId: string, sessionId = 'showcase'): CreatureData {
  const norm = repoId.toLowerCase();
  if (norm === 'facebook/prepack') return buildHeroCreature(sessionId);
  const entry = findShowcaseEntry(norm) ?? SHOWCASE_WRECKS[0]!;
  const creatureId = showcaseCreatureIdFor(`${entry.owner}/${entry.repo}`);
  const bp: ShowcaseBlueprint = SHOWCASE_BLUEPRINTS[`${entry.owner}/${entry.repo}`.toLowerCase()] ?? {
    title: `${entry.title} Reborn — The Salvaged Vessel`,
    subtitle: `${entry.tagline} Rebuilt from donor parts into a live interactive browser instrument.`,
    concept: `${entry.title} Reborn: ${entry.tagline} Stitched with a live UI face, ship’s ledger heart, and Web Audio beacon voice.`,
    accent: '#4dffd2',
    buttonLabel: 'Ignite Salvaged Engine',
    metricLabel: 'Coil Charge',
    metricUnit: '%',
    metricMin: 10,
    metricMax: 100,
    metricDefault: 72,
    presets: [
      { label: 'Hull Check', prompt: `Reviving ${entry.title} (${entry.years}) from the deep.` },
      { label: 'Donor Graft', prompt: 'All stitched organs reporting nominal voltage.' },
      { label: 'Full Steam', prompt: `${entry.title} lives again inside the sandbox.` },
    ],
    verdictPrefix: 'ALIVE',
  };

  const appCode = `// ORGAN: Face | DONOR: tidal-labs/tide-charts-ui (MIT)
// SKELETON: ${entry.owner}/${entry.repo} — ${bp.title}
import React, { useMemo, useState } from 'react';
import { evaluatePulse } from './brain';
import { useLedger } from './heart';
import { speakMorse } from './voice';

const PRESETS = ${JSON.stringify(bp.presets, null, 2)};

export default function App() {
  const [input, setInput] = useState(PRESETS[0].prompt);
  const [metric, setMetric] = useState(${bp.metricDefault});
  const { entries, record, clear } = useLedger();
  const [singing, setSinging] = useState(false);

  const output = useMemo(() => evaluatePulse(input, metric), [input, metric]);

  const handleRun = () => {
    record({ expression: input, result: output.summary, pressure: metric });
    setSinging(true);
    speakMorse(output.summary, () => setSinging(false));
  };

  return (
    <div style={{
      minHeight: '100vh',
      background: 'radial-gradient(circle at 50% 0%, #152136, #060910 75%)',
      color: '#e8eef7',
      fontFamily: 'Georgia, serif',
      padding: '24px',
      boxSizing: 'border-box',
    }}>
      <header style={{ borderBottom: '1px solid #2b3c58', paddingBottom: '14px', marginBottom: '20px' }}>
        <div style={{ fontSize: '11px', letterSpacing: '0.2em', textTransform: 'uppercase', color: '${bp.accent}' }}>
          Resurrected Creature · ${entry.title} × Donor Organs
        </div>
        <h1 style={{ margin: '6px 0 4px', fontSize: '26px', color: '#f5d284' }}>
          ${bp.title}
        </h1>
        <p style={{ margin: 0, color: '#9ab0c8', fontSize: '14px' }}>
          ${bp.subtitle}
        </p>
      </header>

      <div style={{ display: 'grid', gap: '16px', maxWidth: '720px' }}>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          {PRESETS.map((p, i) => (
            <button
              key={i}
              type="button"
              onClick={() => setInput(p.prompt)}
              style={{
                background: input === p.prompt ? '#1e3a5f' : '#101827',
                color: '#d7e6f5',
                border: '1px solid #385075',
                borderRadius: '6px',
                padding: '6px 12px',
                cursor: 'pointer',
                fontSize: '12px',
              }}
            >
              {p.label}
            </button>
          ))}
        </div>

        <textarea
          aria-label="Creature prompt"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          rows={3}
          style={{
            width: '100%',
            boxSizing: 'border-box',
            background: '#0a101d',
            color: '#9ee8ff',
            border: '1px solid #2d4363',
            borderRadius: '8px',
            padding: '12px',
            fontFamily: 'ui-monospace, monospace',
            fontSize: '14px',
          }}
        />

        <label style={{ display: 'flex', alignItems: 'center', gap: '12px', fontSize: '13px', color: '#b4c6dc' }}>
          <span>${bp.metricLabel}: <strong>{metric} ${bp.metricUnit}</strong></span>
          <input
            type="range"
            min={${bp.metricMin}}
            max={${bp.metricMax}}
            value={metric}
            onChange={(e) => setMetric(Number(e.target.value))}
            style={{ flex: 1 }}
          />
        </label>

        <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={handleRun}
            style={{
              background: 'linear-gradient(135deg, #0077cc, ${bp.accent})',
              color: '#04101d',
              fontWeight: 700,
              border: 'none',
              borderRadius: '6px',
              padding: '10px 18px',
              cursor: 'pointer',
              fontSize: '14px',
            }}
          >
            {singing ? 'Transmitting Signal…' : '${bp.buttonLabel}'}
          </button>
          <span style={{ fontFamily: 'ui-monospace, monospace', fontSize: '13px', color: '${bp.accent}' }}>
            {output.summary}
          </span>
        </div>

        <section style={{ background: 'rgba(8,14,24,0.85)', border: '1px solid #22324c', borderRadius: '8px', padding: '14px' }}>
          <div style={{ fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.14em', color: '#8ba4c0', marginBottom: '8px' }}>
            Live Creature Telemetry
          </div>
          <pre style={{ margin: 0, fontFamily: 'ui-monospace, monospace', fontSize: '13px', color: '#f5d284', whiteSpace: 'pre-wrap' }}>
            {output.detail}
          </pre>
        </section>

        <section style={{ background: 'rgba(8,14,24,0.85)', border: '1px solid #22324c', borderRadius: '8px', padding: '14px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
            <span style={{ fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.14em', color: '#8ba4c0' }}>
              Ship&apos;s Ledger ({entries.length})
            </span>
            {entries.length > 0 && (
              <button type="button" onClick={clear} style={{ background: 'none', border: 'none', color: '#8ba4c0', cursor: 'pointer', fontSize: '12px' }}>
                Clear
              </button>
            )}
          </div>
          {entries.length === 0 ? (
            <p style={{ margin: 0, color: '#6b7e96', fontSize: '13px', fontStyle: 'italic' }}>
              Press &ldquo;${bp.buttonLabel}&rdquo; to record a living pulse in the ledger.
            </p>
          ) : (
            <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: '6px' }}>
              {entries.map((entry, idx) => (
                <li key={idx} style={{ fontSize: '12px', fontFamily: 'ui-monospace, monospace', color: '#c6d6e8' }}>
                  [{entry.pressure} ${bp.metricUnit}] {entry.result}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
`;

  const brainCode = `// ORGAN: Brain | SKELETON: ${entry.owner}/${entry.repo}
export interface PulseResult {
  summary: string;
  detail: string;
}

export function evaluatePulse(text: string, metric: number): PulseResult {
  const words = text.trim().split(/\\s+/).filter(Boolean).length;
  const energy = Math.round(words * 11 + metric * 1.4);
  return {
    summary: \`${bp.verdictPrefix} · ENERGY \${energy} · \${metric} ${bp.metricUnit}\`,
    detail: [
      \`// skeleton: ${entry.owner}/${entry.repo} (${entry.autopsy.cause})\`,
      \`// tokens analyzed: \${words}\`,
      \`// dial: \${metric} ${bp.metricUnit}\`,
      \`// vitality score: \${energy}\`,
      \`export const status = "ALIVE";\`,
    ].join('\\n'),
  };
}
`;

  return {
    creatureId,
    sessionId,
    runtime: 'sandpack',
    autopsy: entry.autopsy,
    characterTraits: entry.traits,
    donors: HERO_DONORS,
    fusionPlan: {
      creatureConcept: bp.concept,
      runtime: 'sandpack',
      smokeCheck: `Renders ${bp.title} and responds to ${bp.buttonLabel}.`,
      files: [
        {
          path: 'src/App.tsx',
          organ: 'Face',
          donorId: 'tidal-labs/tide-charts-ui',
          donorFilePaths: ['src/components/TidePanel.tsx'],
        },
        {
          path: 'src/brain.ts',
          organ: 'Brain',
          donorId: `${entry.owner}/${entry.repo}`,
          donorFilePaths: ['src/core.ts'],
        },
        {
          path: 'src/heart.ts',
          organ: 'Heart',
          donorId: 'clockwork-vault/sqlite-journal',
          donorFilePaths: ['src/journal.ts'],
        },
        {
          path: 'src/voice.ts',
          organ: 'Voice',
          donorId: 'brass-choir/morse-synth',
          donorFilePaths: ['src/morse.js'],
        },
      ],
    },
    sourceFiles: [
      {
        path: 'src/App.tsx',
        content: appCode,
        primaryOrgan: 'Face',
        provenanceRegions: [
          {
            startLine: 1,
            endLine: appCode.split('\n').length,
            organ: 'Face',
            donorRepo: 'tidal-labs/tide-charts-ui',
            donorFilePath: 'src/components/TidePanel.tsx',
            spdxLicense: 'MIT',
          },
        ],
      },
      {
        path: 'src/brain.ts',
        content: brainCode,
        primaryOrgan: 'Brain',
        provenanceRegions: [
          {
            startLine: 1,
            endLine: brainCode.split('\n').length,
            organ: 'Brain',
            donorRepo: `${entry.owner}/${entry.repo}`,
            donorFilePath: 'src/core.ts',
            spdxLicense: 'MIT',
          },
        ],
      },
      {
        path: 'src/heart.ts',
        content: HERO_HEART_TS,
        primaryOrgan: 'Heart',
        provenanceRegions: [
          {
            startLine: 1,
            endLine: HERO_HEART_TS.split('\n').length,
            organ: 'Heart',
            donorRepo: 'clockwork-vault/sqlite-journal',
            donorFilePath: 'src/journal.ts',
            spdxLicense: 'Apache-2.0',
          },
        ],
      },
      {
        path: 'src/voice.ts',
        content: HERO_VOICE_TS,
        primaryOrgan: 'Voice',
        provenanceRegions: [
          {
            startLine: 1,
            endLine: HERO_VOICE_TS.split('\n').length,
            organ: 'Voice',
            donorRepo: 'brass-choir/morse-synth',
            donorFilePath: 'src/morse.js',
            spdxLicense: 'ISC',
          },
        ],
      },
    ],
    awakeningSession: {
      sessionId,
      creatureId,
      runtime: 'sandpack',
      currentRound: 2,
      currentMilestone: 'speaking',
      maxRounds: 5,
      status: 'complete',
      repairHistory: [
        {
          round: 1,
          errorBundle: {
            round: 1,
            bundlerErrors: [],
            runtimeExceptions: [],
            consoleErrors: [],
            smokeCheckFailures: [],
            captureUnavailable: [],
          },
          patch: null,
          narrationText: `${entry.title}... wakes. New heart beats. I stand. I speak.`,
          milestoneReached: 'speaking',
        },
      ],
    },
  };
}

export function findShowcaseCreature(creatureId: string, sessionId = 'showcase'): CreatureData | null {
  if (creatureId === HERO_CREATURE_ID) return buildHeroCreature(sessionId);
  const all = [...SHOWCASE_WRECKS, ...SHOWCASE_STARTUPS];
  for (const entry of all) {
    const repoId = `${entry.owner}/${entry.repo}`;
    if (showcaseCreatureIdFor(repoId) === creatureId) {
      return buildShowcaseCreature(repoId, sessionId);
    }
  }
  return null;
}
