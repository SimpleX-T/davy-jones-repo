// Act IV (awakening tasks 13–16): the creature lies on the slab while the server's repair loop
// streams AwakeningEvents. Each milestone advances its pose; each round's files run in the client
// sandbox and the ErrorBundle goes back to the server; it speaks; its first words are shown
// verbatim; then the reveal.
import { useEffect, useMemo, useState } from 'react';
import gsap from 'gsap';
import {
  MILESTONE_ORDER,
  transitionMilestone,
  type AwakeningEvent,
  type AwakeningMilestone,
  type CreatureData,
} from '@djr/shared';
import { api, USE_MOCKS } from '@/lib/api';
import { hush, lineJaw, say } from '@/lib/say';
import { Subtitles } from '@/components/hud/Subtitles';
import { LoadingScreen } from '@/components/ui/LoadingScreen';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { LabEnvironment, labLightning } from '@/acts/lab/LabEnvironment';
import { LAB_CAPTAIN_POS } from '@/acts/lab/shots';
import { Captain } from '@/scenes/characters/Captain';
import { CameraDirector } from '@/scenes/stage/camera-director';
import { DirectedCamera } from '@/scenes/stage/DirectedCamera';
import { cinematic, fxLive, useFx } from '@/scenes/stage/fx';
import { Letterbox } from '@/scenes/stage/Letterbox';
import { StageCanvas } from '@/scenes/stage/StageCanvas';
import { useJourney } from '@/state/journey';
import { useQuality } from '@/state/settings';
import { AwakeningEventConsumer, type ConsumerStatus } from './AwakeningEventConsumer';
import { AwakeningHUD } from './components/AwakeningHUD';
import { CreatureAnimator, type CreaturePose } from './components/CreatureAnimator';
import { collect } from './ErrorCapturePipeline';
import { extractFirstWords } from './FirstWordsExtractor';
import { requireIsolation } from '@/lib/isolation';
import { createSandboxRunner, type SandboxRunner } from './SandboxRunner';
import { ACT4_SHOTS, type Act4Shot } from './shots';

const SHOT_FOR: Record<AwakeningMilestone, Act4Shot> = {
  convulsing: 'slab',
  twitching: 'slab',
  sitting_up: 'rise',
  standing: 'stand',
  walking: 'stand',
  speaking: 'speak',
};

const FAILURE_LINES: Record<string, string> = {
  sandbox_init_timeout: "The body won't take the current. The machinery never started.",
  llm_unavailable: 'The surgeons have all gone quiet. Nobody left to mend it.',
  session_expired: 'Too long on the slab. The body has gone cold.',
  lost: 'We lost the line to the lab. The body lies still.',
};

/** Client sandbox runs are real when talking to the server; the mock awakening is scripted. */
function sandboxEnabled(): boolean {
  return !USE_MOCKS || new URLSearchParams(window.location.search).has('sandbox');
}

export default function Awakening() {
  const dispatch = useJourney((s) => s.dispatch);
  const sessionId = useJourney((s) => s.lab.sessionId ?? s.sessionId);
  const creatureId = useJourney((s) => s.reveal.creatureId);
  const reducedMotion = useReducedMotion();
  const tier = useQuality();

  const [canvasReady, setCanvasReady] = useState(false);
  const [creature, setCreature] = useState<CreatureData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [round, setRound] = useState(0);
  const [milestone, setMilestone] = useState<AwakeningMilestone | null>(null);
  const [status, setStatus] = useState<'waiting' | 'active' | 'capped' | 'failed' | 'complete'>(
    'waiting',
  );
  const [connection, setConnection] = useState<ConsumerStatus>('connecting');
  const [firstWords, setFirstWords] = useState<string | null>(null);
  const [letterbox, setLetterbox] = useState(true);

  const director = useMemo(
    () => new CameraDirector({ act: 'act4-awakening', shots: ACT4_SHOTS, fallback: 'slab' }),
    [],
  );
  useEffect(() => director.setReducedMotion(reducedMotion), [director, reducedMotion]);
  useEffect(() => director.onShot((s) => setLetterbox(s.letterboxed)), [director]);

  useEffect(() => {
    const fx = useFx.getState();
    fx.setGrade('awakening');
    fx.setChromaticBase(reducedMotion ? 0 : 0.003);
    fxLive.warmth = 0;
    return () => {
      useFx.getState().setChromaticBase(0);
      fxLive.warmth = 0;
      hush();
    };
  }, [reducedMotion]);

  useEffect(() => {
    if (!creatureId) return;
    let cancelled = false;
    api
      .creature(creatureId)
      .then((c) => {
        if (cancelled) return;
        // WebContainers need an isolated page: reload under /iso before the stream starts.
        if (c.runtime === 'webcontainers' && sandboxEnabled() && requireIsolation() === 'reloading')
          return;
        setCreature(c);
      })
      .catch((err: unknown) => {
        console.error('[awakening] creature failed to load', err);
        if (!cancelled)
          setLoadError('The body is not on the slab. The ledger has no record of it.');
      });
    return () => {
      cancelled = true;
    };
  }, [creatureId]);

  // ── The event stream. ────────────────────────────────────────────────────
  useEffect(() => {
    if (!creature || !canvasReady || !sessionId) return;
    const consumer = new AwakeningEventConsumer({ sessionId, creatureId: creature.creatureId });
    let runner: SandboxRunner | null = null;
    let runs = Promise.resolve();
    let disposed = false;
    const useSandbox = sandboxEnabled();
    if (!useSandbox)
      console.info(
        '[awakening] mock mode: sandbox runs skipped (the awakening is scripted); add ?sandbox to run them',
      );
    void director.transitionTo('slab', { play: true });

    const runRound = (r: number, files: Record<string, string>) => {
      runs = runs.then(async () => {
        if (disposed) return;
        try {
          runner ??= await createSandboxRunner(creature.runtime);
          await runner.load(files);
          await runner.boot();
          const smoke = await runner.runSmokeCheck(creature.fusionPlan.smokeCheck);
          const interaction = await runner.runInteractionCheck(creature.fusionPlan.smokeCheck);
          const result = runner.collectResult();
          const words = extractFirstWords(result);
          await consumer.postErrors({
            sessionId,
            round: r,
            errorBundle: collect(result, r, { smoke, interaction }),
            firstWords: words || null,
          });
        } catch (err) {
          console.error(`[awakening] sandbox run for round ${r} failed`, err);
        }
      });
    };

    const handle = (e: AwakeningEvent) => {
      switch (e.type) {
        case 'sandbox_booted':
          setStatus('active');
          break;
        case 'round_started':
          setStatus('active');
          setRound(e.round);
          if (useSandbox) runRound(e.round, e.fileSet);
          break;
        case 'round_complete':
          cinematic.repairFlash(true);
          break;
        case 'creature_milestone': {
          setMilestone((m) => {
            const next = transitionMilestone(m, e.milestone);
            if (next !== m) {
              const idx = MILESTONE_ORDER.indexOf(next);
              gsap.to(fxLive, {
                warmth: idx / (MILESTONE_ORDER.length - 1),
                duration: reducedMotion ? 0 : 2.5,
              });
              if (next === 'convulsing') labLightning.strike();
              void director.transitionTo(SHOT_FOR[next]);
            }
            return next;
          });
          break;
        }
        case 'creature_narration':
          if (!e.text.trim()) break;
          if (e.isFinalSpeech) cinematic.creatureSpeaks();
          void say(e.text, 'creature');
          break;
        case 'awakening_complete':
          setStatus('complete');
          setFirstWords(e.firstWords);
          void say(e.firstWords, 'creature').then(() =>
            setTimeout(
              () => !disposed && dispatch({ type: 'AWAKENING_COMPLETE', creatureId: e.creatureId }),
              1800,
            ),
          );
          break;
        case 'awakening_capped':
          setStatus('capped');
          void say("It won't wake. Not with these parts. We could try other donors.");
          break;
        case 'awakening_failed':
          setStatus('failed');
          void say(FAILURE_LINES[e.reason] ?? FAILURE_LINES.lost!);
          break;
      }
    };

    const offEvent = consumer.onEvent(handle);
    const offStatus = consumer.onStatus((s) => {
      setConnection(s);
      if (s === 'lost') {
        setStatus('failed');
        void say(FAILURE_LINES.lost!);
      }
    });
    void consumer.connect();
    return () => {
      disposed = true;
      offEvent();
      offStatus();
      consumer.disconnect();
      runner?.dispose();
    };
  }, [creature, canvasReady, sessionId, director, dispatch, reducedMotion]);

  const pose: CreaturePose =
    status === 'failed' || status === 'capped' ? 'collapse' : (milestone ?? 'dormant');

  if (loadError) {
    return (
      <div className="act act--pending" role="alert">
        {loadError}
      </div>
    );
  }

  return (
    <div
      className="act act--awakening"
      data-testid="awakening"
      data-milestone={milestone ?? 'dormant'}
      data-status={status}
    >
      <StageCanvas label="Act IV: the awakening" onReady={() => setCanvasReady(true)}>
        <DirectedCamera director={director} />
        <LabEnvironment
          reducedMotion={reducedMotion}
          surge={status === 'active' && milestone === 'convulsing' ? 0.6 : 0}
          lowTier={tier === 'low'}
        />
        {creature && (
          <CreatureAnimator
            traits={creature.characterTraits}
            donors={creature.donors}
            pose={pose}
            jaw={lineJaw.creature}
            reducedMotion={reducedMotion}
          />
        )}
        <Captain
          position={LAB_CAPTAIN_POS}
          scale={1.25}
          jaw={lineJaw.captain}
          reducedMotion={reducedMotion}
        />
      </StageCanvas>
      <Letterbox visible={letterbox && status !== 'capped' && status !== 'failed'} />
      <Subtitles />
      <AwakeningHUD
        round={round}
        maxRounds={creature?.awakeningSession.maxRounds ?? 5}
        milestone={milestone}
        status={status}
        connection={connection}
        firstWords={firstWords}
        onRetry={() => dispatch({ type: 'AWAKENING_RETRY' })}
        onHarbor={() => dispatch({ type: 'HARBOR' })}
        onRevealAnyway={
          creatureId
            ? () => dispatch({ type: 'AWAKENING_COMPLETE', creatureId })
            : undefined
        }
      />
      {(!canvasReady || !creature) && (
        <LoadingScreen progress={canvasReady ? 0.6 : 0.2} label="Charging the coils…" />
      )}
    </div>
  );
}
