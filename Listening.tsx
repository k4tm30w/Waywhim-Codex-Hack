import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo, AppState, Platform, Pressable, ScrollView, StyleSheet, Text, View,
} from 'react-native';
import Feather from '@expo/vector-icons/Feather';
import { AudioModule, requestRecordingPermissionsAsync, setAudioModeAsync } from 'expo-audio';
import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg';
import { silence, speak, stops } from './guide';

type Props = {
  stop: number;
  onClose: () => void;
  mic: boolean;
  onMic: (value: boolean) => void;
};

type Capture = {
  awaitingPermission: boolean;
  onActive?: () => void;
  cancel: () => Promise<void>;
};
type InputState = 'idle' | 'starting' | 'live' | 'denied' | 'unavailable' | 'timedOut';

const micLimitMs = 15_000;
const ink = '#F2F0FF';
const muted = '#B7C1D6';
const cyan = '#A1F3F4';
const lavender = '#BAB7FF';

function Wave({ level, live, speaking }: {
  level: React.RefObject<number>;
  live: boolean;
  speaking: boolean;
}) {
  const [frame, setFrame] = useState({ phase: 0, height: 5 });
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    let active = true;
    void AccessibilityInfo.isReduceMotionEnabled().then(value => {
      if (active) setReduceMotion(value);
    }).catch(() => {});
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => {
      active = false;
      subscription.remove();
    };
  }, []);

  useEffect(() => {
    if (reduceMotion) {
      setFrame({ phase: 1, height: 6 });
      return;
    }
    const interval = setInterval(() => {
      const target = live ? 4 + level.current * 9 : speaking ? 10 : 5;
      setFrame(previous => ({
        phase: (previous.phase + (live || speaking ? 0.33 : 0.15)) % (Math.PI * 2),
        height: previous.height * 0.66 + target * 0.34,
      }));
    }, 65);
    return () => clearInterval(interval);
  }, [level, live, reduceMotion, speaking]);

  function path(offset: number) {
    return Array.from({ length: 61 }, (_, index) => {
      const x = index / 60;
      const envelope = Math.pow(Math.sin(x * Math.PI), 2.2);
      const carrier = Math.sin(x * 28 + frame.phase + offset);
      const harmonic = Math.sin(x * 47 - frame.phase * 2 + offset) * 0.31;
      const y = 18 + frame.height * envelope * (carrier + harmonic);
      return `${index === 0 ? 'M' : 'L'}${(x * 320).toFixed(1)} ${y.toFixed(1)}`;
    }).join(' ');
  }

  const main = path(0);
  return (
    <View style={styles.wave} accessible={false}>
      <Svg width="100%" height={36} viewBox="0 0 320 36" preserveAspectRatio="none">
        <Defs>
          <LinearGradient id="listening-wave" x1="0%" y1="0%" x2="100%" y2="0%">
            <Stop offset="0%" stopColor={cyan} stopOpacity={0.04} />
            <Stop offset="33%" stopColor={cyan} />
            <Stop offset="67%" stopColor={lavender} />
            <Stop offset="100%" stopColor={lavender} stopOpacity={0.04} />
          </LinearGradient>
        </Defs>
        <Path d={main} fill="none" stroke="url(#listening-wave)" strokeWidth={9} opacity={0.10} />
        <Path d={main} fill="none" stroke="url(#listening-wave)" strokeWidth={4} opacity={0.22} />
        <Path d={path(1.55)} fill="none" stroke="url(#listening-wave)" strokeWidth={1} opacity={0.6} />
        <Path d={main} fill="none" stroke="url(#listening-wave)" strokeWidth={1.5} />
      </Svg>
    </View>
  );
}

export default function Listening({ stop, onClose, mic, onMic }: Props) {
  const [input, setInput] = useState<InputState>('idle');
  const [answer, setAnswer] = useState<{ q: string; a: string }>();
  const [speaking, setSpeaking] = useState(false);
  const capture = useRef<Capture | null>(null);
  const settling = useRef(Promise.resolve());
  const level = useRef(0);
  const ownsSpeech = useRef(false);
  const action = useRef(0);
  const closing = useRef(false);
  const notifyMic = useRef(onMic);
  notifyMic.current = onMic;

  const stopCapture = useCallback(() => {
    const current = capture.current;
    capture.current = null;
    level.current = 0;
    if (current) settling.current = current.cancel();
    return settling.current;
  }, []);

  const stopSpeech = useCallback(() => {
    if (ownsSpeech.current) silence();
    ownsSpeech.current = false;
  }, []);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') {
        capture.current?.onActive?.();
        return;
      }
      if (state !== 'background') return;
      action.current += 1;
      stopSpeech();
      setSpeaking(false);
      // Android can report background while its permission dialog is open.
      if (capture.current && !capture.current.awaitingPermission) {
        void stopCapture();
        setInput('idle');
        notifyMic.current(false);
      }
    });
    return () => {
      subscription.remove();
      action.current += 1;
      void stopCapture();
      stopSpeech();
    };
  }, [stopCapture, stopSpeech]);

  useEffect(() => {
    if (!mic || closing.current) return;
    if (AppState.currentState === 'background') {
      notifyMic.current(false);
      return;
    }
    let cancelled = false;
    let stream: InstanceType<typeof AudioModule.AudioStream> | undefined;
    let start: Promise<void> | undefined;
    let started = false;
    let bufferSubscription: { remove(): void } | undefined;
    let statusSubscription: { remove(): void } | undefined;
    let bufferTimeout: ReturnType<typeof setTimeout> | undefined;
    let micTimeout: ReturnType<typeof setTimeout> | undefined;
    const session: Capture = {
      awaitingPermission: false,
      cancel: async () => {
        cancelled = true;
        session.onActive = undefined;
        clearTimeout(bufferTimeout);
        clearTimeout(micTimeout);
        bufferSubscription?.remove();
        statusSubscription?.remove();
        if (start && !started) await start.catch(() => {});
        if (stream) {
          try { stream.stop(); } catch {}
          try { stream.release(); } catch {}
          // The iOS stream sets AVAudioSession to the record category.
          if (start && Platform.OS === 'ios') {
            await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {});
          }
        }
      },
    };

    function endInput(state: 'denied' | 'unavailable' | 'timedOut') {
      if (cancelled) return;
      void stopCapture();
      setInput(state);
      notifyMic.current(false);
    }

    async function requestPermission() {
      try {
        if (typeof AudioModule.AudioStream !== 'function') {
          endInput('unavailable');
          return;
        }
        session.awaitingPermission = true;
        const permission = await requestRecordingPermissionsAsync();
        if (cancelled) return;
        if (!permission.granted) {
          endInput('denied');
          return;
        }
        session.onActive = () => { void openStream(); };
        if (AppState.currentState === 'active') session.onActive();
      } catch {
        endInput('unavailable');
      }
    }

    async function openStream() {
      session.onActive = undefined;
      session.awaitingPermission = false;
      try {
        stream = new AudioModule.AudioStream({ sampleRate: 16000, channels: 1, encoding: 'float32' });
        bufferSubscription = stream.addListener('audioStreamBuffer', ({ data }) => {
          if (cancelled) return;
          const samples = new Float32Array(data);
          if (!samples.length) return;
          let squares = 0;
          for (let i = 0; i < samples.length; i += 4) squares += samples[i] * samples[i];
          level.current = Math.min(1, Math.sqrt(squares / Math.ceil(samples.length / 4)) * 8);
          clearTimeout(bufferTimeout);
          bufferTimeout = setTimeout(() => endInput('unavailable'), 2300);
          setInput('live');
        });
        statusSubscription = stream.addListener('audioStreamStatus', ({ isStreaming }) => {
          if (started && !isStreaming) endInput('unavailable');
        });
        bufferTimeout = setTimeout(() => endInput('unavailable'), 2300);
        micTimeout = setTimeout(() => endInput('timedOut'), micLimitMs);
        start = stream.start();
        await start;
        started = true;
      } catch {
        endInput('unavailable');
      }
    }

    setInput('starting');
    const previous = settling.current;
    capture.current = session;
    void previous.then(() => {
      if (!cancelled) void requestPermission();
    });
    return () => {
      if (capture.current === session) void stopCapture();
    };
  }, [mic, stopCapture]);

  function mute() {
    const stopped = stopCapture();
    if (mic) {
      setInput('idle');
      onMic(false);
    }
    return stopped;
  }

  function toggleMic() {
    if (closing.current) return;
    action.current += 1;
    if (mic) {
      void mute();
      return;
    }
    stopSpeech();
    setSpeaking(false);
    onMic(true);
  }

  function choose(question: { q: string; a: string }) {
    if (closing.current) return;
    const current = ++action.current;
    stopSpeech();
    setAnswer(question);
    setSpeaking(true);
    void mute().then(() => {
      if (current !== action.current) return;
      ownsSpeech.current = true;
      speak(question.a, () => {
        ownsSpeech.current = false;
        setSpeaking(false);
      });
    });
  }

  function interrupt() {
    action.current += 1;
    stopSpeech();
    setSpeaking(false);
  }

  function close() {
    if (closing.current) return;
    closing.current = true;
    interrupt();
    const current = action.current;
    void mute().then(() => {
      if (current === action.current) onClose();
    });
  }

  const questions = stops[stop]?.questions ?? [];
  const live = mic && input === 'live';
  const status = live ? 'Listening…' : mic && input === 'starting' ? 'Starting mic…'
    : speaking ? 'Guide is speaking' : 'Ask your guide';
  const hint = input === 'denied' ? 'Mic blocked · Try a question'
    : input === 'unavailable' ? 'Mic unavailable · Try a question'
      : input === 'timedOut' ? 'Mic off after 15 seconds'
        : 'Demo · Choose a question';

  return (
    <View style={styles.panel}>
      <View style={styles.header}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={mic ? 'Mute microphone' : 'Enable microphone'}
          accessibilityState={{ selected: mic }}
          onPress={toggleMic}
          style={({ pressed }) => [styles.control, mic && styles.micActive, pressed && styles.pressed]}
        >
          <Feather name={mic ? 'mic' : 'mic-off'} size={19} color={mic ? cyan : muted} />
        </Pressable>
        <View style={styles.heading} accessibilityLiveRegion="polite">
          <Text numberOfLines={1} style={styles.title}>{status}</Text>
          <Text style={styles.hint}>{hint}</Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Return to the tour"
          onPress={close}
          style={({ pressed }) => [styles.done, pressed && styles.pressed]}
        >
          <Text style={styles.doneText}>Done</Text>
          <Feather name="check" size={15} color={lavender} />
        </Pressable>
      </View>

      <Wave level={level} live={live} speaking={speaking} />

      <View style={styles.answerRow}>
        {answer ? (
          <ScrollView key={answer.q} style={styles.answerScroll} nestedScrollEnabled>
            <Text accessibilityLiveRegion="polite" style={styles.answer}>{answer.a}</Text>
          </ScrollView>
        ) : (
          <Text style={styles.answer}>{live ? 'Mic on for the waveform.' : `Ask about ${stops[stop]?.title ?? 'this stop'}.`}</Text>
        )}
        {speaking && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Stop answer audio"
            onPress={interrupt}
            style={({ pressed }) => [styles.interrupt, pressed && styles.pressed]}
          >
            <Feather name="square" size={17} color={cyan} />
          </Pressable>
        )}
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.questions}
        contentContainerStyle={styles.questionContent}
      >
        {questions.map(question => (
          <Pressable
            key={question.q}
            accessibilityRole="button"
            onPress={() => choose(question)}
            style={({ pressed }) => [
              styles.chip, answer?.q === question.q && styles.selectedChip, pressed && styles.pressed,
            ]}
          >
            <Feather name="message-circle" size={13} color={lavender} />
            <Text style={styles.chipText}>{question.q}</Text>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    width: '100%', alignSelf: 'center', minHeight: 198, borderRadius: 20,
    backgroundColor: '#10172A', borderColor: '#34405B', borderWidth: 1,
    paddingTop: 10, paddingBottom: 4, overflow: 'hidden',
  },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12 },
  control: {
    width: 48, height: 48, borderRadius: 24, borderWidth: 1, borderColor: '#34405B',
    alignItems: 'center', justifyContent: 'center', backgroundColor: '#192238',
  },
  micActive: { borderColor: '#52838E', backgroundColor: '#1C3443' },
  heading: { flex: 1 },
  title: { color: ink, fontFamily: 'DMSans_700Bold', fontSize: 16, lineHeight: 20 },
  hint: { color: muted, fontFamily: 'DMSans_400Regular', fontSize: 12, lineHeight: 16 },
  done: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 3 },
  doneText: { color: lavender, fontFamily: 'DMSans_700Bold', fontSize: 13 },
  wave: { height: 36, marginHorizontal: 12, justifyContent: 'center' },
  answerRow: {
    height: 48, flexDirection: 'row', alignItems: 'center', gap: 6, marginHorizontal: 14,
  },
  answerScroll: { flex: 1, maxHeight: 48 },
  answer: { color: ink, fontFamily: 'DMSans_400Regular', fontSize: 13, lineHeight: 16 },
  interrupt: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  questions: { flexGrow: 0 },
  questionContent: { paddingHorizontal: 12, alignItems: 'center', gap: 8 },
  chip: {
    minHeight: 48, flexDirection: 'row', gap: 7, alignItems: 'center', paddingHorizontal: 10,
    marginVertical: 1, borderRadius: 16, borderWidth: 1, borderColor: '#34405B',
    backgroundColor: '#192238',
  },
  selectedChip: { borderColor: lavender, backgroundColor: '#252747' },
  chipText: { color: ink, fontFamily: 'DMSans_700Bold', fontSize: 13 },
  pressed: { opacity: 0.68 },
});
