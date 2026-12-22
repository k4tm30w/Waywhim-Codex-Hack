import React, {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  AccessibilityInfo,
  Alert,
  Animated,
  Easing,
  AppState,
  LayoutAnimation,
  PanResponder,
  BackHandler,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import {
  SafeAreaProvider,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { LinearGradient } from "expo-linear-gradient";
import { useFonts } from "expo-font";
import { Fraunces_500Medium } from "@expo-google-fonts/fraunces/500Medium";
import { Fraunces_500Medium_Italic } from "@expo-google-fonts/fraunces/500Medium_Italic";
import { DMSans_400Regular } from "@expo-google-fonts/dm-sans/400Regular";
import { DMSans_700Bold } from "@expo-google-fonts/dm-sans/700Bold";
import Feather from "@expo/vector-icons/Feather";
import Svg, { Path, Circle } from "react-native-svg";
import { File, Paths } from "expo-file-system";
import { useHandsFree } from "./HandsFree";
import { useWander } from "./Wander";
import Listening from "./Listening";
import World from "./World";
import CityMap from "./CityMap";
import city from "./geo/little-india.json";
import { useCompass } from "./Compass";
import {
  discoveries,
  intro,
  stops,
  speak,
  silence,
  turnDelta,
  turnText,
  wayfinding,
} from "./guide";

const ink = "#F2F0FF",
  paper = "#10172A",
  muted = "#B7C1D6",
  orange = "#BAB7FF",
  rule = "#34405B";
type Screen =
  | "discover"
  | "directions"
  | "travel"
  | "arrival"
  | "scene"
  | "recap";
type Icon = React.ComponentProps<typeof Feather>["name"];
function Compass({
  size = 32,
  color = ink,
}: {
  size?: number;
  color?: string;
}) {
  return (
    <Svg width={size} height={size} viewBox="0 0 40 40">
      <Circle
        cx="20"
        cy="20"
        r="14"
        fill="none"
        stroke={color}
        strokeWidth="1.3"
      />
      <Path
        d="M20 0 L23 16 L37 9 L25 21 L40 23 L24 25 L20 40 L17 25 L2 32 L15 20 L0 17 L16 16 Z"
        fill={color}
      />
      <Circle cx="20" cy="20" r="2.3" fill={paper} />
    </Svg>
  );
}
function Button({
  label,
  icon,
  onPress,
  secondary = false,
}: {
  label: string;
  icon: Icon;
  onPress: () => void;
  secondary?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        s.button,
        secondary && s.secondary,
        pressed && s.pressed,
      ]}
    >
      <Text style={[s.buttonText, secondary && { color: ink }]}>{label}</Text>
      <Feather name={icon} size={19} color={secondary ? ink : paper} />
    </Pressable>
  );
}
function Round({
  label,
  icon,
  onPress,
}: {
  label: string;
  icon: Icon;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [s.round, pressed && s.pressed]}
    >
      <Feather name={icon} size={20} color={ink} />
    </Pressable>
  );
}
export default function App() {
  return (
    <SafeAreaProvider>
      <Journal />
    </SafeAreaProvider>
  );
}
/** Spoken subjects that move the scene's visual cue (World `cue`, 0..3), per stop. */
const liveSubjects: [number, string[]][][] = [
  [
    [0, ["race course road", "street name", "racecourse", "1843"]],
    [1, ["horse", "front runner", "gallop", "track"]],
    [2, ["grandstand", "polo", "golf"]],
  ],
  [
    [0, ["entrance", "gate", "brothers", "1923"]],
    [1, ["carousel", "boxing", "opera", "rides"]],
    [2, ["ferris wheel", "jalan besar"]],
    [3, ["city square", "1987", "closed"]],
  ],
];
/** Cue for the subject mentioned last in `text`, or null if none is mentioned. */
function liveCue(stop: number, text: string) {
  const lower = text.toLowerCase();
  let best: number | null = null,
    at = -1;
  for (const [cue, words] of liveSubjects[stop] ?? [])
    for (const word of words) {
      const i = lower.lastIndexOf(word);
      if (i > at) {
        at = i;
        best = cue;
      }
    }
  return best;
}
function journalFile(stopIndex: number) {
  return new File(Paths.document, `waywhim-find-${stopIndex}.txt`);
}
const mint = "#9CE9D1",
  bg = "#070D1D";
function Kicker({ children }: { children: React.ReactNode }) {
  return <Text style={s.kicker}>{children}</Text>;
}
function Slider({
  value,
  onChange,
  year,
}: {
  value: number;
  onChange: (n: number) => void;
  year: string;
}) {
  const [width, setWidth] = useState(1);
  const origin = useRef(0);
  function change(x: number) {
    onChange(Math.max(0, Math.min(1, (x - 21) / Math.max(1, width - 42))));
  }
  return (
    <View>
      <View style={s.between}>
        <Kicker>TODAY</Kicker>
        <Kicker>{year}</Kicker>
      </View>
      <View
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel="Travel through time"
        accessibilityHint="Increase to reveal the past. At the end, the guide begins narrating."
        accessibilityValue={{ min: 0, max: 100, now: Math.round(value * 100) }}
        accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
        onAccessibilityAction={(e) =>
          onChange(
            Math.max(
              0,
              Math.min(
                1,
                value +
                  (e.nativeEvent.actionName === "increment" ? 0.25 : -0.25),
              ),
            ),
          )
        }
        style={s.slider}
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        onStartShouldSetResponder={() => true}
        onResponderTerminationRequest={() => false}
        onResponderGrant={(e) => {
          origin.current = e.nativeEvent.pageX - e.nativeEvent.locationX;
          change(e.nativeEvent.locationX);
        }}
        onResponderMove={(e) => change(e.nativeEvent.pageX - origin.current)}
      >
        <View pointerEvents="none" style={s.rail}>
          <View style={[s.fill, { width: `${value * 100}%` }]} />
        </View>
        {value < 0.08 && (
          <View pointerEvents="none" style={s.scrubHint}>
            <Text style={s.scrubHintText}>SLIDE TO REVEAL ›</Text>
          </View>
        )}
        <View
          pointerEvents="none"
          style={[s.thumb, { left: value * Math.max(0, width - 42) }]}
        >
          <Feather name="chevrons-right" color={bg} size={20} />
        </View>
      </View>
    </View>
  );
}
const segmentLengths = city.routes.map((modes) =>
  modes.map((segments) =>
    segments.map((points) =>
      points
        .slice(1)
        .reduce(
          (sum, point, i) =>
            sum + Math.hypot(point[0] - points[i][0], point[1] - points[i][1]),
          0,
        ),
    ),
  ),
);
function estimate(metres: number) {
  return Math.round(metres / 10) * 10 + " m";
}
function ignoreBearing() {}
function noop() {}
/** Tiny external store so ~30 Hz bearing / ~10 Hz target updates re-render only the HUD. */
type Store<T> = {
  get: () => T;
  set: (value: T) => void;
  subscribe: (listener: () => void) => () => void;
};
function createStore<T>(initial: T): Store<T> {
  let value = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    set: (next) => {
      if (Object.is(next, value)) return;
      value = next;
      listeners.forEach((listener) => listener());
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
function useStore<T>(store: Store<T>) {
  return useSyncExternalStore(store.subscribe, store.get, store.get);
}
function useReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    let active = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((v) => {
      if (active) setReduced(v);
    });
    const sub = AccessibilityInfo.addEventListener(
      "reduceMotionChanged",
      setReduced,
    );
    return () => {
      active = false;
      sub.remove();
    };
  }, []);
  return reduced;
}
/** Looping 0→1→0 driver for subtle, native-driven hints. */
function usePulse(duration: number, still: boolean) {
  const value = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (still) {
      value.setValue(0.5);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(value, {
          toValue: 1,
          duration,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(value, {
          toValue: 0,
          duration,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [duration, still, value]);
  return value;
}
const directions = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
function spokenTurn(delta: number) {
  return `Turn ${delta > 0 ? "right" : "left"} ${Math.round(Math.abs(delta))} degrees`;
}
function TurnCue({
  delta,
  label,
  top,
  canFollow,
  onFollow,
}: {
  delta: number;
  label: string;
  top: number;
  canFollow: boolean;
  onFollow: () => void;
}) {
  const right = delta > 0;
  const pulse = usePulse(520, useReducedMotion());
  const nudge = pulse.interpolate({
    inputRange: [0, 1],
    outputRange: [0, right ? 5 : -5],
  });
  const text = turnText(delta);
  const arrow = (
    <Animated.View style={{ transform: [{ translateX: nudge }] }}>
      <Feather
        name={right ? "chevrons-right" : "chevrons-left"}
        size={22}
        color={mint}
      />
    </Animated.View>
  );
  return (
    <Pressable
      accessibilityRole={canFollow ? "button" : undefined}
      accessibilityLabel={`${spokenTurn(delta)} to find ${label}`}
      accessibilityHint={
        canFollow ? "Turns on simulated auto-follow" : undefined
      }
      disabled={!canFollow}
      onPress={onFollow}
      style={({ pressed }) => [
        s.turnCue,
        right ? { right: 16 } : { left: 16 },
        { top },
        pressed && s.pressed,
      ]}
    >
      {!right && arrow}
      <Text style={s.cueText} textBreakStrategy="simple">
        {text}
      </Text>
      {right && arrow}
    </Pressable>
  );
}
function SwipeHint({ top, text }: { top: number; text: string }) {
  const pulse = usePulse(900, useReducedMotion());
  const slide = pulse.interpolate({
    inputRange: [0, 1],
    outputRange: [-13, 13],
  });
  return (
    <View pointerEvents="none" style={[s.swipeWrap, { top }]}>
      <View style={s.swipeHint}>
        <Feather name="chevron-left" size={14} color={muted} />
        <View style={s.swipeTrack}>
          <Animated.View
            style={[s.swipeDot, { transform: [{ translateX: slide }] }]}
          />
        </View>
        <Feather name="chevron-right" size={14} color={muted} />
        <Text style={s.compassHint}>{text}</Text>
      </View>
    </View>
  );
}
/** Bearing pill + live target cue + simulated follow control for the scene. */
function Wayfinder({
  bearingStore,
  targetStore,
  heading,
  compass,
  onCompass,
  story,
  stopIndex,
  cue,
  follow,
  onFollow,
  touched,
  topInset,
}: {
  bearingStore: Store<number>;
  targetStore: Store<number | null>;
  heading: number | null;
  compass: boolean;
  onCompass: () => void;
  story: boolean;
  stopIndex: number;
  cue: number;
  follow: boolean;
  onFollow: (on: boolean) => void;
  touched: boolean;
  topInset: number;
}) {
  const bearing = useStore(bearingStore);
  const target = useStore(targetStore);
  const live = heading ?? bearing;
  const liveBearing = ((Math.round(live) % 360) + 360) % 360;
  const guideCue =
    wayfinding[stopIndex]?.cues[Math.max(0, Math.min(3, cue))] ?? null;
  const tracking = story && target !== null && guideCue !== null;
  const delta = tracking ? turnDelta(live, target) : null;
  // Hysteresis so the cue doesn't flicker at the frame edge.
  const away = useRef(false);
  if (delta === null) away.current = false;
  else if (Math.abs(delta) > 35) away.current = true;
  else if (Math.abs(delta) < 22) away.current = false;
  const simulated = heading === null;
  const following = follow && simulated;
  const showCue = delta !== null && away.current && !following;
  const canFollow = tracking && simulated;
  const unavailable = compass && simulated;
  const bandTop = topInset + 60;
  const cueTop = topInset + 66;
  const label = guideCue?.label ?? "";
  const targetText =
    tracking && target !== null
      ? `${label}${away.current ? "" : " ahead"} · ${((Math.round(target) % 360) + 360) % 360}°`
      : null;
  const marker =
    delta === null ? null : Math.abs(delta) <= 28 ? (
      <Path
        d={`M${60 + delta * 2},1 v10`}
        stroke={orange}
        strokeWidth={2.2}
        strokeLinecap="round"
      />
    ) : (
      <Path
        d={delta > 0 ? "M113,2 L117,6 L113,10" : "M7,2 L3,6 L7,10"}
        stroke={orange}
        strokeWidth={1.8}
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    );
  return (
    <>
      {showCue && guideCue && (
        <TurnCue
          delta={delta}
          label={guideCue.label.toLowerCase()}
          top={cueTop}
          canFollow={canFollow}
          onFollow={() => onFollow(true)}
        />
      )}
      {simulated && !following && !touched && !showCue && (
        <SwipeHint
          top={bandTop}
          text={unavailable ? "No compass · drag to turn" : "Drag to turn"}
        />
      )}
      <View pointerEvents="box-none" style={s.mapTools}>
        {canFollow && (
          <Pressable
            accessibilityRole="switch"
            accessibilityState={{ checked: following }}
            accessibilityLabel={
              following
                ? "Auto-follow on, simulated tracking"
                : `${wayfinding[stopIndex]?.follow ?? "Follow"}, simulated tracking`
            }
            accessibilityHint="Pans the scene with the action when no compass is in use. Dragging the scene turns it off."
            onPress={() => onFollow(!following)}
            style={({ pressed }) => [
              s.followChip,
              following && s.followOn,
              pressed && s.pressed,
            ]}
          >
            <Feather
              name={following ? "navigation-2" : "crosshair"}
              size={17}
              color={following ? mint : ink}
            />
            <Text
              style={[s.small, s.noShrink, following && { color: mint }]}
              textBreakStrategy="simple"
            >
              {following
                ? "Auto-follow on"
                : (wayfinding[stopIndex]?.follow ?? "Follow")}
            </Text>
          </Pressable>
        )}
        <View style={s.inline}>
          <View
            accessible
            accessibilityLabel={`Bearing ${liveBearing} degrees${
              delta !== null && targetText
                ? `. ${label} at ${Math.round(target ?? 0)} degrees${
                    away.current
                      ? `, ${spokenTurn(delta).toLowerCase()}`
                      : ", ahead"
                  }`
                : ""
            }${unavailable ? ". Compass unavailable. Drag to explore." : ""}`}
            style={s.bearing}
          >
            <Svg width={120} height={12} viewBox="0 0 120 12">
              {Array.from({ length: 17 }, (_, i) => {
                const step = Math.floor(live / 5) + i - 8;
                const x = 60 + (step * 5 - live) * 2;
                return (
                  <Path
                    key={i}
                    d={`M${x},11 v-${step % 3 === 0 ? 8 : 4}`}
                    stroke={muted}
                    strokeWidth={1}
                  />
                );
              })}
              {marker}
              <Path d="M57 0 L63 0 L60 4 Z" fill={mint} />
            </Svg>
            <Text style={s.small}>
              {directions[Math.round(liveBearing / 45) % 8]} · {liveBearing}°
            </Text>
            {targetText ? (
              <Text style={[s.compassHint, { color: mint }]}>{targetText}</Text>
            ) : (
              story &&
              unavailable && (
                <Text style={s.compassHint}>
                  Compass unavailable · Drag to explore
                </Text>
              )
            )}
          </View>
          <Round
            label={compass ? "Use touch controls" : "Enable device compass"}
            icon={compass ? "smartphone" : "compass"}
            onPress={onCompass}
          />
        </View>
      </View>
    </>
  );
}
function Journal() {
  const inset = useSafeAreaInsets(),
    { height } = useWindowDimensions();
  const [fonts, error] = useFonts({
    Fraunces_500Medium,
    Fraunces_500Medium_Italic,
    DMSans_400Regular,
    DMSans_700Bold,
    ...Feather.font,
  });
  const [page, setPage] = useState<Screen>("discover"),
    [idx, setStopIndex] = useState(0),
    [expanded, setExpanded] = useState(false),
    [pin, setPin] = useState<number | null>(null),
    [reset, setReset] = useState(0);
  const [transit, setTransit] = useState(false),
    [progress, setProgress] = useState(0),
    [moving, setMoving] = useState(false),
    [time, setTime] = useState(0),
    [line, setLine] = useState(0),
    [playing, setPlaying] = useState(false),
    [ended, setEnded] = useState(false),
    [seek, setSeekRevision] = useState(0);
  const [panel, setPanel] = useState<"journal" | null>(null),
    [listening, setListening] = useState(false),
    [mic, setMic] = useState(false),
    [saved, setSaved] = useState<number[]>([]),
    [compass, setCompass] = useState(false),
    [replay, setReplay] = useState<number | null>(null),
    [follow, setFollow] = useState(false),
    [touched, setTouched] = useState(false);
  const bearingStore = useRef(createStore(0)).current,
    targetStore = useRef(createStore<number | null>(null)).current,
    setBearing = bearingStore.set;
  const scene = page === "scene",
    showScene = scene || replay !== null,
    discovery = page === "discover",
    travel = page === "travel",
    atStop = page === "arrival",
    story = showScene && time === 1;
  const n = replay ?? idx,
    stop = stops[n],
    lengths = segmentLengths[idx][transit ? 1 : 0],
    distance = lengths.reduce((sum, length) => sum + length, 0),
    remaining = Math.ceil(distance * (1 - progress)),
    unlocked = travel && remaining <= 20;
  const [consent, setConsent] = useState<"unknown" | "allowed" | "declined">(
    "unknown",
  );
  const [mutedHandsFree, setMutedHandsFree] = useState(false);
  const [exitPrompt, setExitPrompt] = useState(false);
  const consentOffered = useRef(false);
  // Wander is the default and only automatic guide. The phone never speaks unless the
  // listener explicitly picks the local guide. Wander's mic starts only after consent.
  const [guideMode, setGuideMode] = useState<"wander" | "local">("wander");
  const [wanderConsent, setWanderConsent] = useState<
    "unknown" | "granted" | "muted"
  >("unknown");
  // Why Wander is paused (failure, end, background). Cleared by Retry or a new stop.
  const [wanderStop, setWanderStop] = useState("");
  const [liveMuted, setLiveMuted] = useState(false);
  const local = guideMode === "local";
  const wanderOn = !local && wanderConsent === "granted" && !wanderStop;
  const wanderActive =
    story && wanderOn && !panel && !listening && !exitPrompt;
  const wander = useWander(wanderActive, n, liveMuted);
  const handsFreeEnabled =
    story &&
    local &&
    consent === "allowed" &&
    !mutedHandsFree &&
    !panel &&
    !listening &&
    !exitPrompt;
  const handsFree = useHandsFree(handsFreeEnabled, n);
  const busy =
    handsFreeEnabled &&
    ["listening", "thinking", "answering"].includes(handsFree.phase);
  const guideInterrupted = useRef(false);
  guideInterrupted.current = busy;
  function offerHandsFree() {
    Alert.alert(
      "Ask questions hands-free?",
      "During stories, your microphone listens for questions. Speech clips go over the local network to the demo Mac for transcription and are not saved. Headphones work best.",
      [
        { text: "Not now", onPress: () => setConsent("declined") },
        {
          text: "Enable hands-free",
          onPress: () => {
            setMutedHandsFree(false);
            setConsent("allowed");
          },
        },
      ],
      { cancelable: false },
    );
  }
  function startWander() {
    if (handsFreeEnabled) handsFree.cancel();
    silence();
    setPlaying(false);
    setWanderConsent("granted");
    setWanderStop("");
    setGuideMode("wander");
  }
  function askWanderConsent() {
    Alert.alert(
      "Start Wander?",
      "Wander is a live voice guide you can talk with. While it is on, your microphone audio is streamed to ElevenLabs so Wander can hear and answer you. Headphones are recommended. You can mute the microphone or stop at any time.",
      [
        {
          text: "Stay muted",
          style: "cancel",
          onPress: () =>
            setWanderConsent((v) => (v === "granted" ? v : "muted")),
        },
        { text: "Continue", isPreferred: true, onPress: startWander },
      ],
      { cancelable: false },
    );
  }
  function retryWander() {
    if (wanderConsent === "granted") startWander();
    else askWanderConsent();
  }
  /** Explicit opt-in only: the phone's own narration. */
  function toLocalGuide() {
    setGuideMode("local");
    setWanderStop("");
    setSeekRevision((v) => v + 1);
    setEnded(false);
    setPlaying(true);
  }
  useEffect(() => {
    if (
      story &&
      !local &&
      wanderConsent === "unknown" &&
      !panel &&
      !listening &&
      !consentOffered.current
    ) {
      consentOffered.current = true;
      askWanderConsent();
    }
  }, [story, local, wanderConsent, panel, listening]);
  // Belt and braces: nothing local may be speaking while Wander is live.
  useEffect(() => {
    if (wanderActive) silence();
  }, [wanderActive]);
  // A failed or finished session drops to silent text with Retry; never to local speech.
  useEffect(() => {
    if (!wanderActive) return;
    if (wander.phase === "error")
      setWanderStop(
        wander.error
          ? `Wander stopped: ${wander.error}`
          : "Wander couldn't connect.",
      );
    else if (wander.phase === "ended")
      setWanderStop("Wander ended the conversation.");
  }, [wanderActive, wander.phase]);
  // Each new stop tries Wander again automatically once consent was given.
  useEffect(() => setWanderStop(""), [n]);
  // Point the scene at whatever Wander is talking about.
  useEffect(() => {
    if (!wanderActive) return;
    const cue = liveCue(n, wander.text) ?? liveCue(n, wander.transcript);
    if (cue !== null) setLine(cue);
  }, [wanderActive, n, wander.text, wander.transcript]);
  // Background ends the live call; no reconnect on return. Android reports the microphone
  // permission dialog as "background", so a connecting session is left alone and
  // re-checked once it settles.
  const [backgrounded, setBackgrounded] = useState(false);
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "background") setBackgrounded(true);
      else if (state === "active") setBackgrounded(false);
    });
    return () => sub.remove();
  }, []);
  useEffect(() => {
    if (backgrounded && story && wanderOn && wander.phase !== "connecting")
      setWanderStop("Wander stopped when Waywhim left the screen.");
  }, [backgrounded, story, wanderOn, wander.phase]);
  // Keep the newest live caption in view as it streams.
  const followCaptions = useRef(false);
  followCaptions.current = wanderActive;
  function toggleHandsFree() {
    if (consent !== "allowed") {
      offerHandsFree();
      return;
    }
    if (handsFreeEnabled) {
      handsFree.cancel();
      setMutedHandsFree(true);
      setSeekRevision((v) => v + 1);
    } else setMutedHandsFree(false);
  }
  const voiceStatus = {
    off: "Hands-free off",
    starting: "Starting microphone…",
    ready: "Ready for questions",
    listening: "Listening to your question…",
    thinking: "Thinking…",
    answering: "Guide is answering",
    error: "Hands-free unavailable",
  }[handsFree.phase];
  const liveStatus = {
    off: "Wander is off",
    connecting: "Connecting to Wander…",
    listening: liveMuted ? "Mic muted · Wander can't hear you" : "Wander is listening",
    thinking: "Wander is thinking…",
    speaking: "Wander is speaking",
    error: "Wander is unavailable",
    ended: "Conversation ended",
  }[wander.phase];
  const introText =
    idx === 0
      ? intro
      : "Our next stop is New World. Let's uncover the lights of this vanished amusement park.";
  const [sessionOnly, setSessionOnly] = useState<number[]>([]);
  const pendingSave = useRef<object | null>(null);
  useEffect(
    () => () => {
      pendingSave.current = null;
    },
    [page, idx, replay, panel],
  );
  const replayOrigin = useRef<null | {
    time: number;
    line: number;
    ended: boolean;
    playing: boolean;
    moving: boolean;
    compass: boolean;
    bearing: number;
  }>(null);
  const heading = useCompass(compass && showScene && !panel);
  useEffect(() => {
    if (heading !== null) setBearing(heading);
  }, [heading]);
  const onSceneBearing = heading === null ? setBearing : ignoreBearing;
  // Real compass always wins; auto-follow only runs inside the past scene.
  const following = follow && heading === null && story;
  useEffect(() => {
    if (!story || heading !== null) setFollow(false);
  }, [story, heading]);
  useEffect(() => {
    targetStore.set(null);
    setFollow(false);
    setTouched(false);
  }, [n, showScene, replay]);
  function onManual() {
    setFollow(false);
    setTouched(true);
  }
  // World only reports "manual" while following; a plain drag shows up as a
  // bearing change, which also retires the swipe hint.
  const followingRef = useRef(following);
  followingRef.current = following;
  useEffect(
    () =>
      bearingStore.subscribe(() => {
        if (!followingRef.current) setTouched(true);
      }),
    [bearingStore],
  );
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  function expand(next: boolean) {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setExpanded(next);
  }
  const drag = React.useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dy) > 5,
        onPanResponderRelease: (_, g) => expand(g.dy < 0),
      }),
    [],
  );
  useEffect(() => {
    scroll.current?.scrollTo({ y: 0, animated: false });
  }, [page, replay, expanded]);
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      // iOS permission prompts can briefly make the app inactive.
      if (state === "background") {
        silence();
        if (replayOrigin.current) {
          replayOrigin.current.playing = false;
          replayOrigin.current.moving = false;
        }
        setPlaying(false);
        setMoving(false);
        // Listening owns capture shutdown and the result of any pending permission request.
      }
    });
    return () => sub.remove();
  }, []);
  useEffect(() => {
    if (!travel || !moving || panel || showScene) return;
    const timer = setInterval(
      () => setProgress((v) => Math.min(1, v + 0.01)),
      100,
    );
    return () => clearInterval(timer);
  }, [travel, moving, panel, showScene]);
  useEffect(() => {
    if (progress === 1) setMoving(false);
  }, [progress]);
  useEffect(() => {
    if (
      panel ||
      listening ||
      exitPrompt ||
      busy ||
      !local ||
      !playing ||
      (!story && !atStop)
    )
      return;
    let active = true;
    speak(story ? stop.lines[line] : introText, () => {
      if (!active || guideInterrupted.current) return;
      if (story && line + 1 < stop.lines.length) setLine(line + 1);
      else {
        setEnded(true);
        setPlaying(false);
      }
    });
    return () => {
      active = false;
      if (!guideInterrupted.current) silence();
    };
  }, [
    exitPrompt,
    busy,
    local,
    page,
    story,
    atStop,
    line,
    playing,
    panel,
    listening,
    seek,
    stop,
    idx,
  ]);
  function openListening(enableMic: boolean) {
    if (handsFreeEnabled) handsFree.cancel();
    silence();
    setMic(enableMic);
    setListening(true);
    scroll.current?.scrollTo({ y: 0, animated: false });
  }
  function closeListening() {
    silence();
    setMic(false);
    setListening(false);
  }
  const askControls = (
    <>
      <Button
        secondary
        label="Ask guide"
        icon="message-circle"
        onPress={() => openListening(false)}
      />
      <Round
        label={
          story
            ? handsFreeEnabled
              ? "Mute hands-free microphone"
              : "Enable hands-free questions"
            : "Microphone off. Turn on microphone"
        }
        icon={story && handsFreeEnabled ? "mic" : "mic-off"}
        onPress={story ? toggleHandsFree : () => openListening(true)}
      />
    </>
  );
  function scrub(v: number) {
    if (v === 1 && time !== 1) {
      setLine(0);
      setEnded(false);
      setPlaying(true);
    } else if (v < 1) {
      setPlaying(false);
      setEnded(false);
    }
    setTime(v);
  }
  function startTravel() {
    setPage("travel");
    setProgress(0);
    setMoving(true);
    setPlaying(false);
  }
  function arrive() {
    setMoving(false);
    setPage("arrival");
    setEnded(false);
    setPlaying(true);
  }
  function enterScene() {
    setPage("scene");
    setTime(0);
    setLine(0);
    setPlaying(false);
    setEnded(false);
    setBearing(0);
  }
  function toggleAudio() {
    if (ended) {
      setLine(0);
      setEnded(false);
    }
    setPlaying(!playing);
  }
  function restart() {
    setReset((v) => v + 1);
    setPage("discover");
    setStopIndex(0);
    setPin(null);
    setExpanded(false);
    setTransit(false);
    setProgress(0);
    setMoving(false);
    setPlaying(false);
    setTime(0);
    setReplay(null);
    replayOrigin.current = null;
    setPanel(null);
    closeListening();
    setCompass(false);
  }
  function back() {
    if (listening) {
      closeListening();
      return;
    }
    if (panel) {
      setPanel(null);
    } else if (replay !== null) finishReplay();
    else if (scene) {
      setPage("arrival");
      setPlaying(false);
    } else if (atStop) {
      setPage("travel");
      setProgress(1);
      setPlaying(false);
    } else if (travel) {
      setPage("directions");
      setMoving(false);
      setProgress(0);
    } else if (page === "directions" && idx === 1) {
      setStopIndex(0);
      setPage("scene");
      setTime(1);
      setPlaying(false);
    } else restart();
  }
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (discovery && !panel && replay === null) return false;
      back();
      return true;
    });
    return () => sub.remove();
  });
  function onPin(i: number) {
    if (discovery) {
      scroll.current?.scrollTo({ y: 0, animated: false });
      setPin(i);
      expand(true);
    } else if (unlocked && i === idx) arrive();
    else setPin(i);
  }
  useEffect(() => {
    const restored = stops.flatMap((_, index) => {
      try {
        const file = journalFile(index);
        return file.exists && file.textSync() === "saved" ? [index] : [];
      } catch {
        return [];
      }
    });
    setSaved(restored);
  }, []);
  async function saveAndContinue() {
    if (pendingSave.current) return;
    const request = {};
    pendingSave.current = request;
    try {
      const file = journalFile(idx);
      await file.write("saved");
      if ((await file.text()) !== "saved")
        throw new Error("Journal read-back failed");
      setSessionOnly((prev) => prev.filter((index) => index !== idx));
    } catch {
      setSessionOnly((prev) => (prev.includes(idx) ? prev : [...prev, idx]));
    }
    setSaved((prev) => (prev.includes(idx) ? prev : [...prev, idx]));
    if (pendingSave.current !== request) return;
    pendingSave.current = null;
    setPlaying(false);
    setCompass(false);
    if (idx === 0) {
      setStopIndex(1);
      setProgress(0);
      setTransit(false);
      setPage("directions");
    } else setPage("recap");
  }
  const directionSteps = transit
    ? idx === 0
      ? [
          `Walk about ${estimate(lengths[0])} from Hotel Mi Rochor to Rochor MRT (DT13).`,
          "Take the Downtown Line one stop to Little India (DT12).",
          `Walk about ${estimate(lengths[2])} from Little India station to 74 Race Course Road.`,
        ]
      : [
          `Walk about ${estimate(lengths[0])} to Little India MRT (NE7).`,
          "Take the North East Line one stop to Farrer Park (NE8).",
          `Walk about ${estimate(lengths[2])} from Farrer Park station to City Square Mall.`,
        ]
    : [
        idx === 0
          ? `Walk about ${estimate(distance)} from Hotel Mi Rochor to the meeting point at 74 Race Course Road.`
          : `Walk about ${estimate(distance)} from 74 Race Course Road to City Square Mall, on the former New World grounds.`,
      ];
  const stepIndex = lengths.findIndex(
    (_, i) =>
      progress * distance <
      lengths.slice(0, i + 1).reduce((sum, length) => sum + length, 0),
  );
  const mapHeight = showScene
    ? Math.min(height * 0.59, height - 335 - inset.bottom)
    : height *
      (discovery
        ? expanded
          ? 0.39
          : 0.6
        : travel || atStop
          ? 0.63
          : height < 690
            ? 0.44
            : 0.55);
  const title = discovery
    ? "Forgotten Worlds"
    : page === "directions"
      ? "Getting there"
      : travel
        ? unlocked
          ? "Within reach"
          : transit
            ? "In transit"
            : "On foot"
        : atStop
          ? "Meet your guide"
          : page === "recap"
            ? "A night to remember"
            : stop.title;
  function replayStop(i: number) {
    if (replayOrigin.current === null)
      replayOrigin.current = {
        time,
        line,
        ended,
        playing,
        moving,
        compass,
        bearing: bearingStore.get(),
      };
    setBearing(0);
    setCompass(false);
    setSeekRevision((v) => v + 1);
    setPanel(null);
    setReplay(i);
    setTime(1);
    setLine(0);
    setEnded(false);
    setPlaying(true);
    setMoving(false);
  }
  function finishReplay() {
    const prev = replayOrigin.current;
    if (!prev) return;
    replayOrigin.current = null;
    setReplay(null);
    setPanel("journal");
    setCompass(prev.compass);
    setBearing(prev.bearing);
    setMoving(prev.moving);
    setPlaying(prev.playing);
    setTime(prev.time);
    setLine(prev.line);
    setEnded(prev.ended);
  }
  if (!fonts && !error) return <View style={s.root} />;
  return (
    <View style={s.root}>
      <StatusBar style="light" />
      <View style={{ height: mapHeight }}>
        {scene ? (
          <World
            stop={idx}
            progress={replayOrigin.current?.time ?? time}
            heading={replay === null ? heading : null}
            cue={replayOrigin.current?.line ?? line}
            onBearing={replay === null ? onSceneBearing : ignoreBearing}
            onTarget={replay === null ? targetStore.set : ignoreBearing}
            follow={replay === null && following}
            onManual={replay === null ? onManual : noop}
          />
        ) : (
          <CityMap
            stop={idx}
            progress={progress}
            transit={transit}
            overview={discovery || page === "recap"}
            selected={discovery ? pin : undefined}
            onPin={onPin}
            reset={reset}
          />
        )}
        {replay !== null && (
          <View style={[StyleSheet.absoluteFill, { backgroundColor: bg }]}>
            <World
              stop={replay}
              progress={time}
              heading={heading}
              cue={line}
              onBearing={onSceneBearing}
              onTarget={targetStore.set}
              follow={following}
              onManual={onManual}
            />
          </View>
        )}
        <LinearGradient
          pointerEvents="none"
          colors={["rgba(7,13,29,.98)", "rgba(7,13,29,.82)", "rgba(7,13,29,0)"]}
          style={[s.overlay, { height: inset.top + 96 }]}
        />
        <View
          pointerEvents="box-none"
          style={[s.header, { top: inset.top + 4 }]}
        >
          <View style={s.brand}>
            {discovery && replay === null ? (
              <Compass size={30} color={orange} />
            ) : (
              <Round label="Back" icon="arrow-left" onPress={back} />
            )}
            <Text style={s.wordmark}>Waywhim</Text>
          </View>
          <View style={s.inline}>
            <Round
              icon="book-open"
              label="Field journal"
              onPress={() => {
                if (listening) closeListening();
                setPanel("journal");
              }}
            />
            {!discovery && (
              <Round
                icon="x"
                label="Exit tour"
                onPress={() => {
                  setExitPrompt(true);
                  if (handsFreeEnabled) handsFree.cancel();
                  Alert.alert(
                    "Leave this tour?",
                    "Your saved finds stay in the field journal.",
                    [
                      { text: "Stay", onPress: () => setExitPrompt(false) },
                      {
                        text: "Leave",
                        onPress: () => {
                          setExitPrompt(false);
                          restart();
                        },
                      },
                    ],
                    { cancelable: false },
                  );
                }}
              />
            )}
          </View>
        </View>
        {showScene && (
          <Wayfinder
            bearingStore={bearingStore}
            targetStore={targetStore}
            heading={heading}
            compass={compass}
            onCompass={() => setCompass(!compass)}
            story={story}
            stopIndex={n}
            cue={line}
            follow={following}
            onFollow={setFollow}
            touched={touched}
            topInset={inset.top}
          />
        )}
      </View>
      <View style={s.sheet}>
        {discovery && !showScene && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              expanded ? "Collapse route details" : "Expand route details"
            }
            onPress={() => expand(!expanded)}
            {...drag.panHandlers}
            style={s.handleArea}
          >
            <View style={s.handle} />
          </Pressable>
        )}
        <ScrollView
          ref={scroll}
          style={{ flex: 1, minHeight: 0 }}
          contentContainerStyle={[s.content, story && s.storyContent]}
          keyboardShouldPersistTaps="handled"
          persistentScrollbar
          onContentSizeChange={() => {
            if (followCaptions.current)
              scroll.current?.scrollToEnd({ animated: true });
          }}
        >
          <View style={s.meta}>
            <View style={s.dot} />
            <Kicker>
              {showScene
                ? "STOP 0" +
                  (n + 1) +
                  "   /   " +
                  (story ? stop.year : "TIME WINDOW")
                : discovery
                  ? "LITTLE INDIA   /   SINGAPORE"
                  : page === "recap"
                    ? "FIELD JOURNAL   /   TOUR COMPLETE"
                    : atStop
                      ? "ARRIVAL   /   AUDIO GUIDE"
                      : "SIMULATED ROUTE   /   LEG 0" + (idx + 1)}
            </Kicker>
          </View>
          <Text accessibilityRole="header" style={s.title}>
            {showScene ? (
              stop.title
            ) : discovery && pin !== null ? (
              stops[pin].title
            ) : discovery ? (
              <>
                Forgotten <Text style={s.italic}>Worlds</Text>
              </>
            ) : (
              title
            )}
          </Text>
          {listening ? (
            <Listening
              stop={n}
              onClose={closeListening}
              mic={mic}
              onMic={setMic}
            />
          ) : showScene ? (
            <>
              {story && wanderActive ? (
                <>
                  <Text accessibilityLiveRegion="polite" style={s.small}>
                    {liveStatus}
                  </Text>
                  {wander.transcript ? (
                    <Text style={s.body}>You: {wander.transcript}</Text>
                  ) : null}
                  {wander.text ? (
                    <Text style={s.quote}>{wander.text}</Text>
                  ) : (
                    <Text style={s.body}>
                      Ask Wander anything about {stop.title}, like “
                      {stop.questions[0].q}”
                    </Text>
                  )}
                </>
              ) : story && !local ? (
                <>
                  <Text accessibilityLiveRegion="polite" style={s.small}>
                    {wanderStop ||
                      (wanderConsent === "granted"
                        ? "Wander paused"
                        : "Wander is muted · Reading mode")}
                  </Text>
                  <Text style={s.quote}>{stop.lines[line]}</Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityHint="Plays recorded narration on this phone instead of Wander"
                    onPress={toLocalGuide}
                    style={({ pressed }) => [s.textLink, pressed && s.pressed]}
                  >
                    <Feather name="headphones" size={16} color={mint} />
                    <Text style={[s.small, { color: mint }]}>
                      Use the local guide instead
                    </Text>
                  </Pressable>
                </>
              ) : story ? (
                <>
                  {consent === "allowed" && (
                    <Text accessibilityLiveRegion="polite" style={s.small}>
                      {mutedHandsFree ? "Hands-free muted" : voiceStatus}
                    </Text>
                  )}
                  {handsFreeEnabled && handsFree.phase === "error" && (
                    <Text style={s.body}>
                      {handsFree.error || "Use Ask guide to choose a question."}
                    </Text>
                  )}
                  {handsFreeEnabled && (busy || ended) && handsFree.text ? (
                    <Text style={s.body}>You: {handsFree.text}</Text>
                  ) : null}
                  <Text style={s.quote}>
                    {handsFreeEnabled &&
                    (handsFree.phase === "answering" || ended) &&
                    handsFree.answer
                      ? handsFree.answer
                      : busy
                        ? ""
                        : stop.lines[line]}
                  </Text>
                </>
              ) : (
                <>
                  <Text style={s.body}>
                    Slide the handle right to reveal {stop.title} in {stop.year}
                    .
                  </Text>
                  <Slider year={stop.year} value={time} onChange={scrub} />
                  <Text style={s.small}>
                    {compass && heading === null
                      ? "Compass unavailable · Drag to explore"
                      : "Drag to look around · Pinch to zoom"}
                  </Text>
                </>
              )}
            </>
          ) : discovery ? (
            <>
              <Text style={s.body}>
                {pin === 0
                  ? "At 74 Race Course Road, trace the grounds of Singapore’s first racecourse, opened in 1843."
                  : pin === 1
                    ? "City Square Mall stands on the former grounds of New World, once filled with rides and evening shows."
                    : "Follow the roar of the racecourse to the neon lights of New World."}
              </Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => expand(!expanded)}
                style={s.routeSummary}
              >
                <Feather name="git-commit" size={18} color={mint} />
                <Text style={s.small}>
                  {pin === null
                    ? "2 stops · Farrer Park to New World"
                    : "Tour starts at stop 1 · Farrer Park"}
                </Text>
                <Feather
                  name={expanded ? "chevron-down" : "chevron-up"}
                  size={16}
                  color={muted}
                />
              </Pressable>
              {expanded && (
                <>
                  <Kicker>MEETING POINT</Kicker>
                  <Text style={s.body}>74 Race Course Road, Farrer Park</Text>
                  {stops.map((st, i) => (
                    <Pressable
                      key={i}
                      accessibilityRole="button"
                      accessibilityState={{ selected: pin === i }}
                      style={[
                        s.row,
                        pin === i && {
                          backgroundColor: "#27314B",
                          borderRadius: 8,
                          paddingHorizontal: 8,
                        },
                      ]}
                      onPress={() => onPin(i)}
                    >
                      <Text style={s.number}>0{i + 1}</Text>
                      <Text style={s.name}>{st.title}</Text>
                      <Text style={s.small}>{st.year}</Text>
                    </Pressable>
                  ))}
                  <Text style={s.body}>{intro}</Text>
                </>
              )}
            </>
          ) : page === "directions" ? (
            <>
              {transit ? (
                <Text style={s.body}>
                  {[
                    `Walk ≈${estimate(lengths[0])} to ${idx ? "Little India" : "Rochor"} MRT`,
                    idx
                      ? "MRT · Little India NE7 → Farrer Park NE8"
                      : "MRT · Rochor DT13 → Little India DT12",
                    `Walk ≈${estimate(lengths[2])} to ${idx ? "City Square Mall" : "74 Race Course Road"}`,
                  ].join("\n")}
                </Text>
              ) : (
                <Text style={s.body}>
                  {idx
                    ? "74 Race Course Road → City Square Mall"
                    : "Hotel Mi Rochor → 74 Race Course Road"}
                </Text>
              )}
              <View style={s.tabs}>
                {["Walk", "Transit"].map((mode, i) => (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ selected: transit === !!i }}
                    key={mode}
                    onPress={() => setTransit(!!i)}
                    style={[s.tab, transit === !!i && s.activeTab]}
                  >
                    <Feather
                      name={i ? "navigation" : "map"}
                      size={16}
                      color={ink}
                    />
                    <Text style={s.small}>{mode}</Text>
                  </Pressable>
                ))}
              </View>
              {!transit &&
                directionSteps.map((step, i) => (
                  <View key={step} style={s.row}>
                    <Text style={s.number}>0{i + 1}</Text>
                    <Text style={[s.body, { flex: 1 }]}>{step}</Text>
                  </View>
                ))}
            </>
          ) : travel ? (
            <>
              <Text style={s.body}>
                {unlocked
                  ? "Simulated arrival within 20 m. Tap the destination pin or start below."
                  : directionSteps[
                      stepIndex < 0 ? directionSteps.length - 1 : stepIndex
                    ]}
              </Text>
              <View style={s.travelTrack}>
                <View style={[s.fill, { width: `${progress * 100}%` }]} />
              </View>
              <View style={s.between}>
                <Text style={s.small}>
                  Est. {remaining} m to {stop.title}
                </Text>
                {!unlocked && (
                  <Round
                    label={moving ? "Pause trip" : "Resume trip"}
                    icon={moving ? "pause" : "play"}
                    onPress={() => setMoving(!moving)}
                  />
                )}
              </View>
            </>
          ) : atStop ? (
            <>
              <Text style={s.body}>{introText}</Text>
              {local && (
                <>
                  <View style={s.inline}>{askControls}</View>
                  <Button
                    secondary
                    label={
                      ended
                        ? "Replay introduction"
                        : playing
                          ? "Pause introduction"
                          : "Resume introduction"
                    }
                    icon={playing ? "pause" : "play"}
                    onPress={toggleAudio}
                  />
                </>
              )}
            </>
          ) : (
            <>
              <Text style={s.body}>
                From the grandstand to the Ferris wheel, both places are now in
                your field journal.
              </Text>
              <Button
                secondary
                label="Open field journal"
                icon="book-open"
                onPress={() => {
                  if (listening) closeListening();
                  setPanel("journal");
                }}
              />
            </>
          )}
        </ScrollView>
        {story && !listening && (
          <View style={s.storyFooter}>
            <View style={s.inline}>
              {stop.lines.map((_, i) => (
                <Pressable
                  key={i}
                  accessibilityRole="button"
                  accessibilityLabel={"Seek to caption " + (i + 1)}
                  accessibilityState={{ selected: line === i }}
                  style={s.segment}
                  onPress={() => {
                    setLine(i);
                    setSeekRevision((v) => v + 1);
                    if (ended) setPlaying(true);
                    setEnded(false);
                  }}
                >
                  <View
                    style={[
                      s.bar,
                      { backgroundColor: i === line ? orange : rule },
                    ]}
                  />
                </Pressable>
              ))}
            </View>
            {wanderActive ? (
              <View style={s.inline}>
                <Round
                  label={liveMuted ? "Unmute microphone" : "Mute microphone"}
                  icon={liveMuted ? "mic-off" : "mic"}
                  onPress={() => setLiveMuted((v) => !v)}
                />
                <Round
                  label="Interrupt Wander"
                  icon="stop-circle"
                  onPress={wander.interrupt}
                />
                <View style={{ flex: 1 }}>
                  <Button
                    secondary
                    label="Local guide"
                    icon="headphones"
                    onPress={toLocalGuide}
                  />
                </View>
                <Round
                  label="Revisit present"
                  icon="rewind"
                  onPress={() => scrub(0)}
                />
              </View>
            ) : !local ? (
              <View style={s.inline}>
                <View style={{ flex: 1 }}>
                  <Button
                    secondary
                    label={
                      wanderConsent === "granted" ? "Retry Wander" : "Start Wander"
                    }
                    icon="radio"
                    onPress={retryWander}
                  />
                </View>
                <Round
                  label="Revisit present"
                  icon="rewind"
                  onPress={() => scrub(0)}
                />
              </View>
            ) : (
            <View style={s.inline}>
              <Round
                label={
                  ended
                    ? "Replay narration"
                    : playing
                      ? "Pause narration"
                      : "Play narration"
                }
                icon={ended ? "rotate-ccw" : playing ? "pause" : "play"}
                onPress={toggleAudio}
              />
              {askControls}
              <Round
                label="Switch to Wander live guide"
                icon="radio"
                onPress={retryWander}
              />
              <Round
                label="Revisit present"
                icon="rewind"
                onPress={() => scrub(0)}
              />
            </View>
            )}
          </View>
        )}
        <View
          style={{
            paddingHorizontal: 16,
            paddingTop: 6,
            paddingBottom: Math.max(12, inset.bottom),
          }}
        >
          {listening ? null : replay !== null ? (
            <Button
              label="Return to journal"
              icon="book-open"
              onPress={finishReplay}
            />
          ) : scene ? (
            story && (
              <Button
                label={idx ? "Save & finish tour" : "Save & walk to New World"}
                icon="bookmark"
                onPress={saveAndContinue}
              />
            )
          ) : (
            <Button
              label={
                discovery
                  ? "Plan route"
                  : page === "directions"
                    ? "Start simulated " + (transit ? "transit trip" : "walk")
                    : travel
                      ? unlocked
                        ? idx
                          ? "Explore stop"
                          : "Start tour"
                        : "Skip to arrival"
                      : atStop
                        ? "Open time window"
                        : "Restart tour"
              }
              icon={discovery ? "navigation" : "arrow-right"}
              onPress={() => {
                if (discovery) {
                  setStopIndex(0);
                  setProgress(0);
                  setPage("directions");
                } else if (page === "directions") startTravel();
                else if (travel) {
                  if (unlocked) arrive();
                  else setProgress(1);
                } else if (atStop) enterScene();
                else restart();
              }}
            />
          )}
        </View>
      </View>
      <Modal
        transparent
        animationType="slide"
        visible={panel !== null}
        onRequestClose={() => {
          setPanel(null);
        }}
      >
        <View style={s.scrim}>
          <View
            style={[s.dialog, { paddingBottom: Math.max(16, inset.bottom) }]}
          >
            <View style={s.between}>
              <Text style={s.modalTitle}>Field journal</Text>
              <Round
                label="Close"
                icon="x"
                onPress={() => {
                  setPanel(null);
                }}
              />
            </View>
            <ScrollView>
              {saved.length ? (
                saved.map((i) => (
                  <View key={i} style={s.entry}>
                    <Kicker>{stops[i].year} / LITTLE INDIA</Kicker>
                    <Text style={s.modalTitle}>{stops[i].title}</Text>
                    {sessionOnly.includes(i) && (
                      <Text style={s.small}>
                        Available for this session only.
                      </Text>
                    )}
                    {discoveries[i].map((find, j) => (
                      <View key={find} style={s.find}>
                        <Text style={s.findTitle}>{find}</Text>
                        <Text style={s.body}>{stops[i].lines[j]}</Text>
                      </View>
                    ))}
                    <Button
                      secondary
                      label="Replay scene"
                      icon="rotate-ccw"
                      onPress={() => replayStop(i)}
                    />
                  </View>
                ))
              ) : (
                <Text style={s.body}>
                  Your journal is waiting for its first find. Explore a
                  historical scene and save the stop to keep its stories here.
                </Text>
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>
      {wanderActive ? wander.output : null}
    </View>
  );
}
const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: bg },
  overlay: { position: "absolute", top: 0, left: 0, right: 0 },
  header: {
    position: "absolute",
    left: 16,
    right: __DEV__ ? 72 : 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  brand: { flexDirection: "row", alignItems: "center", gap: 8 },
  wordmark: {
    fontFamily: "Fraunces_500Medium",
    fontSize: 29,
    color: ink,
    letterSpacing: -1.4,
  },
  inline: { flexDirection: "row", alignItems: "center", gap: 6 },
  round: {
    height: 48,
    width: 48,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: "#3B4663",
    backgroundColor: "rgba(14,22,42,.94)",
    alignItems: "center",
    justifyContent: "center",
  },
  pressed: { opacity: 0.8, transform: [{ scale: 0.97 }] },
  mapTools: {
    position: "absolute",
    bottom: 28,
    right: 16,
    alignItems: "flex-end",
    gap: 8,
  },
  followChip: {
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 16,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: "#3B4663",
    backgroundColor: "rgba(14,22,42,.94)",
  },
  cueText: {
    fontFamily: "DMSans_700Bold",
    fontSize: 14,
    color: ink,
    flexShrink: 0,
    paddingRight: 1,
  },
  noShrink: { flexShrink: 0, paddingRight: 1 },
  followOn: {
    borderColor: mint,
    backgroundColor: "rgba(20,44,52,.96)",
  },
  turnCue: {
    position: "absolute",
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: rule,
    backgroundColor: "rgba(16,23,42,.9)",
  },
  swipeWrap: { position: "absolute", left: 0, right: 0, alignItems: "center" },
  swipeHint: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    backgroundColor: "rgba(16,23,42,.72)",
  },
  swipeTrack: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: rule,
    alignItems: "center",
    justifyContent: "center",
  },
  swipeDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: mint,
  },
  compassHint: {
    fontFamily: "DMSans_400Regular",
    fontSize: 12,
    color: muted,
    marginTop: 2,
  },
  bearing: {
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: paper,
    borderColor: rule,
    borderWidth: 1,
    borderRadius: 20,
  },
  sheet: {
    flex: 1,
    marginTop: -16,
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    borderTopWidth: 1,
    borderColor: "#4A5370",
    backgroundColor: "rgba(16,23,42,.98)",
    overflow: "hidden",
  },
  content: {
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 12,
    gap: 10,
  },
  storyContent: { paddingTop: 8, paddingBottom: 8 },
  storyFooter: { paddingHorizontal: 16, flexShrink: 0 },
  textLink: {
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    alignSelf: "flex-start",
  },
  handleArea: {
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
    height: 24,
    marginBottom: -8,
  },
  handle: { width: 36, height: 4, backgroundColor: "#59647C", borderRadius: 4 },
  meta: { flexDirection: "row", alignItems: "center", gap: 9 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: mint },
  kicker: {
    fontFamily: "DMSans_700Bold",
    fontSize: 10.5,
    letterSpacing: 1.6,
    color: "#BEC4E3",
  },
  title: {
    fontFamily: "Fraunces_500Medium",
    fontSize: 39,
    letterSpacing: -1.7,
    color: ink,
  },
  italic: { fontFamily: "Fraunces_500Medium_Italic", color: "#D7D5FF" },
  body: {
    fontFamily: "DMSans_400Regular",
    fontSize: 15.5,
    lineHeight: 23,
    color: muted,
  },
  small: { fontFamily: "DMSans_700Bold", fontSize: 13, color: "#D2D8EB" },
  routeSummary: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    minHeight: 48,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: rule,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 56,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: rule,
  },
  name: { flex: 1, fontFamily: "DMSans_700Bold", fontSize: 16, color: ink },
  number: {
    fontFamily: "Fraunces_500Medium_Italic",
    fontSize: 20,
    color: orange,
  },
  button: {
    minHeight: 50,
    backgroundColor: "#BEC2FF",
    borderColor: "#D3D4FF",
    borderWidth: 1,
    borderRadius: 15,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    paddingHorizontal: 18,
    paddingVertical: 10,
  },
  buttonText: {
    fontFamily: "DMSans_700Bold",
    fontSize: 15.5,
    color: paper,
    flexShrink: 1,
  },
  secondary: { backgroundColor: "#202A42", borderColor: rule },
  between: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  tabs: {
    flexDirection: "row",
    padding: 4,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: rule,
    backgroundColor: bg,
  },
  tab: {
    flex: 1,
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderRadius: 10,
  },
  activeTab: { backgroundColor: "#303956" },
  scrubHint: {
    position: "absolute",
    alignSelf: "center",
    paddingHorizontal: 9,
    backgroundColor: paper,
  },
  scrubHintText: {
    fontFamily: "DMSans_700Bold",
    fontSize: 10,
    letterSpacing: 1.5,
    color: orange,
  },
  slider: { height: 56, justifyContent: "center" },
  rail: {
    height: 6,
    borderRadius: 6,
    backgroundColor: "#39435C",
    overflow: "hidden",
  },
  fill: { height: "100%", backgroundColor: orange },
  thumb: {
    position: "absolute",
    width: 42,
    height: 34,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 15,
    backgroundColor: orange,
    shadowColor: orange,
    shadowOpacity: 0.5,
    shadowRadius: 8,
  },
  travelTrack: {
    height: 5,
    backgroundColor: rule,
    borderRadius: 3,
    overflow: "hidden",
  },
  segment: { flex: 1, height: 48, justifyContent: "center" },
  bar: { height: 4, borderRadius: 3 },
  quote: {
    fontFamily: "Fraunces_500Medium",
    fontSize: 20,
    lineHeight: 27,
    color: ink,
  },
  dialog: {
    maxHeight: "84%",
    padding: 16,
    gap: 14,
    backgroundColor: paper,
    borderColor: rule,
    borderWidth: 1,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
  },
  scrim: {
    flex: 1,
    backgroundColor: "rgba(4,8,19,.72)",
    justifyContent: "flex-end",
  },
  modalTitle: { fontFamily: "Fraunces_500Medium", fontSize: 28, color: ink },
  entry: { paddingVertical: 12, gap: 10 },
  find: { paddingVertical: 6, gap: 4 },
  findTitle: { fontFamily: "DMSans_700Bold", fontSize: 16, color: ink },
});
