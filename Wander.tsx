import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { stops, wayfinding } from './guide';
import { useWanderAudio } from './WanderAudio';

export type WanderPhase = 'off' | 'connecting' | 'listening' | 'speaking' | 'thinking' | 'error' | 'ended';

export type Wander = {
  phase: WanderPhase;
  /** Latest agent reply (live caption while it streams). */
  text: string;
  /** Latest user utterance (tentative while it streams). */
  transcript: string;
  error: string;
  /** Stop the agent's current reply locally and tell the agent the user is active. */
  interrupt: () => void;
  /** Current mic input level from the audio hook (0 when unavailable). */
  micLevel: number;
  output: ReactNode;
};

// Public ElevenLabs agent id, set in .env.local (see .env.example). Expo inlines EXPO_PUBLIC_* at build time,
// so this must stay a direct `process.env.EXPO_PUBLIC_…` reference.
const agentId = (process.env.EXPO_PUBLIC_WANDER_AGENT_ID ?? '').trim();
// ElevenLabs agent ids look like agent_xxxx; anything else (including the .env.example placeholder) counts as missing.
const configured = /^agent_[A-Za-z0-9]+$/.test(agentId);
const configMessage = 'Wander is not configured. Set EXPO_PUBLIC_WANDER_AGENT_ID in .env.local (see .env.example), then restart Expo.';
const endpoint = configured
  ? `wss://api.elevenlabs.io/v1/convai/conversation?agent_id=${encodeURIComponent(agentId)}`
  : '';
const connectTimeoutMs = 12_000;
const responseTimeoutMs = 25_000;
const greetingFallbackMs = 9_000;
const playbackSettleMs = 1_100;
const activityThrottleMs = 250;

// Short topical labels for each stop, matching the guide's framing.
const labels = ['1843 racecourse', '1930s amusement park'];

function stopIndex(stop: number): number {
  return Math.max(0, Math.min(stops.length - 1, Math.round(Number.isFinite(stop) ? stop : 0)));
}

/** Where the listener is, plus the app's short script as grounding. Built only from guide.ts, so nothing is invented here. */
function stopContext(stop: number): string {
  const i = stopIndex(stop);
  const s = stops[i];
  const cues = wayfinding[i]?.cues ?? [];
  return [
    `The listener is now at stop ${i + 1} of ${stops.length}: ${s.title} (${labels[i] ?? s.year}). Present-day place: ${s.present}. The scene is set in ${s.year}.`,
    `Verified script lines for this stop: ${s.lines.join(' ')}`,
    `Verified answers: ${s.questions.map(q => `${q.q} ${q.a}`).join(' ')}`,
    cues.length
      ? `Visual subjects in the scene to point the listener toward, in order: ${cues.map(c => `${c.label} (${c.prompt.toLowerCase()})`).join('; ')}.`
      : '',
    'These notes are the app\'s short on-screen script, not a limit. Tell the story using your own knowledge base and storytelling instructions as well. Keep to verified history: do not speculate or invent dates, names or events, and say so when you are not sure.',
  ].filter(Boolean).join('\n');
}

function storyRequest(stop: number): string {
  const i = stopIndex(stop);
  const s = stops[i];
  const cues = wayfinding[i]?.cues ?? [];
  const subjects = cues.map(c => c.prompt.toLowerCase()).join(', then ');
  return `Tell me the story of ${s.title} in ${s.year} now, in a few short spoken sentences.`
    + (subjects ? ` Guide where I look with simple directions: ${subjects}.` : '')
    + ' Draw on your knowledge base and keep to verified history, without speculating.';
}

function normalize(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

type Status = 'off' | 'connecting' | 'live' | 'error' | 'ended';

type Incoming = {
  type?: string;
  [key: string]: any;
};

export function useWander(active: boolean, stop: number, muted: boolean): Wander {
  const [status, setStatus] = useState<Status>('off');
  const [thinking, setThinking] = useState(false);
  const [text, setText] = useState('');
  const [transcript, setTranscript] = useState('');
  const [error, setError] = useState('');
  // `halted` latches after an error/close so nothing reconnects until `active` toggles off.
  const [halted, setHalted] = useState(false);
  // `armed` latches once audio is ready so a transient `ready` flicker does not restart the call.
  const [armed, setArmed] = useState(false);

  const socket = useRef<WebSocket | null>(null);
  const initiated = useRef(false);
  const stopRef = useRef(stop);
  stopRef.current = stop;
  const sentStop = useRef(-1);

  const fail = useRef<((message: string) => void) | null>(null);
  const activeRef = useRef(active);
  activeRef.current = active;
  // `manual` is true for the on-screen control; false for automatic barge-in from the audio hook.
  const interruptRef = useRef<(manual: boolean) => void>(() => {});
  const mutedRef = useRef(muted);
  mutedRef.current = muted;

  const onChunk = useCallback((base64: string) => {
    const ws = socket.current;
    if (!ws || ws.readyState !== WebSocket.OPEN || !initiated.current) return;
    try { ws.send(JSON.stringify({ user_audio_chunk: base64 })); } catch {}
  }, []);
  // Outside a live socket (e.g. mic permission denied before connecting), still surface the error and stop.
  const idleFail = useCallback((message: string) => {
    setThinking(false);
    setStatus('error');
    setError(message);
    setHalted(true);
  }, []);
  const onAudioError = useCallback((message: string) => {
    if (!activeRef.current) return;
    (fail.current ?? idleFail)(message || 'Audio failed');
  }, [idleFail]);

  // Without an agent id, never start the mic or open a socket.
  const audioEnabled = configured && active && !halted;
  // Confident human speech over the speaker: stop playback right away and tell the agent.
  const onBargeIn = useCallback(() => {
    if (!activeRef.current || mutedRef.current) return;
    interruptRef.current(false);
  }, []);
  const audio = useWanderAudio(audioEnabled, muted, onChunk, onAudioError, onBargeIn);
  const audioRef = useRef(audio);
  audioRef.current = audio;
  const speakingRef = useRef(audio.speaking);
  speakingRef.current = audio.speaking;

  // Reset everything when the tour leaves live mode.
  useEffect(() => {
    if (active) {
      setStatus(current => (current === 'off' ? 'connecting' : current));
      return;
    }
    setStatus('off');
    setThinking(false);
    setText('');
    setTranscript('');
    setError('');
    setHalted(false);
    setArmed(false);
  }, [active]);

  useEffect(() => {
    if (configured && active && !halted && audio.ready) setArmed(true);
  }, [active, halted, audio.ready]);

  // One conversation per armed session.
  useEffect(() => {
    if (!configured || !armed || !active || halted) return;

    let closed = false;
    let connected = false;
    let lastInterruptId = -1;
    // Local interrupt (manual or barge-in): drop the interrupted reply until the user's transcript or a new reply.
    let barred = false;
    let barId = -1;
    let lastActivityAt = 0;
    let lastAudioId = -1;
    let lastAudioAt = 0;
    let agentHeard = false;
    let greetingDone = false;
    let userSpoke = false;
    let storyRequested = false;
    let metadataAt = 0;
    // Caption for the current agent turn; streamed pieces only show until the final reply lands.
    let caption = '';
    let replyFinal = false;
    // One streaming source per agent turn (spoken alignment or public text parts), never both.
    let captionSource: 'none' | 'alignment' | 'parts' = 'none';
    // Text the app itself sent as user_message; never shown or treated as user speech if echoed back.
    const sentMessages: string[] = [];
    let responseTimer: ReturnType<typeof setTimeout> | undefined;
    let connectTimer: ReturnType<typeof setTimeout> | undefined;
    let watcher: ReturnType<typeof setInterval> | undefined;

    initiated.current = false;
    sentStop.current = -1;
    setStatus('connecting');
    setThinking(false);
    setError('');

    const ws = new WebSocket(endpoint);
    socket.current = ws;

    const send = (message: object) => {
      if (closed || ws.readyState !== WebSocket.OPEN) return false;
      try { ws.send(JSON.stringify(message)); return true; } catch { return false; }
    };

    const clearResponseTimer = () => { if (responseTimer) clearTimeout(responseTimer); responseTimer = undefined; };
    const awaitResponse = () => {
      clearResponseTimer();
      setThinking(true);
      responseTimer = setTimeout(() => halt('error', 'Wander did not respond. Try again.'), responseTimeoutMs);
    };
    const agentActive = () => { clearResponseTimer(); setThinking(false); };

    const teardown = () => {
      if (closed) return;
      closed = true;
      initiated.current = false;
      if (connectTimer) clearTimeout(connectTimer);
      if (watcher) clearInterval(watcher);
      clearResponseTimer();
      if (socket.current === ws) socket.current = null;
      ws.onopen = null;
      ws.onmessage = null;
      ws.onerror = null;
      ws.onclose = null;
      try { ws.close(1000); } catch {}
      try { audioRef.current.clear(); } catch {}
    };

    const halt = (next: 'error' | 'ended', message = '') => {
      if (closed) return;
      teardown();
      setThinking(false);
      setStatus(next);
      if (message) setError(message);
      setHalted(true);
    };
    fail.current = message => halt('error', message);

    connectTimer = setTimeout(() => {
      if (!connected) halt('error', 'Could not reach Wander. Check your connection.');
    }, connectTimeoutMs);

    const sendStopContext = () => {
      const i = stopIndex(stopRef.current);
      if (send({ type: 'contextual_update', text: stopContext(i) })) sentStop.current = i;
    };

    // After the greeting finishes playing, ask once for the current story if the user stayed quiet.
    watcher = setInterval(() => {
      if (closed || !connected || storyRequested || userSpoke) return;
      const now = Date.now();
      const quiet = !speakingRef.current && now - lastAudioAt > playbackSettleMs;
      if (agentHeard && quiet) greetingDone = true;
      const noGreeting = !agentHeard && metadataAt > 0 && now - metadataAt > greetingFallbackMs;
      if (!(greetingDone || noGreeting)) return;
      storyRequested = true;
      const request = storyRequest(stopRef.current);
      if (send({ type: 'user_message', text: request })) { sentMessages.push(normalize(request)); newTurn(); awaitResponse(); }
    }, 300);

    interruptRef.current = manual => {
      // Barge-in only matters while the agent is (or was just) audible; ignore it otherwise.
      if (!manual && !speakingRef.current && Date.now() - lastAudioAt > playbackSettleMs) return;
      // Clear playback first, even if the socket is already gone.
      try { audioRef.current.clear(); } catch {}
      if (closed) return;
      barred = true;
      barId = Math.max(barId, lastAudioId);
      userSpoke = true;
      newTurn();
      const now = Date.now();
      if (manual || now - lastActivityAt >= activityThrottleMs) {
        if (send({ type: 'user_activity' })) lastActivityAt = now;
      }
    };
    const unbar = () => { barred = false; };

    // True when a transcript is the server echoing the app's own user_message (whole or a streamed prefix).
    const isEcho = (said: string) => {
      const heard = normalize(said);
      if (!heard) return true;
      return sentMessages.some(sent => sent === heard || heard.includes(sent) || (heard.length >= 16 && sent.startsWith(heard)));
    };
    const newTurn = () => { caption = ''; replyFinal = false; captionSource = 'none'; };
    const streamCaption = (piece: string, source: 'alignment' | 'parts') => {
      if (replyFinal || !piece) return;
      if (captionSource === 'none') captionSource = source;
      if (captionSource !== source) return;
      caption += piece;
      setText(caption.trim());
    };

    ws.onopen = () => {
      if (closed) return;
      send({ type: 'conversation_initiation_client_data' });
    };

    ws.onmessage = event => {
      if (closed) return;
      let data: Incoming;
      try { data = JSON.parse(typeof event.data === 'string' ? event.data : String(event.data)); }
      catch { return; }

      switch (data.type) {
        case 'conversation_initiation_metadata': {
          connected = true;
          initiated.current = true;
          metadataAt = Date.now();
          if (connectTimer) clearTimeout(connectTimer);
          setStatus('live');
          sendStopContext();
          break;
        }
        case 'ping': {
          const id = data.ping_event?.event_id;
          if (id !== undefined) send({ type: 'pong', event_id: id });
          break;
        }
        case 'audio': {
          const ev = data.audio_event ?? {};
          const raw = ev.event_id;
          const id = raw === undefined || raw === null || raw === '' ? NaN : Number(raw);
          const hasId = Number.isFinite(id);
          // Reply the server already marked as interrupted.
          if (hasId && id <= lastInterruptId) break;
          // Locally interrupted reply: only a strictly newer event id lifts the bar.
          if (barred) {
            if (hasId && id > barId) unbar();
            else break;
          }
          if (hasId) lastAudioId = Math.max(lastAudioId, id);
          const chunk: unknown = ev.audio_base_64;
          if (typeof chunk === 'string' && chunk.length) {
            agentHeard = true;
            lastAudioAt = Date.now();
            agentActive();
            try { audioRef.current.play(chunk); } catch { halt('error', 'Could not play Wander audio.'); return; }
          }
          // Caption fallback from alignment until the final reply text arrives.
          const chars: unknown = ev.alignment?.chars;
          if (Array.isArray(chars) && chars.length) streamCaption(chars.join(''), 'alignment');
          break;
        }
        case 'agent_response': {
          const reply: unknown = data.agent_response_event?.agent_response;
          // While barred this text belongs to the interrupted reply, which was never fully spoken.
          if (barred) break;
          if (typeof reply === 'string' && reply.trim()) {
            agentHeard = true;
            lastAudioAt = Math.max(lastAudioAt, Date.now());
            agentActive();
            replyFinal = true;
            caption = reply.trim();
            setText(caption);
          }
          break;
        }
        case 'agent_response_correction': {
          // The corrected text is what was actually spoken before an interruption.
          const fixed: unknown = data.agent_response_correction_event?.corrected_agent_response;
          if (typeof fixed === 'string' && fixed.trim()) setText(fixed.trim());
          break;
        }
        case 'agent_chat_response_part': {
          const part = data.text_response_part ?? {};
          if (!barred && typeof part.text === 'string' && part.text) { agentActive(); streamCaption(part.text, 'parts'); }
          break;
        }
        case 'tentative_user_transcript': {
          const said: unknown = data.tentative_user_transcription_event?.user_transcript;
          if (typeof said === 'string' && said.trim() && !isEcho(said)) { userSpoke = true; setTranscript(said.trim()); }
          break;
        }
        case 'user_transcript': {
          const said: unknown = data.user_transcription_event?.user_transcript;
          if (typeof said === 'string' && said.trim() && !isEcho(said)) {
            userSpoke = true;
            setTranscript(said.trim());
            unbar();
            newTurn();
            awaitResponse();
          }
          break;
        }
        case 'interruption': {
          const id = Number(data.interruption_event?.event_id);
          if (Number.isFinite(id)) lastInterruptId = Math.max(lastInterruptId, id);
          else lastInterruptId = Math.max(lastInterruptId, lastAudioId);
          userSpoke = true;
          // Server stopped the old reply; its id filter takes over, and later audio is a new reply.
          unbar();
          newTurn();
          try { audioRef.current.clear(); } catch {}
          break;
        }
        case 'client_tool_call': {
          // This tour exposes no client tools; answer so the agent does not stall.
          const id = data.client_tool_call?.tool_call_id;
          if (id) send({ type: 'client_tool_result', tool_call_id: id, result: 'Not available in this app.', is_error: true });
          break;
        }
        case 'error': {
          const message = data.error_event?.message ?? data.message;
          halt('error', typeof message === 'string' && message ? message : 'Wander reported an error.');
          break;
        }
        default:
          break;
      }
    };

    ws.onerror = (event: any) => {
      halt('error', event?.message ? `Connection error: ${event.message}` : 'Connection error.');
    };

    ws.onclose = (event: any) => {
      if (closed) return;
      const code = Number(event?.code);
      const reason = typeof event?.reason === 'string' ? event.reason : '';
      if (connected && (code === 1000 || code === 1001)) halt('ended');
      else halt('error', reason ? `Wander disconnected: ${reason}` : connected ? 'Wander disconnected.' : 'Could not start Wander.');
    };

    return () => {
      teardown();
      fail.current = null;
      interruptRef.current = () => {};
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [armed, active, halted]);

  // Tell the agent when the tour moves to another stop mid-conversation.
  useEffect(() => {
    const i = stopIndex(stop);
    const ws = socket.current;
    if (!ws || ws.readyState !== WebSocket.OPEN || !initiated.current || sentStop.current === i) return;
    try {
      ws.send(JSON.stringify({ type: 'contextual_update', text: stopContext(i) }));
      sentStop.current = i;
    } catch {}
  }, [stop, status]);

  // On unmute, nudge the agent that the user is back so it listens instead of timing out.
  const lastMuted = useRef(muted);
  useEffect(() => {
    const was = lastMuted.current;
    lastMuted.current = muted;
    if (!was || muted) return;
    const ws = socket.current;
    if (!ws || ws.readyState !== WebSocket.OPEN || !initiated.current) return;
    try { ws.send(JSON.stringify({ type: 'user_activity' })); } catch {}
  }, [muted]);

  const interrupt = useCallback(() => { interruptRef.current(true); }, []);
  const micLevel = typeof audio.micLevel === 'number' && Number.isFinite(audio.micLevel) ? audio.micLevel : 0;

  if (!configured) {
    return { phase: active ? 'error' : 'off', text: '', transcript: '', error: active ? configMessage : '', interrupt, micLevel: 0, output: audio.output };
  }

  let phase: WanderPhase;
  if (!active) phase = 'off';
  else if (status === 'error' || status === 'ended') phase = status;
  else if (status !== 'live') phase = 'connecting';
  else if (audio.speaking) phase = 'speaking';
  else if (thinking) phase = 'thinking';
  else phase = 'listening';

  return { phase, text, transcript, error, interrupt, micLevel: active ? micLevel : 0, output: audio.output };
}
