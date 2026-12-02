// Act II root (voyage tasks 17–18): travel → arrive → voyager rises → captain narrates with
// subtitles and tag highlights → choice. Skip cinematic jumps the camera and voyager to the
// interaction framing; narration keeps playing (Req 14.4).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence } from 'framer-motion';
import { useFrame } from '@react-three/fiber';
import { useProgress } from '@react-three/drei';
import { api } from '@/lib/api';
import { ChoicePrompt } from '@/components/hud/ChoicePrompt';
import { SkipButton } from '@/components/hud/SkipButton';
import { Subtitles } from '@/components/hud/Subtitles';
import { LoadingScreen } from '@/components/ui/LoadingScreen';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import type { Gesture } from '@/scenes/puppet/poses';
import { CameraDirector } from '@/scenes/stage/camera-director';
import { cinematic, useFx } from '@/scenes/stage/fx';
import { Letterbox } from '@/scenes/stage/Letterbox';
import { StageCanvas } from '@/scenes/stage/StageCanvas';
import { currentWreck, useJourney } from '@/state/journey';
import { useNarration } from '@/state/narration';
import { useQuality } from '@/state/settings';
import { NarrationPlayer } from './narration-player';
import { SILENT_JAW } from '@/scenes/characters/lip-sync';
import { ACT2_SHOTS, shotForLine, VOYAGER_POS, type Act2Shot } from './shots';
import { VoyageScene, type VoyagePhase } from './VoyageScene';

export const NARRATION_PROMPT_VERSION = 'captain-v1';
const RISE_SECONDS = 2.6;
const ASSET_BUDGET_BYTES = 8 * 1024 * 1024;

/** Drives the narration-timed shot from the player's line clock (Req 4.3–4.4). */
function NarrationClock({
  director,
  player,
  base,
}: {
  director: CameraDirector;
  player: NarrationPlayer | null;
  base: { current: number };
}) {
  useFrame(() => {
    if (player && useNarration.getState().status === 'speaking')
      director.advanceToTime(base.current + player.lineTime());
  });
  return null;
}

function warnIfOverBudget(): void {
  const entries = performance.getEntriesByType('resource') as PerformanceResourceTiming[];
  // Art, audio and models only: in dev, Vite serves JS modules unbundled and would dominate.
  const bytes = entries
    .filter((e) =>
      /\.(png|webp|avif|jpe?g|ktx2|basis|glb|gltf|bin|mp3|ogg|wav|json)(\?|$)/i.test(e.name),
    )
    .reduce((sum, e) => sum + (e.transferSize || e.encodedBodySize || 0), 0);
  if (bytes > ASSET_BUDGET_BYTES) {
    console.warn(
      `[voyage] initial asset payload ${(bytes / 1048576).toFixed(1)} MB exceeds the 8 MB budget`,
    );
  }
}

type StopPhase = { key: string; phase: VoyagePhase; message?: string };

export default function Voyage() {
  const current = useJourney((s) => s.current);
  const currentIndex = useJourney((s) => s.currentIndex);
  const dispatch = useJourney((s) => s.dispatch);
  const target = useJourney(currentWreck);
  const reducedMotion = useReducedMotion();
  const tier = useQuality();
  const { active: assetsLoading, progress: assetProgress } = useProgress();

  const [canvasReady, setCanvasReady] = useState(false);
  const [letterbox, setLetterbox] = useState(true);
  const [skipNonce, setSkipNonce] = useState(0);
  const [gesture, setGesture] = useState<{ name: Gesture; nonce: number } | null>(null);
  const [highlighted, setHighlighted] = useState<ReadonlySet<string>>(new Set());
  const [player, setPlayer] = useState<NarrationPlayer | null>(null);
  const shotBase = useRef(0);

  const ready = canvasReady && !assetsLoading;
  const owner = target?.owner;
  const repo = target?.repo;
  const autopsy = target?.autopsy ?? null;

  // The phase belongs to one wreck stop; a new stop starts from its derived default.
  const stopKey = `${current}:${currentIndex}:${owner}/${repo}`;
  const [stop, setStop] = useState<StopPhase>({ key: '', phase: 'loading' });
  const defaultPhase: VoyagePhase = current === 'wreck' ? 'rising' : ready ? 'travel' : 'loading';
  const phase = stop.key === stopKey ? stop.phase : defaultPhase;
  const rejection = stop.key === stopKey ? (stop.message ?? null) : null;

  const director = useMemo(
    () => new CameraDirector({ act: 'act2-voyage', shots: ACT2_SHOTS, fallback: 'establishing' }),
    [],
  );
  useEffect(() => {
    director.setReducedMotion(reducedMotion);
  }, [director, reducedMotion]);
  useEffect(() => director.onShot((s) => setLetterbox(s.letterboxed)), [director]);

  useEffect(() => {
    useFx.getState().setGrade('voyage');
    return () => useFx.getState().setDof(0);
  }, []);

  useEffect(() => {
    if (ready) warnIfOverBudget();
  }, [ready]);

  const cut = useCallback(
    (id: Act2Shot, play = true) => {
      shotBase.current = 0;
      // DoF only on close shots (Req 2.4).
      if (id === 'close-up' || id === 'insert')
        useFx.getState().setDof(0.006, Math.abs(VOYAGER_POS[2]) + 4);
      else useFx.getState().setDof(0);
      return director.transitionTo(id, { play });
    },
    [director],
  );

  const showChoices = useCallback(
    (key: string) => {
      setStop({ key, phase: 'choosing' });
      void cut('push-in');
    },
    [cut],
  );

  // ── Travel: fetch the wreck while the boat sails toward it. ────────────────
  const hasAutopsy = !!autopsy;
  useEffect(() => {
    if (!ready || current !== 'voyage' || !owner || !repo) return;
    let cancelled = false;
    const key = stopKey;
    useNarration.getState().reset();
    void cut('travel');
    const minTravel = new Promise((r) => setTimeout(r, reducedMotion ? 300 : 3500));
    const fetched = hasAutopsy ? Promise.resolve(null) : api.wreck(owner, repo);
    fetched
      .then(async (res) => {
        await minTravel;
        if (cancelled) return;
        if (!res) {
          const w = currentWreck(useJourney.getState());
          if (w?.autopsy)
            dispatch({
              type: 'WRECK_ARRIVED',
              autopsy: w.autopsy,
              traits: w.traits,
              owned: w.owned,
            });
          return;
        }
        if (res.kind === 'not-dead') {
          setStop({ key, phase: 'rejected', message: res.message });
          return;
        }
        dispatch({
          type: 'WRECK_ARRIVED',
          autopsy: res.autopsy,
          traits: res.traits,
          owned: res.owned,
        });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        console.error('[voyage] wreck fetch failed', err);
        setStop({
          key,
          phase: 'error',
          message:
            'The fog is too thick to find that wreck. The charts may be wrong, or the sea is angry.',
        });
      });
    return () => {
      cancelled = true;
    };
  }, [ready, current, owner, repo, hasAutopsy, stopKey, cut, dispatch, reducedMotion]);

  // ── Wreck stop: rise, then narrate. ───────────────────────────────────────
  useEffect(() => {
    if (current !== 'wreck' || !autopsy) return;
    let cancelled = false;
    let p: NarrationPlayer | null = null;
    const key = stopKey;
    const abort = new AbortController();
    void cut('rise');
    cinematic.ghostRise();

    const riseDone = new Promise((r) => setTimeout(r, reducedMotion ? 0 : RISE_SECONDS * 1000));
    void riseDone.then(() => {
      if (cancelled) return;
      let lineStartedAt = 0;
      p = new NarrationPlayer({
        onLine: (line, index) => {
          setHighlighted(new Set(line.evidenceLabels));
          setGesture({
            name: line.evidenceLabels.length ? 'point' : index % 3 === 2 ? 'shrug' : 'rest',
            nonce: Date.now(),
          });
          // Cuts land on sentence boundaries only; staying on the same shot keeps its timeline
          // moving by accumulating the previous lines' durations.
          const now = performance.now();
          const next = shotForLine(line.evidenceLabels, index);
          if (director.shot?.id !== next) void cut(next, false);
          else if (lineStartedAt) shotBase.current += (now - lineStartedAt) / 1000;
          lineStartedAt = now;
        },
        onComplete: () => {
          if (cancelled) return;
          setHighlighted(new Set());
          setGesture({ name: 'rest', nonce: Date.now() });
          showChoices(key);
        },
      });
      setPlayer(p);
      setStop((st) =>
        st.key === key && st.phase === 'choosing' ? st : { key, phase: 'narrating' },
      );
      void cut('over-the-shoulder', false);
      void p.consume(
        api.narration(
          {
            repoId: autopsy.repoId,
            lastCommitSha: autopsy.lastCommitSha,
            promptVersion: NARRATION_PROMPT_VERSION,
            autopsy,
          },
          abort.signal,
        ),
      );
    });
    return () => {
      cancelled = true;
      abort.abort();
      p?.stop();
      setPlayer(null);
    };
  }, [current, autopsy, stopKey, director, cut, showChoices, reducedMotion]);

  const skip = useCallback(() => {
    director.skipToInteraction();
    setSkipNonce((n) => n + 1);
    showChoices(stopKey);
  }, [director, showChoices, stopKey]);

  const cinematicRunning = phase === 'rising' || phase === 'narrating';
  useEffect(() => {
    if (!cinematicRunning) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') skip();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [cinematicRunning, skip]);

  const loadProgress = (canvasReady ? 0.3 : 0) + (assetsLoading ? assetProgress / 100 : 1) * 0.7;
  const repoLabel = target ? `${target.owner}/${target.repo}` : '';

  return (
    <div className="act act--voyage" data-phase={phase} data-testid="voyage">
      <StageCanvas
        label={`Act II: the voyage to ${repoLabel}`}
        onReady={() => setCanvasReady(true)}
      >
        <VoyageScene
          target={target}
          phase={phase}
          director={director}
          jaw={player?.jaw ?? SILENT_JAW}
          gesture={gesture}
          highlighted={highlighted}
          tier={tier}
          reducedMotion={reducedMotion}
          skipNonce={skipNonce}
        />
        <NarrationClock director={director} player={player} base={shotBase} />
      </StageCanvas>

      <Letterbox
        visible={letterbox && phase !== 'choosing' && phase !== 'rejected' && phase !== 'error'}
      />
      <Subtitles />

      {phase === 'travel' && <p className="caption">Sailing for {repoLabel}…</p>}

      {current === 'wreck' && cinematicRunning && <SkipButton onSkip={skip} />}

      <AnimatePresence>
        {current === 'wreck' && phase === 'choosing' && (
          <ChoicePrompt
            key="choice"
            title={`What becomes of ${repoLabel}?`}
            choices={[
              {
                id: 'revive',
                label: 'Revive',
                hint: 'Take it to the lab',
                tone: 'life',
                onSelect: () => dispatch({ type: 'REVIVE' }),
              },
              {
                id: 'rest',
                label: 'Put to rest',
                hint: target?.owned ? 'Bury it' : 'Lay a wreath',
                onSelect: () => dispatch({ type: 'PUT_TO_REST' }),
              },
              {
                id: 'pass',
                label: 'Pass on',
                hint: 'Sail to the next wreck',
                onSelect: () => dispatch({ type: 'PASS_ON' }),
              },
            ]}
          />
        )}
        {(phase === 'rejected' || phase === 'error') && (
          <ChoicePrompt
            key="rejected"
            title={rejection ?? ''}
            choices={[
              { id: 'pass', label: 'Sail on', onSelect: () => dispatch({ type: 'PASS_ON' }) },
              {
                id: 'harbor',
                label: 'Back to harbour',
                onSelect: () => dispatch({ type: 'HARBOR' }),
              },
            ]}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {!ready && (
          <LoadingScreen key="loading" progress={loadProgress} label="Charting a course…" />
        )}
      </AnimatePresence>
    </div>
  );
}
