// Tuner diagnostics. Measures one recorded note several independent ways, so
// that a disagreement with another tuner can be traced to its cause.
// Pure functions: no browser needed.
import { fft, detectPitch, detectFundamental } from './detect.js';

const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
export const cents = (f, ref) => 1200 * Math.log2(f / ref);
export function nearestNote(f) {
  const m = Math.round(69 + 12 * Math.log2(f / 440));
  return { midi: m, name: NAMES[((m % 12) + 12) % 12] + (Math.floor(m / 12) - 1), freq: 440 * Math.pow(2, (m - 69) / 12) };
}

const median = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };

// Median of an estimator run on overlapping 8193-sample frames between two times.
function track(fn, x, sr, from, to) {
  const got = [];
  for (let end = Math.round(from * sr) + 8193; end <= Math.min(x.length, Math.round(to * sr)); end += 2048) {
    const f = fn(x.subarray(end - 8193, end), sr);
    if (f) got.push(f);
  }
  return median(got);
}

// Spectrum of a long stretch of the note; returns a peak finder.
function spectrum(x, sr, start, N) {
  const re = new Float32Array(N), im = new Float32Array(N);
  for (let i = 0; i < N; i++) re[i] = (x[start + i] || 0) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N));
  fft(re, im);
  const mag = (b) => Math.hypot(re[b], im[b]);
  // Strongest peak within `width` (a ratio, e.g. 0.03) of `f`, refined between bins.
  return (f, width) => {
    const lo = Math.max(2, Math.floor((f * (1 - width) * N) / sr)), hi = Math.min(N / 2 - 2, Math.ceil((f * (1 + width) * N) / sr));
    let best = lo;
    for (let b = lo; b <= hi; b++) if (mag(b) > mag(best)) best = b;
    const a = Math.log(mag(best - 1) + 1e-12), b0 = Math.log(mag(best) + 1e-12), c = Math.log(mag(best + 1) + 1e-12);
    const denom = a - 2 * b0 + c;
    const shift = denom ? Math.max(-0.5, Math.min(0.5, (0.5 * (a - c)) / denom)) : 0;
    return { freq: ((best + shift) * sr) / N, level: mag(best) };
  };
}

// x: samples starting at the pluck. Returns everything measured about the note.
export function analyseNote(x, sr) {
  const stages = [['early', 0.1, 0.6], ['middle', 0.6, 1.2], ['late', 1.2, 2.0]];
  const out = { seconds: x.length / sr, stages: [], partials: [] };
  for (const [label, from, to] of stages) {
    out.stages.push({ label, from, to,
      whole: track(detectPitch, x, sr, from, to),          // method the app used at first
      base: track(detectFundamental, x, sr, from, to) });  // method the app uses now
  }
  const rough = out.stages.map((s) => s.base).find((f) => f);
  if (!rough) return out;
  const N = 32768, start = Math.round(0.15 * sr);
  const peak = spectrum(x, sr, start, N);
  const f1 = peak(rough, 0.04);
  out.spectral = f1.freq;                                  // independent of both methods above
  for (let k = 1; k <= 6; k++) {
    const p = k === 1 ? f1 : peak(k * f1.freq, 0.025);
    out.partials.push({ k, freq: p.freq, sharp: cents(p.freq, k * f1.freq), level: 20 * Math.log10(p.level / f1.level + 1e-9) });
  }
  out.note = nearestNote(out.spectral);
  return out;
}
