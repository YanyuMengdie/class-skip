import { RealtimeEvents, type RealtimeConnection } from '@elevenlabs/client';
import { fetchRealtimeToken, openScribeMicrophone } from './elevenLabsRealtimeService';

// The study page and the extension's isolated world share DOM events.
export function installCompanionDictation() {
  let cancel: (() => void) | undefined;
  window.addEventListener('cat-dictate', async event => {
    const { id } = (event as CustomEvent).detail ?? {};
    if (typeof id !== 'string' || !/^[a-z0-9-]{36}$/i.test(id)) return;
    event.preventDefault();
    cancel?.();
    const controller = new AbortController();
    const { signal } = controller;
    let connection: RealtimeConnection | undefined;
    let finishing = false;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    let reconnects = 0;
    const emit = (kind: string, text = '') => window.dispatchEvent(new CustomEvent('cat-transcript-' + id, { detail: { kind, text } }));
    function end(kind = 'end', message = '') {
      if (signal.aborted) return;
      controller.abort();
      clearTimeout(timeout);
      cancel = undefined;
      connection?.close();
      emit(kind, message);
    }
    cancel = () => end();
    window.addEventListener('pagehide', cancel, { signal });
    window.addEventListener('cat-dictate-stop-' + id, e => {
      if ((e as CustomEvent).detail !== 'finish' || !connection) return end();
      if (finishing) return;
      finishing = true;
      try {
        connection.mute();
        connection.commit();
        timeout = setTimeout(() => end(), 1500);
      } catch { end(); }
    }, { signal });
    async function connect() {
      try {
        const token = await fetchRealtimeToken(signal);
        if (signal.aborted) return;
        const current = openScribeMicrophone(token);
        connection = current;
        const live = () => !signal.aborted && connection === current;
        const reconnect = () => {
          if (!live()) return;
          if (finishing || reconnects >= 2) return end(finishing ? 'end' : 'unavailable');
          connection = undefined;
          current.close();
          emit('break');
          timeout = setTimeout(connect, 300 * ++reconnects);
        };
        current.on(RealtimeEvents.SESSION_STARTED, () => { if (live()) emit('listening'); });
        current.on(RealtimeEvents.PARTIAL_TRANSCRIPT, m => {
          if (live()) { reconnects = 0; emit('partial', m.text); }
        });
        current.on(RealtimeEvents.COMMITTED_TRANSCRIPT, m => {
          if (!live()) return;
          reconnects = 0;
          emit('committed', m.text);
          if (finishing) end();
        });
        current.on(RealtimeEvents.ERROR, m => {
          if (!live()) return;
          if (['insufficient_audio_activity', 'session_time_limit_exceeded'].includes(m.message_type)) {
            reconnects = 0;
            reconnect();
          } else end(finishing ? 'end' : 'unavailable');
        });
        current.on(RealtimeEvents.CLOSE, reconnect);
      } catch { end('unavailable'); }
    }
    await connect();
  });
}
