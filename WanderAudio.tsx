import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState, Platform, StyleSheet, View } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import { AudioModule, requestRecordingPermissionsAsync, setAudioModeAsync } from 'expo-audio';

// PCM 16 kHz mono signed 16-bit little-endian, both directions.
type Stream = InstanceType<typeof AudioModule.AudioStream>;

const RATE = 16_000;
const FRAME = 320; // 20 ms gate frame
const CHUNK = 1_600; // 100 ms per outgoing chunk
const ECHO_TAIL_MS = 300; // room/speaker reverb after playback ends
const PRE_ROLL = Math.round(0.5 * RATE);
// Barge-in: echo is predicted from the PCM we are playing (reference envelope x
// learned speaker->mic coupling). Mic frames clearly above that prediction count
// as the user. Arming tolerates gaps between syllables.
const LEVEL_MS = 20; // reference envelope resolution
const REF_BACK_MS = 650; // output + capture latency the echo may lag by
const REF_AHEAD_MS = 100; // estimate may run late
// Above the 90th-percentile echo prediction: ~3 dB for weak echo, ~4 dB once the
// learned speaker->mic coupling is strong (speakerphone at volume).
const BARGE_MARGIN_LOW = 1.4;
const BARGE_MARGIN_HIGH = 1.6;
const STRONG_COUPLING = 0.35;
const BARGE_WINDOW = 25; // frames (500 ms)
const BARGE_VOICED = 5; // voiced frames in window (100 ms of speech)
const BARGE_RELEASE = Math.round(0.9 * RATE);
const COUPLING_START = 0.7; // conservative until learned
const WARMUP_FRAMES = 75; // ~1.5 s of guide audio to learn the echo before allowing barge-in
const LAG_SPAN_MS = 40; // reference window half-width once the echo delay is known
const LAG_HISTORY = 150; // echo-only frames kept for delay estimation (~3 s)
const LAG_MIN_CORRELATION = 0.5;
const FLOOR = 0.005; // absolute speech floor (quiet microphones)
const LEVEL_INTERVAL_MS = 166; // micLevel updates at most ~6 fps
const STATE_VERSION = 3; // bump when ref shapes change (fast refresh keeps old refs)
const MAX_PENDING = 400; // chunks waiting for the sink (~40 s at 100 ms)
const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

// Serialises iOS audio-session teardown against the next start.
let releasing: Promise<void> = Promise.resolve();

function toBase64(samples: Int16Array, length: number) {
  const bytes = new Uint8Array(length * 2);
  const view = new DataView(bytes.buffer);
  for (let i = 0; i < length; i++) view.setInt16(i * 2, samples[i], true);
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const bits = (bytes[i] << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    out += alphabet[(bits >> 18) & 63] + alphabet[(bits >> 12) & 63]
      + (i + 1 < bytes.length ? alphabet[(bits >> 6) & 63] : '=')
      + (i + 2 < bytes.length ? alphabet[bits & 63] : '=');
  }
  return out;
}

const lookup = new Int16Array(128).fill(-1);
for (let i = 0; i < alphabet.length; i++) lookup[alphabet.charCodeAt(i)] = i;

// 20 ms RMS envelope of base64 PCM16LE, used as the echo reference.
function pcmLevels(base64: string) {
  const per = (RATE * LEVEL_MS) / 1000;
  const levels: number[] = [];
  let bits = 0, nbits = 0, lo = -1, energy = 0, count = 0;
  for (let i = 0; i < base64.length; i++) {
    const code = base64.charCodeAt(i);
    const value = code < 128 ? lookup[code] : -1;
    if (value < 0) continue;
    bits = (bits << 6) | value;
    nbits += 6;
    if (nbits < 8) continue;
    nbits -= 8;
    const byte = (bits >> nbits) & 0xff;
    bits &= (1 << nbits) - 1;
    if (lo < 0) { lo = byte; continue; }
    let sample = lo | (byte << 8);
    lo = -1;
    if (sample >= 32768) sample -= 65536;
    const f = sample / 32768;
    energy += f * f;
    if (++count === per) {
      levels.push(Math.sqrt(energy / per));
      energy = 0;
      count = 0;
    }
  }
  if (count > 0) levels.push(Math.sqrt(energy / count));
  return { levels: Float32Array.from(levels), samples: levels.length ? (levels.length - 1) * per + (count || per) : 0 };
}

type RefSegment = { start: number; levels: Float32Array };

const SINK_HTML = `<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width"></head><body><script>
(function(){
  var C = window.AudioContext || window.webkitAudioContext;
  var ctx = null, gain = null, next = 0, sources = [], seq = 0, lastSpeaking = false, lastPost = 0, stalledSince = 0, direct = true;
  function post(o){ try { window.ReactNativeWebView.postMessage(JSON.stringify(o)); } catch (e) {} }
  function ensure(){
    if (!ctx) {
      ctx = new C();
      gain = ctx.createGain();
      gain.gain.value = 1;
      gain.connect(ctx.destination);
    }
    if (ctx.state !== 'running') { try { var p = ctx.resume(); if (p && p.catch) p.catch(function(){}); } catch (e) {} }
    return ctx;
  }
  function decode(b64){
    var s = atob(b64), n = s.length >> 1, f = new Float32Array(n);
    for (var i = 0; i < n; i++) {
      var v = s.charCodeAt(2 * i) | (s.charCodeAt(2 * i + 1) << 8);
      if (v >= 32768) v -= 65536;
      f[i] = v / 32768;
    }
    return f;
  }
  function makeBuffer(c, f){
    if (direct) {
      try { var b = c.createBuffer(1, f.length, 16000); b.getChannelData(0).set(f); return b; }
      catch (e) { direct = false; }
    }
    var ratio = c.sampleRate / 16000, n = Math.max(1, Math.round(f.length * ratio));
    var out = c.createBuffer(1, n, c.sampleRate), d = out.getChannelData(0);
    for (var i = 0; i < n; i++) {
      var x = i / ratio, i0 = Math.floor(x), a = f[i0] || 0, b2 = i0 + 1 < f.length ? f[i0 + 1] : a;
      d[i] = a + (b2 - a) * (x - i0);
    }
    return out;
  }
  function report(force){
    var now = Date.now();
    var ahead = ctx ? Math.max(0, next - ctx.currentTime) : 0;
    var speaking = sources.length > 0 && ahead > 0.01;
    if (force || speaking !== lastSpeaking || now - lastPost > 900) {
      lastSpeaking = speaking; lastPost = now;
      post({ t: 'tick', seq: seq, ahead: ahead, speaking: speaking, state: ctx ? ctx.state : 'none' });
    }
    if (sources.length > 0 && ctx && ctx.state !== 'running') {
      ensure();
      if (!stalledSince) stalledSince = now;
      else if (now - stalledSince > 3000) { stalledSince = now; post({ t: 'stalled', state: ctx.state }); }
    } else stalledSince = 0;
  }
  window.__w = {
    push: function(id, b64){
      seq = id;
      try {
        var c = ensure(), f = decode(b64);
        if (!f.length) return;
        var buf = makeBuffer(c, f), src = c.createBufferSource();
        src.buffer = buf;
        src.connect(gain);
        var t = c.currentTime;
        if (next < t + 0.02) next = t + 0.12; // underrun: small jitter lead
        src.start(next);
        next += buf.duration;
        sources.push(src);
        src.onended = function(){ var i = sources.indexOf(src); if (i >= 0) sources.splice(i, 1); try { src.disconnect(); } catch (e) {} };
        report(false);
      } catch (e) { post({ t: 'error', m: String((e && e.message) || e) }); }
    },
    clear: function(id){
      seq = id;
      // Cut the output path first so silence is immediate, then stop sources.
      if (ctx && gain) {
        try { gain.gain.cancelScheduledValues(0); gain.gain.value = 0; gain.disconnect(); } catch (e) {}
        gain = ctx.createGain();
        gain.gain.value = 1;
        gain.connect(ctx.destination);
      }
      for (var i = 0; i < sources.length; i++) { try { sources[i].onended = null; sources[i].stop(0); sources[i].disconnect(); } catch (e) {} }
      sources = []; next = 0;
      report(true);
    }
  };
  window.onerror = function(m){ post({ t: 'error', m: String(m) }); };
  try {
    if (!C) throw new Error('Web Audio unavailable');
    ensure();
    post({ t: 'ready', rate: ctx.sampleRate, state: ctx.state });
  } catch (e) { post({ t: 'error', m: String((e && e.message) || e) }); }
  setInterval(function(){ report(false); }, 150);
  document.addEventListener('visibilitychange', function(){ if (!document.hidden && ctx) ensure(); });
  window.addEventListener('pagehide', function(){ try { window.__w.clear(seq); ctx && ctx.close(); } catch (e) {} });
})();
true;
</script></body></html>`;

function makeSink() {
  return {
    v: STATE_VERSION,
    ready: false,
    seq: 0,
    pending: [] as string[],
    speakingUntil: 0,
    playEnd: 0,
    refs: [] as RefSegment[],
    mountedAt: 0,
    lastTick: 0,
    failures: 0,
    speaking: false,
    timer: undefined as ReturnType<typeof setTimeout> | undefined,
  };
}

// Capture state is shared so mute/clear can wipe it from outside the effect.
function makeCapture() {
  return {
    v: STATE_VERSION,
    out: new Int16Array(CHUNK),
    outLength: 0,
    frame: new Float32Array(FRAME),
    frameLength: 0,
    preRoll: [] as Float32Array[],
    preRollSamples: 0,
    noise: 0.006,
    coupling: COUPLING_START, // 90th percentile of mic/reference ratio during echo-only frames
    learned: 0,
    lag: -1, // estimated speaker->mic echo delay in ms, -1 = unknown (wide window)
    history: [] as [number, number][],
    sinceLag: 0,
    flags: new Uint8Array(BARGE_WINDOW),
    flagIndex: 0,
    voicedCount: 0,
    barge: false,
    quiet: 0,
    rsPos: 0,
    rsPrev: 0,
    lp: 0,
    announced: false, // onBargeIn already fired for this playback
  };
}

export function useWanderAudio(
  enabled: boolean,
  muted: boolean,
  onChunk: (base64: string) => void,
  onError: (message: string) => void,
  onBargeIn?: () => void,
): {
  output: ReactNode; ready: boolean; play: (base64: string) => void; clear: () => void;
  speaking: boolean; micLevel: number;
} {
  const [micReady, setMicReady] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [sinkReady, setSinkReady] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [sinkKey, setSinkKey] = useState(0);

  const onChunkRef = useRef(onChunk);
  const onErrorRef = useRef(onError);
  const onBargeInRef = useRef(onBargeIn);
  onBargeInRef.current = onBargeIn;
  const mutedRef = useRef(muted);
  const enabledRef = useRef(enabled);
  onChunkRef.current = onChunk;
  onErrorRef.current = onError;
  enabledRef.current = enabled;

  const webRef = useRef<WebView<unknown> | null>(null);
  // On detach (unmount, remount, disable) silence the page before it goes away.
  const attachWeb = useCallback((instance: WebView<unknown> | null) => {
    if (!instance && webRef.current) {
      try { webRef.current.injectJavaScript('window.__w&&window.__w.clear(-1);true;'); } catch {}
    }
    webRef.current = instance;
  }, []);
  const sink = useRef(makeSink());
  if ((sink.current as { v?: number }).v !== STATE_VERSION) sink.current = makeSink();
  const capture = useRef(makeCapture());
  if ((capture.current as { v?: number }).v !== STATE_VERSION) capture.current = makeCapture();
  const level = useRef({ value: 0, sentAt: 0, peak: 0 });
  const failed = useRef(false);

  // Visual input level, 0..1 on a -60..-12 dBFS scale, throttled to ~6 fps.
  const publishLevel = useCallback((rms: number, force = false) => {
    const l = level.current;
    const db = rms > 0 ? 20 * Math.log10(rms) : -100;
    const v = Math.max(0, Math.min(1, (db + 60) / 48));
    l.peak = Math.max(l.peak, v);
    const now = Date.now();
    if (!force && now - l.sentAt < LEVEL_INTERVAL_MS) return;
    const next = force ? v : l.peak;
    l.sentAt = now;
    l.peak = 0;
    const rounded = Math.round(next * 50) / 50;
    if (rounded !== l.value) {
      l.value = rounded;
      setMicLevel(rounded);
    }
  }, []);

  const report = useCallback((message: string) => {
    if (failed.current || !enabledRef.current) return;
    failed.current = true;
    onErrorRef.current(message);
  }, []);

  const wipeCapture = useCallback(() => {
    const c = capture.current;
    c.out.fill(0);
    c.outLength = 0;
    c.frame.fill(0);
    c.frameLength = 0;
    c.preRoll = [];
    c.preRollSamples = 0;
    c.flags.fill(0);
    c.voicedCount = 0;
    c.barge = false;
    c.quiet = 0;
  }, []);

  // Forget reference audio after time t (it was cancelled or never played).
  const truncateRefs = useCallback((t: number) => {
    const s = sink.current;
    s.refs = s.refs.filter(seg => seg.start < t).map(seg => {
      const keep = Math.ceil((t - seg.start) / LEVEL_MS);
      return keep < seg.levels.length ? { start: seg.start, levels: seg.levels.slice(0, keep) } : seg;
    });
  }, []);

  // Loudest reference level scheduled between two times.
  const referenceAt = useCallback((from: number, to: number) => {
    const s = sink.current;
    let max = 0;
    for (const seg of s.refs) {
      const end = seg.start + seg.levels.length * LEVEL_MS;
      if (end < from || seg.start > to) continue;
      const a = Math.max(0, Math.floor((from - seg.start) / LEVEL_MS));
      const b = Math.min(seg.levels.length - 1, Math.floor((to - seg.start) / LEVEL_MS));
      for (let i = a; i <= b; i++) if (seg.levels[i] > max) max = seg.levels[i];
    }
    return max;
  }, []);

  const refreshSpeaking = useCallback(() => {
    const s = sink.current;
    clearTimeout(s.timer);
    const remaining = s.speakingUntil - Date.now();
    const next = remaining > 0;
    if (next !== s.speaking) {
      s.speaking = next;
      setSpeaking(next);
    }
    if (next) s.timer = setTimeout(refreshSpeaking, Math.min(remaining + 20, 1000));
  }, []);

  const inject = useCallback((script: string) => {
    webRef.current?.injectJavaScript(`${script};true;`);
  }, []);

  const play = useCallback((base64: string) => {
    if (!enabledRef.current || typeof base64 !== 'string' || !base64) return;
    const s = sink.current;
    const { levels, samples } = pcmLevels(base64);
    if (!samples) return;
    const now = Date.now();
    const duration = (samples / RATE) * 1000;
    const start = Math.max(s.playEnd, now + 120);
    s.playEnd = start + duration;
    s.refs.push({ start, levels });
    while (s.refs.length && s.refs[0].start + s.refs[0].levels.length * LEVEL_MS < now - 4000) s.refs.shift();
    s.speakingUntil = Math.max(s.speakingUntil, s.playEnd);
    const id = ++s.seq;
    const safe = base64.replace(/[^A-Za-z0-9+/=]/g, '');
    const call = `window.__w&&window.__w.push(${id},"${safe}")`;
    if (s.ready) inject(call);
    else {
      s.pending.push(call);
      if (s.pending.length > MAX_PENDING) s.pending.shift();
    }
    refreshSpeaking();
  }, [inject, refreshSpeaking]);

  const clear = useCallback(() => {
    const s = sink.current;
    const id = ++s.seq;
    // Inject even before 'ready': a loading page may already be playing a flush.
    inject(`window.__w&&window.__w.clear(${id})`);
    s.pending = [];
    s.speakingUntil = 0;
    s.playEnd = 0;
    // Keep what already played (its reverb tail is still predicted); drop the rest.
    truncateRefs(Date.now());
    refreshSpeaking();
  }, [inject, refreshSpeaking, truncateRefs]);

  const recoverSink = useCallback((reason: string) => {
    const s = sink.current;
    s.ready = false;
    s.pending = [];
    s.speakingUntil = 0;
    s.playEnd = 0;
    truncateRefs(Date.now());
    s.failures += 1;
    setSinkReady(false);
    refreshSpeaking();
    if (s.failures > 2) {
      report(`Guide audio playback failed (${reason}).`);
      return;
    }
    s.mountedAt = Date.now();
    setSinkKey(key => key + 1);
  }, [refreshSpeaking, report, truncateRefs]);

  const onMessage = useCallback((event: WebViewMessageEvent) => {
    let message: { t?: string; seq?: number; ahead?: number; m?: string; state?: string };
    try { message = JSON.parse(event.nativeEvent.data); } catch { return; }
    const s = sink.current;
    s.lastTick = Date.now();
    if (message.t === 'ready') {
      s.ready = true;
      setSinkReady(true);
      const queued = s.pending;
      s.pending = [];
      for (let i = 0; i < queued.length; i += 20) inject(queued.slice(i, i + 20).join(';'));
    } else if (message.t === 'tick') {
      if (message.seq === s.seq && typeof message.ahead === 'number') {
        // Page has processed everything sent: trust its clock and realign the reference.
        const now = Date.now();
        const end = message.ahead > 0.01 ? now + message.ahead * 1000 : 0;
        if (end && s.playEnd) {
          const delta = end - s.playEnd;
          if (Math.abs(delta) > 30) for (const seg of s.refs) seg.start += delta;
        }
        if (!end) truncateRefs(now);
        s.playEnd = end;
        if (message.state && message.state !== 'running') {
          // Nothing is audible while the context is suspended: never gate the mic on it.
          s.playEnd = 0;
          s.speakingUntil = 0;
          truncateRefs(now);
          refreshSpeaking();
          return;
        }
        s.speakingUntil = end;
        refreshSpeaking();
      }
      if (s.failures > 0 && message.state === 'running') s.failures = 0;
    } else if (message.t === 'stalled') {
      recoverSink(`audio ${message.state ?? 'suspended'}`);
    } else if (message.t === 'error') {
      recoverSink(message.m ?? 'error');
    }
  }, [inject, recoverSink, refreshSpeaking, truncateRefs]);

  // Mute: drop everything buffered so nothing captured while muted is ever sent.
  useEffect(() => {
    mutedRef.current = muted;
    wipeCapture();
    if (muted) publishLevel(0, true);
  }, [muted, wipeCapture, publishLevel]);

  // Sink watchdog.
  useEffect(() => {
    if (!enabled) return;
    const s = sink.current;
    s.mountedAt = Date.now();
    s.lastTick = 0;
    const timer = setInterval(() => {
      const now = Date.now();
      if (AppState.currentState !== 'active') {
        s.lastTick = now;
        s.mountedAt = now;
        return;
      }
      if (!s.ready ? now - s.mountedAt > 8000 : now - s.lastTick > 5000) {
        recoverSink(s.ready ? 'unresponsive' : 'did not load');
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [enabled, recoverSink]);

  // Microphone capture.
  useEffect(() => {
    if (!enabled) {
      const s = sink.current;
      clearTimeout(s.timer);
      s.ready = false;
      s.pending = [];
      s.speakingUntil = 0;
      s.playEnd = 0;
      s.refs = [];
      s.speaking = false;
      s.failures = 0;
      failed.current = false;
      capture.current.coupling = COUPLING_START;
      capture.current.learned = 0;
      capture.current.lag = -1;
      capture.current.history = [];
      capture.current.noise = 0.006;
      wipeCapture();
      setMicReady(false);
      setSinkReady(false);
      setSpeaking(false);
      publishLevel(0, true);
      return;
    }

    let disposed = false;
    let attempt = 0;
    let stream: Stream | undefined;
    let startup: Promise<void> | undefined;
    let started = false;
    let subs: { remove(): void }[] = [];
    let watchdog: ReturnType<typeof setTimeout> | undefined;
    let permissionPending = false;
    let openWhenActive: (() => void) | undefined;

    const fail = (message: string) => {
      shutdown();
      report(message);
    };

    const emitSamples = (samples: Float32Array) => {
      const c = capture.current;
      for (let i = 0; i < samples.length; i++) {
        const v = Math.max(-1, Math.min(1, samples[i]));
        c.out[c.outLength++] = Math.round(v * (v < 0 ? 32768 : 32767));
        if (c.outLength === CHUNK) {
          const encoded = toBase64(c.out, CHUNK);
          c.out.fill(0);
          c.outLength = 0;
          if (!mutedRef.current && !disposed) onChunkRef.current(encoded);
        }
      }
    };

    const silenceFrame = new Float32Array(FRAME);

    // Echo delay = lag maximising correlation between mic level and reference level.
    const estimateLag = (history: [number, number][]) => {
      let best = -1, bestLag = -1;
      const n = history.length;
      for (let lag = 0; lag <= REF_BACK_MS; lag += LEVEL_MS) {
        let sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0;
        for (const [t, y] of history) {
          const x = referenceAt(t - lag, t - lag);
          sx += x; sy += y; sxx += x * x; syy += y * y; sxy += x * y;
        }
        const vx = sxx - (sx * sx) / n, vy = syy - (sy * sy) / n;
        const r = vx > 1e-9 && vy > 1e-9 ? (sxy - (sx * sy) / n) / Math.sqrt(vx * vy) : 0;
        if (r > best) { best = r; bestLag = lag; }
      }
      return best >= LAG_MIN_CORRELATION ? bestLag : -1;
    };

    // Echo gate. While the guide plays, mic frames are replaced by silence unless
    // they rise clearly above the echo predicted from what we are playing.
    // Gap-tolerant arming opens the gate and sends pre-roll so the first word survives.
    const gate = (frame: Float32Array, time: number) => {
      const c = capture.current;
      let energy = 0;
      for (let i = 0; i < frame.length; i++) energy += frame[i] * frame[i];
      const rms = Math.sqrt(energy / frame.length);
      publishLevel(rms);
      // Only audio that is actually playing can echo: no gating while the sink is not ready.
      const audible = sink.current.ready;
      const speaker = audible && time < sink.current.speakingUntil + ECHO_TAIL_MS;
      const reference = !audible ? 0 : c.lag >= 0
        ? referenceAt(time - c.lag - LAG_SPAN_MS, time - c.lag + LAG_SPAN_MS)
        : referenceAt(time - REF_BACK_MS, time + REF_AHEAD_MS);

      if (!speaker && reference < 0.002) {
        if (rms < Math.max(0.012, c.noise * 2.5)) c.noise = c.noise * 0.97 + rms * 0.03;
        if (c.history.length) c.history = [];
        // Gate reopening while the user is already talking: forward the held speech
        // instead of dropping the start of a question that began during the echo tail.
        if (!c.barge && c.voicedCount > 0 && c.preRoll.length) for (const part of c.preRoll) emitSamples(part);
        if (c.voicedCount || c.barge || c.preRoll.length || c.announced) {
          c.flags.fill(0);
          c.voicedCount = 0;
          c.barge = false;
          c.announced = false;
          c.preRoll = [];
          c.preRollSamples = 0;
        }
        emitSamples(frame);
        return;
      }

      const predicted = c.coupling * reference;
      const threshold = Math.max(FLOOR, c.noise * 2, predicted * (c.coupling > STRONG_COUPLING ? BARGE_MARGIN_HIGH : BARGE_MARGIN_LOW));
      const voiced = rms >= threshold;

      // Learn speaker->mic coupling (90th-percentile tracker in log space) from frames
      // that look like echo alone. During warm-up every closed-gate frame counts, so a
      // loud echo cannot keep itself "voiced" and stall learning.
      const warm = c.learned < WARMUP_FRAMES;
      const echoOnly = !c.barge && (warm || (!voiced && c.voicedCount === 0));
      if (echoOnly) {
        c.history.push([time, rms]);
        if (c.history.length > LAG_HISTORY) c.history.shift();
        if (++c.sinceLag >= 25 && c.history.length >= 60) {
          c.sinceLag = 0;
          c.lag = estimateLag(c.history);
        }
      }
      if (echoOnly && reference > 0.01) {
        const ratio = Math.max(0.005, rms / reference);
        const eta = c.learned < 150 ? 0.15 : 0.02;
        c.learned += 1;
        const log = Math.log(c.coupling) + (ratio > c.coupling ? 0.9 : -0.1) * eta;
        c.coupling = Math.min(4, Math.max(0.01, Math.exp(log)));
      }

      c.voicedCount += (voiced ? 1 : 0) - c.flags[c.flagIndex];
      c.flags[c.flagIndex] = voiced ? 1 : 0;
      c.flagIndex = (c.flagIndex + 1) % BARGE_WINDOW;

      if (c.barge) {
        c.quiet = voiced ? 0 : c.quiet + frame.length;
        if (c.quiet < BARGE_RELEASE) {
          emitSamples(frame);
          return;
        }
        c.barge = false;
        c.flags.fill(0);
        c.voicedCount = 0;
      }

      c.preRoll.push(frame.slice());
      c.preRollSamples += frame.length;
      while (c.preRollSamples > PRE_ROLL && c.preRoll.length > 1) c.preRollSamples -= c.preRoll.shift()!.length;

      if (!warm && voiced && c.voicedCount >= BARGE_VOICED) {
        c.barge = true;
        c.quiet = 0;
        const roll = c.preRoll;
        c.preRoll = [];
        c.preRollSamples = 0;
        for (const part of roll) emitSamples(part);
        if (!c.announced && !mutedRef.current) {
          c.announced = true;
          try { onBargeInRef.current?.(); } catch {}
        }
        return;
      }
      emitSamples(silenceFrame);
    };

    const pushFrames = (samples: Float32Array) => {
      const c = capture.current;
      const arrived = Date.now();
      let offset = 0;
      while (offset < samples.length) {
        const take = Math.min(FRAME - c.frameLength, samples.length - offset);
        c.frame.set(samples.subarray(offset, offset + take), c.frameLength);
        c.frameLength += take;
        offset += take;
        if (c.frameLength === FRAME) {
          gate(c.frame, arrived - ((samples.length - offset) / RATE) * 1000);
          c.frameLength = 0;
        }
      }
    };

    const resample = (input: Float32Array, rate: number) => {
      if (rate === RATE) return input;
      const c = capture.current;
      const step = rate / RATE;
      if (rate > RATE) {
        const alpha = 1 - Math.exp((-2 * Math.PI * 7000) / rate);
        for (let i = 0; i < input.length; i++) input[i] = c.lp += alpha * (input[i] - c.lp);
      }
      const out: number[] = [];
      let pos = c.rsPos;
      const last = input.length - 1;
      while (pos <= last) {
        const i0 = Math.floor(pos);
        const a = i0 < 0 ? c.rsPrev : input[i0];
        const b = i0 + 1 <= last ? input[i0 + 1] : a;
        out.push(a + (b - a) * (pos - i0));
        pos += step;
      }
      c.rsPos = pos - input.length;
      c.rsPrev = input[last] ?? c.rsPrev;
      return Float32Array.from(out);
    };

    const onBuffer = (id: number) => ({ data, sampleRate, channels }: { data: ArrayBuffer; sampleRate: number; channels: number }) => {
      if (disposed || id !== attempt) return;
      clearTimeout(watchdog);
      watchdog = setTimeout(() => fail('The microphone stopped responding.'), 3500);
      if (AppState.currentState !== 'active') return;
      if (mutedRef.current) {
        wipeCapture();
        if (level.current.value !== 0) publishLevel(0, true);
        return;
      }
      if (!sampleRate || !channels) return;
      const raw = new Float32Array(data);
      let mono = raw;
      if (channels > 1) {
        mono = new Float32Array(Math.floor(raw.length / channels));
        for (let i = 0; i < mono.length; i++) {
          let sum = 0;
          for (let ch = 0; ch < channels; ch++) sum += raw[i * channels + ch];
          mono[i] = sum / channels;
        }
      } else {
        mono = raw.slice();
      }
      pushFrames(resample(mono, sampleRate));
    };

    function shutdown() {
      attempt += 1;
      permissionPending = false;
      openWhenActive = undefined;
      clearTimeout(watchdog);
      subs.forEach(sub => { try { sub.remove(); } catch {} });
      subs = [];
      wipeCapture();
      capture.current.rsPos = 0;
      capture.current.rsPrev = 0;
      capture.current.lp = 0;
      setMicReady(false);
      publishLevel(0, true);
      const old = stream;
      const pending = startup;
      const wasStarted = started;
      stream = undefined;
      startup = undefined;
      started = false;
      if (!old) return;
      const stopStream = () => {
        try { old.stop(); } catch {}
        try { old.release(); } catch {}
      };
      if (wasStarted) stopStream();
      releasing = (async () => {
        if (!wasStarted) {
          await pending?.catch(() => {});
          stopStream();
        }
        if (Platform.OS === 'ios') {
          await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {});
        }
      })();
    }

    async function open(id: number) {
      permissionPending = false;
      openWhenActive = undefined;
      try {
        const current = new AudioModule.AudioStream({ sampleRate: RATE, channels: 1, encoding: 'float32' });
        stream = current;
        startup = current.start().then(async () => {
          if (disposed || id !== attempt) return;
          if (Platform.OS === 'ios') {
            // Same session as HandsFree: playAndRecord on the loudspeaker.
            await setAudioModeAsync({
              allowsRecording: true,
              playsInSilentMode: true,
              shouldRouteThroughEarpiece: false,
            });
          }
        });
        await startup;
        if (disposed || id !== attempt) return;
        started = true;
        subs.push(current.addListener('audioStreamBuffer', onBuffer(id)));
        subs.push(current.addListener('audioStreamStatus', ({ isStreaming }) => {
          if (!isStreaming && !disposed && id === attempt) fail('The microphone stopped.');
        }));
        watchdog = setTimeout(() => fail('The microphone is unavailable.'), 3500);
        setMicReady(true);
      } catch {
        if (!disposed && id === attempt) fail('The microphone is unavailable.');
      }
    }

    async function start() {
      const id = ++attempt;
      try {
        await releasing;
        if (disposed || id !== attempt) return;
        if (typeof AudioModule?.AudioStream !== 'function') {
          fail('Live voice needs a newer version of Expo Go.');
          return;
        }
        permissionPending = true;
        const permission = await requestRecordingPermissionsAsync();
        if (disposed || id !== attempt) return;
        permissionPending = false;
        if (!permission.granted) {
          fail('Microphone permission was denied. Enable it in Settings to talk to the guide.');
          return;
        }
        openWhenActive = () => { void open(id); };
        if (AppState.currentState === 'active') openWhenActive();
      } catch {
        if (!disposed && id === attempt) fail('Microphone permission is unavailable.');
      }
    }

    const appState = AppState.addEventListener('change', state => {
      if (state === 'background' && !permissionPending) {
        shutdown();
        clear();
      } else if (state === 'active' && !failed.current) {
        if (openWhenActive) openWhenActive();
        else if (!stream && !startup) void start();
      }
    });
    if (AppState.currentState === 'active') void start();

    return () => {
      disposed = true;
      appState.remove();
      shutdown();
      clear();
    };
  }, [enabled, clear, publishLevel, referenceAt, report, wipeCapture]);

  const output = enabled ? (
    <View pointerEvents="none" style={styles.sink} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <WebView<unknown>
        key={sinkKey}
        ref={attachWeb}
        style={styles.web}
        originWhitelist={['*']}
        source={{ html: SINK_HTML }}
        javaScriptEnabled
        allowsInlineMediaPlayback
        mediaPlaybackRequiresUserAction={false}
        allowsAirPlayForMediaPlayback={false}
        scrollEnabled={false}
        onMessage={onMessage}
        onError={() => recoverSink('load error')}
        onContentProcessDidTerminate={() => recoverSink('terminated')}
        onRenderProcessGone={() => recoverSink('render process gone')}
      />
    </View>
  ) : null;

  return {
    output,
    ready: enabled && micReady && sinkReady,
    play,
    clear,
    speaking: enabled && speaking,
    micLevel: enabled && micReady && !muted ? micLevel : 0,
  };
}

const styles = StyleSheet.create({
  sink: { position: 'absolute', left: 0, top: 0, width: 1, height: 1, opacity: 0, overflow: 'hidden' },
  web: { width: 1, height: 1, backgroundColor: 'transparent' },
});
