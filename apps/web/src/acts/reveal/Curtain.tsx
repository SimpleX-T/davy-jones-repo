// Curtain panels that close over the orbit and part over 1.5 s to reveal the Project_View
// (lab 2.5D notes: sprite panels via GSAP). They are DOM panels so they can cover both the
// canvas and the DOM Project_View during the hand-over.
import { useEffect, useLayoutEffect, useRef } from 'react';
import gsap from 'gsap';

export type CurtainState = 'open' | 'closed' | 'opening';

export function Curtain({
  state,
  reducedMotion,
  onOpened,
}: {
  state: CurtainState;
  reducedMotion: boolean;
  onOpened?: () => void;
}) {
  const left = useRef<HTMLDivElement>(null);
  const right = useRef<HTMLDivElement>(null);
  const cb = useRef(onOpened);
  useEffect(() => {
    cb.current = onOpened;
  }, [onOpened]);

  // Start parted. Set via GSAP (not an inline percent transform, which GSAP reads as pixels).
  useLayoutEffect(() => {
    gsap.set(left.current, { xPercent: -100, x: 0 });
    gsap.set(right.current, { xPercent: 100, x: 0 });
  }, []);

  useEffect(() => {
    const l = left.current;
    const r = right.current;
    if (!l || !r) return;
    const closed = state === 'closed';
    const dur = reducedMotion ? 0 : closed ? 0.8 : 1.5;
    const tl = gsap.timeline({ onComplete: () => state === 'opening' && cb.current?.() });
    tl.to(
      l,
      {
        xPercent: closed ? 0 : -100,
        duration: dur,
        ease: closed ? 'power2.inOut' : 'power3.inOut',
      },
      0,
    );
    tl.to(
      r,
      { xPercent: closed ? 0 : 100, duration: dur, ease: closed ? 'power2.inOut' : 'power3.inOut' },
      0,
    );
    return () => {
      tl.kill();
    };
  }, [state, reducedMotion]);

  return (
    <div className="curtain" aria-hidden data-state={state}>
      <div ref={left} className="curtain__panel curtain__panel--left" />
      <div ref={right} className="curtain__panel curtain__panel--right" />
    </div>
  );
}
