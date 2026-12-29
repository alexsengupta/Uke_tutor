import { LESSONS, SONGS, CHORDS, songLesson, readSheet, songItems, semitones } from './songs.js?v=19';
import { sheetEditor } from './songedit.js?v=19';
import { Listener, detectFundamental } from './detect.js?v=19';
import { pluckWave } from './synth.js?v=19';

const $ = (id) => document.getElementById(id);
const NOTE_NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
// ?selftest plays the built-in synth into the listener in place of a microphone.
const SELFTEST = new URLSearchParams(location.search).has('selftest');
const LATENCY = 0.03;          // seconds between a pluck and the app hearing it
const PX_PER_BEAT = 116;
const BAR_HALF = 17;           // half the width of a note bar, px
const BOX_HALF = 10;           // half the width of the "Play now" box, px
// A note counts while its bar overlaps the box: this far (in beats) either side of its beat.
// The chord belt is drawn at a smaller scale, so more of what is coming shows.
const pxPerBeat = (L) => (L.kind === 'chords' ? 64 : PX_PER_BEAT);
const hitBeats = (L) => (BAR_HALF + BOX_HALF) / pxPerBeat(L);

// ---------- settings ----------
const settings = Object.assign(
  { lowG: false, gTop: false, mode: 'wait', speed: 50, loop: true, click: true, a4: 440, tab: 'melody', level: 'simple', lesson: LESSONS[0].id, chordLesson: '', songLesson: '', songSpeed: 50, songSound: false, from: 1, to: 99 },
  JSON.parse(localStorage.getItem('uke-settings') || '{}'),
);
const save = () => localStorage.setItem('uke-settings', JSON.stringify(settings));

// Pitch of a note, relative to the chosen reference for the A above middle C.
const midiToFreq = (m) => settings.a4 * Math.pow(2, (m - 69) / 12);

// The two tabs each remember their own lesson.
const lessonKey = () => ({ chords: 'chordLesson', songs: 'songLesson' })[settings.tab] || 'lesson';
// On the Chords tab every progression comes in three levels; the picker lists one level's worth.
// Songs exist only when the app runs from this computer (serve.py): they are
// text files in the my-songs folder, which never goes to GitHub. The online
// copy finds no such folder and shows no Songs tab.
let local = false, mySongs = [], myLessons = [];
const wantedTab = settings.tab;
if (settings.tab === 'songs') settings.tab = 'melody';       // until the songs folder has answered
const songApi = (name, method, body) => fetch(`api/songs/${encodeURIComponent(name)}`, { method, body, headers: { 'X-Uke': '1' } });
async function loadLocal() {
  try {
    const r = await fetch('api/songs', { cache: 'no-store' });
    const list = r.ok ? await r.json() : null;
    if (!Array.isArray(list)) return false;
    mySongs = list.map((x) => ({ id: `file:${x.name}`, name: x.name, title: x.name, text: x.text }));
  } catch { return false; }
  myLessons = mySongs.map((sng) => ({ ...songLesson(sng), group: 'Your songs', mine: true }));
  local = true;
  return true;
}
const allLessons = () => [...LESSONS, ...(local ? [...SONGS, ...myLessons] : [])];
const tabLessons = () => allLessons().filter((l) => l.kind === settings.tab && (!l.level || l.level === settings.level));
const lesson = () => tabLessons().find((l) => l.base === settings[lessonKey()]) || tabLessons()[0];
const midiOf = (n) => ({ A: 69, E: 64, C: 60, G: settings.lowG ? 55 : 67 })[n.s] + semitones(n);
const laneOrder = () => (settings.gTop ? ['G', 'C', 'E', 'A'] : ['A', 'E', 'C', 'G']);

// Events of the chosen bar range, shifted so the range starts at beat 0.
function selection() {
  const L = lesson();
  const from = Math.min(Math.max(1, settings.from), L.barCount);
  const to = Math.min(Math.max(from, settings.to), L.barCount);
  const shift = L.barStarts[from - 1];
  const events = L.events.filter((e) => e.bar >= from && e.bar <= to).map((e) => ({ ...e, t: e.t - shift }));
  // bars: where each bar of the range starts, plus where the last one ends.
  const bars = L.barStarts.slice(from - 1, to + 1).map((b) => b - shift);
  return { L, from, to, events, bars, firstBar: L.firstBar + from - 1, length: bars[bars.length - 1] };
}

// ---------- audio ----------
const WINDOW = 8192;
let ctx = null, detectIn = null, listener = null, buf = null, micOn = false;
// Microphones differ a great deal in level (a tablet's can be twenty times
// quieter than a laptop's), so the input is turned up until a firm pluck
// reaches a standard loudness. The change is slow, so it never looks like a pluck.
let micGain = null, loudest = 0, lastGainAt = 0;
const TARGET_LEVEL = 0.1, MAX_GAIN = 50;
function adjustInput(now) {
  const gain = micGain.gain.value;
  const raw = listener.rms / gain;                         // level as the microphone delivered it
  loudest = Math.max(raw, loudest * Math.pow(0.5, (now - lastGainAt) / 30));
  lastGainAt = now;
  if (loudest > 0.0005) micGain.gain.setTargetAtTime(Math.min(MAX_GAIN, Math.max(1, TARGET_LEVEL / loudest)), now, 0.8);
}

async function ensureAudio() {
  if (!ctx) {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    detectIn = ctx.createGain();
    buf = new Float32Array(WINDOW + 1);
    listener = new Listener(ctx.sampleRate, WINDOW);
    loadPitches();
    // Listening runs on the audio clock, not the screen refresh, so it keeps
    // working at full rate even when the display is slow or throttled.
    const tap = ctx.createScriptProcessor(1024, 1, 1);
    const mute = ctx.createGain();
    mute.gain.value = 0;
    tap.onaudioprocess = (e) => {
      const input = e.inputBuffer.getChannelData(0);
      buf.copyWithin(0, input.length);
      buf.set(input, buf.length - input.length);
      listener.process(buf, ctx.currentTime);
      if (micGain) adjustInput(ctx.currentTime);
      if (run && !run.done) step();
    };
    detectIn.connect(tap).connect(mute).connect(ctx.destination);
  }
  if (ctx.state !== 'running') await ctx.resume();
}

async function enableMic() {
  await ensureAudio();
  if (micOn || SELFTEST) { micOn = true; return true; }
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    setStatus('This page cannot use the microphone. Open it from localhost or an https address.', true);
    return false;
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    });
    micGain = ctx.createGain();
    ctx.createMediaStreamSource(stream).connect(micGain).connect(detectIn);
    micOn = true;
    return true;
  } catch (err) {
    setStatus('Microphone access was not given, so the app cannot hear you.', true);
    return false;
  }
}

// What the listener should look for, per event: each note counts by its
// fundamental or its octave overtone.
let expected = [];
function loadPitches() {
  const { events, L } = selection();
  const strict = L.kind === 'chords';
  const perEvent = events.map((ev, i) => ev.notes.map((n) => {
    const m = midiOf(n), f = midiToFreq(m);
    const before = i > 0 && events[i - 1].notes.some((p) => midiOf(p) === m);
    // On the Chords tab, a note the previous chord did not have is what proves the change was made.
    return { freqs: [f, 2 * f], repeat: before, must: strict && i > 0 && !before };
  }));
  if (!listener) return;
  listener.setPitches(perEvent.flat().flatMap((e) => e.freqs));
  expected = perEvent.map((ev) => ev.map((e) => ({ idx: e.freqs.map((f) => listener.indexOf(f)), repeat: e.repeat, must: e.must })));
}

// Demo sound: one plucked-string recording per pitch, made on first use.
const waves = new Map();
const ringing = {};            // the note still sounding on each string
function pluck(ev, at) {
  const lowFirst = ['G', 'C', 'E', 'A'];
  const notes = [...ev.notes].sort((x, y) => lowFirst.indexOf(x.s) - lowFirst.indexOf(y.s));
  notes.forEach((n, k) => {
    const f = midiToFreq(midiOf(n)), key = f.toFixed(2), when = at + k * 0.012;   // a quick strum
    if (!waves.has(key)) {
      const data = pluckWave(f, ctx.sampleRate);
      const b = ctx.createBuffer(1, data.length, ctx.sampleRate);
      b.getChannelData(0).set(data);
      waves.set(key, b);
    }
    const src = ctx.createBufferSource(), g = ctx.createGain();
    src.buffer = waves.get(key);
    g.gain.value = 0.3;
    // Plucking a string again stops the note that was ringing on it.
    const old = ringing[n.s];
    if (old) { old.gain.setValueAtTime(0.3, when); old.gain.linearRampToValueAtTime(0, when + 0.01); }
    ringing[n.s] = g;
    src.connect(g); g.connect(ctx.destination);
    if (SELFTEST) g.connect(detectIn);
    src.start(when);
  });
}

function tick(accent) {
  const o = ctx.createOscillator(), g = ctx.createGain(), at = ctx.currentTime;
  o.type = 'square'; o.frequency.value = accent ? 1500 : 1000;
  g.gain.setValueAtTime(0.04, at);
  g.gain.exponentialRampToValueAtTime(0.0005, at + 0.03);
  o.connect(g).connect(ctx.destination);
  o.start(at); o.stop(at + 0.04);
}

// ---------- a run through the selection ----------
let run = null;

async function start(demo) {
  await ensureAudio();
  if (!demo && !(await enableMic())) return;
  begin(demo);
}

function begin(demo) {
  loadPitches();
  const sel = selection();
  const bps = (sel.L.bpm * settings.speed) / 100 / 60;
  const mode = demo ? 'tempo' : settings.mode;
  const leadIn = mode === 'tempo' ? (sel.L.beatsPerBar > 6 ? 3 : sel.L.beatsPerBar) : 2;
  run = {
    ...sel, bps, mode, demo, leadIn,
    judged: !demo || SELFTEST,
    idx: 0, pos: -leadIn, t0: ctx.currentTime + leadIn / bps, last: ctx.currentTime,
    status: sel.events.map(() => null), offsets: sel.events.map(() => null),
    lastBeat: -Infinity, scheduled: 0, notBefore: -Infinity, done: false,
  };
  setStatus(demo ? 'Playing the passage.' : mode === 'tempo' ? 'Count-in, then play in time.' : sel.L.kind === 'chords' ? 'Strum each chord; it moves on when it hears the right one.' : 'Play each note as it reaches the box.');
  syncButtons();
}

function stop(message) {
  if (run) run.done = true;
  if (message !== undefined) setStatus(message);
  syncButtons();
}

function accept(i, onsetTime, offset) {
  run.status[i] = 'hit';
  run.offsets[i] = offset;
  listener.consume();
  const next = run.events[i + 1];
  const gap = next ? (next.t - run.events[i].t) / run.bps : 0.6;
  run.notBefore = onsetTime + Math.min(0.3, 0.5 * gap);
  run.idx = i + 1;
  // Chords are a whole bar apart: once one is heard, skip to a beat before the next.
  if (run.mode === 'wait' && run.L.kind === 'chords' && next) run.pos = Math.max(run.pos, next.t - 1);
}

function step() {
  const now = ctx.currentTime, r = run, ev = r.events[r.idx];
  if (r.mode === 'tempo') {
    r.pos = (now - r.t0) * r.bps;
    const beat = Math.floor(r.pos);
    if (settings.click && beat > r.lastBeat && beat < r.length) {
      r.lastBeat = beat;
      tick(beat < 0 ? beat === Math.ceil(-r.leadIn) : r.bars.includes(beat));
    }
    if (r.demo) {
      while (r.scheduled < r.events.length && r.t0 + r.events[r.scheduled].t / r.bps < now + 0.1) {
        pluck(r.events[r.scheduled], Math.max(now, r.t0 + r.events[r.scheduled].t / r.bps));
        r.scheduled++;
      }
    }
    if (ev && r.judged) {
      const due = r.t0 + ev.t / r.bps;
      const heard = listener.check(expected[r.idx], r.notBefore);
      const offset = heard ? heard.onsetTime - LATENCY - due : 0;
      const win = hitBeats(r.L) / r.bps;
      if (heard && Math.abs(offset) <= win) accept(r.idx, heard.onsetTime, offset);
      else if (now > due + LATENCY + win + 0.06) { r.status[r.idx] = 'miss'; r.idx++; }
    } else if (ev && r.pos >= ev.t) {
      r.status[r.idx] = 'auto'; r.idx++;
    }
  } else {
    const dt = Math.min(0.1, now - r.last);
    if (!ev) r.pos += dt * r.bps;
    else {
      r.pos = Math.min(r.pos + dt * r.bps, ev.t);
      if (r.pos >= ev.t - hitBeats(r.L)) {
        const heard = listener.check(expected[r.idx], r.notBefore);
        if (heard) accept(r.idx, heard.onsetTime, null);
      }
    }
  }
  r.last = now;
  if (r.pos > r.length + 0.5) finish();
}

function finish() {
  const r = run;
  if (settings.loop) { begin(r.demo); return; }
  let message = 'Finished.';
  if (r.mode === 'tempo' && r.judged) {
    const hits = r.status.filter((s) => s === 'hit').length;
    const offs = r.offsets.filter((o) => o !== null);
    message = `Played ${hits} of ${r.events.length} ${r.L.kind === 'chords' ? 'chords' : 'notes'}.`;
    if (offs.length) {
      const mean = Math.round((offs.reduce((a, b) => a + b, 0) / offs.length) * 1000);
      message += Math.abs(mean) < 25 ? ' Timing on the beat.' : ` On average ${Math.abs(mean)} ms ${mean > 0 ? 'late' : 'early'}.`;
    }
  }
  stop(message);
}

// ---------- drawing ----------
let colors = {};
function readColors() {
  const cs = getComputedStyle(document.documentElement);
  for (const k of ['card', 'text', 'muted', 'line', 'line-strong', 'accent', 'belt', 'wood', 'wood-dark', 'fret', 'string', 'inlay', 'dot', 'dot-text',
    'hit-bg', 'hit-line', 'hit-text', 'miss-bg', 'miss-line', 'miss-text', 'now-bg', 'now-line', 'now-text',
    'next-bg', 'next-line', 'next-text', 'done-bg', 'done-line', 'done-text']) colors[k] = cs.getPropertyValue('--' + k).trim();
}

function fit(canvas) {
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
  }
  const g = canvas.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, w, h);
  return { g, w, h };
}

function box(g, x, y, w, h, r) {
  g.beginPath();
  if (g.roundRect) g.roundRect(x, y, w, h, r); else g.rect(x, y, w, h);
}

function view() {
  if (run) return run;
  const sel = selection();
  return { ...sel, pos: -1, idx: 0, status: [], offsets: [], mode: settings.mode, idle: true };
}

// A harmonic is written the way tabs write it: <12>.
const label = (n) => (n.h ? `‹${n.f}›` : String(n.f));

// Chord diagram: strings G C E A left to right, nut at the top.
function diagram(g, ev, x, y, wd, ht, strong) {
  const frets = Math.max(4, ...ev.notes.map((n) => n.f)), sx = wd / 3, fy = ht / frets;
  g.strokeStyle = colors[strong ? 'text' : 'line-strong']; g.lineWidth = 1;
  for (let i = 0; i < 4; i++) { g.beginPath(); g.moveTo(x + i * sx, y); g.lineTo(x + i * sx, y + ht); g.stroke(); }
  for (let f = 0; f <= frets; f++) { g.lineWidth = f === 0 ? 4 : 1; g.beginPath(); g.moveTo(x - 0.5, y + f * fy); g.lineTo(x + wd + 0.5, y + f * fy); g.stroke(); }
  const r = Math.min(sx, fy) * 0.36;
  for (const n of ev.notes) {
    const cx = x + 'GCEA'.indexOf(n.s) * sx;
    g.beginPath();
    if (n.f === 0) { g.arc(cx, y - r - 6, r * 0.7, 0, Math.PI * 2); g.lineWidth = 1.5; g.stroke(); }
    else { g.arc(cx, y + (n.f - 0.5) * fy, r, 0, Math.PI * 2); g.fillStyle = colors[strong ? 'now-line' : 'line-strong']; g.fill(); }
  }
}

// The Chords tab: the chord to play now, the one after it, and the progression.
function drawChords() {
  const { g, w } = fit($('belt'));
  const v = view();
  g.textBaseline = 'middle';
  const i = Math.min(v.idx, v.events.length - 1), cur = v.events[i], next = v.events[i + 1];
  const live = !v.idle && !v.done && v.idx < v.events.length && v.pos >= cur.t - hitBeats(v.L);

  g.textAlign = 'left'; g.font = '12px system-ui, sans-serif'; g.fillStyle = colors.muted;
  g.fillText(v.done ? 'Finished' : live ? 'Strum now' : 'Get ready', 28, 20);
  g.font = '600 34px ui-serif, Georgia, serif'; g.fillStyle = live ? colors['now-line'] : colors.text;
  g.fillText(cur.chord || cur.hold || '', 28, 50);
  diagram(g, cur, 40, 100, 96, 116, true);
  const narrow = w < 640;         // no room for the second diagram: name the next chord instead
  if (next && narrow) {
    g.font = '12px system-ui, sans-serif'; g.fillStyle = colors.muted;
    g.fillText(`Next: ${next.chord || next.hold || ''}`, 28, 240);
  } else if (next) {
    g.font = '12px system-ui, sans-serif'; g.fillStyle = colors.muted; g.fillText('Next', 190, 20);
    g.font = '600 22px ui-serif, Georgia, serif'; g.fillText(next.chord || next.hold || '', 190, 46);
    diagram(g, next, 198, 118, 66, 84, false);
  }

  // The progression, four bars to a row, scrolled so the current row is in view.
  const gx = narrow ? 180 : 310, cols = 4, gap = 8, bw = (w - gx - 16 - gap * (cols - 1)) / cols, bh = 46;
  const rows = Math.ceil(v.events.length / cols), firstRow = Math.max(0, Math.min(rows - 4, Math.floor(i / cols) - 1));
  v.events.forEach((ev, k) => {
    const row = Math.floor(k / cols) - firstRow;
    if (row < 0 || row > 3) return;
    const x = gx + (k % cols) * (bw + gap), y = 18 + row * (bh + gap);
    const st = v.status[k];
    // Like the fretboard circles: an outline closes in on the box as its strum
    // approaches, and the box lights up at the moment to strum.
    const away = v.idle ? Infinity : ev.t - v.pos, lead = 2;
    const waiting = !st && !v.done && (v.demo || k >= v.idx);
    const kind = st === 'hit' ? 'hit' : st === 'miss' ? 'miss' : st === 'auto' ? 'done' : (waiting && away <= 0.02) ? 'now' : 'next';
    g.fillStyle = colors[kind + '-bg']; g.strokeStyle = colors[kind + '-line']; g.lineWidth = kind === 'now' ? 2 : 1;
    box(g, x, y, bw, bh, 10); g.fill(); g.stroke();
    if (waiting && away > 0.02 && away <= lead) {
      const near = 1 - away / lead, grow = 12 * (1 - near);
      g.globalAlpha = 0.3 + 0.7 * near; g.strokeStyle = colors.accent; g.lineWidth = 2.5;
      box(g, x - grow, y - grow * 0.6, bw + 2 * grow, bh + 1.2 * grow, 10 + grow); g.stroke();
      g.globalAlpha = 1;
    }
    if (kind === 'now' && v.mode === 'tempo') {   // how far through the bar
      const part = Math.max(0, Math.min(1, (v.pos - ev.t) / ev.dur));
      g.fillStyle = colors['now-line']; box(g, x + 6, y + bh - 8, (bw - 12) * part, 3, 2); g.fill();
    }
    g.fillStyle = colors[kind + '-text']; g.textAlign = 'center'; g.font = '600 17px system-ui, sans-serif';
    g.fillText(ev.chord || ev.hold || '', x + bw / 2, y + bh / 2);
  });
}

// The Chords tab's conveyor belt: chord names (and a song's words) moving towards the strum window.
function drawChordBelt() {
  const { g, w } = fit($('chordBelt'));
  if (!w) return;
  const v = view(), y = 56, px = pxPerBeat(v.L), playX = Math.max(90, Math.round(w * 0.25));
  const xOf = (t) => playX + (t - v.pos) * px;
  const words = v.L.song;
  g.textBaseline = 'middle';

  g.fillStyle = colors.belt; box(g, 0, 26, w, words ? 86 : 60, 12); g.fill();
  g.fillStyle = colors['now-bg']; box(g, playX - BOX_HALF, 26, BOX_HALF * 2, 60, 8); g.fill();
  // A tick on every beat, a line at every bar.
  for (let b = Math.max(0, Math.ceil(v.pos - playX / px)); b <= v.length && xOf(b) < w; b++) {
    const x = Math.round(xOf(b)) + 0.5;
    g.strokeStyle = colors['line-strong']; g.lineWidth = 1;
    g.beginPath(); g.moveTo(x, 78); g.lineTo(x, 84); g.stroke();
  }
  if (!words) {
    g.font = '12px system-ui, sans-serif';
    v.bars.forEach((b, i) => {
      const x = Math.round(xOf(b) - BAR_HALF - 6) + 0.5;
      if (x < 0 || x > w) return;
      g.strokeStyle = colors['line-strong']; g.lineWidth = 1;
      g.beginPath(); g.moveTo(x, 30); g.lineTo(x, 84); g.stroke();
      if (i < v.bars.length - 1) { g.fillStyle = colors.muted; g.textAlign = 'left'; g.fillText(`Bar ${v.firstBar + i}`, x + 4, 100); }
    });
  }
  g.strokeStyle = colors['now-line']; g.lineWidth = 2;
  box(g, playX - BOX_HALF, 26, BOX_HALF * 2, 60, 8); g.stroke();
  g.fillStyle = colors['now-line']; g.textAlign = 'center'; g.font = '600 12px system-ui, sans-serif';
  g.fillText('Strum now', playX, 12);

  v.events.forEach((ev, i) => {
    const x = xOf(ev.t), next = v.events[i + 1];
    const room = (next ? xOf(next.t) : x + 400) - x;      // space before the next chord
    if (x + room < 0 || x - BAR_HALF > w) return;
    const st = v.status[i];
    const kind = st === 'hit' ? 'hit' : st === 'miss' ? 'miss' : st === 'auto' ? 'done'
      : (i === v.idx && !v.done && !v.idle && v.pos >= ev.t - hitBeats(v.L)) ? 'now' : 'next';
    const tail = ev.dur * px - BAR_HALF - 8;
    g.fillStyle = colors[kind + '-bg']; g.strokeStyle = colors[kind + '-line'];
    if (tail > BAR_HALF + 6) { g.lineWidth = 3; g.lineCap = 'round'; g.beginPath(); g.moveTo(x + BAR_HALF, y); g.lineTo(x + tail, y); g.stroke(); }
    g.lineWidth = 1.5;
    box(g, x - BAR_HALF, y - 18, BAR_HALF * 2, 36, 9); g.fill(); g.stroke();
    const name = ev.chord || ev.hold || '';
    g.fillStyle = colors[kind + '-text']; g.textAlign = 'center';
    g.font = `700 ${name.length > 3 ? 10 : name.length > 2 ? 12 : 14}px system-ui, sans-serif`;
    g.fillText(name, x, y + 1);
    g.textAlign = 'left';
    if (ev.section) { g.font = '600 11px system-ui, sans-serif'; g.fillStyle = colors.muted; g.fillText(ev.section.toUpperCase(), x - BAR_HALF, 17); }
    if (ev.lyric) {   // the words sung on this chord, shrunk or cut short to fit before the next one
      const sung = st === 'hit' || st === 'auto' || st === 'miss';
      g.fillStyle = sung ? colors.muted : colors.text;
      let text = ev.lyric, size = 15;
      g.font = `${kind === 'now' ? 600 : 400} ${size}px system-ui, sans-serif`;
      while (size > 11 && g.measureText(text).width > room - 10) { size--; g.font = `${kind === 'now' ? 600 : 400} ${size}px system-ui, sans-serif`; }
      while (text.length > 3 && g.measureText(text + '…').width > room - 10) text = text.slice(0, -1);
      g.fillText(text === ev.lyric ? text : text.trimEnd() + '…', x - BAR_HALF, 99);
    }
    const off = v.offsets[i];
    const note = st === 'miss' ? 'Missed' : (off !== null && off !== undefined && Math.abs(off) > 0.07 && Math.abs(off) > 0.5 * hitBeats(v.L) / v.bps) ? (off > 0 ? 'Late' : 'Early') : '';
    if (note && !ev.section) { g.textAlign = 'center'; g.font = '11px system-ui, sans-serif'; g.fillStyle = colors[kind + '-line']; g.fillText(note, x, 17); }
  });
}

function drawBelt() {
  if (lesson().kind === 'songs') { stepSong(); drawSongBelt(); drawSongBoard(); return; }
  if (lesson().kind === 'chords') { drawChords(); drawChordBelt(); return; }
  const { g, w, h } = fit($('belt'));
  const v = view(), order = laneOrder();
  const gutter = 46, playX = Math.max(gutter + 70, Math.round(w * 0.3));
  const laneY = (s) => 66 + order.indexOf(s) * 46;
  const xOf = (t) => playX + (t - v.pos) * PX_PER_BEAT;
  g.textBaseline = 'middle';

  g.fillStyle = colors.belt; box(g, gutter - 4, 30, w - gutter + 4, 200, 12); g.fill();
  // The box a note must be in to count.
  g.fillStyle = colors['now-bg'];
  box(g, playX - BOX_HALF, 30, BOX_HALF * 2, 200, 8); g.fill();

  g.lineWidth = 1; g.strokeStyle = colors.line;
  for (const s of order) { g.beginPath(); g.moveTo(gutter, laneY(s) + 0.5); g.lineTo(w, laneY(s) + 0.5); g.stroke(); }

  g.font = '12px system-ui, sans-serif';
  v.bars.forEach((b, i) => {
    const x = Math.round(xOf(b - 0.25)) + 0.5;
    if (x < gutter || x > w) return;
    g.strokeStyle = colors['line-strong'];
    g.beginPath(); g.moveTo(x, 38); g.lineTo(x, 222); g.stroke();
    if (i < v.bars.length - 1) { g.fillStyle = colors.muted; g.textAlign = 'left'; g.fillText(`Bar ${v.firstBar + i}`, x + 6, 240); }
  });

  g.strokeStyle = colors['now-line']; g.lineWidth = 2;
  box(g, playX - BOX_HALF, 30, BOX_HALF * 2, 200, 8); g.stroke();
  g.fillStyle = colors['now-line']; g.textAlign = 'center'; g.font = '600 12px system-ui, sans-serif';
  g.fillText('Play now', playX, 15);

  v.events.forEach((ev, i) => {
    const x = xOf(ev.t);
    const tail = ev.dur * PX_PER_BEAT - BAR_HALF - 8;   // thin line showing how long the note rings
    if (x + Math.max(BAR_HALF, tail) < gutter || x - BAR_HALF > w) return;
    const st = v.status[i];
    const kind = st === 'hit' ? 'hit' : st === 'miss' ? 'miss' : st === 'auto' ? 'done'
      : (i === v.idx && !v.done && !v.idle && v.pos >= ev.t - hitBeats(v.L)) ? 'now' : 'next';
    if (ev.notes.length > 1) {
      const ys = ev.notes.map((n) => laneY(n.s));
      g.strokeStyle = colors[kind + '-line']; g.lineWidth = 2;
      g.beginPath(); g.moveTo(x, Math.min(...ys)); g.lineTo(x, Math.max(...ys)); g.stroke();
    }
    for (const n of ev.notes) {
      const y = laneY(n.s);
      g.fillStyle = colors[kind + '-bg']; g.strokeStyle = colors[kind + '-line']; g.lineWidth = 1.5;
      if (tail > BAR_HALF + 6) { g.lineWidth = 3; g.lineCap = 'round'; g.beginPath(); g.moveTo(x + BAR_HALF, y); g.lineTo(x + tail, y); g.stroke(); g.lineWidth = 1.5; }
      box(g, x - BAR_HALF, y - 15, BAR_HALF * 2, 30, 9); g.fill(); g.stroke();
      g.fillStyle = colors[kind + '-text']; g.textAlign = 'center';
      g.font = `600 ${n.h ? 13 : 15}px system-ui, sans-serif`;
      g.fillText(label(n), x, y + 1);
    }
    if (ev.chord) {   // the chord shape to hold from here on
      g.font = '700 14px system-ui, sans-serif'; g.textAlign = 'left';
      g.fillStyle = kind === 'next' || kind === 'now' ? colors['now-line'] : colors['done-text'];
      g.fillText(ev.chord, x - BAR_HALF + 2, 40);
    }
    const off = v.offsets[i];
    const note = st === 'miss' ? 'Missed' : (off !== null && off !== undefined && Math.abs(off) > 0.07 && Math.abs(off) > 0.5 * hitBeats(v.L) / v.bps) ? (off > 0 ? 'Late' : 'Early') : '';
    if (note) {
      g.font = '12px system-ui, sans-serif'; g.fillStyle = colors[kind + '-line'];
      g.textAlign = 'center';
      g.fillText(note, x, Math.max(...ev.notes.map((n) => laneY(n.s))) + 24);
    }
  });

  // String names, on a strip the notes slide under.
  g.fillStyle = colors.card; g.fillRect(0, 0, gutter, h);
  g.font = '600 13px system-ui, sans-serif'; g.textAlign = 'center';
  for (const s of order) {
    g.fillStyle = colors['next-bg']; g.beginPath(); g.arc(gutter / 2, laneY(s), 13, 0, Math.PI * 2); g.fill();
    g.fillStyle = colors.text; g.fillText(s, gutter / 2, laneY(s) + 1);
  }
}

function drawFretboard() {
  const { g, w } = fit($('fret'));
  const v = view(), order = laneOrder();
  const maxFret = Math.max(5, ...v.L.events.flatMap((e) => e.notes.map((n) => n.f)));
  const left = 46, nutX = left + 46, right = w - 14, fw = (right - nutX) / (maxFret + 0.5);   // half a fret spare, for harmonics over the last fret
  const sy = (s) => 36 + order.indexOf(s) * 30;
  const top = 18, bottom = 144, mid = (top + bottom) / 2;
  g.textBaseline = 'middle';

  // Headstock end and fingerboard.
  g.fillStyle = colors['wood-dark']; box(g, left, top, nutX - left, bottom - top, [10, 0, 0, 10]); g.fill();
  g.fillStyle = colors.wood; box(g, nutX, top, right - nutX, bottom - top, [0, 8, 8, 0]); g.fill();
  g.fillStyle = colors.inlay;
  for (const f of [5, 7, 10, 12]) {
    if (f > maxFret) continue;
    const x = nutX + (f - 0.5) * fw;
    for (const y of f === 12 ? [mid - 30, mid + 30] : [mid]) { g.beginPath(); g.arc(x, y, 6, 0, Math.PI * 2); g.fill(); }
  }
  g.strokeStyle = colors.fret; g.lineWidth = 2;
  for (let f = 1; f <= maxFret; f++) {
    const x = Math.round(nutX + f * fw);
    g.beginPath(); g.moveTo(x, top); g.lineTo(x, bottom); g.stroke();
  }
  g.fillStyle = colors.string; g.fillRect(nutX - 3, top, 6, bottom - top);
  const thick = { G: settings.lowG ? 3 : 1.6, C: 2.6, E: 2.1, A: 1.6 };
  g.font = '600 13px system-ui, sans-serif'; g.textAlign = 'center';
  for (const s of order) {
    g.strokeStyle = colors.string; g.lineWidth = thick[s];
    g.beginPath(); g.moveTo(left, sy(s)); g.lineTo(right, sy(s)); g.stroke();
    g.fillStyle = colors.text; g.fillText(s, 22, sy(s) + 1);
  }
  g.font = '12px system-ui, sans-serif'; g.fillStyle = colors.muted;
  for (let f = 1; f <= maxFret; f++) g.fillText(String(f), nutX + (f - 0.5) * fw, 158);

  // Each coming note is a pale circle that brightens as its moment approaches,
  // with a ring closing in on it like a countdown. The ring closes, and the
  // circle lights up, at the moment to play: when the note's bar is centred in
  // the "Play now" box.
  const LEAD = 1;                // beats of warning
  const dot = (n, away) => {     // away: beats until the note is due (0 or less = play now)
    const x = n.h ? nutX + n.f * fw : n.f === 0 ? nutX - 24 : nutX + (n.f - 0.5) * fw, y = sy(n.s);
    const live = away <= 0.02;
    const near = live ? 1 : Math.max(0, 1 - away / LEAD);
    const shape = (r) => {
      g.beginPath();
      if (n.h) { g.moveTo(x, y - r - 2); g.lineTo(x + r + 2, y); g.lineTo(x, y + r + 2); g.lineTo(x - r - 2, y); g.closePath(); }
      else g.arc(x, y, r, 0, Math.PI * 2);
    };
    g.globalAlpha = live ? 1 : 0.45 + 0.45 * near * near;
    shape(11);
    g.fillStyle = live ? colors.accent : colors.dot; g.fill();
    if (live) { g.strokeStyle = colors.dot; g.lineWidth = 2; g.stroke(); }
    g.fillStyle = colors['dot-text'];
    g.textAlign = 'center'; g.font = '700 12px system-ui, sans-serif';
    g.fillText(String(n.f), x, y + 1);
    if (!live && near > 0) {
      g.globalAlpha = 0.3 + 0.7 * near;
      g.beginPath(); g.arc(x, y, 12 + 16 * (1 - near), 0, Math.PI * 2);
      g.strokeStyle = colors.accent; g.lineWidth = 2.5; g.stroke();
    }
    g.globalAlpha = 1;
  };
  if (v.done) return;
  const first = v.events[v.idx];
  // The chord shape in force: outlined, so the fingers can settle before the notes arrive.
  const held = v.demo ? v.events.find((e) => v.pos - e.t <= hitBeats(v.L)) : first;
  if (held && held.shape) {
    g.strokeStyle = colors.dot; g.lineWidth = 2; g.globalAlpha = 0.75;
    for (const n of held.shape) { g.beginPath(); g.arc(nutX + (n.f - 0.5) * fw, sy(n.s), 13, 0, Math.PI * 2); g.stroke(); }
    g.globalAlpha = 1;
  }
  const shown = v.events.filter((e, i) => (v.demo ? v.pos - e.t <= hitBeats(v.L) : i >= v.idx) &&
    (e === first || e.t - v.pos <= LEAD));
  // Furthest first, so the note to play now is drawn on top.
  shown.reverse().forEach((e) => e.notes.forEach((n) => dot(n, v.idle ? Infinity : e.t - v.pos)));
}

// ---------- tuner ----------
let lastHeard = 0;

function setReference(hz) {
  settings.a4 = Math.round(Math.min(460, Math.max(420, hz)) * 10) / 10;
  $('a4').value = settings.a4;
  changed();
}

function updateTuner(now) {
  const f = listener.rms > 0.008 ? detectFundamental(buf, ctx.sampleRate) : null;
  $('micLevel').style.width = `${Math.min(100, Math.round(Math.sqrt(listener.rms / TARGET_LEVEL) * 70))}%`;
  $('micInfo').textContent = !micOn ? '' : micGain && micGain.gain.value > 1.5
    ? `Quiet microphone: turned up ${Math.round(micGain.gain.value)} times.` : 'Microphone level is good.';
  if (!f) {
    if (now - lastHeard > 1.2) {
      $('heard').textContent = micOn ? 'Listening' : 'Microphone off';
      $('heard').classList.toggle('on', false);
      $('needle').className = 'needle'; $('needle').style.left = '50%';
      $('tunerNote').textContent = '–';
      $('tunerText').textContent = micOn ? 'Pluck one string on its own.' : 'Waiting for the microphone.';
    }
    return;
  }
  lastHeard = now;
  const m = 69 + 12 * Math.log2(f / settings.a4), near = Math.round(m), cents = Math.round((m - near) * 100);
  const name = NOTE_NAMES[((near % 12) + 12) % 12] + (Math.floor(near / 12) - 1);
  $('heard').textContent = `Heard ${name}`;
  $('heard').classList.add('on');
  $('tunerNote').textContent = name;
  $('needle').style.left = `${50 + Math.max(-50, Math.min(50, cents))}%`;
  $('needle').className = 'needle ' + (Math.abs(cents) <= 8 ? 'good' : 'off');
  const open = ['G', 'C', 'E', 'A'].find((s) => midiOf({ s, f: 0 }) === near);
  $('tunerText').textContent = (open ? `Open ${open} string. ` : '') +
    (Math.abs(cents) <= 8 ? 'In tune.' : cents > 0 ? 'Too high, loosen slightly.' : 'Too low, tighten slightly.');
}

// ---------- main loop ----------
function frame() {
  requestAnimationFrame(frame);
  if (ctx && ctx.state === 'running') {
    updateTuner(ctx.currentTime);
  }
  drawBelt();
  if (settings.tab !== 'songs') drawFretboard();
}

// ---------- controls ----------
function setStatus(text, isError = false) {
  $('status').textContent = text;
  $('status').classList.toggle('error', isError);
}

function syncButtons() {
  const playing = run && !run.done;
  $('startBtn').textContent = playing ? 'Stop' : 'Start';
  $('listenBtn').disabled = !!playing;
  const press = (id, on) => $(id).setAttribute('aria-pressed', String(on));
  press('modeWait', settings.mode === 'wait'); press('modeTempo', settings.mode === 'tempo');
  press('gHigh', !settings.lowG); press('gLow', settings.lowG);
  press('aTop', !settings.gTop); press('gTop', settings.gTop);
  press('tabMelody', settings.tab === 'melody'); press('tabChords', settings.tab === 'chords'); press('tabSongs', settings.tab === 'songs');
  $('songPlay').textContent = song.playing ? 'Pause' : 'Start';
  for (const lv of ['simple', 'medium', 'hard']) press('lv-' + lv, settings.level === lv);
}

// Levels apply to the practice progressions, not to songs; only your own songs can be edited.
function syncSong() {
  $('editSong').hidden = settings.tab !== 'songs';
  $('editSong').textContent = lesson().mine ? 'Edit song' : 'Make my own copy';
  $('levels').hidden = settings.tab !== 'chords';
}

function fillLessons() {
  const list = tabLessons(), groups = [...new Set(list.map((l) => l.group))];
  $('lesson').replaceChildren(...groups.map((name) => {
    const og = document.createElement('optgroup');
    og.label = name;
    og.append(...list.filter((l) => l.group === name).map((l) => new Option(l.title, l.base)));
    return og;
  }));
  if (settings.tab === 'songs') {
    const og = document.createElement('optgroup');
    og.label = 'New';
    og.append(new Option('Add a song…', '+add'));
    $('lesson').append(og);
  }
  $('lesson').value = lesson().base;
  syncSong();
  const songs = settings.tab === 'songs';
  $('chordBelt').hidden = settings.tab === 'melody';
  $('chordBelt').classList.toggle('song', songs);
  $('fret').hidden = songs; $('bars').hidden = songs; $('transport').hidden = songs; $('legend').hidden = songs;
  $('songBar').hidden = !songs;
  $('lessonLabel').textContent = songs ? 'Song' : settings.tab === 'chords' ? 'Progression' : 'Lesson';
  $('legendNow').textContent = settings.tab === 'chords' ? 'Strum now' : 'Play now';
}

// ---------- the Songs tab ----------
// No listening and no beat here: the words, chords and any bits of melody
// simply scroll past a marker at a speed the player sets, like a teleprompter.
const SONG_WORDS = '500 30px ui-serif, Georgia, serif', SONG_CHORD = '700 19px system-ui, sans-serif';
const SONG_BEAT = 84;                                              // width of one beat of melody
const song = { x: 0, playing: false, last: 0, at: -1, of: null, layout: null };

// Where each item sits along the belt. A chord takes as much room as its words
// need; a melody note takes room in proportion to how long it lasts.
function songLayout(canvas) {
  const L = lesson();
  if (song.of === L && song.layout) return song.layout;
  const g = canvas.getContext('2d');
  let x = 0;
  const xs = L.items.map((it, i) => {
    if (i && it.line) x += 56;                                   // a gap where the sheet starts a new line
    if (it.type === 'note') { x += it.gap * SONG_BEAT; const here = x; x += it.beats * SONG_BEAT; return here; }
    const here = x;
    g.font = SONG_WORDS; const words = g.measureText(it.lyric || '').width + 14;
    g.font = SONG_CHORD; const name = g.measureText(it.name || '').width + 22;
    x += Math.max(it.lyric ? 0 : 70, words, name);
    return here;
  });
  song.of = L; song.layout = { xs, total: x };
  return song.layout;
}

const songIndex = (layout) => { let i = -1; while (i + 1 < layout.xs.length && layout.xs[i + 1] <= song.x + 1) i++; return i; };

function songJump(step) {
  const layout = songLayout($('chordBelt')), i = songIndex(layout);
  if (!layout.xs.length) return;
  const to = Math.max(0, Math.min(layout.xs.length - 1, step < 0 && song.x - layout.xs[Math.max(0, i)] > 12 ? i : i + step));
  song.x = layout.xs[to]; song.at = to - 1;
}

function stepSong() {
  const layout = songLayout($('chordBelt')), now = performance.now();
  if (song.playing) {
    song.x += (Math.min(250, now - song.last) / 1000) * (settings.songSpeed * 1.6);   // 50 on the slider is 80 px a second
    if (song.x >= layout.total) { song.x = layout.total; song.playing = false; syncButtons(); }
  }
  song.last = now;
  const i = songIndex(layout), it = lesson().items[i];
  if (i > song.at && song.playing && settings.songSound && it && it.notes.length && ctx && ctx.state === 'running') pluck(it, ctx.currentTime + 0.02);
  song.at = i;
}

// The words are the main thing; each chord name sits above the word it changes
// on. A stretch of melody shows as four strings with fret numbers.
function drawSongBelt() {
  const { g, w, h } = fit($('chordBelt'));
  if (!w) return;
  const L = lesson(), layout = songLayout($('chordBelt')), cur = songIndex(layout);
  const playX = Math.max(60, Math.round(w * 0.18));
  const lanes = laneOrder(), laneY = (str) => 84 + lanes.indexOf(str) * 14;
  g.textBaseline = 'middle'; g.textAlign = 'left';
  g.fillStyle = colors.belt; box(g, 0, 26, w, h - 30, 12); g.fill();
  g.fillStyle = colors['now-bg']; box(g, playX - 10, 30, 6, h - 38, 3); g.fill();
  g.strokeStyle = colors['now-line']; g.lineWidth = 1.5; g.stroke();
  L.items.forEach((it, i) => {
    const x = playX + layout.xs[i] - song.x, end = playX + (i + 1 < layout.xs.length ? layout.xs[i + 1] : layout.total) - song.x;
    if (end < -40 || x - 120 > w) return;
    if (i && it.line) { g.strokeStyle = colors['line-strong']; g.lineWidth = 1; g.beginPath(); g.moveTo(x - 28, 40); g.lineTo(x - 28, h - 14); g.stroke(); }
    const head = [it.section && it.section.toUpperCase(), it.memo].filter(Boolean).join('  ·  ');
    if (head) { g.font = '600 12px system-ui, sans-serif'; g.fillStyle = it.memo ? colors.text : colors.muted; g.fillText(head, x, 14); }
    g.font = SONG_CHORD;
    g.fillStyle = i < cur ? colors.muted : i === cur ? colors['now-line'] : colors.accent;
    if (it.name) g.fillText(it.name, x, it.type === 'note' ? 52 : 56);
    if (it.type === 'note') {
      const from = x - it.gap * SONG_BEAT - (it.line ? 0 : 0), to = x + it.beats * SONG_BEAT;
      g.strokeStyle = colors['line-strong']; g.lineWidth = 1;
      for (const str of lanes) { g.beginPath(); g.moveTo(from - (it.line || it.bar ? 12 : 0), laneY(str)); g.lineTo(to, laneY(str)); g.stroke(); }
      if (it.line) { g.font = '600 10px system-ui, sans-serif'; g.fillStyle = colors.muted; for (const str of lanes) g.fillText(str, from - 24, laneY(str)); }
      if (it.bar) { g.beginPath(); g.moveTo(from - 12, laneY(lanes[0])); g.lineTo(from - 12, laneY(lanes[3])); g.stroke(); }
      for (const n of it.notes) {
        const label = String(n.f) + (n.h ? '°' : '');
        g.font = `700 ${i === cur ? 16 : 14}px system-ui, sans-serif`;
        const tw = g.measureText(label).width;
        g.fillStyle = i === cur ? colors['now-bg'] : colors.belt; g.fillRect(x - 2, laneY(n.s) - 8, tw + 6, 16);
        g.fillStyle = i < cur ? colors.muted : i === cur ? colors['now-text'] : colors.text;
        g.fillText(label, x + 1, laneY(n.s) + 1);
      }
    } else if (it.lyric) {
      g.font = SONG_WORDS;
      g.fillStyle = i < cur ? colors.muted : colors.text;
      g.fillText(it.lyric, x, 104);
    }
  });
}

// The chord in force and the next few different ones, as diagrams, with the
// latest note to yourself (strumming, picking) underneath.
function drawSongBoard() {
  const { g, w, h } = fit($('belt'));
  const L = lesson(), cur = Math.max(0, songIndex(songLayout($('chordBelt'))));
  g.textBaseline = 'middle'; g.textAlign = 'left';
  let now = null, memo = '';
  for (let i = 0; i <= cur && i < L.items.length; i++) { if (L.items[i].name) now = L.items[i]; if (L.items[i].memo) memo = L.items[i].memo; }
  const shape = (it) => ({ notes: it.type === 'chord' ? it.notes : (CHORDS[it.name] ? songItems(readSheet(`[${it.name}]`))[0].notes : []) });
  g.font = '12px system-ui, sans-serif'; g.fillStyle = colors.muted; g.fillText('Now', 28, 20);
  if (now) {
    g.font = '600 34px ui-serif, Georgia, serif'; g.fillStyle = colors['now-line']; g.fillText(now.name, 28, 50);
    if (shape(now).notes.length) diagram(g, shape(now), 40, 96, 90, 104, true);
  }
  // Coming up: each change of chord, not each repeat.
  const coming = [];
  for (let i = cur + 1; i < L.items.length && coming.length < 5; i++) {
    const last = coming.length ? coming[coming.length - 1] : now;
    if (L.items[i].name && (!last || L.items[i].name !== last.name)) coming.push(L.items[i]);
  }
  const x0 = 200, step = Math.max(92, Math.min(130, (w - x0 - 10) / Math.max(1, Math.min(5, coming.length))));
  g.font = '12px system-ui, sans-serif'; g.fillStyle = colors.muted;
  if (coming.length) g.fillText('Coming up', x0, 20);
  coming.forEach((c, k) => {
    const x = x0 + k * step;
    if (x + 70 > w) return;
    g.font = '600 20px ui-serif, Georgia, serif'; g.fillStyle = colors.text; g.fillText(c.name, x, 50);
    if (shape(c).notes.length) diagram(g, shape(c), x + 8, 106, 56, 72, false);
  });
  if (memo) {
    g.font = 'italic 15px ui-serif, Georgia, serif'; g.fillStyle = colors.text;
    let text = memo;
    while (text.length > 4 && g.measureText(text).width > w - 56) text = text.slice(0, -2);
    g.fillText(text === memo ? text : text + '…', 28, h - 16);
  }
}

// ---------- editing songs ----------
let editing = null, sheet = null;
const cleanTitle = (t) => t.replace(/[^A-Za-z0-9 _\-',()&.!]/g, '').replace(/^[^A-Za-z0-9]+/, '').replace(/[. ]+$/, '').trim();

function songView(arrange) {
  $('arrange').hidden = !arrange; $('textView').hidden = arrange;
  $('viewArrange').setAttribute('aria-pressed', String(arrange)); $('viewText').setAttribute('aria-pressed', String(!arrange));
  if (arrange) sheet.load();
}

function openSong(sng, copyOf) {
  editing = sng || null;
  $('songTitle').value = sng ? sng.title : copyOf ? cleanTitle(copyOf.title.replace(/\(.*\)/, '')) : '';
  $('songText').value = sng ? sng.text : copyOf ? copyOf.text : '';
  $('songDelete').hidden = !sng;
  songPreview();
  $('songDlg').showModal();
  songView(!!$('songText').value.trim());
}

function songPreview() {
  const items = songItems(readSheet($('songText').value));
  const chords = items.filter((it) => it.type === 'chord' && it.name), notes = items.filter((it) => it.type === 'note');
  const unknown = [...new Set(chords.filter((it) => !CHORDS[it.name]).map((it) => it.name))];
  $('songInfo').textContent = !$('songText').value.trim() ? '' :
    `${chords.length} chord${chords.length === 1 ? '' : 's'}` + (notes.length ? `, ${notes.length} melody note${notes.length === 1 ? '' : 's'}` : '') + '.'
    + (unknown.length ? ` No shape for ${unknown.join(', ')}: shown by name only.` : '');
}

async function refreshSongs(pick) {
  await loadLocal();
  if (pick) { settings.tab = 'songs'; settings.songLesson = pick; }
  fillLessons(); fillBars(); changed();
}

async function saveSong(e) {
  e.preventDefault();
  const title = cleanTitle($('songTitle').value) || 'My song', text = $('songText').value;
  const say = (m) => { $('songInfo').textContent = m; };
  if (!songItems(readSheet(text)).length) return say('Nothing to save yet. Type the words, with chord names in brackets like [C] or (Am).');
  if ((!editing || editing.name !== title) && mySongs.some((x) => x.name.toLowerCase() === title.toLowerCase())) return say('There is already a song with that title. Choose another title.');
  try {
    const r = await songApi(title, 'PUT', text);
    if (!r.ok) return say(`Could not save: ${await r.text() || r.status}`);
    if (editing && editing.name !== title) await songApi(editing.name, 'DELETE');
  } catch { return say('Could not save: the app on this computer is not answering. Is it still running?'); }
  $('songDlg').close();
  refreshSongs(`file:${title}`);
}

async function deleteSong() {
  if (!editing || !confirm(`Remove "${editing.title}"? The file moves to the "deleted" folder inside my-songs.`)) return;
  try { await songApi(editing.name, 'DELETE'); } catch { $('songInfo').textContent = 'Could not remove it: the app on this computer is not answering.'; return; }
  $('songDlg').close();
  refreshSongs();
}

function fillBars() {
  const L = lesson();
  settings.from = Math.min(Math.max(1, settings.from), L.barCount);
  settings.to = Math.min(Math.max(settings.from, settings.to), L.barCount);
  for (const [id, value] of [['fromBar', settings.from], ['toBar', settings.to]]) {
    $(id).replaceChildren(...Array.from({ length: L.barCount }, (_, i) => new Option(String(L.firstBar + i), String(i + 1))));
    $(id).value = String(value);
  }
}

function changed(resetRun = true) {
  save();
  if (resetRun) { run = null; loadPitches(); setStatus(lesson().note); song.x = 0; song.at = -1; song.playing = false; song.of = null; }
  $('speedOut').textContent = `${settings.speed}%`;
  syncButtons();
}

function init() {
  readColors();
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', readColors);

  fillLessons();
  $('speed').value = settings.speed;
  $('loop').checked = settings.loop;
  $('click').checked = settings.click;
  $('a4').value = settings.a4;
  fillBars();

  $('lesson').onchange = () => {
    if ($('lesson').value === '+add') { $('lesson').value = lesson().base; openSong(null); return; }
    settings[lessonKey()] = $('lesson').value; syncSong(); settings.from = 1; settings.to = 999; fillBars(); changed(); };
  $('fromBar').onchange = () => { settings.from = +$('fromBar').value; if (settings.to < settings.from) settings.to = settings.from; fillBars(); changed(); };
  $('toBar').onchange = () => { settings.to = +$('toBar').value; if (settings.from > settings.to) settings.from = settings.to; fillBars(); changed(); };
  $('speed').oninput = () => { settings.speed = +$('speed').value; changed(); };
  $('loop').onchange = () => { settings.loop = $('loop').checked; changed(false); };
  $('click').onchange = () => { settings.click = $('click').checked; changed(false); };
  $('modeWait').onclick = () => { settings.mode = 'wait'; changed(); };
  $('modeTempo').onclick = () => { settings.mode = 'tempo'; changed(); };
  for (const [id, tab] of [['tabMelody', 'melody'], ['tabChords', 'chords'], ['tabSongs', 'songs']]) {
    $(id).onclick = () => { settings.tab = tab; settings.from = 1; settings.to = 999; fillLessons(); fillBars(); changed(); };
  }
  for (const lv of ['simple', 'medium', 'hard']) {
    $('lv-' + lv).onclick = () => { settings.level = lv; settings.from = 1; settings.to = 999; fillBars(); changed(); };
  }
  $('editSong').onclick = () => { const mine = mySongs.find((x) => x.id === lesson().base); openSong(mine, mine ? null : lesson()); };
  $('songText').oninput = songPreview;
  sheet = sheetEditor($('sheet'), $('songText'));
  $('viewArrange').onclick = () => songView(true);
  $('viewText').onclick = () => songView(false);
  $('addNote').onclick = () => sheet.insert('note');
  $('addTab').onclick = () => sheet.insert('tab');
  $('addHeading').onclick = () => sheet.insert('heading');
  $('chordNames').replaceChildren(...Object.keys(CHORDS).map((name) => new Option(name)));
  $('songPlay').onclick = async () => {
    if (!song.playing && settings.songSound) await ensureAudio();
    if (!song.playing && song.x >= songLayout($('chordBelt')).total) song.x = 0;
    song.playing = !song.playing; song.last = performance.now(); syncButtons();
  };
  $('songRestart').onclick = () => { song.x = 0; song.at = -1; };
  $('songBack').onclick = () => songJump(-1);
  $('songNext').onclick = () => songJump(1);
  $('songSpeed').value = settings.songSpeed;
  $('songSpeed').oninput = () => { settings.songSpeed = +$('songSpeed').value; save(); };
  $('songSound').checked = settings.songSound;
  $('songSound').onchange = () => { settings.songSound = $('songSound').checked; save(); if (settings.songSound) ensureAudio(); };
  $('songSave').onclick = saveSong;
  $('songDelete').onclick = deleteSong;
  $('gHigh').onclick = () => { settings.lowG = false; changed(); };
  $('gLow').onclick = () => { settings.lowG = true; changed(); };
  $('aTop').onclick = () => { settings.gTop = false; changed(false); };
  $('gTop').onclick = () => { settings.gTop = true; changed(false); };
  $('a4').onchange = () => { if (+$('a4').value) setReference(+$('a4').value); };
  $('startBtn').onclick = () => (run && !run.done ? stop('Stopped.') : start(false));
  $('listenBtn').onclick = () => start(true);
  // The tuner and the settings live in their own panels, off the main screen.
  $('tunerBtn').onclick = () => { $('tunerDlg').showModal(); enableMic(); };
  $('settingsBtn').onclick = () => $('settingsDlg').showModal();
  for (const d of document.querySelectorAll('dialog')) {
    d.addEventListener('click', (e) => { if (e.target === d) d.close(); });   // click outside closes
  }

  $('version').textContent = 'v19';
  changed();
  requestAnimationFrame(frame);
  // The Songs tab appears only when this computer's songs folder answers.
  loadLocal().then((ok) => {
    if (!ok) return;
    $('tabSongs').hidden = false;
    if (wantedTab === 'songs') { settings.tab = 'songs'; fillLessons(); fillBars(); changed(); }
  });
}

init();
