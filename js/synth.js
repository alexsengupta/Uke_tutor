// Plucked-string sound (Karplus-Strong): a burst of noise circulating in a
// delay line one period long, losing a little brightness on every lap, which
// is roughly what a plucked nylon string does.

export function pluckWave(freq, sr, seconds = 1.8, rng = Math.random) {
  const period = sr / freq;
  const N = Math.floor(period - 0.6);          // whole samples of delay
  const d = period - 0.5 - N;                  // remainder, made up by an all-pass filter
  const a = (1 - d) / (1 + d);
  const rho = Math.pow(10, -3 / (freq * 3.2)); // level falls 60 dB in about 3 s

  // The pluck: noise, softened (a fingertip, not a plectrum), with no steady offset.
  const line = new Float32Array(N);
  let lp = 0, mean = 0;
  for (let i = 0; i < N; i++) { lp += 0.45 * ((rng() * 2 - 1) - lp); line[i] = lp; }
  for (let pass = 0; pass < 2; pass++) for (let i = 1; i < N; i++) line[i] = 0.5 * (line[i] + line[i - 1]);
  for (let i = 0; i < N; i++) mean += line[i] / N;
  for (let i = 0; i < N; i++) line[i] -= mean;

  const out = new Float32Array(Math.round(seconds * sr));
  let pos = 0, prevIn = 0, lpPrev = 0, apPrev = 0, peak = 0;
  for (let i = 0; i < out.length; i++) {
    const x = line[pos];
    const low = rho * 0.5 * (x + prevIn);       // loses highs each lap
    prevIn = x;
    const y = a * low + lpPrev - a * apPrev;    // fine tuning
    lpPrev = low; apPrev = y;
    line[pos] = y;
    pos = (pos + 1) % N;
    out[i] = x;
    if (Math.abs(x) > peak) peak = Math.abs(x);
  }
  const fade = Math.round(0.08 * sr), attack = Math.round(0.002 * sr);
  for (let i = 0; i < out.length; i++) {
    let g = 1 / (peak || 1);
    if (i < attack) g *= i / attack;
    if (i > out.length - fade) g *= (out.length - i) / fade;
    out[i] *= g;
  }
  return out;
}
