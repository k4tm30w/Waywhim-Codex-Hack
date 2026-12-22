import { useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import Constants from 'expo-constants';
import { AudioModule, requestRecordingPermissionsAsync, setAudioModeAsync } from 'expo-audio';
import { currentSpeech, isNarrating, silence, speak } from './guide';

type Phase = 'off' | 'starting' | 'ready' | 'listening' | 'thinking' | 'answering' | 'error';
type Status = { phase: Phase; text: string; answer: string; error: string };
type Stream = InstanceType<typeof AudioModule.AudioStream>;

const empty: Status = { phase: 'off', text: '', answer: '', error: '' };
const sampleRate = 16_000;
const maxSamples = 12 * sampleRate;
const tailSamples = 0.65 * sampleRate;
const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function serverOrigin() {
  const host = Constants.expoConfig?.hostUri ?? Constants.expoGoConfig?.debuggerHost;
  const match = host?.match(/^(?:[a-z]+:\/\/)?(\[[\da-f:]+\]|[\w.-]+)(?::\d+)?(?:\/|$)/i);
  return match ? `http://${match[1]}:8787` : undefined;
}

function encodePcm(chunks: Float32Array[], length: number) {
  const bytes = new Uint8Array(length * 2);
  const pcm = new DataView(bytes.buffer);
  let offset = 0;
  for (const chunk of chunks) {
    for (const sample of chunk) {
      const clipped = Math.max(-1, Math.min(1, sample));
      pcm.setInt16(offset, Math.round(clipped * (clipped < 0 ? 32768 : 32767)), true);
      offset += 2;
    }
  }

  const groups: string[] = [];
  let group = '';
  for (let index = 0; index < bytes.length; index += 3) {
    const bits = (bytes[index] << 16) | ((bytes[index + 1] ?? 0) << 8) | (bytes[index + 2] ?? 0);
    group += alphabet[(bits >> 18) & 63] + alphabet[(bits >> 12) & 63]
      + (index + 1 < bytes.length ? alphabet[(bits >> 6) & 63] : '=')
      + (index + 2 < bytes.length ? alphabet[bits & 63] : '=');
    if (group.length >= 8192) {
      groups.push(group);
      group = '';
    }
  }
  return groups.join('') + group;
}

function resemblesGuide(text: string, playback: string) {
  const words = (value: string) => value.toLowerCase().match(/[a-z0-9]+/g) ?? [];
  const received = words(text);
  const guide = words(playback);
  if (received.length === 0 || guide.length === 0) return false;
  if (` ${guide.join(' ')} `.includes(` ${received.join(' ')} `)) return true;
  if (received.length < 4) return false;
  const guidePairs = new Set(guide.slice(1).map((word, index) => `${guide[index]} ${word}`));
  const matches = received.slice(1).filter((word, index) => guidePairs.has(`${received[index]} ${word}`));
  return matches.length / (received.length - 1) >= 0.65;
}

async function jsonRequest(url: string, controller: AbortController, deadline: number, init?: RequestInit) {
  const timeout = setTimeout(() => controller.abort(), deadline);
  try {
    const result = await fetch(url, { ...init, signal: controller.signal });
    if (!result.ok) throw new Error(`HTTP ${result.status}`);
    return await result.json();
  } finally {
    clearTimeout(timeout);
  }
}

export function useHandsFree(enabled: boolean, stop: number): Status & { cancel: () => void } {
  const [status, setStatus] = useState<Status>(empty);
  const cancel = useRef(() => {});
  const release = useRef(Promise.resolve());

  useEffect(() => {
    if (!enabled) {
      setStatus(empty);
      return;
    }

    const origin = serverOrigin();
    let disposed = false;
    let phase: Phase = 'off';
    let attempt = 0;
    let interaction = 0;
    let permissionPending = false;
    let openWhenActive: (() => void) | undefined;
    let request: AbortController | undefined;
    let stream: Stream | undefined;
    let starting: Promise<void> | undefined;
    let started = false;
    let bufferSubscription: { remove(): void } | undefined;
    let statusSubscription: { remove(): void } | undefined;
    let watchdog: ReturnType<typeof setTimeout> | undefined;
    let ownsAnswer = false;
    let noise = 0.006;
    let playbackLevel = 0.012;
    let lastPlayback = '';
    let lastPlaybackTime = 0;
    let cooldownUntil = 0;
    let armingSamples = 0;
    let preRoll: Float32Array[] = [];
    let preRollSamples = 0;
    let captured: Float32Array[] = [];
    let capturedSamples = 0;
    let tail = 0;
    let postPauseVoice = 0;
    let echoTail = 0;
    let referenceSpeech = '';

    function show(next: Phase, details: Partial<Omit<Status, 'phase'>> = {}) {
      phase = next;
      if (!disposed) setStatus({ ...empty, ...details, phase: next });
    }

    function clearAudio() {
      preRoll = [];
      preRollSamples = 0;
      captured = [];
      capturedSamples = 0;
      armingSamples = 0;
      tail = 0;
      postPauseVoice = 0;
      echoTail = 0;
      referenceSpeech = '';
    }

    function cancelInteraction() {
      interaction += 1;
      if (phase === 'thinking') request?.abort();
      if (ownsAnswer) silence();
      ownsAnswer = false;
      clearAudio();
      cooldownUntil = Date.now() + 350;
    }

    function shutdown() {
      attempt += 1;
      permissionPending = false;
      openWhenActive = undefined;
      request?.abort();
      request = undefined;
      cancelInteraction();
      clearTimeout(watchdog);
      bufferSubscription?.remove();
      statusSubscription?.remove();
      bufferSubscription = undefined;
      statusSubscription = undefined;

      const oldStream = stream;
      const startup = starting;
      stream = undefined;
      starting = undefined;
      if (!oldStream) return;
      const stopStream = () => {
        try { oldStream.stop(); } catch {}
        try { oldStream.release(); } catch {}
      };
      if (started) stopStream();
      const wasStarted = started;
      started = false;
      release.current = (async () => {
        if (!wasStarted) {
          await startup?.catch(() => {});
          stopStream();
        }
        if (Platform.OS === 'ios' && startup) {
          await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {});
        }
      })();
    }

    function fail(error: string) {
      shutdown();
      show('error', { error });
    }

    async function ask(chunks: Float32Array[], length: number, playback: string) {
      show('thinking');
      const id = ++interaction;
      const controller = new AbortController();
      request = controller;
      try {
        const result = await jsonRequest(`${origin}/ask`, controller, 22_000, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            audio: encodePcm(chunks, length),
            stop: stop === 1 ? 1 : 0,
            includeAudio: Platform.OS === 'android',
          }),
        });
        if (disposed || id !== interaction) return;
        const text = typeof result?.text === 'string' ? result.text.trim() : '';
        const answer = typeof result?.answer === 'string' ? result.answer.trim() : '';
        const audioBase64 = typeof result?.audioBase64 === 'string'
          ? result.audioBase64.trim() || undefined
          : undefined;
        if (!text || resemblesGuide(text, playback)) {
          cooldownUntil = Date.now() + 350;
          show('ready');
          return;
        }
        if (!answer) throw new Error('Empty answer');
        show('answering', { text, answer });
        ownsAnswer = true;
        speak(answer, () => {
          if (disposed || id !== interaction) return;
          ownsAnswer = false;
          lastPlayback = answer;
          lastPlaybackTime = Date.now();
          cooldownUntil = lastPlaybackTime + 500;
          show('ready', { text, answer });
        }, audioBase64);
      } catch {
        if (!disposed && id === interaction) fail('The guide could not answer. Turn hands-free on again to retry.');
      } finally {
        if (request === controller) request = undefined;
      }
    }

    function measure(frame: Float32Array) {
      let energy = 0;
      for (const sample of frame) energy += sample * sample;
      const rms = Math.sqrt(energy / frame.length);

      if (phase === 'ready') {
        if (Date.now() < cooldownUntil) return;
        const narrating = isNarrating();
        if (narrating) {
          const spoken = currentSpeech();
          if (spoken !== lastPlayback) playbackLevel = 0.012;
          lastPlayback = spoken;
          lastPlaybackTime = Date.now();
        }
        const threshold = narrating
          ? Math.max(0.038, noise * 3.3, playbackLevel * 1.45)
          : Math.max(0.014, noise * 3);
        const voiced = rms >= threshold;
        if (narrating) {
          playbackLevel = playbackLevel * 0.93 + rms * 0.07;
        } else if (!voiced) {
          noise = noise * 0.96 + rms * 0.04;
        }

        preRoll.push(frame);
        preRollSamples += frame.length;
        while (preRollSamples > sampleRate * 0.28 && preRoll.length > 1) {
          preRollSamples -= preRoll.shift()!.length;
        }
        armingSamples = voiced ? armingSamples + frame.length : 0;
        if (armingSamples < sampleRate * (narrating ? 0.18 : 0.12)) return;

        referenceSpeech = Date.now() - lastPlaybackTime < 850 ? lastPlayback : '';
        captured = preRoll;
        capturedSamples = preRollSamples;
        preRoll = [];
        preRollSamples = 0;
        echoTail = narrating ? Math.round(sampleRate * 0.20) : 0;
        postPauseVoice = narrating ? 0 : armingSamples;
        show('listening');
        silence();
        return;
      }

      if (phase !== 'listening') return;
      const count = Math.min(frame.length, maxSamples - capturedSamples);
      captured.push(frame.subarray(0, count));
      capturedSamples += count;
      if (echoTail > 0) {
        echoTail -= count;
      } else if (rms >= Math.max(0.014, noise * 2.3)) {
        postPauseVoice += count;
        tail = 0;
      } else {
        tail += count;
      }
      if (tail < tailSamples && capturedSamples < maxSamples) return;

      const chunks = captured;
      const length = capturedSamples;
      const speech = referenceSpeech;
      const heardVoice = postPauseVoice >= sampleRate * 0.12;
      clearAudio();
      if (heardVoice) void ask(chunks, length, speech);
      else {
        cooldownUntil = Date.now() + 400;
        show('ready');
      }
    }

    async function openStream(id: number) {
      permissionPending = false;
      openWhenActive = undefined;
      try {
        stream = new AudioModule.AudioStream({ sampleRate, channels: 1, encoding: 'float32' });
        const currentStream = stream;
        starting = currentStream.start().then(async () => {
          if (disposed || id !== attempt) return;
          if (Platform.OS === 'ios') {
            await setAudioModeAsync({
              allowsRecording: true,
              playsInSilentMode: true,
              shouldRouteThroughEarpiece: false,
            });
          }
        });
        await starting;
        if (disposed || id !== attempt) return;
        started = true;
        bufferSubscription = currentStream.addListener('audioStreamBuffer', ({ data, sampleRate: rate, channels }) => {
          if (disposed || id !== attempt || AppState.currentState !== 'active') return;
          if (rate !== sampleRate || channels !== 1) {
            fail('The microphone format is unavailable. Try a sample question.');
            return;
          }
          clearTimeout(watchdog);
          watchdog = setTimeout(() => fail('The microphone stopped responding.'), 3500);
          if (phase !== 'ready' && phase !== 'listening') return;
          const frames = new Float32Array(data);
          for (let i = 0; i < frames.length; i += 320) measure(frames.subarray(i, i + 320));
        });
        statusSubscription = currentStream.addListener('audioStreamStatus', ({ isStreaming }) => {
          if (!isStreaming && id === attempt) fail('The microphone stopped. Turn hands-free on again to retry.');
        });
        watchdog = setTimeout(() => fail('The microphone is unavailable. Try a sample question.'), 3500);
        cooldownUntil = Date.now() + 250;
        show('ready');
      } catch {
        if (!disposed && id === attempt) fail('The microphone is unavailable. Try a sample question.');
      }
    }

    async function start() {
      const id = ++attempt;
      show('starting');
      try {
        await release.current;
        if (disposed || id !== attempt) return;
        if (!origin || typeof AudioModule.AudioStream !== 'function') {
          fail('Hands-free needs the guide server and a supported device.');
          return;
        }

        const controller = new AbortController();
        request = controller;
        const health = await jsonRequest(`${origin}/health`, controller, 4500);
        if (request === controller) request = undefined;
        if (disposed || id !== attempt) return;
        if (health?.ok !== true) throw new Error('Guide unavailable');

        permissionPending = true;
        const permission = await requestRecordingPermissionsAsync();
        if (disposed || id !== attempt) return;
        if (!permission.granted) {
          fail('Microphone permission was denied. Enable it in Settings or try a sample question.');
          return;
        }
        openWhenActive = () => { void openStream(id); };
        if (AppState.currentState === 'active') openWhenActive();
      } catch {
        if (!disposed && id === attempt) {
          fail(permissionPending ? 'Microphone permission is unavailable.' : 'The guide server is unavailable.');
        }
      }
    }

    cancel.current = () => {
      if (phase !== 'listening' && phase !== 'thinking' && phase !== 'answering') return;
      cancelInteraction();
      show('ready');
    };

    const subscription = AppState.addEventListener('change', state => {
      if (state === 'background' && !permissionPending) {
        shutdown();
        if (phase !== 'error') show('off');
      } else if (state === 'active') {
        if (openWhenActive) openWhenActive();
        else if (phase === 'off') void start();
      }
    });
    if (AppState.currentState === 'active') void start();

    return () => {
      disposed = true;
      cancel.current = () => {};
      subscription.remove();
      shutdown();
    };
  }, [enabled, stop]);

  return { ...status, cancel: () => cancel.current() };
}
