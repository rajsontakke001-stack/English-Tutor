import { useState, useEffect } from 'react';

// Animated accuracy ring, 0..100. Shared by every scored practice mode
// (Read paragraphs, Word practice, Tongue twisters, Weak words).
export default function ScoreRing({ value }) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    let raf;
    const start = performance.now();
    const dur = 900;
    const step = (now) => {
      const k = Math.min(1, (now - start) / dur);
      setShown(Math.round(value * (1 - Math.pow(1 - k, 3))));
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  const R = 44;
  const C = 2 * Math.PI * R;
  const color = value >= 90 ? 'var(--teal)' : value >= 60 ? 'var(--gold)' : 'var(--pink)';
  return (
    <div className="score-ring">
      <svg viewBox="0 0 100 100">
        <circle cx="50" cy="50" r={R} className="track" />
        <circle
          cx="50" cy="50" r={R}
          className="bar"
          stroke={color}
          strokeDasharray={C}
          strokeDashoffset={C * (1 - shown / 100)}
          transform="rotate(-90 50 50)"
        />
      </svg>
      <div className="num" style={{ color }}>{shown}%</div>
    </div>
  );
}
