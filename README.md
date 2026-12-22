# Waywhim

Waywhim is a self-guided walking tour that brings Singapore’s lost landmarks back to life. In Little India, slide from today’s streets into the 1843 Farrer Park racecourse or the bright lights of New World. Turn to follow the horses and ask Wander, your AI guide, questions as you explore.

[Explore the live 3D preview](https://waywhim-little-india.mr-un0rth0d0xy.chatgpt.site) · [Download the cover](docs/cover.png)

![Waywhim at Farrer Park](docs/cover.png)

The browser preview in `web/` uses recorded narration. To try live conversations with Wander, run the mobile app and configure the agent as described below.

## Setup

Run `npm ci`, then `npx expo start --lan`. Open the project in an SDK 58-compatible Expo Go app on a phone on the same network, or press `i` / `a` in Expo's terminal for an available iOS simulator / Android emulator. To rebuild the generated 3D bundle after changing its source: `cd world && npm ci && npm run build`.

## Simulator demo

1. Explore the discovery map using pinch or the + and − controls; select a pin to see its stop details, then select the first stop. Choose walking or transit and start the simulated trip; the moving marker and arrival are simulated.
2. At Farrer Park, open the scene, drag to look around and switch to the historical view. At the first story, agree to talk to Wander; Wander then guides both stops. Local narration plays only if you ask for it. Use **Ask guide** to open the inline guide and choose preset questions for spoken answers.
3. Save the find to the field journal, continue to New World and repeat. Open the journal to revisit saved finds.
4. On a supported phone, enable the compass in the scene to request foreground location permission and use heading input. If unavailable or unreliable, drag instead. Headings are illustrative, not navigation instructions.

**Tracking in the demo.** In the historical view, a chip under the header (for example "Turn right · 45°") appears when the horses or the New World landmark leave the frame. The compass pill marks the target and shows its bearing. On a simulator, either drag the scene to turn, or tap **Follow horses** (New World: **Follow guide**) to switch on simulated **Auto-follow**, which pans with the action. Tapping the turn chip does the same. Dragging, or tapping the pill again, turns Auto-follow off. A live device compass always takes over from Auto-follow, and nothing rotates on its own unless Auto-follow is selected.

For the first transit route, walk to Rochor (DT13), ride one stop to Little India (DT12), then walk to 74 Race Course Road. The second transit route uses Little India (NE7) to Farrer Park (NE8).

The present-day 360 views are interpretations, not live street imagery. Visual inspiration includes Google Maps contributor panoramas near [Farrer Park (2019)](https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=1.30878%2C103.85108&heading=120) and [City Square Mall (2024)](https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=1.3114%2C103.8558&heading=50).

## Talk to Wander (live guide)

At the first story the app asks once whether you want to talk to **Wander**, a live voice guide. Once you agree, Wander is the default guide at both stops (Farrer Park and New World) and is only active during storytelling. The app does not play its own intro audio.

- **How it connects.** The app opens a secure WebSocket (`wss://`) straight to a public ElevenLabs Conversational AI agent. Because the agent is public, the app needs no API key, and the Mac voice server is not needed for live mode. It runs in Expo Go; no custom build is required.
- **Internet required.** Live mode needs a working internet connection on the phone or emulator. If the connection fails or drops, the app does **not** switch to the Local guide by itself. Wander stops, and you can reconnect or choose the local narration yourself.
- **Local narration only on request.** The bundled story narration and local spoken answers play only when you explicitly ask for them. They never start automatically while Wander is your guide, so you never hear two guides at once.
- **Privacy.** While Wander is on, your microphone audio is sent to ElevenLabs over the internet to be transcribed and answered, and ElevenLabs' own data policies apply. Muting the mic stops sending audio. The session ends when you leave the story. Decline Wander if you do not want your voice to leave the demo network.
- **Usage and credits.** The public agent runs on its owner's ElevenLabs account. Every live session uses that account's credits and counts toward its limit on simultaneous conversations. If too many people connect at once, or the credits run out, new sessions are refused. Close the app or leave the story when you are not using Wander so you don't hold a session open.
- **Use headphones.** On the phone speaker, Wander can hear its own voice and interrupt itself. Headphones give the cleanest conversation.
- **Answers.** Wander's replies come from the agent's own configuration on ElevenLabs, not from this repository. Its captions are shown on screen as it speaks.

**Configure the agent.** The agent ID is not committed. Create `.env.local` in the project root (see `.env.example`) with:

```sh
EXPO_PUBLIC_WANDER_AGENT_ID=your_public_agent_id
```

`EXPO_PUBLIC_` variables are bundled into the app and visible to anyone who has it, so put only a **public** agent ID here. Never put an API key, token or any other secret in `.env.local`. Restart Expo after changing it. `.env.local` is ignored by git.

To try it, start the app as in [Setup](#setup), make sure the device is online, and agree to talk to Wander when the first story starts. On the Android emulator, enable the host microphone as described in step 3 under the Local guide's run steps below.

## Local guide: hands-free questions

The Local guide is used only when you decline Wander or explicitly ask for local narration; it never takes over automatically. When it is in use, the app asks once whether to turn on hands-free questions. Hands-free is off unless you accept it, and you can switch it off at any time with the mic toggle.

- When you speak, the guide stops talking straight away. Your question is sent over the local network to the voice server on the demo Mac, where Whisper transcribes it. Audio and transcripts stay in memory there and are not stored or logged.
- The answer is chosen from the prewritten tour answers in [voice/answers.py](voice/answers.py) for the current stop. Questions the notes do not cover get a reply saying so; the guide does not make up answers. Preset question chips stay available.
- After the answer, the story resumes. The mic is only used in the story; it is not used during the simulated walk or transit.
- On Android, guide answers play as MP3 audio from the server, and fixed story lines play from bundled clips in `narration/`. iOS uses device text-to-speech. Interrupting the guide pauses and releases the current clip, so the old narration does not keep playing.

To run it:

1. Start the voice server on the same Mac as Expo by following [voice/README.md](voice/README.md). It listens on port 8787, and the app derives the server address from the Expo development host.
2. Use a **trusted LAN only**. The phone or emulator sends microphone audio to the Mac over plain HTTP, so do not run this on public or shared Wi-Fi.
3. **Android emulator:** launch the emulator without the `-no-audio` flag. Then open **Extended Controls** (the `⋯` button) **> Microphone** and turn on **Virtual microphone uses host audio input**. Allow the Mac's microphone permission for the emulator if macOS asks. Without this the emulator hears silence and hands-free does nothing.
4. **iOS Simulator:** the simulator uses the Mac's default input device.

If permission is denied, the server cannot be reached, or input is unavailable, hands-free switches off and the preset questions remain.

Story lines also drive visual cues in the 3D scene. When local narration is playing, captions advance on a timer if audio is unavailable. In the Local guide, answers come only from the tour's source material; it is not open-ended conversation. Routes are illustrations, with no live navigation or service information. Map geometry, routes, scenes and guide text are bundled for offline use once the app and its assets are available on the device; starting Expo Go over LAN requires the development server. Device speech and compass availability depend on the device.

Saved journal finds use device document storage when available and can survive app restarts; if storage is unavailable, they last only for the current session. Uninstalling the app can remove local data.

## Teammate integration

- `guide.ts` exports `intro`, `stops`, `speak(text, onDone, audioBase64?)`, `silence()`, `isNarrating()` and `currentSpeech()`. Each stop has `title`, `year`, `present`, `lines`, and preset `questions` with `q` and `a`. `silence()` invalidates the current utterance so its `onDone` never fires late, mutes and pauses any playing clip, then releases the player and deletes temporary MP3 files. Do not rely on an audio player's `remove()` alone to stop sound on Android. Preserve completion and cancellation behavior when replacing speech.
- `HandsFree.ts` owns microphone capture, speech-triggered pauses and calls to the voice server for the Local guide; `Listening.tsx` is the inline guide panel. The `Wander*` modules own the live ElevenLabs session. Once the visitor consents, Wander is the default; local narration starts only on an explicit request, never as an automatic fallback, and live mode and the Local guide must never play audio at the same time.
- `Compass.ts` exports `useCompass(enabled)`, returning degrees or `null`; enabling it requests permission. `App.tsx` enables it only for an active scene without an open panel.
- `World.tsx` sends `stop`, `progress`, `heading` and narration `cue` to the bundled WebView scene and reports bearing through `onBearing`. Coordinate changes to this interface with the scene owner.
- Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), available under the [ODbL](https://opendatacommons.org/licenses/odbl/1-0/). Geometry and route provenance are documented in [geo/ATTRIBUTION.md](geo/ATTRIBUTION.md). Tour text and preset answers are in [guide.ts](guide.ts) and [voice/answers.py](voice/answers.py). The full source reference used to write them is kept locally and is not part of this repository.
