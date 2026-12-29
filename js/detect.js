// Listening engine. Pure functions over sample buffers, so it can be tested
// without a browser.
//
// The approach is to verify, not transcribe: the app knows which pitches it
// expects next, so it only asks "was something just plucked, and are the
// expected pitches now present and louder than before the pluck?".

export const midiToFreq = (m) => 440 * Math.pow(2, (m - 69) / 12);

export function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      let tmp = re[i]; re[i] = re[j]; re[j] = tmp;
      tmp = im[i]; im[i] = im[j]; im[j] = tmp;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k, b = a + len / 2;
        const xr = re[b] * cr - im[b] * ci;
        const xi = re[b] * ci + im[b] * cr;
        re[b] = re[a] - xr; im[b] = im[a] - xi;
        re[a] += xr; im[a] += xi;
        const ncr = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = ncr;
      }
    }
  }
}

const SHORT = 1024;      // samples used for pluck (onset) detection
const RING = 4;          // frames of pitch history kept for "before the pluck"

export class Listener {
  constructor(sampleRate, size = 8192) {
    this.sr = sampleRate;
    this.size = size;
    this.win = new Float32Array(size);
    for (let i = 0; i < size; i++) this.win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size);
    this.re = new Float32Array(size);
    this.im = new Float32Array(size);
    this.loBin = Math.floor((150 * size) / sampleRate);
    this.hiBin = Math.ceil((2500 * size) / sampleRate);
    this.mags = new Float32Array(size / 2);
    this.absFloor = size * 0.0015;
    this.hist = [];
    this.lastOnset = -1;
    this.lastAccept = -1;
    this.env = 0;
    this.pending = null;
    this.t = 0;
    this.rms = 0;
    this.maxMag = 0;
    this.setPitches([]);
  }

  // Tell the listener which frequencies it will be asked about.
  setPitches(freqs) {
    this.index = new Map();
    this.ranges = [];
    this.freqs = [];
    for (const f of freqs) {
      const key = f.toFixed(2);
      if (this.index.has(key)) continue;
      this.index.set(key, this.ranges.length);
      this.freqs.push(f);
      const lo = (f * Math.pow(2, -30 / 1200) * this.size) / this.sr;
      const hi = (f * Math.pow(2, 30 / 1200) * this.size) / this.sr;
      const semi = Math.pow(2, 1 / 12);
      this.ranges.push([Math.round(lo), Math.round(hi),
        Math.round(lo / semi), Math.round(hi / semi), Math.round(lo * semi), Math.round(hi * semi)]);
    }
    const n = this.ranges.length;
    this.cur = new Float32Array(n);
    this.clear = new Uint8Array(n);
    this.ring = Array.from({ length: RING }, () => new Float32Array(n));
    this.pending = null;
  }

  indexOf(freq) {
    return this.index.get(freq.toFixed(2));
  }

  // Feed the most recent samples (at least `size` of them) and the time in
  // seconds at which the buffer ends.
  process(buf, t) {
    const N = this.size, off = buf.length - N;

    let plain = 0, diff = 0;
    for (let i = buf.length - SHORT; i < buf.length; i++) {
      plain += buf[i] * buf[i];
      const d = buf[i] - buf[i - 1];
      diff += d * d;
    }
    this.rms = Math.sqrt(plain / SHORT);
    const bright = Math.sqrt(diff / SHORT);

    for (let i = 0; i < N; i++) { this.re[i] = buf[off + i] * this.win[i]; this.im[i] = 0; }
    fft(this.re, this.im);
    let max = 0;
    for (let b = this.loBin; b <= this.hiBin; b++) {
      const m = Math.hypot(this.re[b], this.im[b]);
      this.mags[b] = m;
      if (m > max) max = m;
    }
    this.maxMag = max;

    // Rotate pitch history, oldest ends up in ring[0].
    const oldest = this.ring.shift();
    oldest.set(this.cur);
    this.ring.push(oldest);
    for (let p = 0; p < this.ranges.length; p++) {
      const [lo, hi, dLo, dHi, uLo, uHi] = this.ranges[p];
      let m = 0, nb = 0;
      for (let b = lo; b <= hi; b++) if (this.mags[b] > m) m = this.mags[b];
      for (let b = dLo; b <= Math.min(dHi, lo - 1); b++) if (this.mags[b] > nb) nb = this.mags[b];
      for (let b = Math.max(uLo, hi + 1); b <= uHi; b++) if (this.mags[b] > nb) nb = this.mags[b];
      this.cur[p] = m;
      // The pitch must stand clear of the notes a semitone either side, so a
      // wrong fret next door does not count.
      this.clear[p] = m > 1.15 * nb ? 1 : 0;
    }

    // Pluck detection: a jump in the brightness-weighted level within the
    // last 50 ms. Slower swells are strings beating, not plucks.
    this.hist.push({ t, v: bright });
    while (this.hist.length && t - this.hist[0].t > 0.15) this.hist.shift();
    let ref = Infinity;
    for (const h of this.hist) {
      const age = t - h.t;
      if (age > 0.001 && age <= 0.05 && h.v < ref) ref = h.v;
    }
    // Two strings on the same pitch beat against each other, and the swell
    // after a quiet point looks like a pluck. A real pluck is at least about
    // as loud as the slowly fading level that came before it.
    const env = this.env * Math.pow(0.5, Math.max(0, t - this.t) / 0.3);
    this.env = Math.max(bright, env);
    if (ref < Infinity && this.rms > 0.004 && bright > 1.3 * ref + 0.0005 && bright > 0.5 * env &&
        t - this.lastOnset > 0.12) {
      this.lastOnset = t;
      this.pending = { time: t - 0.015, snap: Float32Array.from(this.ring[0]), used: false };
    }
    this.t = t;
  }

  // expected: [{ idx: [pitch indexes, any of which counts], repeat: bool, must: bool }]
  // `repeat` marks a pitch that was also in the previous event, where the
  // string may still be ringing and no rise can be demanded.
  // `notBefore`: plucks earlier than this time cannot count (used to stop one
  // pluck being credited to two notes in a row).
  check(expected, notBefore = -Infinity) {
    if (!expected.length || this.rms < 0.003) return null;
    const t = this.t;
    const thr = Math.max(0.12 * this.maxMag, this.absFloor);
    const p = this.pending;
    // "Clear of the notes a semitone either side" cannot be asked of a pitch
    // whose neighbour is itself part of this chord (E and F together, say).
    const wanted = expected.flatMap((e) => e.idx.map((i) => this.freqs[i]));
    const clear = new Uint8Array(this.clear.length);
    for (const e of expected) for (const i of e.idx) {
      const paired = wanted.some((f) => { const c = Math.abs(1200 * Math.log2(f / this.freqs[i])); return c > 60 && c < 140; });
      clear[i] = this.clear[i] || paired ? 1 : 0;
    }
    if (p && !p.used && p.time >= notBefore && t - p.time >= 0.04 && t - p.time <= 0.45) {
      const fresh = (e) =>
        e.idx.some((i) => this.cur[i] > thr && clear[i] && (e.repeat || this.cur[i] > 1.35 * p.snap[i]));
      let ok;
      if (expected.length < 3) ok = expected.every(fresh);
      else {
        // Chords of three or four strings: one string may be weak, muted or
        // masked by the others, so all but one of the pitches is enough. The
        // strings also need not all be louder than before, because a chord
        // strummed a second time finds its own notes still ringing.
        const quiet = 0.6 * thr;
        const there = expected.filter((e) => e.idx.some((i) => this.cur[i] > quiet && clear[i])).length;
        const stuck = t - this.lastAccept > 1.5;
        // `must` marks the notes that tell this chord from the one before it
        // (the A in A minor after C). Those have to be there in their own
        // right, not as an overtone of another string.
        const told = expected.every((e) => !e.must || (this.cur[e.idx[0]] > quiet && clear[e.idx[0]]));
        ok = told && there >= expected.length - 1 && (stuck || expected.some(fresh));
      }
      if (ok) return { onsetTime: p.time };
    }
    // Fallback for a pluck that did not register as an onset: the expected
    // pitches have clearly appeared out of nowhere.
    if (t - this.lastAccept > 0.2 && t - 0.07 >= notBefore && expected.every((e) => !e.repeat)) {
      const old = this.ring[0];
      const ok = expected.every((e) =>
        e.idx.some((i) => this.cur[i] > 1.5 * thr && clear[i] && this.cur[i] > 2.5 * old[i] + this.absFloor));
      if (ok) return { onsetTime: t - 0.07 };
    }
    return null;
  }

  consume() {
    if (this.pending) this.pending.used = true;
    this.lastAccept = this.t;
  }
}

// Single-note pitch for the tuner (YIN). Returns Hz or null.
export function detectPitch(buf, sr, fmin = 150, fmax = 1200) {
  const N = 2048, off = buf.length - N;
  const tauMax = Math.min(Math.floor(sr / fmin), N / 2);
  const tauMin = Math.floor(sr / fmax);
  const W = N - tauMax;
  const d = new Float32Array(tauMax + 1);
  for (let tau = 1; tau <= tauMax; tau++) {
    let s = 0;
    for (let j = 0; j < W; j++) {
      const x = buf[off + j] - buf[off + j + tau];
      s += x * x;
    }
    d[tau] = s;
  }
  let run = 0;
  d[0] = 1;
  for (let tau = 1; tau <= tauMax; tau++) {
    run += d[tau];
    d[tau] = run > 0 ? (d[tau] * tau) / run : 1;
  }
  for (let tau = Math.max(2, tauMin); tau < tauMax; tau++) {
    if (d[tau] < 0.12) {
      while (tau + 1 < tauMax && d[tau + 1] < d[tau]) tau++;
      const a = d[tau - 1], b = d[tau], c = d[tau + 1];
      const denom = a - 2 * b + c;
      const shift = denom ? (0.5 * (a - c)) / denom : 0;
      return sr / (tau + shift);
    }
  }
  return null;
}

// Tuner pitch: the string's fundamental alone. A real string's overtones run slightly
// sharp of exact multiples, which pulls a whole-waveform estimate sharp; so find the
// pitch roughly, filter away everything above it, and measure again.
export function detectFundamental(buf, sr) {
  const f0 = detectPitch(buf, sr);
  if (!f0) return null;
  const w = Math.tan((Math.PI * Math.min(1.3 * f0, sr * 0.4)) / sr);
  const n = 1 / (1 + Math.SQRT2 * w + w * w);
  const b0 = w * w * n, b1 = 2 * b0, a1 = 2 * (w * w - 1) * n, a2 = (1 - Math.SQRT2 * w + w * w) * n;
  let y = Float32Array.from(buf);
  for (let pass = 0; pass < 2; pass++) {
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (let i = 0; i < y.length; i++) {
      const x = y[i], out = b0 * x + b1 * x1 + b0 * x2 - a1 * y1 - a2 * y2;
      x2 = x1; x1 = x; y2 = y1; y1 = out; y[i] = out;
    }
  }
  const f1 = detectPitch(y, sr);
  return f1 && Math.abs(Math.log2(f1 / f0)) < 1 / 24 ? f1 : f0;
}
