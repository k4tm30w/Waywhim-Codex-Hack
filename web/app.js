// Waywhim web preview. Buildless: plain script, works from a static server or file://.
// Scene protocol matches World.tsx: state in via __updateWaywhim, "bearing:", "target:",
// "manual" and "waywhim-ready" out (bridged through postMessage by world.html).
(function () {
  "use strict";

  // Copied from guide.ts so captions match the recorded narration exactly.
  var STOPS = [
    {
      title: "Farrer Park", year: "1843", present: "Race Course Road", follow: "Follow horses",
      clips: [2, 3, 4, 5],
      cues: ["Horses", "Front runner", "Horses", "Horses"],
      lines: [
        "Look at the street name. Race Course Road is a clue. In 1843, Singapore’s first racecourse opened here.",
        "Turn with the horses as they gallop past. Follow the front runner all the way around the track.",
        "From the grandstand, you could watch the racing. These grounds hosted polo and golf, too.",
        "Back on Race Course Road, the track is gone. Its name still tells you what happened here.",
      ],
    },
    {
      title: "New World", year: "1930s", present: "City Square Mall", follow: "Follow guide",
      clips: [9, 10, 11, 12],
      cues: ["Entrance", "Carousel", "Ferris wheel", "Entrance"],
      lines: [
        "Before City Square Mall, there was New World. Two brothers opened the park on the first of August, 1923.",
        "Follow the carousel horses. Beyond the rides, a crowd might be cheering a boxing match or watching an opera.",
        "Turn toward the Ferris wheel and look up. Imagine looking back down at the lights of Jalan Besar in the 1930s.",
        "New World closed in 1987. Today, part of that fairground lies beneath City Square Mall.",
      ],
    },
  ];
  var DIRS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];

  var $ = function (id) { return document.getElementById(id); };
  var frame = $("scene"), veil = $("veil"), caption = $("caption"), segments = $("segments");
  var playBtn = $("play"), playLabel = $("play-label"), followBtn = $("follow"), followLabel = $("follow-label");
  var muteBtn = $("mute"), timeInput = $("time"), turnBtn = $("turn"), turnText = $("turn-text"), hint = $("hint");

  var state = {
    stop: 0, line: 0, progress: 1, follow: true,
    playing: false, ended: false, muted: false,
    bearing: 0, target: null, away: false, touched: false,
  };

  var audio = new Audio();
  audio.preload = "auto";

  // ---------- Scene bridge ----------
  function sendScene() {
    if (!frame.contentWindow) return;
    frame.contentWindow.postMessage({
      waywhimState: { progress: state.progress, heading: null, cue: state.line, follow: state.follow },
    }, "*");
  }
  var veilTimer;
  function loadScene() {
    veil.classList.remove("gone");
    clearTimeout(veilTimer);
    // The no-WebGL poster fallback never reports ready; don't keep the veil up forever.
    veilTimer = setTimeout(function () { veil.classList.add("gone"); }, 6000);
    state.target = null; state.away = false;
    frame.src = "world.html?stop=" + state.stop + "&progress=" + state.progress +
      "&cue=" + state.line + "&follow=" + (state.follow ? 1 : 0);
  }
  window.addEventListener("message", function (e) {
    if (e.source !== frame.contentWindow || !e.data || typeof e.data.waywhim !== "string") return;
    var m = e.data.waywhim;
    if (m === "waywhim-ready") {
      clearTimeout(veilTimer);
      veil.classList.add("gone");
      sendScene();
    } else if (m.indexOf("bearing:") === 0) {
      var b = Number(m.slice(8));
      if (isFinite(b)) {
        if (!state.follow && !state.touched) { state.touched = true; hint.classList.add("gone"); }
        state.bearing = b; renderHud();
      }
    } else if (m.indexOf("target:") === 0) {
      var t = Number(m.slice(7));
      if (isFinite(t)) { state.target = t; renderHud(); }
    } else if (m === "manual") {
      state.follow = false; state.touched = true; hint.classList.add("gone"); renderFollow(); renderHud();
    }
  });

  // ---------- Narration ----------
  function clipFor(stop, line) { return "narration/" + STOPS[stop].clips[line] + ".mp3"; }
  function playLine() {
    audio.src = clipFor(state.stop, state.line);
    audio.muted = state.muted;
    var p = audio.play();
    if (p && p.catch) p.catch(function () { state.playing = false; renderPlay(); });
  }
  function startNarration() {
    if (state.progress < 1) setProgress(1);
    if (state.ended) { state.ended = false; setLine(0, false); }
    state.playing = true;
    playLine();
    renderPlay();
  }
  function pauseNarration() {
    state.playing = false;
    audio.pause();
    renderPlay();
  }
  audio.addEventListener("ended", function () {
    if (!state.playing) return;
    if (state.line + 1 < STOPS[state.stop].lines.length) { setLine(state.line + 1, false); playLine(); }
    else { state.playing = false; state.ended = true; renderPlay(); }
  });
  audio.addEventListener("error", function () {
    if (!state.playing) return;
    state.playing = false; renderPlay();
    caption.textContent = STOPS[state.stop].lines[state.line] + "  (Audio unavailable. Read along instead.)";
  });

  function setLine(i, restartAudio) {
    state.line = i; state.ended = false;
    renderCaption(); renderSegments(); sendScene(); renderHud();
    if (restartAudio && state.playing) playLine();
  }

  // ---------- Time slider ----------
  function setProgress(p) {
    state.progress = p;
    timeInput.value = String(Math.round(p * 100));
    if (p < 1 && state.playing) pauseNarration();
    renderTime(); sendScene(); renderCaption(); renderHud();
  }
  timeInput.addEventListener("input", function () { setProgress(Number(timeInput.value) / 100); });

  // ---------- Stop switch ----------
  var stopButtons = Array.prototype.slice.call(document.querySelectorAll(".switch button"));
  function setStop(i) {
    if (i === state.stop) return;
    var wasPlaying = state.playing;
    audio.pause();
    state.stop = i; state.line = 0; state.ended = false; state.follow = true; state.touched = false;
    state.progress = 1; timeInput.value = "100";
    hint.classList.remove("gone");
    loadScene();
    renderAll();
    if (wasPlaying) { state.playing = true; playLine(); renderPlay(); }
  }
  stopButtons.forEach(function (b) {
    b.addEventListener("click", function () { setStop(Number(b.dataset.stop)); });
    b.addEventListener("keydown", function (e) {
      if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
        e.preventDefault();
        var next = state.stop === 0 ? 1 : 0;
        setStop(next); stopButtons[next].focus();
      }
    });
  });

  // ---------- Controls ----------
  playBtn.addEventListener("click", function () { state.playing ? pauseNarration() : startNarration(); });
  followBtn.addEventListener("click", function () {
    state.follow = !state.follow;
    renderFollow(); sendScene(); renderHud();
  });
  turnBtn.addEventListener("click", function () {
    state.follow = true; renderFollow(); sendScene(); renderHud();
  });
  muteBtn.addEventListener("click", function () {
    state.muted = !state.muted; audio.muted = state.muted; renderMute();
  });
  document.addEventListener("keydown", function (e) {
    var tag = e.target && e.target.tagName;
    if (e.key === " " && tag !== "BUTTON" && tag !== "INPUT") {
      e.preventDefault(); state.playing ? pauseNarration() : startNarration();
    } else if ((e.key === "m" || e.key === "M") && tag !== "INPUT") {
      muteBtn.click();
    }
  });
  // Leaving the tab pauses the story; it never resumes on its own.
  document.addEventListener("visibilitychange", function () {
    if (document.hidden && state.playing) pauseNarration();
  });

  // ---------- Rendering ----------
  function icon(el, id) { el.querySelector("use").setAttribute("href", "#" + id); }
  function renderCaption() {
    var s = STOPS[state.stop];
    if (state.progress < 1) {
      caption.textContent = "Today this is " + s.present + ". Slide the handle right to reveal " + s.title + " in " + s.year + ".";
      caption.classList.add("dim");
    } else {
      caption.textContent = s.lines[state.line];
      caption.classList.remove("dim");
    }
  }
  function renderSegments() {
    var s = STOPS[state.stop];
    if (segments.children.length !== s.lines.length) {
      segments.textContent = "";
      s.lines.forEach(function (_, i) {
        var b = document.createElement("button");
        b.type = "button";
        b.setAttribute("aria-label", "Caption " + (i + 1) + " of " + s.lines.length);
        b.addEventListener("click", function () {
          if (state.progress < 1) setProgress(1);
          setLine(i, true);
        });
        segments.appendChild(b);
      });
    }
    Array.prototype.forEach.call(segments.children, function (b, i) {
      b.setAttribute("aria-current", i === state.line ? "true" : "false");
    });
  }
  function renderPlay() {
    var label = state.playing ? "Pause narration" : state.ended ? "Replay narration" : "Play narration";
    playLabel.textContent = label;
    playBtn.setAttribute("aria-label", label);
    icon(playBtn, state.playing ? "i-pause" : state.ended ? "i-replay" : "i-play");
  }
  function renderFollow() {
    followBtn.setAttribute("aria-pressed", String(state.follow));
    followLabel.textContent = state.follow ? "Auto-follow on" : STOPS[state.stop].follow;
    followBtn.setAttribute("aria-label", state.follow ? "Auto-follow on" : STOPS[state.stop].follow);
    icon(followBtn, state.follow ? "i-navigation" : "i-crosshair");
  }
  function renderMute() {
    muteBtn.setAttribute("aria-pressed", String(state.muted));
    muteBtn.setAttribute("aria-label", state.muted ? "Unmute narration" : "Mute narration");
    icon(muteBtn, state.muted ? "i-volume-x" : "i-volume");
  }
  function renderTime() {
    var s = STOPS[state.stop];
    $("year-label").textContent = s.year;
    timeInput.style.setProperty("--fill", Math.round(state.progress * 100) + "%");
    timeInput.setAttribute("aria-valuetext", state.progress >= 1 ? s.year : state.progress <= 0 ? "Today" : Math.round(state.progress * 100) + "% toward " + s.year);
  }
  function renderHud() {
    var s = STOPS[state.stop];
    var bearing = ((Math.round(state.bearing) % 360) + 360) % 360;
    var story = state.progress >= 1;
    var delta = story && state.target !== null ? ((((state.target - state.bearing + 540) % 360) + 360) % 360) - 180 : null;
    // Hysteresis, like the app, so the cue doesn't flicker at the frame edge.
    if (delta === null) state.away = false;
    else if (Math.abs(delta) > 35) state.away = true;
    else if (Math.abs(delta) < 22) state.away = false;
    var label = s.cues[state.line];
    var bearingEl = $("bearing");
    bearingEl.textContent = DIRS[Math.round(bearing / 45) % 8] + " · " + bearing + "°";
    if (delta !== null && !state.away) {
      var ahead = document.createElement("b");
      ahead.textContent = "  " + label + " ahead";
      bearingEl.appendChild(ahead);
    }
    var showTurn = delta !== null && state.away && !state.follow;
    turnBtn.hidden = !showTurn;
    if (showTurn) {
      var right = delta > 0;
      turnBtn.classList.toggle("right", right);
      icon(turnBtn, right ? "i-chevrons-right" : "i-chevrons-left");
      turnText.textContent = "Turn " + (right ? "right" : "left") + " · " + Math.round(Math.abs(delta)) + "°";
      turnBtn.setAttribute("aria-label", "Turn " + (right ? "right" : "left") + " " + Math.round(Math.abs(delta)) +
        " degrees to find " + label.toLowerCase() + ". Activate to auto-follow.");
    }
    hint.hidden = showTurn;
  }
  function renderAll() {
    var s = STOPS[state.stop];
    stopButtons.forEach(function (b, i) { b.setAttribute("aria-checked", String(i === state.stop)); });
    $("title").textContent = s.title;
    $("kicker").textContent = "STOP 0" + (state.stop + 1) + "  /  " + s.year;
    document.title = "Waywhim · " + s.title + ", " + s.year;
    renderCaption(); renderSegments(); renderPlay(); renderFollow(); renderMute(); renderTime(); renderHud();
  }

  // Size the scene to the area the panel leaves exposed, so the subject sits in view.
  var panel = document.querySelector(".panel"), app = $("app");
  function measurePanel() { app.style.setProperty("--panel-h", Math.ceil(panel.getBoundingClientRect().height) + "px"); }
  if (window.ResizeObserver) new ResizeObserver(measurePanel).observe(panel);
  window.addEventListener("resize", measurePanel);
  measurePanel();

  renderAll();
  veilTimer = setTimeout(function () { veil.classList.add("gone"); }, 6000);
})();
