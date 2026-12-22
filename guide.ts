import * as Speech from 'expo-speech';
import { File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';
import { createAudioPlayer, type AudioPlayer } from 'expo-audio';

export const intro: string =
  "Welcome to Forgotten Worlds. Stay where you can stand comfortably. We’ll visit a racecourse and a fairground, both hidden in plain sight.";

export const stops: {
  title: string;
  year: string;
  present: string;
  lines: string[];
  questions: { q: string; a: string }[];
}[] = [
  {
    title: 'Farrer Park',
    year: '1843',
    present: 'Race Course Road',
    lines: [
      "Look at the street name. Race Course Road is a clue. In 1843, Singapore’s first racecourse opened here.",
      "Turn with the horses as they gallop past. Follow the front runner all the way around the track.",
      "From the grandstand, you could watch the racing. These grounds hosted polo and golf, too.",
      "Back on Race Course Road, the track is gone. Its name still tells you what happened here.",
    ],
    questions: [
      { q: 'Why Race Course Road?', a: 'Its name recalls the former Singapore Racecourse at Farrer Park, which opened in 1843.' },
      { q: 'Is the racecourse still here?', a: 'No. The historical racecourse is gone, and the surrounding district has changed substantially.' },
      { q: 'Was it only for racing?', a: 'No. The grounds also supported other recreation, including polo and golf in the nineteenth century.' },
    ],
  },
  {
    title: 'New World',
    year: '1930s',
    present: 'City Square Mall',
    lines: [
      "Before City Square Mall, there was New World. Two brothers opened the park on the first of August, 1923.",
      "Follow the carousel horses. Beyond the rides, a crowd might be cheering a boxing match or watching an opera.",
      "Turn toward the Ferris wheel and look up. Imagine looking back down at the lights of Jalan Besar in the 1930s.",
      "New World closed in 1987. Today, part of that fairground lies beneath City Square Mall.",
    ],
    questions: [
      { q: 'When did New World open?', a: 'It opened on 1 August 1923, founded by brothers Ong Boon Tat and Ong Peng Hock. Our imagined scene is set later, in the 1930s.' },
      { q: 'Was this Great World?', a: 'No. This was New World near Jalan Besar. Great World was a separate amusement park near Kim Seng and River Valley.' },
      { q: 'What happened to the park?', a: 'New World closed in 1987. City Square Mall and associated developments now occupy its former grounds.' },
    ],
  },
];

export const discoveries: string[][] = [
  ['Racecourse', 'Racehorses', 'Grandstand', 'Race Course Road'],
  ['New World entrance', 'Carousel', 'Ferris wheel', 'City Square Mall'],
];

/** What the scene's directional cue points at, per stop and narration cue (0..3). */
export const wayfinding: { follow: string; cues: { label: string; prompt: string }[] }[] = [
  {
    follow: 'Follow horses',
    cues: [
      { label: 'Horses', prompt: 'Find the horses on the track' },
      { label: 'Front runner', prompt: 'Keep up with the front runner' },
      { label: 'Horses', prompt: 'Watch them pass the grandstand' },
      { label: 'Horses', prompt: 'One last lap with the field' },
    ],
  },
  {
    follow: 'Follow guide',
    cues: [
      { label: 'Entrance', prompt: 'Find the New World gate' },
      { label: 'Carousel', prompt: 'Follow the carousel horses' },
      { label: 'Ferris wheel', prompt: 'Turn toward the Ferris wheel' },
      { label: 'Entrance', prompt: 'Look back to the gate' },
    ],
  },
];

/** Signed shortest turn from bearing to target, in degrees (-180..180, positive = right). */
export function turnDelta(bearing: number, target: number): number {
  return ((((target - bearing + 540) % 360) + 360) % 360) - 180;
}

export function turnText(delta: number): string {
  return `Turn ${delta > 0 ? 'right' : 'left'} · ${Math.round(Math.abs(delta))}°`;
}

const clips: number[] = [
  require('./narration/0.mp3'),
  require('./narration/1.mp3'),
  require('./narration/2.mp3'),
  require('./narration/3.mp3'),
  require('./narration/4.mp3'),
  require('./narration/5.mp3'),
  require('./narration/6.mp3'),
  require('./narration/7.mp3'),
  require('./narration/8.mp3'),
  require('./narration/9.mp3'),
  require('./narration/10.mp3'),
  require('./narration/11.mp3'),
  require('./narration/12.mp3'),
  require('./narration/13.mp3'),
  require('./narration/14.mp3'),
  require('./narration/15.mp3'),
];
const fixedText = [intro, "Our next stop is New World. Let's uncover the lights of this vanished amusement park.", ...stops.flatMap(stop => [...stop.lines, ...stop.questions.map(question => question.a)])];
let generation = 0;
let player: AudioPlayer | undefined;
let playerSubscription: { remove(): void } | undefined;
let timer: ReturnType<typeof setTimeout> | undefined;
let spoken = '';
let temporary: File | undefined;

// On Android, remove() only drops the native player from the module's map; it does not stop
// playback. Detach, mute and pause immediately, then release on the next tick and delete the file.
function stopPlayer(): void {
  const old = player;
  const subscription = playerSubscription;
  const file = temporary;
  player = undefined;
  playerSubscription = undefined;
  temporary = undefined;
  try { subscription?.remove(); } catch {}
  if (old) {
    try { old.volume = 0; } catch {}
    try { old.pause(); } catch {}
  }
  if (!old && !file) return;
  setTimeout(() => {
    if (old) { try { old.remove(); } catch {} }
    if (file) { try { file.delete(); } catch {} }
  }, 50);
}

function startPlayer(source: Parameters<typeof createAudioPlayer>[0], onFinish: () => void): void {
  const next = createAudioPlayer(source);
  player = next;
  playerSubscription = next.addListener('playbackStatusUpdate', status => {
    if (player === next && status.didJustFinish) onFinish();
  });
  next.play();
}

export function isNarrating(): boolean { return spoken.length > 0; }
export function currentSpeech(): string { return spoken; }

export function silence(): void {
  generation++;
  spoken = '';
  if (timer) clearTimeout(timer);
  timer = undefined;
  stopPlayer();
  try { void Promise.resolve(Speech.stop()).catch(() => {}); } catch {}
}

export function speak(text: string, onDone: () => void, audioBase64?: string): void {
  silence();
  const current = generation;
  spoken = text;
  let finished = false;
  const finish = () => {
    if (generation !== current || finished) return;
    finished = true;
    silence();
    onDone();
  };
  if (!text.trim()) { finish(); return; }
  timer = setTimeout(finish, Math.max(10000, text.trim().split(/\s+/).length * 800 + 5000));
  const playFallback = () => {
  if (generation !== current) return;
  const index = fixedText.indexOf(text);
  if (index >= 0) {
    try {
      startPlayer(clips[index], finish);
      return;
    } catch { stopPlayer(); }
  }
  try { Speech.speak(text, { language: 'en-US', onDone: finish, onError: finish, onStopped: finish }); }
  catch { finish(); }
  };
  if (Platform.OS === 'android' && audioBase64) {
    void (async () => {
      const file = new File(Paths.cache, `waywhim-speech-${Date.now()}-${current}.mp3`);
      try {
        await file.write(audioBase64, { encoding: 'base64' });
        if (generation !== current) { try { file.delete(); } catch {} return; }
        temporary = file;
        startPlayer(file.uri, finish);
      } catch {
        if (temporary === file) stopPlayer();
        else { try { file.delete(); } catch {} }
        if (generation === current) playFallback();
      }
    })();
  } else playFallback();
}
