# Local Waywhim voice guide

The voice guide runs on the demo Mac. Whisper.cpp transcribes English speech locally with `tiny.en`. The server selects short replies from the prewritten answers in [answers.py](answers.py). The source reference used to write them is kept locally and is not part of this repository.

## Start the server

Install Whisper.cpp once and download the `tiny.en` model into this folder. From the repository root:

```sh
brew install whisper-cpp
curl -fL https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-tiny.en.bin -o voice/ggml-tiny.en.bin
./voice/setup.sh
```

By default the server uses `voice/ggml-tiny.en.bin`, resolved relative to `server.py`, so it works from any working directory. Model files (`*.bin`) are ignored by git and are not committed. To use another model path, set it when launching.

```sh
WAYWHIM_MODEL="/path/to/ggml-tiny.en.bin" ./voice/setup.sh
```

The foreground process listens on port 8787. Leave that terminal open during the demo. Set the client’s base URL to `http://<mac-lan-ip>:8787` and connect both devices to the same LAN. On many Macs, `ipconfig getifaddr en0` prints the Wi-Fi address. `Ctrl+C` stops the server. Use `./voice/setup.sh --host 127.0.0.1` to restrict access to that Mac. The LAN endpoint uses plain HTTP and is intended for the demo network.

```sh
curl -fsS http://127.0.0.1:8787/health
```

## Request format

| Method and path | Request | Successful response |
| --- | --- | --- |
| `GET /health` | No body | `{"ok":true}` |
| `POST /ask` | JSON with `audio`, `stop`, and optional `includeAudio` | `{"text":"…","answer":"…"}`, with optional `audioBase64` |

Set `Content-Type: application/json`. Encode **raw 16 kHz mono signed 16-bit little-endian PCM** as standard base64 in `audio`. Send up to 15 seconds, or 480,000 decoded bytes. Use stop `0` for Farrer Park and `1` for New World. Send the returned `answer` to the client’s speech synthesizer.

For Android MP3 playback, send `"includeAudio": true`. Install `ffmpeg` on the Mac with `brew install ffmpeg` and make sure the Samantha system voice is available. The optional `audioBase64` field contains standard base64 of an MP3. If encoding is unavailable or exceeds its deadline, the response still contains `text` and `answer`.

The synthesizer accepts an exact match from the server’s prewritten answer list. It never receives a question, a transcript, or client-supplied reply text. The temporary AIFF holds generated guide speech and is cleaned up after conversion. The MP3 is kept in memory. Microphone audio continues to go to Whisper through stdin.

Requests are limited to four concurrent connections and one transcription at a time. Busy responses use HTTP 503. Transcription has an 18-second deadline. The service wraps PCM in a WAV header in memory and pipes it to [Whisper CLI](https://github.com/ggml-org/whisper.cpp/tree/master/examples/cli) on stdin. Audio and transcripts stay in memory, and the service keeps no request logs. Replies outside the tour’s source material say the notes do not cover the question.

## Tests

```sh
python3 -B -m unittest discover -s voice -v
WAYWHIM_TEST_SPEECH=1 python3 -B -m unittest discover -s voice -v
```

The optional speech test uses macOS’s installed Samantha voice and `afconvert` to generate synthetic PCM. It sends that audio through HTTP and checks the locally transcribed question and grounded reply for both stops. To test the running demo process, add `WAYWHIM_TEST_PORT=8787` to the second command.
