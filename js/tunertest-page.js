// Tuner test page: records each open string and a speaker tone, analyses
// them, and writes a report. Add ?selftest to the address to feed generated
// notes through the same path in place of the microphone.
import { analyseNote, nearestNote, cents } from './tunertest.js?v=t2';
import { pluckWave } from './synth.js?v=t2';

const $ = (id) => document.getElementById(id);
const SELFTEST = new URLSearchParams(location.search).has('selftest');
const STRINGS = ['G', 'C', 'E', 'A'];
const TAKE = 2.3;                    // seconds recorded per note
const fmt = (c) => (c === null || !isFinite(c) ? '  n/a' : (c >= 0 ? '+' : '') + c.toFixed(1));

let ctx, input, track = null;
let store, filled, sampleCount, firstAt, lastAt, floor, recent, wantOnset, onsetAt;
let results, tone, cancelled = 0, peakRms = 0, lastPeak = 0;

const say = (text, hint = '') => { $('prompt').textContent = text; $('hint').textContent = hint; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function setup() {
  ctx = new (window.AudioContext || window.webkitAudioContext)();
  input = ctx.createGain();
  if (!SELFTEST) {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    });
    track = stream.getAudioTracks()[0];
    ctx.createMediaStreamSource(stream).connect(input);
  }
  store = new Float32Array(Math.round(ctx.sampleRate * 60));
  filled = 0; sampleCount = 0; firstAt = null; floor = null; recent = [];
  const tap = ctx.createScriptProcessor(2048, 1, 1), mute = ctx.createGain();
  mute.gain.value = 0;
  tap.onaudioprocess = (e) => {
    const x = e.inputBuffer.getChannelData(0), now = performance.now();
    if (firstAt === null) firstAt = now; else sampleCount += x.length;
    lastAt = now;
    if (filled + x.length > store.length) filled = 0;       // wrap; a take is far shorter than the store
    store.set(x, filled);
    let s = 0;
    for (let i = 0; i < x.length; i++) s += x[i] * x[i];
    const rms = Math.sqrt(s / x.length);
    $('level').style.width = Math.min(100, Math.sqrt(rms) * 220) + '%';
    if (rms > peakRms) peakRms = rms;
    // A pluck: clearly louder than the room and than the last third of a second.
    const before = recent.length ? recent.reduce((a, b) => a + b, 0) / recent.length : 0;
    if (wantOnset && onsetAt === null && rms > Math.max(0.0015, 5 * (floor ?? 0)) && rms > 2.5 * before) onsetAt = filled;
    recent.push(rms); if (recent.length > 7) recent.shift();
    filled += x.length;
  };
  input.connect(tap).connect(mute).connect(ctx.destination);
  if (ctx.state !== 'running') await ctx.resume();
}

// Wait for a pluck, then return the samples from just before it for TAKE seconds.
async function take(run, timeout = 30) {
  onsetAt = null; wantOnset = true; peakRms = 0;
  const t0 = performance.now();
  while (onsetAt === null) {
    if (run !== cancelled || performance.now() - t0 > timeout * 1000) { wantOnset = false; return null; }
    await sleep(30);
  }
  wantOnset = false;
  const start = onsetAt, need = Math.round(TAKE * ctx.sampleRate);
  while (filled - start < need && filled >= start) { if (run !== cancelled) return null; await sleep(30); }
  lastPeak = peakRms;
  return store.slice(start, start + need);
}

function play(freq, seconds, kind) {
  const at = ctx.currentTime + 0.05, g = ctx.createGain();
  let src;
  if (kind === 'pluck') {
    const data = pluckWave(freq, ctx.sampleRate, seconds);
    const b = ctx.createBuffer(1, data.length, ctx.sampleRate);
    b.getChannelData(0).set(data);
    src = ctx.createBufferSource(); src.buffer = b; g.gain.value = 0.4;
  } else {
    src = ctx.createOscillator(); src.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(0.25, at + 0.03);
    g.gain.setValueAtTime(0.25, at + seconds - 0.1); g.gain.exponentialRampToValueAtTime(0.0001, at + seconds);
  }
  src.connect(g); g.connect(ctx.destination);
  if (SELFTEST) g.connect(input);
  src.start(at); src.stop(at + seconds + 0.05);
}

function addRow(label, r) {
  const tr = document.createElement('tr');
  const cell = (t) => { const td = document.createElement('td'); td.textContent = t; tr.appendChild(td); };
  cell(label);
  if (!r || !r.note) { cell('not heard'); cell('–'); cell('–'); }
  else {
    const c = cents(r.spectral, r.note.freq);
    cell(`${r.note.name} (${r.spectral.toFixed(2)} Hz)`);
    cell(Math.abs(c) < 3 ? 'in tune' : `${Math.abs(c).toFixed(0)} hundredths of a fret ${c > 0 ? 'sharp' : 'flat'}`);
    const st = r.stages.filter((s) => s.base).map((s) => cents(s.base, r.note.freq));
    const drift = st.length > 1 ? st[st.length - 1] - st[0] : 0;
    cell(st.length < 2 ? 'too short to tell' : Math.abs(drift) < 3 ? 'yes' : `drifts ${Math.abs(drift).toFixed(0)} ${drift < 0 ? 'down' : 'up'}`);
  }
  $('rows').appendChild(tr);
}

function report() {
  const L = [];
  const rate = sampleCount / ((lastAt - firstAt) / 1000);
  L.push('TUNER TEST REPORT' + (SELFTEST ? ' (generated notes, not a microphone)' : ''));
  L.push(`browser: ${navigator.userAgent}`);
  L.push(`audio clock: ${ctx.sampleRate} Hz nominal; ${rate.toFixed(1)} Hz measured against the wall clock (${fmt(cents(rate, ctx.sampleRate))} cents)`);
  if (track) {
    const s = track.getSettings();
    L.push(`microphone: "${track.label}" rate=${s.sampleRate} channels=${s.channelCount} echoCancellation=${s.echoCancellation} noiseSuppression=${s.noiseSuppression} autoGainControl=${s.autoGainControl}`);
  }
  L.push(`room noise level: ${floor === null ? 'n/a' : floor.toFixed(4)}`);
  L.push(`trainer settings: ${localStorage.getItem('uke-settings')}`);
  L.push('');
  L.push('All figures are cents (hundredths of a fret) relative to the nearest note at A = 440.');
  L.push('spectral = long-window spectrum peak; base = app\'s current tuner method; whole = app\'s first tuner method.');
  for (const { label, r } of results) {
    L.push('');
    if (!r || !r.note) { L.push(`${label}: not heard${r && r.peak ? ` (a sound was recorded, loudest level ${r.peak.toFixed(4)}, but no steady pitch found)` : ''}`); continue; }
    const ref = r.note.freq;
    L.push(`${label}: ${r.note.name}  spectral ${r.spectral.toFixed(3)} Hz = ${fmt(cents(r.spectral, ref))}${r.peak ? `  loudest level ${r.peak.toFixed(4)}` : ''}`);
    for (const s of r.stages) {
      L.push(`  ${s.label.padEnd(6)} ${s.from.toFixed(1)}-${s.to.toFixed(1)}s  base ${fmt(s.base ? cents(s.base, ref) : null)}   whole ${fmt(s.whole ? cents(s.whole, ref) : null)}`);
    }
    L.push('  overtones (number: cents sharp of exact multiple, level in dB): ' +
      r.partials.slice(1).map((p) => `${p.k}: ${fmt(p.sharp)}, ${p.level.toFixed(0)}`).join(' | '));
  }
  const heard = results.filter((x) => x.r && x.r.note && x.label.startsWith('Open'));
  if (heard.length) {
    const offs = heard.map((x) => cents(x.r.spectral, x.r.note.freq));
    const mean = offs.reduce((a, b) => a + b, 0) / offs.length;
    L.push('');
    L.push(`strings: mean ${fmt(mean)} cents, spread ${(Math.max(...offs) - Math.min(...offs)).toFixed(1)}; implies A = ${(440 * Math.pow(2, mean / 1200)).toFixed(1)} Hz`);
    $('summary').textContent = `On average the strings are ${Math.abs(mean).toFixed(0)} hundredths of a fret ${mean > 0 ? 'sharp' : 'flat'} of standard pitch, which is what a tuner set to A = ${(440 * Math.pow(2, mean / 1200)).toFixed(0)} would give.`;
  }
  $('report').value = L.join('\n');
  $('copy').disabled = false;
}

async function runTest() {
  const run = ++cancelled;
  $('start').hidden = true; $('redo').hidden = false;
  $('rows').textContent = ''; $('summary').textContent = ''; $('report').value = ''; $('copy').disabled = true; $('copied').textContent = '';
  results = [];
  try {
    if (!ctx) { say('Waiting for the microphone…'); await setup(); }
  } catch (err) {
    say('Could not use the microphone.', String(err.message || err)); $('start').hidden = false; return;
  }
  say('Stay quiet for a moment…', 'Measuring the room.');
  await sleep(1500);
  floor = [...recent].sort((a, b) => a - b)[recent.length >> 1] ?? 0;

  for (const s of STRINGS) {
    if (run !== cancelled) return;
    say(`Pluck the open ${s} string once, and let it ring.`, 'Touch nothing else until the prompt changes.');
    if (SELFTEST) setTimeout(() => play({ G: 392, C: 261.63, E: 329.63, A: 440 }[s] * Math.pow(2, 14 / 1200), TAKE + 0.3, 'pluck'), 300);
    const x = await take(run);
    if (run !== cancelled) return;
    const r = x ? analyseNote(x, ctx.sampleRate) : null;
    if (r) r.peak = lastPeak;
    results.push({ label: `Open ${s} string`, r });
    addRow(`Open ${s}`, r);
    say(r && r.note ? `Got it: ${r.note.name}.` : `Did not hear the ${s} string.`, 'Rest your hand on the strings to stop them.');
    await sleep(1800);
  }

  if (run !== cancelled) return;
  say('Now hands off: the laptop will play a tone.', 'This checks the microphone itself. It lasts three seconds.');
  await sleep(1500);
  play(440, 3, 'tone');
  const x = await take(run, 5);
  if (run !== cancelled) return;
  tone = x ? analyseNote(x, ctx.sampleRate) : null;
  results.push({ label: 'Speaker tone at exactly 440 Hz, heard through the microphone', r: tone });
  addRow('Speaker tone (440)', tone);
  await sleep(600);
  report();
  say('Finished.', 'Press "Copy the full report" and paste it into the chat.');
}

$('start').onclick = runTest;
$('redo').onclick = runTest;
$('copy').onclick = async () => {
  $('report').select();
  try { await navigator.clipboard.writeText($('report').value); $('copied').textContent = 'Copied.'; }
  catch { $('copied').textContent = 'Press Cmd+C to copy the selected text.'; }
};
