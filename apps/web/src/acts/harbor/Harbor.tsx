// Act I: The Harbor — full cinematic landing stage with Captain greeting and the 4 Wreck Sources:
// 1. Infamous Wrecks (curated dead GitHub repos)
// 2. Lost Startups (curated defunct startups revived from idea alone)
// 3. Your Fleet (GitHub OAuth sign-in or any GitHub username)
// 4. Chart a URL (paste any GitHub owner/repo URL; living repos are mocked by the Captain)
import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import type { FleetRepo } from '@djr/shared';
import { api, oauthUpgradeUrl, type AuthMe, type ShowcaseItem } from '@/lib/api';
import { hush, say } from '@/lib/say';
import { Subtitles } from '@/components/hud/Subtitles';
import { useFx } from '@/scenes/stage/fx';
import { StageCanvas } from '@/scenes/stage/StageCanvas';
import { useJourney } from '@/state/journey';
import { HarborScene } from './HarborScene';

type SourceTab = 'wrecks' | 'startups' | 'fleet' | 'url';

const formatCause = (cause: string) =>
  cause.replace(/([a-z])([A-Z])/g, '$1 $2');

export function parseRepoInput(input: string): { owner: string; repo: string } | null {
  const m = input
    .trim()
    .match(/^(?:https?:\/\/github\.com\/)?([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/i);
  return m ? { owner: m[1]!, repo: m[2]! } : null;
}

const FALLBACK_WRECKS: ShowcaseItem[] = [
  {
    owner: 'facebook',
    repo: 'prepack',
    title: 'Facebook Prepack',
    tagline: 'A JavaScript partial evaluator scuttled in 2021.',
    cause: 'Scuttled',
    language: 'JavaScript',
    stars: 14700,
    years: '2017–2021',
  },
  {
    owner: 'bower',
    repo: 'bower',
    title: 'Bower',
    tagline: 'Front-end package manager left behind when the fleet moved to npm.',
    cause: 'AbandonedForNewVessel',
    language: 'JavaScript',
    stars: 15100,
    years: '2012–2020',
  },
  {
    owner: 'atom',
    repo: 'atom',
    title: 'Atom Editor',
    tagline: 'The hackable text editor sunsetted in December 2022.',
    cause: 'Scuttled',
    language: 'JavaScript',
    stars: 60400,
    years: '2012–2022',
  },
];

const FALLBACK_STARTUPS: ShowcaseItem[] = [
  {
    owner: 'startup',
    repo: 'quibi',
    title: 'Quibi',
    tagline: '$1.75B mobile short-form cinema sunk in six months.',
    cause: 'Storm',
    language: 'Swift',
    years: '2018–2020',
  },
  {
    owner: 'startup',
    repo: 'vine',
    title: 'Vine',
    tagline: 'Six-second looping video magic shut down by its flagship.',
    cause: 'TheNavy',
    language: 'Ruby',
    years: '2012–2017',
  },
  {
    owner: 'startup',
    repo: 'juicero',
    title: 'Juicero',
    tagline: '$400 Wi-Fi DRM juice press defeated by bare human hands.',
    cause: 'Storm',
    language: 'C++',
    years: '2013–2017',
  },
];

export default function Harbor() {
  const dispatch = useJourney((s) => s.dispatch);
  const [tab, setTab] = useState<SourceTab>('wrecks');
  const [wrecks, setWrecks] = useState<ShowcaseItem[]>(FALLBACK_WRECKS);
  const [startups, setStartups] = useState<ShowcaseItem[]>(FALLBACK_STARTUPS);
  const [auth, setAuth] = useState<AuthMe | null>(null);

  const [username, setUsername] = useState('');
  const [fleetRepos, setFleetRepos] = useState<FleetRepo[]>([]);
  const [fleetOwner, setFleetOwner] = useState<string | null>(null);
  const [fleetLoading, setFleetLoading] = useState(false);

  const [repoInput, setRepoInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    useFx.getState().setGrade('harbor');
    return () => hush();
  }, []);

  useEffect(() => {
    let active = true;
    api
      .showcase()
      .then((list) => {
        if (active && list.length) setWrecks(list);
      })
      .catch(() => {});
    api
      .showcaseStartups?.()
      .then((list) => {
        if (active && list.length) setStartups(list);
      })
      .catch(() => {});
    api
      .authMe?.()
      .then((res) => {
        if (active) setAuth(res);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const launchTargets = (targets: { owner: string; repo: string; owned?: boolean }[]) => {
    if (!targets.length) return;
    hush();
    dispatch({
      type: 'VOYAGE_START',
      wrecks: targets.map((t) => ({
        owner: t.owner,
        repo: t.repo,
        autopsy: null,
        traits: null,
        owned: t.owned,
      })),
    });
  };

  const sailShowcase = () => {
    launchTargets(wrecks.map((w) => ({ owner: w.owner, repo: w.repo })));
  };

  const sailUrl = async () => {
    setError(null);
    const typed = parseRepoInput(repoInput);
    if (!repoInput.trim()) {
      sailShowcase();
      return;
    }
    if (!typed) {
      const msg = 'That is no chart I can read. Give me owner/repo or a GitHub URL.';
      setError(msg);
      void say(msg, 'captain');
      return;
    }
    setBusy(true);
    try {
      launchTargets([typed]);
    } finally {
      setBusy(false);
    }
  };

  const scanFleet = async (targetUser?: string) => {
    setError(null);
    setFleetLoading(true);
    try {
      const res =
        !targetUser && auth?.authenticated && api.fleetMe
          ? await api.fleetMe()
          : await api.fleet?.(targetUser || username.trim());
      if (!res) {
        setError('Fleet scanning requires the live server.');
        return;
      }
      setFleetOwner(res.username);
      setFleetRepos(res.repos);
      const deadCount = res.repos.filter((r) => r.likelyDead).length;
      void say(
        deadCount > 0
          ? `Found ${deadCount} wrecks drifting in ${res.username}'s fleet. Pick one to haul aboard.`
          : `${res.username}'s fleet still looks lively. Pick an archived hull if you dare.`,
        'captain',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not chart that fleet.');
    } finally {
      setFleetLoading(false);
    }
  };

  return (
    <div className="act act--harbor" data-testid="harbor">
      <StageCanvas label="Act I: The Midnight Harbor">
        <HarborScene />
      </StageCanvas>

      <div className="harbor-vignette" aria-hidden="true" />
      <Subtitles />

      <div className="harbor-layout">
        <motion.div
          className="harbor-hero"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7 }}
        >
          <span className="harbor-kicker">KIROWEEN · VOYAGE ACROSS DEAD CODE</span>
          <h1 className="harbor-title">Davy Jones&apos; Repo</h1>
          <p className="harbor-lead">
            Sail out with the Captain across a moonlit sea of abandoned software. Hear the real
            autopsy of how each project died — put it to rest, or stitch it back to life from
            unrelated donor limbs.
          </p>
          <div className="harbor-cta-row">
            <button
              type="button"
              className="btn btn--gold btn--lg"
              onClick={sailShowcase}
              data-testid="sail-showcase"
            >
              ⚓ Set Sail — Showcase Voyage
            </button>
            <button
              type="button"
              className="btn btn--ghost-border"
              onClick={() =>
                void say(
                  "Welcome to the dock, sailor. Pick a wreck from the charts — or bring me one of your own forgotten ships.",
                  'captain',
                )
              }
            >
              Hear the Captain
            </button>
          </div>
        </motion.div>

        <motion.section
          className="chart-table"
          aria-label="Choose a wreck source"
          initial={{ opacity: 0, x: 22 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.65, delay: 0.12 }}
        >
          <nav className="chart-tabs" role="tablist" aria-label="Wreck sources">
            {(
              [
                ['wrecks', 'Infamous Wrecks'],
                ['startups', 'Lost Startups'],
                ['fleet', 'Your Fleet'],
                ['url', 'Paste URL'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={tab === id}
                className={`chart-tab${tab === id ? ' chart-tab--active' : ''}`}
                onClick={() => {
                  setTab(id);
                  setError(null);
                }}
              >
                {label}
              </button>
            ))}
          </nav>

          <div className="chart-body">
            {tab === 'wrecks' && (
              <div className="wreck-list" role="tabpanel">
                {wrecks.map((w) => (
                  <button
                    key={`${w.owner}/${w.repo}`}
                    type="button"
                    className="wreck-card"
                    onClick={() => launchTargets([{ owner: w.owner, repo: w.repo }])}
                  >
                    <div className="wreck-card__head">
                      <strong className="wreck-card__name">
                        {w.owner}/{w.repo}
                      </strong>
                      {w.cause && <span className="wreck-card__cause">{formatCause(w.cause)}</span>}
                    </div>
                    {w.tagline && <p className="wreck-card__desc">{w.tagline}</p>}
                    <div className="wreck-card__meta">
                      {w.language && <span>{w.language}</span>}
                      {w.years && <span>{w.years}</span>}
                      {w.stars ? <span>★ {w.stars.toLocaleString()}</span> : null}
                      <span className="wreck-card__go">Board Wreck →</span>
                    </div>
                  </button>
                ))}
              </div>
            )}

            {tab === 'startups' && (
              <div className="wreck-list" role="tabpanel">
                <p className="chart-note">
                  No source code survived — the Frankenstein lab resurrects these from their pitch
                  and postmortem alone.
                </p>
                {startups.map((s) => (
                  <button
                    key={`${s.owner}/${s.repo}`}
                    type="button"
                    className="wreck-card wreck-card--startup"
                    onClick={() => launchTargets([{ owner: s.owner, repo: s.repo }])}
                  >
                    <div className="wreck-card__head">
                      <strong className="wreck-card__name">{s.title ?? s.repo}</strong>
                      {s.cause && <span className="wreck-card__cause">{formatCause(s.cause)}</span>}
                    </div>
                    {s.tagline && <p className="wreck-card__desc">{s.tagline}</p>}
                    <div className="wreck-card__meta">
                      {s.years && <span>{s.years}</span>}
                      <span>Idea-Only Revival</span>
                      <span className="wreck-card__go">Summon Ghost →</span>
                    </div>
                  </button>
                ))}
              </div>
            )}

            {tab === 'fleet' && (
              <div className="fleet-panel" role="tabpanel">
                {auth?.authenticated && auth.user ? (
                  <div className="fleet-auth-row">
                    <span>
                      Signed in as <strong>@{auth.user.login}</strong>
                    </span>
                    <button
                      type="button"
                      className="btn btn--life"
                      disabled={fleetLoading}
                      onClick={() => void scanFleet()}
                    >
                      {fleetLoading ? 'Sounding depths…' : 'Load My Fleet'}
                    </button>
                  </div>
                ) : (
                  auth?.oauthConfigured && (
                    <a
                      className="btn btn--gold fleet-oauth-btn"
                      href={oauthUpgradeUrl('read:user', window.location.href)}
                    >
                      Sign in with GitHub (Enables Burial, Burn &amp; Push)
                    </a>
                  )
                )}

                <form
                  className="fleet-search"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (username.trim()) void scanFleet(username.trim());
                  }}
                >
                  <label className="sr-only" htmlFor="gh-user">
                    GitHub username
                  </label>
                  <input
                    id="gh-user"
                    className="field"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Or enter any GitHub username…"
                  />
                  <button type="submit" className="btn btn--life" disabled={fleetLoading}>
                    {fleetLoading ? 'Scanning…' : 'Scan'}
                  </button>
                </form>

                {fleetRepos.length > 0 && (
                  <div className="wreck-list wreck-list--compact">
                    {fleetRepos.slice(0, 12).map((r) => {
                      const [owner = '', repo = ''] = r.repoId.split('/');
                      const isMine =
                        auth?.authenticated &&
                        auth.user?.login.toLowerCase() === owner.toLowerCase();
                      return (
                        <button
                          key={r.repoId}
                          type="button"
                          className={`wreck-card${r.likelyDead ? '' : ' wreck-card--alive'}`}
                          onClick={() => launchTargets([{ owner, repo, owned: Boolean(isMine) }])}
                        >
                          <div className="wreck-card__head">
                            <strong className="wreck-card__name">{r.repoId}</strong>
                            <span
                              className={`wreck-card__cause${r.likelyDead ? '' : ' wreck-card__cause--alive'}`}
                            >
                              {r.archived ? 'Archived' : r.likelyDead ? 'Likely Dead' : 'Alive'}
                            </span>
                          </div>
                          {r.description && <p className="wreck-card__desc">{r.description}</p>}
                          <div className="wreck-card__meta">
                            <span>{r.language ?? 'Unknown'}</span>
                            <span>★ {r.stars}</span>
                            <span className="wreck-card__go">
                              {r.likelyDead ? 'Sail Here →' : 'Test Waters →'}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                    {fleetOwner && (
                      <p className="chart-note">
                        Showing top repos for @{fleetOwner} (dead &amp; archived hulls first).
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}

            {tab === 'url' && (
              <form
                className="url-panel"
                role="tabpanel"
                onSubmit={(e) => {
                  e.preventDefault();
                  void sailUrl();
                }}
              >
                <p className="chart-note">
                  Paste any public GitHub repository URL or <code>owner/repo</code>. Living repos
                  will be mocked and turned away at the harbor mouth.
                </p>
                <label className="sr-only" htmlFor="repo">
                  A dead repository (owner/repo)
                </label>
                <input
                  id="repo"
                  className="field"
                  value={repoInput}
                  onChange={(e) => setRepoInput(e.target.value)}
                  placeholder="https://github.com/facebook/prepack or owner/repo"
                />
                <button type="submit" className="btn btn--gold" disabled={busy}>
                  {busy ? 'Casting off…' : 'Set Sail'}
                </button>
              </form>
            )}

            {error && (
              <p className="harbor-panel__error" role="alert">
                {error}
              </p>
            )}
          </div>
        </motion.section>
      </div>
    </div>
  );
}
