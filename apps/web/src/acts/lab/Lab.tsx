// Act III entry (lab tasks 13–21): load the session and diagnosis, short opening cinematic, the
// diagnosis panel, donors on slabs, drag (or keyboard) to attach, the lever, and the stitch
// stream driving sutures until stitch_complete hands over to the awakening.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  DIAGNOSIS_KEY,
  ORGANS,
  type CharacterTraits,
  type Diagnosis,
  type Organ,
  type StitchRequest,
} from '@djr/shared';
import { api, buildStitchRequest } from '@/lib/api';
import { soundscape } from '@/lib/audio';
import { hush, say } from '@/lib/say';
import { ChoicePrompt } from '@/components/hud/ChoicePrompt';
import { SkipButton } from '@/components/hud/SkipButton';
import { Subtitles } from '@/components/hud/Subtitles';
import { LoadingScreen } from '@/components/ui/LoadingScreen';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { fallbackTraits } from '@/acts/voyage/VoyageScene';
import { CameraDirector } from '@/scenes/stage/camera-director';
import { cinematic, useFx } from '@/scenes/stage/fx';
import { Letterbox } from '@/scenes/stage/Letterbox';
import { StageCanvas } from '@/scenes/stage/StageCanvas';
import { currentWreck, useJourney } from '@/state/journey';
import { useQuality } from '@/state/settings';
import { DiagnosisPanel } from './DiagnosisPanel';
import { labLightning } from './LabEnvironment';
import { LabScene } from './LabScene';
import type { LeverState } from './LeverProp';
import { ACT3_SHOTS } from './shots';
import { useStitchProgress } from './use-stitch-progress';

type LabPhase =
  'loading' | 'intro' | 'diagnosis' | 'attaching' | 'ready' | 'stitching' | 'complete' | 'failed';

const UNAVAILABLE = 'Diagnosis unavailable — all providers exhausted';

function unavailableDiagnosis(repoId: string, lastCommitSha: string): Diagnosis {
  const organ = { status: 'absent' as const, rationale: UNAVAILABLE };
  return {
    repoId,
    lastCommitSha,
    face: organ,
    brain: organ,
    heart: organ,
    arms: organ,
    legs: organ,
    voice: organ,
    eyes: organ,
  };
}

export default function Lab() {
  const dispatch = useJourney((s) => s.dispatch);
  const lab = useJourney((s) => s.lab);
  const wreck = useJourney(currentWreck);
  const reducedMotion = useReducedMotion();
  const tier = useQuality();

  const [canvasReady, setCanvasReady] = useState(false);
  const [phase, setPhase] = useState<LabPhase>('loading');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [traits, setTraits] = useState<CharacterTraits | null>(null);
  const [panelExpanded, setPanelExpanded] = useState(false);
  const [exhausted, setExhausted] = useState<ReadonlySet<Organ>>(new Set());
  const [rerolling, setRerolling] = useState<Organ | null>(null);
  const [keyboardAttach, setKeyboardAttach] = useState<{ organ: Organ; nonce: number } | null>(
    null,
  );
  const [sparks, setSparks] = useState<Partial<Record<Organ, number>>>({});
  const [stitchRequest, setStitchRequest] = useState<StitchRequest | null>(null);
  const [letterbox, setLetterbox] = useState(true);
  const [fadeOut, setFadeOut] = useState(false);

  const director = useMemo(
    () => new CameraDirector({ act: 'act3-lab', shots: ACT3_SHOTS, fallback: 'work' }),
    [],
  );
  useEffect(() => director.setReducedMotion(reducedMotion), [director, reducedMotion]);
  useEffect(() => director.onShot((s) => setLetterbox(s.letterboxed)), [director]);
  useEffect(() => {
    useFx.getState().setGrade('lab');
    return () => hush();
  }, []);

  const sessionId = lab.sessionId;
  const diagnosis = lab.diagnosis;
  const missing = useMemo(
    () =>
      new Set(
        diagnosis ? ORGANS.filter((o) => diagnosis[DIAGNOSIS_KEY[o]].status !== 'present') : [],
      ),
    [diagnosis],
  );
  const slabOrgans = useMemo(
    () => ORGANS.filter((o) => missing.has(o) && lab.donors[o]),
    [missing, lab.donors],
  );
  const allAttached =
    slabOrgans.length > 0 && slabOrgans.every((o) => lab.attachedOrgans.includes(o));

  // ── Load: session (restored links), diagnosis, donors. ────────────────────
  useEffect(() => {
    if (!sessionId || !canvasReady) return;
    let cancelled = false;
    const load = async () => {
      let w = currentWreck(useJourney.getState());
      if (!w?.autopsy) {
        const restored = await api.labSession(sessionId);
        if (cancelled) return;
        if (!restored.autopsy) throw new Error('session has no autopsy');
        const [owner = '', repo = ''] = restored.autopsy.repoId.split('/');
        w = { owner, repo, autopsy: restored.autopsy, traits: restored.characterTraits ?? null };
        dispatch({ type: 'RESTORE_LAB', sessionId, wreck: w });
      }
      const autopsy = w.autopsy!;
      setTraits(w.traits ?? fallbackTraits(w));
      if (!w.traits) console.warn('[MISSING ASSET skeleton-mesh]');
      setPhase(useJourney.getState().lab.skipCinematic || reducedMotion ? 'diagnosis' : 'intro');
      let diag: Diagnosis;
      try {
        diag = await api.diagnosis({
          sessionId,
          repoId: autopsy.repoId,
          lastCommitSha: autopsy.lastCommitSha,
        });
      } catch (err) {
        console.error('[lab] diagnosis failed', err);
        diag = unavailableDiagnosis(autopsy.repoId, autopsy.lastCommitSha);
        void say(
          "My instruments are fogged. I can't tell what's broken, so we'll replace the lot.",
        );
      }
      if (cancelled) return;
      dispatch({ type: 'LAB_DIAGNOSED', diagnosis: diag });
      const need = ORGANS.filter((o) => diag[DIAGNOSIS_KEY[o]].status !== 'present');
      const session = await api.labSession(sessionId, { repoId: autopsy.repoId, missing: need });
      if (cancelled) return;
      dispatch({ type: 'LAB_DONORS', donors: session.donors });
      for (const organ of session.attachments) dispatch({ type: 'ORGAN_ATTACHED', organ });
      const noDonor = need.filter((o) => !session.donors.some((d) => d.organ === o));
      if (noDonor.length) console.warn(`[lab] no donor offered for: ${noDonor.join(', ')}`);
      void say(
        need.length
          ? `${need.length} of its organs won't do. I've laid out donors on the slabs. Drag each one onto the body.`
          : 'Nothing missing? Then the lever is all that is left.',
      );
    };
    load().catch((err: unknown) => {
      if (cancelled) return;
      console.error('[lab] failed to load the session', err);
      setLoadError("I can't find that patient. The lab ledger has no record of it.");
    });
    return () => {
      cancelled = true;
    };
  }, [sessionId, canvasReady, dispatch, reducedMotion]);

  // ── Opening cinematic. ────────────────────────────────────────────────────
  useEffect(() => {
    if (phase === 'intro') {
      let cancelled = false;
      void (async () => {
        void say("Let's see what the sea left us.");
        await director.transitionTo('establishing');
        if (!cancelled) await director.transitionTo('skeleton');
        if (!cancelled) setPhase((p) => (p === 'intro' ? 'diagnosis' : p));
      })();
      return () => {
        cancelled = true;
      };
    }
    if (phase === 'diagnosis' || phase === 'attaching' || phase === 'ready') {
      if (director.shot?.id !== 'work') void director.transitionTo('work');
    }
  }, [phase, director]);

  const skipIntro = useCallback(() => {
    director.skipToInteraction();
    setPhase('diagnosis');
  }, [director]);

  useEffect(() => {
    if (phase !== 'intro') return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && skipIntro();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [phase, skipIntro]);

  // ── Attach / reroll. ─────────────────────────────────────────────────────
  const onAttach = useCallback(
    (organ: Organ) => {
      dispatch({ type: 'ORGAN_ATTACHED', organ });
      setSparks((s) => ({ ...s, [organ]: (s[organ] ?? 0) + 1 }));
      cinematic.stitch();
      soundscape.playSpark();
    },
    [dispatch],
  );

  const onReroll = useCallback(
    async (organ: Organ) => {
      if (!sessionId) return;
      setRerolling(organ);
      try {
        const r = await api.reroll(sessionId, organ);
        if (r.kind === 'ok') dispatch({ type: 'DONOR_REPLACED', donor: r.donor });
        else setExhausted((s) => new Set(s).add(organ));
      } catch (err) {
        console.error('[lab] reroll failed', err);
        void say('The morgue drawer is jammed. Keep this one for now.');
      } finally {
        setRerolling(null);
      }
    },
    [sessionId, dispatch],
  );

  const attachViaKeyboard = useCallback(
    (organ: Organ) =>
      setKeyboardAttach((prev) => ({ organ, nonce: (prev?.nonce ?? 0) + 1 })),
    [],
  );

  const stitchAllRemaining = useCallback(() => {
    const remaining = slabOrgans.filter((o) => !lab.attachedOrgans.includes(o));
    remaining.forEach((organ, idx) => {
      setTimeout(() => {
        onAttach(organ);
      }, reducedMotion ? 0 : idx * 140);
    });
  }, [slabOrgans, lab.attachedOrgans, onAttach, reducedMotion]);

  // All attached → lever lit (Req 6.8).
  const ready = allAttached && (phase === 'attaching' || phase === 'diagnosis');
  useEffect(() => {
    if (ready) void say("That's all of it. Pull the lever.");
  }, [ready]);

  // ── Lever → stitch stream. ───────────────────────────────────────────────
  const onPull = useCallback(() => {
    if (!sessionId || !wreck?.autopsy || !allAttached) return;
    setPhase('stitching');
    setPanelExpanded(false);
    soundscape.playLeverPull();
    setTimeout(
      () => {
        cinematic.leverPull();
        labLightning.strike();
        void director.transitionTo('stitch');
        dispatch({ type: 'STITCH_STARTED' });
        setStitchRequest(
          buildStitchRequest(sessionId, wreck.autopsy!.repoId, useJourney.getState().lab.donors),
        );
      },
      reducedMotion ? 0 : 600,
    );
  }, [sessionId, wreck, allAttached, director, dispatch, reducedMotion]);

  const { progress, connection } = useStitchProgress(stitchRequest);

  // The stream decides how the stitch ends; derive rather than mirror it into state.
  const outcome: LabPhase | null = !stitchRequest
    ? null
    : progress.isComplete && progress.creatureId
      ? 'complete'
      : progress.isFailed
        ? 'failed'
        : null;
  const shownPhase: LabPhase = outcome ?? phase;
  const surge = shownPhase === 'stitching' || shownPhase === 'complete' ? 1 : 0;
  const leverState: LeverState =
    shownPhase === 'stitching' || shownPhase === 'complete'
      ? 'pulled'
      : allAttached && shownPhase !== 'failed'
        ? 'lit'
        : 'idle';
  // organ_attached adds a spark burst on top of the attach-time burst (Req 7.5).
  const allSparks = useMemo(() => {
    const out: Partial<Record<Organ, number>> = { ...sparks };
    for (const o of progress.attachedOrder) out[o] = (out[o] ?? 0) + 1000;
    return out;
  }, [sparks, progress.attachedOrder]);

  // Complete → full sequence, fade to black, hand over (Req 7.6). Failed → captain + choices (7.7).
  const creatureId = progress.creatureId;
  useEffect(() => {
    if (outcome === 'complete' && creatureId) {
      labLightning.strike();
      void director.transitionTo('complete');
      void say("It's... it's taking.");
      const t1 = setTimeout(() => setFadeOut(true), reducedMotion ? 200 : 2200);
      const t2 = setTimeout(
        () => dispatch({ type: 'LAB_COMPLETE', creatureId }),
        reducedMotion ? 600 : 3400,
      );
      return () => {
        clearTimeout(t1);
        clearTimeout(t2);
      };
    }
    if (outcome === 'failed') {
      dispatch({ type: 'STITCH_FAILED' });
      cinematic.repairFlash(false);
      void director.transitionTo('work');
      void say(`The stitches wouldn't hold. ${progress.failureReason ?? ''}`.trim());
    }
  }, [outcome, creatureId, progress.failureReason, director, dispatch, reducedMotion]);

  const retry = () => {
    setStitchRequest(null);
    setPhase('attaching');
  };

  const interactive = !outcome && (phase === 'diagnosis' || phase === 'attaching');
  const target = `${wreck?.owner ?? ''}/${wreck?.repo ?? ''}`;

  if (loadError) {
    return (
      <div className="act act--pending" role="alert">
        <p>{loadError}</p>
        <ChoicePrompt
          title="Where to?"
          choices={[
            {
              id: 'harbor',
              label: 'Back to harbour',
              onSelect: () => dispatch({ type: 'HARBOR' }),
            },
          ]}
        />
      </div>
    );
  }

  return (
    <div className="act act--lab" data-phase={shownPhase} data-testid="lab">
      <StageCanvas
        label={`Act III: the laboratory — ${target}`}
        onReady={() => setCanvasReady(true)}
      >
        {traits && (
          <LabScene
            director={director}
            traits={traits}
            missing={missing}
            donors={lab.donors}
            slabOrgans={slabOrgans}
            attached={lab.attachedOrgans}
            exhausted={exhausted}
            rerolling={rerolling}
            interactive={interactive}
            showTags={shownPhase !== 'stitching' && shownPhase !== 'complete'}
            lever={leverState}
            surge={surge}
            sutureStates={progress.sutures}
            nodes={progress.nodes}
            sparks={allSparks}
            labels={progress.attachedOrder}
            reducedMotion={reducedMotion}
            lowTier={tier === 'low'}
            keyboardAttach={keyboardAttach}
            onAttach={onAttach}
            onReroll={onReroll}
            onPull={onPull}
          />
        )}
      </StageCanvas>

      <Letterbox visible={letterbox && !interactive && shownPhase !== 'failed'} />
      <Subtitles />

      {phase === 'intro' && <SkipButton onSkip={skipIntro} />}

      {(interactive || shownPhase === 'failed') && (
        <DiagnosisPanel
          diagnosis={diagnosis}
          expanded={panelExpanded && phase === 'diagnosis'}
          attachedOrgans={lab.attachedOrgans}
          attachable={new Set(slabOrgans)}
          canAttach={interactive}
          onAttach={attachViaKeyboard}
          onDismiss={() => {
            setPanelExpanded(false);
            setPhase('attaching');
          }}
          onExpand={() => {
            setPanelExpanded(true);
            setPhase('diagnosis');
          }}
        />
      )}

      {interactive && slabOrgans.length > 0 && (
        <div className="lab-hud-bar" role="status" aria-live="polite">
          <span className="lab-hud-bar__step">
            Organs Stitched: <strong>{lab.attachedOrgans.length}</strong> / {slabOrgans.length}
          </span>
          {!allAttached ? (
            <>
              <span className="lab-hud-bar__hint">
                Drag donor limbs onto the body or click <strong>Stitch</strong>
              </span>
              <button
                type="button"
                className="btn btn--life"
                style={{ padding: '0.35rem 0.78rem', fontSize: '0.75rem' }}
                onClick={stitchAllRemaining}
                data-testid="stitch-all-cta"
              >
                ⚡ Stitch All
              </button>
            </>
          ) : (
            <button
              type="button"
              className="btn btn--lever"
              onClick={onPull}
              data-testid="pull-lever-cta"
            >
              ⚡ Pull the Breaker Lever
            </button>
          )}
        </div>
      )}

      {shownPhase === 'stitching' && (
        <p className="stitch-status" role="status" aria-live="polite">
          {connection === 'reconnecting'
            ? 'Connection lost — reconnecting…'
            : progress.currentFile
              ? `Stitching ${progress.currentFile}`
              : 'Raising the current…'}
        </p>
      )}

      <AnimatePresence>
        {shownPhase === 'failed' && (
          <ChoicePrompt
            key="failed"
            title="The body rejected the stitches."
            choices={[
              { id: 'retry', label: 'Try again', tone: 'life', onSelect: retry },
              {
                id: 'voyage',
                label: 'Back to the voyage',
                onSelect: () =>
                  wreck &&
                  dispatch({ type: 'RESTORE_WRECK', owner: wreck.owner, repo: wreck.repo }),
              },
            ]}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {fadeOut && (
          <motion.div
            className="fade-black"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 1.1 }}
          />
        )}
      </AnimatePresence>
      <AnimatePresence>
        {(!canvasReady || phase === 'loading') && (
          <LoadingScreen
            key="loading"
            progress={canvasReady ? 0.6 : 0.2}
            label="Lighting the lab…"
          />
        )}
      </AnimatePresence>
    </div>
  );
}
