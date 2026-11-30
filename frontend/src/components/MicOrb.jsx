import { useEffect, useRef } from 'react';

// Live equaliser. Reads loudness from levelRef (0..1) every frame and moves the
// bars directly in the DOM, so there are no React re-renders at 60fps.
// state: 'idle' | 'listening' | 'hearing' | 'speaking'
export function VoiceWave({ levelRef, state = 'idle', bars = 27 }) {
  const els = useRef([]);
  const stateRef = useRef(state);
  stateRef.current = state;

  useEffect(() => {
    let raf;
    const t0 = performance.now();
    const loop = (now) => {
      const t = (now - t0) / 1000;
      const st = stateRef.current;
      let lvl = 0;
      if (st === 'listening' || st === 'hearing') lvl = levelRef ? levelRef.current : 0;
      else if (st === 'speaking') lvl = 0.45 + 0.3 * Math.sin(t * 4.2) * Math.sin(t * 1.7 + 1);
      for (let i = 0; i < els.current.length; i++) {
        const el = els.current[i];
        if (!el) continue;
        const pos = i / (bars - 1);
        const env = 1 - Math.abs(pos * 2 - 1) * 0.6; // taller in the middle
        const wob = 0.55 + 0.45 * Math.sin(t * 9 + i * 1.15);
        const idle = 0.1 + 0.05 * Math.sin(t * 2 + i * 0.5);
        el.style.transform = `scaleY(${Math.min(1, idle + lvl * env * wob * 1.1).toFixed(3)})`;
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [levelRef, bars]);

  return (
    <div className={'voice-wave ' + state} aria-hidden="true">
      {Array.from({ length: bars }, (_, i) => (
        <span key={i} ref={(el) => (els.current[i] = el)} />
      ))}
    </div>
  );
}

const MicIcon = () => (
  <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <rect x="9" y="2" width="6" height="12" rx="3" fill="currentColor" stroke="none" />
    <path d="M5 11a7 7 0 0 0 14 0" />
    <path d="M12 18v4" />
  </svg>
);
const StopIcon = () => (
  <svg width="28" height="28" viewBox="0 0 24 24" fill="currentColor">
    <rect x="6" y="6" width="12" height="12" rx="3" />
  </svg>
);

// The big mic button. Pulses with your actual voice level.
// state: 'idle' | 'listening' (waiting for you) | 'hearing' (voice detected)
export default function MicOrb({ state = 'idle', levelRef, onClick, disabled }) {
  const wrap = useRef(null);
  const stateRef = useRef(state);
  stateRef.current = state;

  useEffect(() => {
    let raf;
    const loop = () => {
      const on = stateRef.current === 'listening' || stateRef.current === 'hearing';
      const lvl = on && levelRef ? levelRef.current : 0;
      if (wrap.current) wrap.current.style.setProperty('--lvl', lvl.toFixed(3));
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [levelRef]);

  const active = state === 'listening' || state === 'hearing';
  return (
    <div ref={wrap} className={'orb-wrap ' + state}>
      <span className="ring r1" />
      <span className="ring r2" />
      <span className="ring r3" />
      <button
        className={'mic-btn ' + state}
        onClick={onClick}
        disabled={disabled}
        aria-label={active ? 'Stop listening' : 'Start speaking'}
      >
        {active ? <StopIcon /> : <MicIcon />}
      </button>
    </div>
  );
}
