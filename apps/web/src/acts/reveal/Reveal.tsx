// Act V (lab tasks 23–28): the orbit around the finished creature, curtains, then the Project_View.
// Restored links (/creature/:id) and reduced motion go straight to the Project_View.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import type { CreatureData } from '@djr/shared';
import { api } from '@/lib/api';
import { hush } from '@/lib/say';
import { SkipButton } from '@/components/hud/SkipButton';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { CameraDirector } from '@/scenes/stage/camera-director';
import { Letterbox } from '@/scenes/stage/Letterbox';
import { StageCanvas } from '@/scenes/stage/StageCanvas';
import { useJourney } from '@/state/journey';
import { Curtain, type CurtainState } from './Curtain';
import { ProjectView } from './ProjectView';
import { RevealScene } from './RevealScene';
import { ORBIT_SECONDS, REVEAL_SHOTS } from './shots';

type Stage = 'orbit' | 'closing' | 'project';

export default function Reveal() {
  const dispatch = useJourney((s) => s.dispatch);
  const reveal = useJourney((s) => s.reveal);
  const creatureId = reveal.creatureId ?? '';
  const reducedMotion = useReducedMotion();
  const direct = reveal.skipCinematic || reducedMotion;

  const [creature, setCreature] = useState<CreatureData | null>(null);
  const [stage, setStage] = useState<Stage>(direct ? 'project' : 'orbit');
  const [curtain, setCurtain] = useState<CurtainState>('open');
  const [failed, setFailed] = useState(false);

  const director = useMemo(
    () => new CameraDirector({ act: 'act5-reveal', shots: REVEAL_SHOTS, fallback: 'reveal-orbit' }),
    [],
  );

  useEffect(() => {
    hush();
    let cancelled = false;
    api
      .creature(creatureId)
      .then((c) => !cancelled && setCreature(c))
      .catch((err: unknown) => {
        console.error('[reveal] creature failed to load', err);
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [creatureId]);

  const finishOrbit = useCallback(() => {
    dispatch({ type: 'ORBIT_COMPLETE' });
    setStage('closing');
    setCurtain('closed');
    // Curtains meet (0.8 s), the Project_View mounts behind them, then they part over 1.5 s.
    setTimeout(() => {
      setStage('project');
      setCurtain('opening');
    }, 900);
  }, [dispatch]);

  useEffect(() => {
    if (stage !== 'orbit' || !creature) return;
    let cancelled = false;
    void director.transitionTo('reveal-orbit').then(() => !cancelled && finishOrbit());
    // The sequence promise also covers a failed sequence; this guarantees the hand-off.
    const guard = setTimeout(() => !cancelled && finishOrbit(), (ORBIT_SECONDS + 2) * 1000);
    return () => {
      cancelled = true;
      clearTimeout(guard);
    };
  }, [stage, creature, director, finishOrbit]);

  useEffect(() => {
    if (stage !== 'orbit') return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && finishOrbit();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [stage, finishOrbit]);

  if (failed) {
    return (
      <div className="act act--pending" role="alert">
        This creature has wandered off. Its record could not be found.
      </div>
    );
  }

  return (
    <div className="act act--reveal" data-stage={stage} data-testid="reveal">
      {stage !== 'project' && creature && (
        <>
          <StageCanvas label="Act V: the creature revealed">
            <RevealScene creature={creature} director={director} reducedMotion={reducedMotion} />
          </StageCanvas>
          <Letterbox visible={stage === 'orbit'} />
          {stage === 'orbit' && (
            <>
              <SkipButton onSkip={finishOrbit} label="Skip orbit" />
              <div className="reveal-placard">
                <span className="reveal-placard__kicker">
                  RESURRECTED FROM {creature.autopsy.repoId.toUpperCase()} · {creature.donors.length} DONOR ORGANS
                </span>
                {(() => {
                  const full = creature.fusionPlan.creatureConcept.trim();
                  const colon = full.indexOf(':');
                  const title =
                    colon > 0 && colon < 72
                      ? full.slice(0, colon).trim()
                      : full.length > 64
                        ? `${full.slice(0, 61).trimEnd()}…`
                        : full;
                  const desc = colon > 0 && colon < 72 ? full.slice(colon + 1).trim() : full;
                  return (
                    <>
                      <h2 className="reveal-placard__title">{title}</h2>
                      {desc && desc !== title && <p className="reveal-placard__desc">{desc}</p>}
                    </>
                  );
                })()}
                <div className="reveal-placard__donors">
                  {creature.donors.map((d) => (
                    <span key={d.organ} className="reveal-donor-chip">
                      <strong>{d.organ}</strong> · {d.repoId}
                    </span>
                  ))}
                </div>
                <button type="button" className="btn btn--gold" onClick={finishOrbit}>
                  Open the Velvet Curtain — Inspect Code &amp; Live App →
                </button>
              </div>
            </>
          )}
        </>
      )}
      {stage === 'project' && (
        <motion.div
          className="act"
          initial={{ opacity: direct ? 0 : 1 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.5 }}
        >
          <ProjectView creature={creature} creatureId={creatureId} />
        </motion.div>
      )}
      {!direct && (
        <Curtain
          state={curtain}
          reducedMotion={reducedMotion}
          onOpened={() => dispatch({ type: 'REVEAL_COMPLETE' })}
        />
      )}
    </div>
  );
}
