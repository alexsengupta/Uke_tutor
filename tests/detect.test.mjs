// Run with: node tests/detect.test.mjs
// Feeds synthetic plucked notes through the listening engine.
import { Listener, detectPitch, midiToFreq } from '../js/detect.js';
import { LESSONS, semitones } from '../js/songs.js';

// Fixed seed so runs are repeatable.
let seed = 12345;
const rand = () => { seed = (seed + 0x6D2B79F5) | 0; let x = Math.imul(seed ^ (seed >>> 15), 1 | seed); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
const SR = 48000, HOP = 800, SIZE = 8192;
const BASE = { A: 69, E: 64, C: 60, G: 67 };
const DETUNE = { A: 0, E: 3, C: -2, G: 5 }; // cents, strings are never perfectly in tune
const midi = (n, lowG) => (n.s === 'G' && lowG ? 55 : BASE[n.s]) + semitones(n);

function render(events, gap, shift = 0, lowG = false) {
  const lead = 0.5;
  const out = new Float32Array(Math.ceil((lead + events.length * gap + 1) * SR));
  // A string that is plucked again stops its previous note, as on a real
  // instrument; each pluck starts at an arbitrary phase.
  const stop = {};
  for (let k = events.length - 1; k >= 0; k--) {
    const start = Math.floor((lead + k * gap) * SR);
    for (const n of events[k].notes) {
      const end = stop[n.s] ?? out.length;
      stop[n.s] = start;
      const f = midiToFreq(midi(n, lowG) + shift) * Math.pow(2, DETUNE[n.s] / 1200);
      const ph = rand() * 6.283;
      for (let i = start; i < end; i++) {
        const t = (i - start) / SR;
        const env = 0.15 * Math.exp(-t / 0.35) * Math.min(1, t / 0.002);
        out[i] += env * (Math.sin(2 * Math.PI * f * t + ph) + 0.5 * Math.sin(4 * Math.PI * f * t + ph) + 0.25 * Math.sin(6 * Math.PI * f * t + ph));
      }
      // The pluck itself: a few milliseconds of finger noise against the string.
      for (let i = start; i < Math.min(end, start + 0.012 * SR); i++) out[i] += 0.06 * (rand() * 2 - 1) * Math.exp(-(i - start) / (0.004 * SR));
    }
  }
  for (let i = 0; i < out.length; i++) out[i] += (rand() - 0.5) * 0.002;
  return { out, lead };
}

function follow(events, signal, lowG = false, gap = 0.6, strict = false) {
  let notBefore = -Infinity;
  const L = new Listener(SR, SIZE);
  const freqs = [];
  const exp = (ev, before) => ev.notes.map((n) => {
    const m = midi(n, lowG), f = midiToFreq(m);
    const rep = before.some((e) => e.notes.some((p) => midi(p, lowG) === m));
    return { freqs: [f, 2 * f], repeat: rep, must: strict && before.length > 0 && !rep };
  });
  const all = events.map((ev, i) => exp(ev, events.slice(Math.max(0, i - 1), i)));
  all.flat().forEach((e) => freqs.push(...e.freqs));
  L.setPitches(freqs);
  const expected = all.map((ev) => ev.map((e) => ({ idx: e.freqs.map((f) => L.indexOf(f)), repeat: e.repeat, must: e.must })));
  const accepted = [];
  let idx = 0;
  for (let end = SIZE + 1; end <= signal.length; end += HOP) {
    L.process(signal.subarray(end - SIZE - 1, end), end / SR);
    if (idx < events.length) {
      const r = L.check(expected[idx], notBefore);
      if (r) { L.consume(); notBefore = r.onsetTime + Math.min(0.3, 0.5 * gap); accepted.push({ at: end / SR, onset: r.onsetTime }); idx++; }
    }
  }
  return accepted;
}

let failed = 0;
const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`);
  if (!ok) failed++;
};

for (const lowG of [false, true]) {
  // Whole pieces repeat their parts, so the parts alone are tested.
  for (const lesson of LESSONS.filter((l) => l.group === 'Exercises' || l.id.includes('-'))) {
    const strict = lesson.kind === 'chords';
    for (const gap of [0.6, 0.33]) {
      const { out, lead } = render(lesson.events, gap, 0, lowG);
      const acc = follow(lesson.events, out, lowG, gap, strict);
      const n = lesson.events.length;
      if (acc.length !== n || process.env.V) console.log(acc.map((a, k) => `${k}:${((a.onset - lead - k * gap) * 1000).toFixed(0)}`).join(" "));
      const worst = Math.max(...acc.map((a, k) => Math.abs(a.onset - (lead + k * gap))));
      check(`${lesson.id} ${lowG ? 'low G' : 'high G'} gap ${gap}s: all notes followed`,
        acc.length === n && worst < 0.06, `${acc.length}/${n}, worst onset error ${(worst * 1000).toFixed(0)} ms`);
    }
  }
}

for (const shift of [1, -1, 2]) {
  const lesson = LESSONS.find((l) => l.id === 'open');
  const { out } = render(lesson.events, 0.6, shift);
  const acc = follow(lesson.events, out);
  check(`open strings played ${shift > 0 ? '+' : ''}${shift} semitone: first note not accepted`, acc.length === 0, `${acc.length} accepted`);
}

// Four-string chords: forgiving of one weak string, not of a wrong chord.
{
  const N = (str) => str.split(' ').map((x) => ({ s: x[0], f: +x.slice(1) }));
  const first = { notes: N('E0') }, chord = { notes: N('A2 E1 C2 G0') };
  const want = [first, chord];
  const play = (notes) => follow(want, render([first, { notes: N(notes) }], 1.0).out, false, 1.0).length;
  check('chord, all four strings: accepted', play('A2 E1 C2 G0') === 2);
  check('chord, one string muted: accepted', play('A2 E1 G0') === 2);
  check('chord, two strings only: not accepted', play('A2 G0') === 1);
  check('chord, every string one fret high: not accepted', play('A3 E2 C3 G1') === 1);
  const retry = follow(want, render([first, { notes: N('A2 G0') }, { notes: N('A2 E1 C2 G0') }, { notes: N('A2 E1 C2 G0') }], 1.0).out, false, 1.0);
  check('chord fumbled, then strummed again: accepted on the second try', retry.length === 2 && retry[1].onset > 2.4 && retry[1].onset < 2.6, retry.map((r) => r.onset.toFixed(2)).join(' '));
}

// Chords tab: a change only counts if the new chord is really the one played.
{
  const by = (id) => LESSONS.find((l) => l.id === id + '-simple').events;
  const ch = (name) => by('chords-C-Am-F-G').concat(by('chords-G-Em-C-D'), by('chords-Dm-G7-C-C'), by('chords-F-Bb-C7-F')).find((e) => e.chord === name);
  for (const [want, played] of [['C Am', 'C C'], ['Am C', 'Am Am'], ['Am F', 'Am Am'], ['F G', 'F F'], ['C F', 'C Am'], ['Dm G7', 'Dm Dm'], ['G Em', 'G G']]) {
    for (const lowG of [false, true]) {
      const w = want.split(' ').map(ch), p = played.split(' ').map(ch);
      const n = follow(w, render(p, 1.2, 0, lowG).out, lowG, 1.2, true).length;
      check(`chords ${want}, played ${played}${lowG ? ' (low G)' : ''}: change not accepted`, n === 1, `${n} accepted`);
    }
  }
}

for (const m of [55, 60, 64, 67, 69, 81]) {
  const f = midiToFreq(m);
  const buf = new Float32Array(4096);
  for (let i = 0; i < buf.length; i++) buf[i] = 0.2 * (Math.sin(2 * Math.PI * f * i / SR) + 0.4 * Math.sin(4 * Math.PI * f * i / SR));
  const got = detectPitch(buf, SR);
  const cents = got ? 1200 * Math.log2(got / f) : NaN;
  check(`tuner reads midi ${m}`, Math.abs(cents) < 3, `${cents.toFixed(1)} cents off`);
}

process.exit(failed ? 1 : 0);
