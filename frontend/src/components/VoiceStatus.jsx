import { useServerVoiceStatus, stopServer, retryServer, dismissServerError } from '../lib/serverTts';

// Shows what the free natural server voice is doing: loading, speaking (with Stop), or a clear
// error with Retry. Renders nothing while idle.
// `inline` = inside the Voice settings card; otherwise a small floating bar for every practice mode.
export default function VoiceStatus({ inline = false }) {
  const st = useServerVoiceStatus();
  if (st.phase === 'idle') return null;
  const who = st.label || 'Natural';

  return (
    <div
      className={inline ? 'voice-status mr-inline ' + st.phase : 'mr-voice-bar ' + st.phase}
      role={st.phase === 'error' ? 'alert' : 'status'}
      aria-live="polite"
    >
      {st.phase === 'loading' && <span>⏳ Loading {who} voice…</span>}
      {st.phase === 'playing' && <span>🔊 {who} voice is speaking</span>}
      {st.phase === 'error' && <span>⚠️ {st.error.message}</span>}
      <span className="mr-actions">
        {(st.phase === 'loading' || st.phase === 'playing') && (
          <button type="button" onClick={stopServer}>Stop</button>
        )}
        {st.phase === 'error' && st.error.code !== 'language-not-supported' && (
          <button type="button" onClick={retryServer}>Retry</button>
        )}
        {st.phase === 'error' && (
          <button type="button" onClick={dismissServerError}>Dismiss</button>
        )}
      </span>
    </div>
  );
}
