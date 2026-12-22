import base64
import http.client
import json
import os
from pathlib import Path
import subprocess
import tempfile
from threading import Event, Thread
import unittest
import wave

from answers import answer_question
from server import (
    MAX_AUDIO, MAX_BODY, VoiceServer, decode_request, local_speaker, transcribe, whisper_command,
)


def request_payload(pcm=b"\x01\0", stop=0):
    return {"audio": base64.b64encode(pcm).decode("ascii"), "stop": stop}


def request(port, method, path, payload=None, raw=None, headers=None):
    with_headers = {"Content-Type": "application/json"} if payload is not None else {}
    with_headers.update(headers or {})
    body = json.dumps(payload).encode() if payload is not None else raw
    conn = http.client.HTTPConnection("127.0.0.1", port, timeout=22)
    try:
        conn.request(method, path, body, with_headers)
        reply = conn.getresponse()
        return reply.status, json.loads(reply.read())
    finally:
        conn.close()


class TourAnswers(unittest.TestCase):
    def test_matches_natural_variants(self):
        for stop, question, fact in [
            (0, "Do you know when it first opened?", "1843"),
            (0, "What else were the grounds used for?", "polo and golf"),
            (0, "Did an airplane land here?", "1919"),
            (0, "What happened here during the war?", "1942"),
            (0, "Why is this called Race Course Road?", "takes its name"),
            (1, "Who started the amusement park?", "Ong Boon Tat"),
            (1, "Can you tell me when it opened?", "1923"),
            (1, "How come it shut down?", "1987"),
            (1, "Could you go on rides?", "Ferris wheel"),
            (1, "Was this the same place as Great World?", "separate sites"),
            (1, "What time does it open today?", "current opening hours"),
            (0, "When did New World open?", "don't cover"),
        ]:
            with self.subTest(question=question):
                self.assertIn(fact, answer_question(question, stop))

    def test_pcm_boundary(self):
        pcm = b"\x01\0" * (MAX_AUDIO // 2)
        decoded, stop, include_audio = decode_request(json.dumps(request_payload(pcm, 1)).encode())
        self.assertEqual(decoded, pcm)
        self.assertEqual(stop, 1)
        self.assertIs(include_audio, False)

    def test_speaker_rejects_untrusted_text(self):
        self.assertIsNone(local_speaker()("Untrusted example transcript.", 5))


class HttpTests(unittest.TestCase):
    def setUp(self):
        self.entered, self.release = Event(), Event()

        def fake_transcriber(pcm):
            if pcm == b"\x02\0":
                self.entered.set()
                self.release.wait(3)
            return "When did it open?"

        self.spoken = []

        def fake_speaker(answer, budget):
            self.spoken.append((answer, budget))
            return "dGVzdA=="

        self.server = VoiceServer(("127.0.0.1", 0), fake_transcriber, fake_speaker)
        self.port = self.server.server_port
        self.thread = Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()

    def tearDown(self):
        self.release.set()
        self.server.shutdown()
        self.server.server_close()
        self.thread.join(2)

    def test_health_and_answer(self):
        self.assertEqual(request(self.port, "GET", "/health"), (200, {"ok": True}))
        status, data = request(self.port, "POST", "/ask", request_payload(stop=1))
        self.assertEqual(status, 200)
        self.assertEqual(set(data), {"text", "answer"})
        self.assertIn("1923", data["answer"])
        self.assertEqual(self.spoken, [])

    def test_optional_audio_only_speaks_answer(self):
        payload = {**request_payload(), "includeAudio": True}
        status, data = request(self.port, "POST", "/ask", payload)
        self.assertEqual(status, 200)
        self.assertEqual(data["audioBase64"], "dGVzdA==")
        self.assertEqual(self.spoken[0][0], data["answer"])
        self.assertNotEqual(self.spoken[0][0], data["text"])
        self.server.speaker = lambda *_: None
        status, data = request(self.port, "POST", "/ask", payload)
        self.assertEqual(status, 200)
        self.assertNotIn("audioBase64", data)

    def test_validation(self):
        for payload, expected in [
            (request_payload(stop=True), 400),
            (request_payload(stop=2), 400),
            ({**request_payload(), "includeAudio": "true"}, 400),
            ({**request_payload(), "answer": "Client supplied text"}, 400),
            ({"audio": "%%%%", "stop": 0}, 400),
            (request_payload(b"x"), 400),
            (request_payload(b"RIFF\0\0\0\0WAVE"), 400),
            (request_payload(bytes(MAX_AUDIO + 2)), 413),
        ]:
            with self.subTest(expected=expected, size=len(payload["audio"])):
                self.assertEqual(request(self.port, "POST", "/ask", payload)[0], expected)
        self.assertEqual(request(self.port, "POST", "/ask", raw=b"x")[0], 415)
        self.assertEqual(request(self.port, "POST", "/ask", raw=b"{", headers={
            "Content-Type": "application/json",
        })[0], 400)
        self.assertEqual(request(self.port, "POST", "/ask", raw=b"", headers={
            "Content-Type": "application/json", "Content-Length": str(MAX_BODY + 1),
        })[0], 413)
        self.assertEqual(request(self.port, "GET", "/missing")[0], 404)

    def test_busy_transcriber_keeps_health_responsive(self):
        results = []
        thread = Thread(target=lambda: results.append(
            request(self.port, "POST", "/ask", request_payload(b"\x02\0"))
        ), daemon=True)
        thread.start()
        try:
            self.assertTrue(self.entered.wait(2))
            self.assertEqual(request(self.port, "GET", "/health")[0], 200)
            self.assertEqual(request(self.port, "POST", "/ask", request_payload())[0], 503)
        finally:
            self.release.set()
            thread.join(3)
        self.assertEqual(results[0][0], 200)


@unittest.skipUnless(os.environ.get("WAYWHIM_TEST_SPEECH") == "1", "synthetic speech is opt-in")
class LocalSpeech(unittest.TestCase):
    def test_synthesized_questions_through_http_and_whisper(self):
        demo_port = os.environ.get("WAYWHIM_TEST_PORT")
        if demo_port:
            port = int(demo_port)
        else:
            command = whisper_command()
            server = VoiceServer(("127.0.0.1", 0), lambda pcm: transcribe(command, pcm),
                                 local_speaker())
            thread = Thread(target=server.serve_forever, daemon=True)
            thread.start()
            self.addCleanup(server.server_close)
            self.addCleanup(server.shutdown)
            port = server.server_port

        for stop, question, fact in [
            (0, "When did the race course open?", "1843"),
            (1, "What rides did they have?", "Ferris wheel"),
        ]:
            with self.subTest(question=question), tempfile.TemporaryDirectory() as directory:
                # The temporary files contain generated test speech only.
                spoken = Path(directory) / "question.aiff"
                wav_path = Path(directory) / "question.wav"
                subprocess.run(["say", "-v", "Samantha", "-o", str(spoken), question],
                               check=True, timeout=12)
                subprocess.run(["afconvert", "-f", "WAVE", "-d", "LEI16@16000", "-c", "1",
                                str(spoken), str(wav_path)], check=True, timeout=12)
                with wave.open(str(wav_path), "rb") as audio:
                    self.assertEqual((audio.getnchannels(), audio.getsampwidth(), audio.getframerate()),
                                     (1, 2, 16000))
                    pcm = audio.readframes(audio.getnframes())
                status, data = request(port, "POST", "/ask",
                                       {**request_payload(pcm, stop), "includeAudio": True})
                self.assertEqual(status, 200, data)
                self.assertTrue(data["text"])
                self.assertIn(fact, data["answer"])
                mp3 = base64.b64decode(data["audioBase64"], validate=True)
                self.assertGreater(len(mp3), 500)
                subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-f", "mp3", "-i", "pipe:0",
                                "-f", "null", "-"], input=mp3, check=True, timeout=5)
