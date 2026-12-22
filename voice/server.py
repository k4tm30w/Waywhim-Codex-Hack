"""Local, bounded HTTP adapter for whisper.cpp and the Waywhim tour notes."""

import argparse
import base64
import binascii
import io
import json
import os
from pathlib import Path
import re
import shutil
import socket
import subprocess
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from tempfile import TemporaryDirectory
from threading import BoundedSemaphore, Timer
from time import monotonic
import wave

from answers import TRUSTED_ANSWERS, answer_question

RATE = 16_000
MAX_AUDIO = 15 * RATE * 2
MAX_BASE64 = 4 * ((MAX_AUDIO + 2) // 3)
MAX_BODY = MAX_BASE64 + 256
INFERENCE_TIMEOUT = 18
CONNECTION_TIMEOUT = 25
ANSWER_AUDIO_TIMEOUT = 5
DEFAULT_MODEL = Path(__file__).resolve().parent / "ggml-tiny.en.bin"


def whisper_command():
    binary = shutil.which(os.environ.get("WAYWHIM_WHISPER", "whisper-cli"))
    if not binary:
        raise ValueError("whisper-cli is missing. Install it with brew install whisper-cpp.")
    model = Path(os.environ.get("WAYWHIM_MODEL", DEFAULT_MODEL)).expanduser().resolve()
    if not model.is_file() or not os.access(model, os.R_OK):
        raise ValueError(f"Set WAYWHIM_MODEL to a readable ggml-tiny.en.bin file. Checked {model}")
    # Explicit stdout output also works with CLI builds that suppress segments in stdin mode.
    return [binary, "-m", str(model), "-f", "-", "-l", "en",
            "-nt", "-nf", "-t", "2", "-otxt", "-of", "-"]


def transcribe(command, pcm):
    if not any(pcm):
        return ""
    with io.BytesIO() as buffer:
        with wave.open(buffer, "wb") as wav:
            wav.setparams((1, 2, RATE, 0, "NONE", "not compressed"))
            wav.writeframes(pcm)
        result = subprocess.run(
            command, input=buffer.getvalue(), stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL, timeout=INFERENCE_TIMEOUT, check=True,
        )
    text = result.stdout.decode("utf-8", errors="replace")
    text = re.sub(r"\[(?:BLANK_AUDIO|silence|music|noise)\]", "", text, flags=re.I)
    return " ".join(text.split())


def local_speaker():
    say, ffmpeg = shutil.which("say"), shutil.which("ffmpeg")
    cache = {}

    def synthesize(answer, budget):
        if answer not in TRUSTED_ANSWERS or not say or not ffmpeg:
            return None
        if answer in cache:
            return cache[answer]
        if budget <= 0:
            return None
        deadline = monotonic() + min(budget, ANSWER_AUDIO_TIMEOUT)
        try:
            with TemporaryDirectory(prefix="waywhim-tts-") as directory:
                spoken = Path(directory) / "guide.aiff"
                # Only the exact allowlisted answer enters say. The file holds generated speech.
                subprocess.run(
                    [say, "-v", "Samantha", "-o", str(spoken), answer],
                    stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                    check=True, timeout=max(.01, deadline - monotonic()),
                )
                mp3 = subprocess.run(
                    [ffmpeg, "-nostdin", "-loglevel", "error", "-i", str(spoken),
                     "-map_metadata", "-1", "-ac", "1", "-ar", "22050",
                     "-b:a", "48k", "-f", "mp3", "pipe:1"],
                    stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                    check=True, timeout=max(.01, deadline - monotonic()),
                ).stdout
        except (OSError, subprocess.SubprocessError):
            return None
        if mp3:
            cache[answer] = base64.b64encode(mp3).decode("ascii")
            return cache[answer]
        return None

    return synthesize


class RequestError(ValueError):
    def __init__(self, status, message):
        super().__init__(message)
        self.status = status


def decode_request(body):
    try:
        payload = json.loads(body.decode("utf-8"))
    except (ValueError, RecursionError):
        raise RequestError(400, "Invalid JSON.") from None
    if not isinstance(payload, dict) or not {"audio", "stop"} <= payload.keys() or (
        payload.keys() - {"audio", "stop", "includeAudio"}
    ):
        raise RequestError(400, "Send audio, stop and optionally includeAudio.")
    stop, audio = payload["stop"], payload["audio"]
    include_audio = payload.get("includeAudio", False)
    if type(include_audio) is not bool:
        raise RequestError(400, "includeAudio must be true or false.")
    if type(stop) is not int or stop not in (0, 1):
        raise RequestError(400, "Stop must be 0 or 1.")
    if not isinstance(audio, str) or not audio:
        raise RequestError(400, "Audio must be nonempty base64.")
    if len(audio) > MAX_BASE64:
        raise RequestError(413, "Audio exceeds 15 seconds.")
    try:
        pcm = base64.b64decode(audio, validate=True)
    except (ValueError, binascii.Error):
        raise RequestError(400, "Invalid base64 audio.") from None
    if len(pcm) > MAX_AUDIO:
        raise RequestError(413, "Audio exceeds 15 seconds.")
    if not pcm or len(pcm) % 2:
        raise RequestError(400, "Audio must contain whole PCM16 samples.")
    if len(pcm) >= 12 and pcm[:4] == b"RIFF" and pcm[8:12] == b"WAVE":
        raise RequestError(400, "Send raw PCM16LE without a WAV header.")
    return pcm, stop, include_audio


class VoiceHandler(BaseHTTPRequestHandler):
    def log_message(self, *_):
        """Keep request contents and metadata out of server logs."""

    def send_error(self, code, message=None, explain=None):
        self.reply(code, {"error": "Invalid or unsupported HTTP request."})

    def reply(self, status, payload):
        data = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        try:
            self.send_response(status)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("Connection", "close")
            self.end_headers()
            self.wfile.write(data)
        except OSError:
            pass
        self.close_connection = True

    def do_GET(self):
        if self.path == "/health":
            self.reply(200, {"ok": True})
        else:
            self.reply(404, {"error": "Route not found."})

    def request_body(self):
        if self.headers.get("Transfer-Encoding") is not None:
            raise RequestError(400, "Use Content-Length framing.")
        if self.headers.get_content_type() != "application/json":
            raise RequestError(415, "Use application/json.")
        lengths = self.headers.get_all("Content-Length") or []
        if len(lengths) != 1 or not re.fullmatch(r"[0-9]{1,10}", lengths[0]):
            raise RequestError(411, "Supply one valid Content-Length.")
        length = int(lengths[0])
        if length > MAX_BODY:
            raise RequestError(413, "Audio exceeds 15 seconds.")
        body = self.rfile.read(length)
        if len(body) != length:
            raise RequestError(400, "Incomplete request body.")
        return body

    def do_POST(self):
        if self.path != "/ask":
            self.reply(404, {"error": "Route not found."})
            return
        try:
            pcm, stop, include_audio = decode_request(self.request_body())
        except RequestError as exc:
            self.reply(exc.status, {"error": str(exc)})
            return
        except (OSError, TimeoutError):
            self.reply(408, {"error": "Upload timed out."})
            return

        if not self.server.inference.acquire(blocking=False):
            self.reply(503, {"error": "The guide is busy. Try again shortly."})
            return
        try:
            started = monotonic()
            text = self.server.transcriber(pcm)
            answer = answer_question(text, stop)
            payload = {"text": text, "answer": answer}
            if include_audio and self.server.speaker is not None:
                encoded = self.server.speaker(answer, 20 - (monotonic() - started))
                if encoded:
                    payload["audioBase64"] = encoded
        except subprocess.TimeoutExpired:
            self.reply(504, {"error": "Transcription timed out."})
            return
        except (OSError, subprocess.SubprocessError):
            self.reply(503, {"error": "Local transcription is unavailable."})
            return
        finally:
            self.server.inference.release()
        self.reply(200, payload)


class VoiceServer(ThreadingHTTPServer):
    request_queue_size = 8

    def __init__(self, bind, transcriber, speaker=None):
        self.transcriber = transcriber
        self.speaker = speaker
        self.connections = BoundedSemaphore(4)
        self.inference = BoundedSemaphore(1)
        super().__init__(bind, VoiceHandler)

    def process_request(self, connection, address):
        if not self.connections.acquire(blocking=False):
            try:
                connection.settimeout(.2)
                body = b'{"error":"The guide is busy. Try again shortly."}'
                connection.sendall(
                    b"HTTP/1.1 503 Service Unavailable\r\nContent-Type: application/json\r\n"
                    b"Connection: close\r\nContent-Length: " + str(len(body)).encode()
                    + b"\r\n\r\n" + body
                )
            except OSError:
                pass
            self.shutdown_request(connection)
            return

        try:
            super().process_request(connection, address)
        except BaseException:
            self.connections.release()
            raise

    def process_request_thread(self, connection, address):
        def expire():
            try:
                connection.shutdown(socket.SHUT_RDWR)
            except OSError:
                pass

        deadline = Timer(CONNECTION_TIMEOUT, expire)
        deadline.daemon = True
        deadline.start()
        try:
            connection.settimeout(5)
            super().process_request_thread(connection, address)
        finally:
            deadline.cancel()
            self.connections.release()

    def handle_error(self, *_):
        # Never emit a traceback from a request or transcription.
        pass


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--host", default="0.0.0.0")
    parser.add_argument("--port", default=8787, type=int)
    args = parser.parse_args()
    try:
        command = whisper_command()
        with VoiceServer((args.host, args.port), lambda pcm: transcribe(command, pcm),
                         local_speaker()) as server:
            print(f"Waywhim voice listening on {args.host}:{server.server_port}", flush=True)
            server.serve_forever()
    except KeyboardInterrupt:
        pass
    except (ValueError, OSError) as exc:
        parser.exit(1, f"Waywhim voice: {exc}\n")


if __name__ == "__main__":
    main()
