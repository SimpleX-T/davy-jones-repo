// Persistent movie-game cinema chrome: whisper-quiet top bar (Act chapter badge, Harbor return,
// Soundscape & Voice toggles, GitHub OAuth sign-in pill) + theatrical Chapter Title Card on Act changes.
import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { api, oauthUpgradeUrl, type AuthMe } from '@/lib/api';
import { soundscape, useAudio, type SoundAct } from '@/lib/audio';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { useJourney, type JourneyStateId } from '@/state/journey';

interface ChapterMeta {
  numeral: string;
  title: string;
  subtitle: string;
  sound: SoundAct;
}

const CHAPTERS: Record<JourneyStateId, ChapterMeta> = {
  harbor: {
    numeral: 'ACT I',
    title: 'THE HARBOR',
    subtitle: 'Midnight fog upon the graveyard of abandoned code.',
    sound: 'harbor',
  },
  voyage: {
    numeral: 'ACT II',
    title: 'THE VOYAGE',
    subtitle: 'Sailing out to hear how the ship went down.',
    sound: 'voyage',
  },
  wreck: {
    numeral: 'ACT II',
    title: 'THE WRECK',
    subtitle: 'The drowned voyager rises from the black water.',
    sound: 'voyage',
  },
  rest: {
    numeral: 'RITE OF PASSAGE',
    title: 'PUT TO REST',
    subtitle: 'Sea burial, Viking pyre, or a wreath upon the dark tide.',
    sound: 'voyage',
  },
  lab: {
    numeral: 'ACT III',
    title: 'THE LABORATORY',
    subtitle: 'Harvest unrelated organs. Pull the breaker. Defy death.',
    sound: 'lab',
  },
  awakening: {
    numeral: 'ACT IV',
    title: 'THE AWAKENING',
    subtitle: 'The creature runs, breaks, learns, and teaches itself to live.',
    sound: 'awakening',
  },
  reveal: {
    numeral: 'ACT V',
    title: 'THE REVEAL',
    subtitle: 'Behind the velvet curtain: living code and provenance.',
    sound: 'reveal',
  },
};

export function CinemaChrome() {
  const current = useJourney((s) => s.current);
  const dispatch = useJourney((s) => s.dispatch);
  const reducedMotion = useReducedMotion();
  const muted = useAudio((s) => s.muted);
  const voiceMuted = useAudio((s) => s.voiceMuted);
  const toggleMute = useAudio((s) => s.toggleMute);
  const toggleVoiceMute = useAudio((s) => s.toggleVoiceMute);
  const setAct = useAudio((s) => s.setAct);

  const [auth, setAuth] = useState<AuthMe | null>(null);
  const [card, setCard] = useState<ChapterMeta | null>(null);
  const prevChapter = useRef<string>('harbor');

  const meta = CHAPTERS[current];

  useEffect(() => {
    setAct(meta.sound);
  }, [meta.sound, setAct]);

  // Show a brief cinematic chapter title card when entering a new Act (not between voyage→wreck).
  useEffect(() => {
    const key = current === 'wreck' ? 'voyage' : current;
    if (key === prevChapter.current) return;
    prevChapter.current = key;
    if (key === 'harbor' || reducedMotion) return;
    const chapter = CHAPTERS[current];
    const show = setTimeout(() => {
      setCard(chapter);
      soundscape.playChapterChime();
    }, 0);
    const hide = setTimeout(() => setCard(null), 1850);
    return () => {
      clearTimeout(show);
      clearTimeout(hide);
    };
  }, [current, reducedMotion]);

  useEffect(() => {
    let active = true;
    api
      .authMe?.()
      .then((res) => {
        if (active) setAuth(res);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [current]);

  const signOut = async () => {
    await api.authLogout?.();
    setAuth((a) => (a ? { ...a, authenticated: false, user: null } : null));
  };

  return (
    <>
      <header className="cinema-bar" aria-label="Voyage controls">
        <div className="cinema-bar__left">
          {current !== 'harbor' && (
            <button
              type="button"
              className="cinema-pill cinema-pill--link"
              onClick={() => dispatch({ type: 'HARBOR' })}
              title="Return to The Harbor"
            >
              ⚓ Harbor
            </button>
          )}
          <span className="cinema-chapter" aria-live="polite">
            <strong>{meta.numeral}</strong>
            <span className="cinema-chapter__sep">·</span>
            <span>{meta.title}</span>
          </span>
        </div>

        <div className="cinema-bar__right">
          <button
            type="button"
            className="cinema-pill"
            onClick={toggleMute}
            aria-pressed={muted}
            title={muted ? 'Unmute ambient soundscape' : 'Mute ambient soundscape'}
          >
            {muted ? '🔇 Ambience' : '🔊 Ambience'}
          </button>
          <button
            type="button"
            className="cinema-pill"
            onClick={toggleVoiceMute}
            aria-pressed={voiceMuted}
            title={voiceMuted ? 'Unmute Captain & Creature voices' : 'Mute spoken voices'}
          >
            {voiceMuted ? '💬 Silent Voice' : '🎙 Voice'}
          </button>

          {auth?.authenticated && auth.user ? (
            <div className="cinema-user">
              {auth.user.avatarUrl && (
                <img src={auth.user.avatarUrl} alt="" className="cinema-user__avatar" />
              )}
              <span>@{auth.user.login}</span>
              <button type="button" className="cinema-user__out" onClick={() => void signOut()}>
                Sign out
              </button>
            </div>
          ) : auth?.oauthConfigured ? (
            <a
              className="cinema-pill cinema-pill--gold"
              href={oauthUpgradeUrl('read:user', window.location.href)}
            >
              Sign in with GitHub
            </a>
          ) : null}
        </div>
      </header>

      <AnimatePresence>
        {card && (
          <motion.div
            key={card.numeral + card.title}
            className="chapter-card"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.45 }}
            aria-hidden="true"
          >
            <div className="chapter-card__inner">
              <span className="chapter-card__numeral">{card.numeral}</span>
              <h2 className="chapter-card__title">{card.title}</h2>
              <p className="chapter-card__sub">{card.subtitle}</p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
