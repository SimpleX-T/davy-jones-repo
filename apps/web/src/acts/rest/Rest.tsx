// Put to rest (lab Req 8–10, task 30). Owned wrecks: bury (TOMBSTONE.md + archive, reversible) or
// burn (typed confirmation, permanent). Others: lay a wreath (star + Epitaph_Card). The wreck scene
// stays on stage for the cinematics; every ending returns to the voyage at the next wreck.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ApiError, api, oauthUpgradeUrl, type WreathResult } from '@/lib/api';
import { hush, lineJaw, say } from '@/lib/say';
import { ChoicePrompt } from '@/components/hud/ChoicePrompt';
import { Subtitles } from '@/components/hud/Subtitles';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { CameraDirector } from '@/scenes/stage/camera-director';
import { Letterbox } from '@/scenes/stage/Letterbox';
import { StageCanvas } from '@/scenes/stage/StageCanvas';
import { useFx } from '@/scenes/stage/fx';
import { VoyageScene } from '@/acts/voyage/VoyageScene';
import { ACT2_SHOTS } from '@/acts/voyage/shots';
import { currentWreck, useJourney } from '@/state/journey';
import { useQuality } from '@/state/settings';
import { BurialConfirmModal } from './BurialConfirmModal';
import { BurnConfirmModal } from './BurnConfirmModal';
import { WreathSharePanel } from './WreathSharePanel';

type Stage = 'choose' | 'burn-confirm' | 'buried' | 'burning' | 'black' | 'wreath-share';

const BURIED_HOLD_MS = 9000;
const NO_HIGHLIGHTS: ReadonlySet<string> = new Set();
const BURN_TO_BLACK_MS = 8000;

function reason(err: unknown): string {
  const raw =
    err instanceof ApiError
      ? err.message
      : err instanceof Error
        ? err.message
        : 'The sea would not take it.';
  // Never leak raw JSON validation arrays into the in-world dialogue.
  if (raw.trim().startsWith('[') || raw.trim().startsWith('{')) {
    return 'The harbor ledger refused that charter. Try again in a moment.';
  }
  return raw;
}

export default function Rest() {
  const journey = useJourney();
  const dispatch = journey.dispatch;
  const wreck = currentWreck(journey);
  const repoId = wreck ? `${wreck.owner}/${wreck.repo}` : '';
  const sessionId = journey.sessionId || journey.lab.sessionId || 'voyage';
  const owned = !!wreck?.owned;
  const reducedMotion = useReducedMotion();
  const tier = useQuality();

  const [stage, setStage] = useState<Stage>('choose');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [upgradeUrl, setUpgradeUrl] = useState<string | null>(null);
  const [wreath, setWreath] = useState<WreathResult | null>(null);

  const director = useMemo(
    () => new CameraDirector({ act: 'act2-rest', shots: ACT2_SHOTS, fallback: 'establishing' }),
    [],
  );
  useEffect(() => director.setReducedMotion(reducedMotion), [director, reducedMotion]);
  useEffect(() => {
    useFx.getState().setGrade('voyage');
    return () => hush();
  }, []);

  const finish = useCallback(() => dispatch({ type: 'REST_COMPLETE' }), [dispatch]);

  const fail = (msg: string) => {
    setError(msg);
    void say(`The sea would not take it. ${msg}`, 'captain');
  };

  const bury = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.bury({ sessionId, repoId });
      setStage('buried');
      void director.transitionTo('establishing');
      void say(
        `Rest now, ${wreck?.repo ?? 'old ship'}. The sea keeps what it is given, and gives it back if asked.`,
        'captain',
      );
    } catch (err) {
      fail(reason(err));
    } finally {
      setBusy(false);
    }
  };

  const burn = async (typed: string) => {
    setBusy(true);
    setError(null);
    setUpgradeUrl(null);
    try {
      await api.burn({ sessionId, repoId, typedConfirmation: typed });
      setStage('burning');
      void director.transitionTo('establishing');
      void say(
        `She burns bright for a ship that sailed so short. Fair winds, ${wreck?.repo ?? 'old ship'}.`,
        'captain',
      );
    } catch (err) {
      const scope =
        err instanceof ApiError && err.status === 401
          ? (err.body as { requiresScope?: string } | null)?.requiresScope
          : undefined;
      if (scope) {
        setUpgradeUrl(oauthUpgradeUrl(scope, window.location.href));
        setError('GitHub needs your permission to delete repositories before the ship can burn.');
      } else {
        // Req 9.6: back to the burial choice with the reason.
        setStage('choose');
        fail(reason(err));
      }
    } finally {
      setBusy(false);
    }
  };

  const layWreath = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await api.wreath({ sessionId, repoId });
      setWreath(r);
      setStage('wreath-share');
      void say(`A wreath on the water for ${wreck?.repo ?? 'her'}. Someone remembered.`, 'captain');
    } catch (err) {
      fail(reason(err));
    } finally {
      setBusy(false);
    }
  };

  // Burial: hold on the empty sea with the "can be undone" note, then sail on.
  useEffect(() => {
    if (stage !== 'buried') return;
    const t = setTimeout(finish, BURIED_HOLD_MS);
    return () => clearTimeout(t);
  }, [stage, finish]);
  // Burning: the pyre, the eulogy, then a fade to black, then sail on.
  useEffect(() => {
    if (stage === 'burning') {
      const t = setTimeout(() => setStage('black'), reducedMotion ? 2500 : BURN_TO_BLACK_MS);
      return () => clearTimeout(t);
    }
    if (stage === 'black') {
      const t = setTimeout(finish, 1600);
      return () => clearTimeout(t);
    }
  }, [stage, finish, reducedMotion]);

  if (!wreck) {
    return (
      <div className="act act--pending" role="alert">
        There is no wreck here to put to rest.
      </div>
    );
  }

  const ceremony =
    stage === 'buried' ? 'bury' : stage === 'burning' || stage === 'black' ? 'burn' : null;

  return (
    <div className="act act--rest" data-testid="rest" data-stage={stage}>
      <StageCanvas
        label={`Putting ${repoId} to rest`}
        onReady={() => void director.transitionTo('over-the-shoulder')}
      >
        <VoyageScene
          target={wreck}
          phase="choosing"
          director={director}
          jaw={lineJaw.captain}
          gesture={null}
          highlighted={NO_HIGHLIGHTS}
          tier={tier}
          reducedMotion={reducedMotion}
          skipNonce={1}
          ceremony={ceremony}
          showTags={false}
        />
      </StageCanvas>
      <Letterbox visible={ceremony !== null} />
      <Subtitles />

      {stage === 'choose' && owned && (
        <BurialConfirmModal
          repoId={repoId}
          busy={busy}
          error={error}
          onBury={() => void bury()}
          onBurn={() => {
            setError(null);
            setStage('burn-confirm');
          }}
          onCancel={() => dispatch({ type: 'REST_CANCEL' })}
        />
      )}
      {stage === 'burn-confirm' && (
        <BurnConfirmModal
          repoId={repoId}
          busy={busy}
          error={error}
          upgradeUrl={upgradeUrl}
          onConfirm={(typed) => void burn(typed)}
          onBack={() => {
            setError(null);
            setStage('choose');
          }}
        />
      )}
      {stage === 'choose' && !owned && (
        <ChoicePrompt
          title={
            busy
              ? 'Weaving the wreath…'
              : error
                ? `The wreath sank: ${error}`
                : `Lay a wreath for ${repoId}?`
          }
          choices={[
            {
              id: 'wreath',
              label: busy ? 'Weaving…' : 'Lay a wreath',
              onSelect: () => !busy && void layWreath(),
            },
            {
              id: 'back',
              label: 'Not yet',
              onSelect: () => !busy && dispatch({ type: 'REST_CANCEL' }),
            },
          ]}
        />
      )}
      {stage === 'wreath-share' && wreath && (
        <WreathSharePanel repoId={repoId} result={wreath} onClose={finish} />
      )}

      {stage === 'buried' && (
        <div className="rest-note" role="status" data-testid="buried-note">
          <p>
            {repoId} is buried and archived. This can be undone — unarchive the repo on GitHub to
            restore it.
          </p>
          <button type="button" className="btn btn--ghost" onClick={finish}>
            Sail on
          </button>
        </div>
      )}
      <div className={stage === 'black' ? 'fade-black fade-black--on' : 'fade-black'} aria-hidden />
    </div>
  );
}
