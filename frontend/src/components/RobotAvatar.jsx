import { useEffect, useRef } from 'react';

// A friendly made-of-glass robot mascot. It shares the exact state machine
// the mic already uses — idle | listening | hearing | thinking | speaking —
// so it reacts live to the conversation instead of just sitting there.
// `mood` is a separate, momentary layer ('happy' | 'oops') used by Read
// mode to react to a score, independent of the mic state.
export default function RobotAvatar({ state = 'idle', mood = '', size = 110, label }) {
  const eyesRef = useRef(null);

  useEffect(() => {
    let timer;
    const blink = () => {
      if (eyesRef.current) {
        eyesRef.current.classList.add('blink');
        setTimeout(() => eyesRef.current && eyesRef.current.classList.remove('blink'), 140);
      }
      timer = setTimeout(blink, 2400 + Math.random() * 2600);
    };
    timer = setTimeout(blink, 1200);
    return () => clearTimeout(timer);
  }, []);

  const cls = ['robot', state, mood].filter(Boolean).join(' ');

  return (
    <div className="robot-wrap">
      <div className={cls} style={{ width: size, height: size }} role="img" aria-label={label || `Tutor robot, ${mood || state}`}>
        <span className="ring r1" />
        <span className="ring r2" />
        <span className="ring r3" />
        <svg viewBox="0 0 120 120" className="robot-svg">
          <defs>
            <linearGradient id="robotGlass" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="rgba(255,255,255,0.9)" />
              <stop offset="50%" stopColor="rgba(200,215,255,0.55)" />
              <stop offset="100%" stopColor="rgba(130,160,255,0.38)" />
            </linearGradient>
            <linearGradient id="robotShine" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="rgba(255,255,255,0.95)" />
              <stop offset="100%" stopColor="rgba(255,255,255,0)" />
            </linearGradient>
          </defs>

          <line x1="60" y1="9" x2="60" y2="23" className="robot-stem" />
          <circle className="robot-antenna" cx="60" cy="8" r="6" />

          <rect className="robot-ear left" x="3" y="47" width="11" height="28" rx="5.5" />
          <rect className="robot-ear right" x="106" y="47" width="11" height="28" rx="5.5" />

          <rect x="17" y="21" width="86" height="78" rx="28" fill="url(#robotGlass)" stroke="rgba(255,255,255,.7)" strokeWidth="2" />
          <rect x="22" y="26" width="76" height="28" rx="18" fill="url(#robotShine)" opacity="0.55" />

          <g ref={eyesRef} className="robot-eyes">
            <circle className="robot-eye left" cx="45" cy="59" r="8" />
            <circle className="robot-eye right" cx="75" cy="59" r="8" />
          </g>

          <g className="robot-mouth">
            <rect className="bar b1" x="43" y="81" width="5" height="8" rx="2.5" />
            <rect className="bar b2" x="51" y="78" width="5" height="13" rx="2.5" />
            <rect className="bar b3" x="59" y="80" width="5" height="9" rx="2.5" />
            <rect className="bar b4" x="67" y="78" width="5" height="13" rx="2.5" />
            <rect className="bar b5" x="75" y="81" width="5" height="8" rx="2.5" />
          </g>
          <path className="robot-smile" d="M44 83 Q60 96 76 83" />
          <path className="robot-frown" d="M44 90 Q60 79 76 90" />
        </svg>
      </div>
      {label && <div className="robot-caption">{label}</div>}
    </div>
  );
}
