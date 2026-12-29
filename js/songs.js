// Lesson data.
//
// Each bar is a string of tokens separated by spaces.
//   A2        fret 2 on the A string, half a beat long (the default)
//   A2:1      the same, lasting 1 beat
//   A2+G1     two notes played together
//   G12h      a harmonic: touch the string lightly over fret 12
//   r:1       a rest of 1 beat
//   [Am]A0    the chord shape to hold from this note on; [-] means let go
// Strings are named A, E, C, G whichever way round the tab is drawn.
// A bar lasts as long as its tokens add up to, so bars may differ in length.

// A bar written as "beat=notes" pairs, for music copied from tabs that show
// where notes fall but not how long they last. `len` is the bar length.
function at(len, spec) {
  const items = spec.trim().split(/\s+/).map((x) => { const [p, n] = x.split('='); return [parseFloat(p), n]; });
  const out = [];
  if (items[0][0] > 0) out.push(`r:${items[0][0]}`);
  items.forEach(([p, n], i) => out.push(`${n}:${(i + 1 < items.length ? items[i + 1][0] : len) - p}`));
  return out.join(' ');
}

// ---------- exercises ----------
const EXERCISES = [
  { id: 'open', title: 'Open strings', bpm: 70, beatsPerBar: 4,
    bars: ['G0:1 C0:1 E0:1 A0:1', 'A0:1 E0:1 C0:1 G0:1'] },
  { id: 'fourfrets', title: 'Four frets on each string', bpm: 70, beatsPerBar: 4,
    bars: ['G1:1 G2:1 G3:1 G4:1', 'C1:1 C2:1 C3:1 C4:1', 'E1:1 E2:1 E3:1 E4:1', 'A1:1 A2:1 A3:1 A4:1',
      'A4:1 A3:1 A2:1 A1:1', 'E4:1 E3:1 E2:1 E1:1', 'C4:1 C3:1 C2:1 C1:1', 'G4:1 G3:1 G2:1 G1:1'] },
  { id: 'cmajor', title: 'C major scale', bpm: 70, beatsPerBar: 4,
    bars: ['C0:1 C2:1 E0:1 E1:1', 'E3:1 A0:1 A2:1 A3:1', 'A3:1 A2:1 A0:1 E3:1', 'E1:1 E0:1 C2:1 C0:1'] },
  { id: 'cmajor8', title: 'C major scale, twice as fast', bpm: 70, beatsPerBar: 4,
    bars: ['C0 C2 E0 E1 E3 A0 A2 A3', 'A3 A2 A0 E3 E1 E0 C2 C0', 'C0 C2 E0 E1 E3 A0 A2 A3', 'A3 A2 A0 E3 E1 E0 C2 C0'] },
  { id: 'fmajor', title: 'F major scale', bpm: 70, beatsPerBar: 4,
    bars: ['E1:1 E3:1 A0:1 A1:1', 'A3:1 A5:1 A7:1 A8:1', 'A8:1 A7:1 A5:1 A3:1', 'A1:1 A0:1 E3:1 E1:1'] },
  { id: 'gmajor', title: 'G major scale, up the neck', bpm: 70, beatsPerBar: 4,
    bars: ['E3:1 A0:1 A2:1 A3:1', 'A5:1 A7:1 A9:1 A10:1', 'A10:1 A9:1 A7:1 A5:1', 'A3:1 A2:1 A0:1 E3:1'] },
  { id: 'apent', title: 'A minor pentatonic scale', bpm: 70, beatsPerBar: 4,
    bars: ['C0:1 C2:1 E0:1 E3:1', 'A0:1 A3:1 A5:1 A7:1', 'A7:1 A5:1 A3:1 A0:1', 'E3:1 E0:1 C2:1 C0:1'] },
  { id: 'picking', title: 'Picking pattern on A minor', bpm: 80, beatsPerBar: 4,
    bars: ['[Am]G2 C0 E0 A0 G2 C0 E0 A0', 'G2 C0 E0 A0 E0 C0 G2:1'] },
  { id: 'picking4', title: 'Picking across four chords', bpm: 80, beatsPerBar: 4,
    bars: ['[C]G0 C0 E0 A3 E0 C0 E0 A3', '[Am]G2 C0 E0 A0 E0 C0 E0 A0', '[F]G2 C0 E1 A0 E1 C0 E1 A0', '[G]G0 C2 E3 A2 E3 C2 E3 A2'] },
  { id: 'pinches', title: 'Two notes together', bpm: 70, beatsPerBar: 4,
    bars: ['A0+G2:1 A2+G1:1 A3+G0:1 A0+G2:1', 'A0+G2 E0 A2+G1 E0 A3+G0 E0 A0+G2:1'] },
  { id: 'thirds', title: 'Pairs of notes up the neck', bpm: 60, beatsPerBar: 4,
    bars: ['A2+E3:1 A3+E5:1 A5+E7:1 A7+E8:1', 'A10+E12:2 A7+E8:2', 'A7+E8:1 A5+E7:1 A3+E5:1 A2+E3:1'] },
  { id: 'chords', title: 'Three and four notes together', bpm: 60, beatsPerBar: 4,
    bars: ['[C]A3+E0+C0:2 A3+E0+C0+G0:2', '[Am]A0+E0+C0:2 A0+E0+C0+G2:2', '[F]A0+E1+C0:2 A0+E1+C0+G2:2', '[G]A2+E3+C2:2 A2+E3+C2+G0:2'] },
  { id: 'harmonics', title: 'Harmonics at frets 12 and 7', bpm: 60, beatsPerBar: 4,
    bars: ['G12h:2 C12h:2', 'E12h:2 A12h:2', 'G7h:2 C7h:2', 'E7h:2 A7h:2'] },
];

// ---------- Stairway to heaven (from the score in this folder) ----------
// Bars 1-51 of the score: the picked and strummed parts. The guitar solo from
// bar 52 relies on string bends and is not included. The score's bar 41 (a
// repeat ending) is left out, so later bars are numbered one lower than there.
const AM = 'A0+E0+C0+G2', GC = 'A2+E3+C2+G0', AM7 = 'A3+E0+C0+G2', D = 'A0+E2+C2+G2', DS = 'A0+E0+C2+G0';
const EM = 'A7+E7+C7+G0', D5 = 'A5+E5+C6+G0', C3 = 'A3+E3+C4+G0', DSUS4 = 'A0+E3+C2+G2';
const X = 'A5+E3+C0+G0', Y = 'A5+E2+C0+G0', GB = 'A2+E3+C2+G4', GM = 'A2+E2+C2+G4', FM7 = 'A0+E0+C5+G5';
const s1 = '[Am]G2 C0 E0 A0 [-]A2+G1 E0 C0 A2';
const s2 = '[C]A3+G0 E0 C0 A3 [D]A0+G2 E2 C2 A0';
const s3 = '[F]A0+G2 E1 C0 E1:1 A0 E1 C0';
const s4 = `[G]${GC} [Am]${AM} ${AM}:1.5 [-]A0 A3 A2`;
const s10 = '[F]A0+G2 E1 C0 A0 [-]A2:.25 A3:.25 G2 A0 A2';
const s25 = `[Am7]${AM7} ${AM7}:.25 ${AM7}:.25 ${AM7} ${AM7} r [Am]${AM} r [Dsus2]${DS}`;
const s26 = `r [D]${D} ${D}:1 ${D} ${D} ${D} ${D}`;
const s27 = `[Am7]${AM7} ${AM7}:.25 ${AM7}:.25 ${AM7} ${AM7} r [Am]${AM} r [Em]${EM}`;
const s33 = '[C]A3 C0 E0 A3 [G]A2 C2 E3 A2';
const s34 = '[-]A2:.25 A3:.25 [Am]A0 C0 E0 A0 E0 A0 [-]A2';
const s35 = `[C]A3 C0 E0 A3 [G]A2 C2 E3 [F]A0+E1+C0+G2`;
const s36 = `r [Am]${AM}:2.5 [-]A0 A2`;
const s44 = `[Dsus4]${DSUS4}:1.5 [Dsus2]${DS}:.25 [D]${D}:.25 [Dsus4]${DSUS4}:1.5 [Dsus2]${DS}:.25 [D]${D}:.25`;
const STAIRWAY = [
  s1, s2, s3, s4,
  s1, s2, s3, `[G]${GC} [Am]${AM} ${AM}:2 [-]A0 A2`,
  s2, s10, '[C]A3+G0 E0 C0 A3 [G]A2+G0 E3 C2 A2', '[-]A2+G2:.25 A3:.25 A2+E2+C2+G2 A2+E2+C2+G2:2 A0 A2',
  s2, s10, '[C]C0 E0 G0 A3 [-]C2 E2 G2 A5', `[Fmaj7]${FM7} ${FM7} ${FM7}:2 r:1`,
  s1, s2, s3, s4,
  '[Am]G2 C0 E0 A0 [-]A2+G1:.25 E0:.25 C0:.25 E0:.25 A2:.25 E0:.25 C0:.25 G1:.25',
  '[C]G0 C0:.25 E0:.25 A3:.25 E0:.25 C0:.25 G0:.25 [D]G2:.25 C2:.25 E2:.25 A0:.25 E2:.25 C2:.25 G2:.25 C2:.25',
  '[Fmaj7]C5:.25 E5:.25 G5:.25 A7 G5:.25 E5:.25 C5:.25 E5:.25 G5:.25 A7 G5:.25 E5:.25 C5:.25 E5:.25',
  `[G]${GC} [Am]${AM} ${AM}:2 [G/B]${GB}:1`,
  s25, s26, s27, `r [D]${D5} r [C]${C3} r [D]${D5}:1.5`,
  s25, s26, s27, `r [D]${D5} r [C]${C3} r [D]${D5} [-]A0 A2`,
  s33, s34, s35, s36,
  s33, s34, s35, s36,
  '[C]G0 E0 E3 A3 [G]A2 C2 E3 A2', `[D]${D}:3 r [Dsus2]${DS}:.25 [D]${D}:.25`,
  s44, `[Dsus4]${DSUS4}:1 ${DSUS4}:1 [D]${D}:1`, `[Cadd9]${X}:1 ${X} ${Y} ${Y} ${Y} ${X}:1`, `${X}:1 ${X} ${Y} ${Y} ${Y} ${X} ${X} [Dsus2]${DS} [D]${D}`,
  s44, `[Dsus4]${DSUS4}:1 ${DSUS4}:1 [D]${D}:1 [Cadd9]${X}`, `r ${Y} ${Y} ${Y} ${Y} ${X}:1.5`, `[G/B]${GB}:1 ${GB}:1 [Gmaj7/B]${GM} ${GM} ${GM}:1`,
];

// ---------- Für Elise (from the tab image; rhythm from the piece) ----------
// Counted in quavers: three to a bar, the default token is a semiquaver.
const EAm = 'A0+E0+C0+G2', EE = 'A2+E0+C2+G1';
const e1 = '[-]A7 A6 A7 A2 A5 A3';
const e2 = `[Am]${EAm}:1.5 C0 E0 A0`;
const e3 = `[E7]${EE}:1.5 E0 G1 A2`;
const e4 = '[Am]A3+E0+C0+G2:1.5 E0 [-]A7 A6';
const e7 = `[E7]${EE}:1.5 E0 A3 A2`;
const eToB = `[Am]${EAm}:1.5 [-]A2 A3 A5`;
const ELISE_A = ['r:2 A7 A6', e1, e2, e3, e4, e1, e2, e7];
const ELISE_B = ['[C]A7+E0+C0+G0:1.5 G0 A8 A7', '[G]A5+E7+C7+G0:1.5 C5 A7 A5', '[Am]A3+E0+C0+G2:1.5 E0 A5 A3', `[E7]${EE}:3`,
  '[-]E0 E0 A7 E0 A7 A6', 'A7 A6 A7 A6 A7 A6', e1, e2, e3, e4, e1, e2, e7];
const ELISE = [...ELISE_A, `[Am]${EAm}:2 [-]A7 A6`, ...ELISE_A.slice(1), eToB, ...ELISE_B, eToB, ...ELISE_B, `[Am]${EAm}:3`];

// ---------- Clair de lune (from the tab image) ----------
// The tab shows no note lengths, so timing here is estimated from the spacing
// of the numbers: nine quavers to a bar. Tied notes, slides and hammer-ons are
// written as plain notes.
const T1 = 'A10+E12', T2 = 'A7+E8', K = 'E5+C5';
const CLAIR = [
  `0=G12h 3=${T1} 6=${T2}`,
  '0=C5 1.5=A5+E7 4.5=A7 6=A5+E7',
  '0=C4 1.5=A3+E5 3=A5 4.5=A3+E5 6=A7 8=E8',
  '0=C2 2=A2+E3 4.5=A3 7=A2+E3',
  '0=C0 1=E5 2=A2 3=E5 4=A5 5=E5 6=E3+C2 7=E5 8=E3',
  '0=C0 1=E1 2=E3 3=E1 6=G4 7=E0',
  '0=G2 1=E0 2=E1 3=E0 4=A0 5=E0 6=C2 7=E0 8=C2',
  '1=G0 3=G5 3.5=G7 4=G5 6=G4 7.5=G0',
  `0=G12h 3=${T1} 6=${T2}`,
  '0=C0+G0 1.5=A5+E7 3=A7 4.5=A5',
  `0=C0+G2 1=A3 2=A5 4=A10+E8 7=${T2}`,
  '0=C0+G2 1=A5 2=A7 3=A5 6=A3',
  '0=G0 1=A2 2=A5 4=A12+C11 6=A10 7.5=A7',
  '0=G2 1=A5 2=A7 3=A5 4.5=A3 7=E5',
  `0=G7h 2=A7+${K} 3=A5+${K} 4=A5+${K} 5=A5+${K} 6=A3+${K} 7=A3+${K}`,
  `0=A3+${K} 1.5=A2+${K} 2.5=A2+${K} 3.5=A2+${K} 5=A3+${K} 6.5=A0+E1`,
  `0=G7h 2=A7+${K} 3.5=A8+${K} 4.5=A7+${K} 5.5=A5+${K} 7=A7+${K} 8=A5+${K}`,
  `0=E8+C5 1.5=A5+${K} 3=E8+C5 4.5=E7+C5 6=E8+C5 7.5=A0+E1`,
  '1=G0 2=E1 3.5=E3+C2+G4 4.5=E7 6=A0+E1+C2 7.5=C5',
  '0=G1 1=C5+G4 2=C5+G4 2.5=C5+G4 3.5=C5+G4 4.5=E3+G4 6.5=C5+G4',
  '0=G2 1.5=E1 3=E3+G2 4.5=E8 5.5=E5 7=C5',
  '0=G4 1=E1+C2+G2 2=E1+C2+G2 3=E1+C2+G2 4.5=E1+C2+G2 5.5=E3+C2+G2 7=E1+C2+G2',
  '0=C0 1=E1 2.5=E3+G2 3.5=E10 6=E8 7=C9',
  '0=G7 1=A0+G2 2=A0+G2 3.5=A0+G2 4.5=A0+G2 5.5=A2+G0 6.5=A0+G2 7=A3+G2 8=A5+G2',
  '0=A10+E8+C7+G9 4.5=A10+E8+C7+G8',
  '0=A10+E8+C7+G7 4.5=E3+C2+G0',
].map((b) => at(9, b));

// ---------- pieces, split into parts ----------
// parts: [title, first bar, last bar] counted from 1 within `bars`.
const PIECES = [
  { id: 'stairway', group: 'Stairway to heaven', bpm: 90, beatsPerBar: 4, bars: STAIRWAY,
    note: 'Picked and strummed parts, bars 1–51 of the score. The guitar solo is not included.',
    parts: [['Intro', 1, 8], ['Second phrase', 9, 16], ['Intro returns, faster notes', 17, 24],
      ['Strummed chords', 25, 32], ['Picked verse', 33, 42], ['Fanfare', 43, 50]] },
  { id: 'elise', group: 'Für Elise', bpm: 120, beatsPerBar: 3, bars: ELISE,
    parts: [['Main theme', 1, 9], ['Second part', 17, 31]] },
  { id: 'clair', group: 'Clair de lune', bpm: 110, beatsPerBar: 9, bars: CLAIR,
    note: 'The tab gives no note lengths, so the timing is estimated. Best in "Wait for me" mode.',
    parts: [['Opening', 1, 8], ['Theme returns', 9, 14], ['Chords', 15, 20], ['Ending', 21, 26]] },
];

// ---------- chord progressions (the Chords tab) ----------
// Frets on the G, C, E and A strings, in that order.
export const CHORDS = {
  C: '0003', Cm: '0333', C7: '0001', Cmaj7: '0002', C6: '0000', Cm7: '3333', Csus4: '0013', Cadd9: '0203',
  'C#': '1114', 'C#m': '1104', 'C#7': '1112', Db: '1114',
  D: '2220', Dm: '2210', D7: '2223', Dmaj7: '2224', Dm7: '2213', Dm6: '2212', D6: '2222', Dsus2: '2200', Dsus4: '0230',
  Eb: '0331', Ebm: '3321', Eb7: '3334',
  E: '4442', Em: '0432', E7: '1202', Em7: '0202', Emaj7: '1302',
  F: '2010', Fm: '1013', F7: '2310', Fmaj7: '2413', Fm7: '1313', Fadd9: '0010',
  'F#': '3121', 'F#m': '2120', 'F#7': '3424', 'F#m7': '2424', Gb: '3121',
  G: '0232', Gm: '0231', G7: '0212', Gmaj7: '0222', Gm7: '0211', G6: '0202', Gm6: '0201', Gsus4: '0233',
  Ab: '5343', 'G#': '5343', 'G#m': '4342', Abm: '4342',
  A: '2100', Am: '2000', A7: '0100', Amaj7: '1100', Am7: '0000', A6: '2424', Asus4: '2200', Asus2: '2452',
  Bb: '3211', Bbm: '3111', Bb7: '1211', Bbmaj7: '3210', 'A#': '3211',
  B: '4322', Bm: '4222', B7: '2322', Bm7: '2222',
};
// One strum of a chord, lasting `beats`.
const strum = (name, beats = 4) => `[${name}]${[...CHORDS[name]].map((f, i) => 'GCEA'[i] + f).join('+')}:${beats}`;

// Three levels of each progression. Simple is one strum a bar. Medium is twice
// as long and mixes whole-bar and half-bar changes. Hard adds quick changes,
// changes off the beat, and the chords out of their usual order.
// For four-chord progressions the bars are written as "chord:beats", the
// chord being its place (0-3) in the progression.
const MEDIUM = ['0:4', '1:4', '2:2 3:2', '0:4', '1:2 2:2', '3:4', '0:2 1:2', '2:2 3:2'];
const HARD = ['0:2 1:2', '2:2 3:2', '0:1 1:1 2:2', '3:4', '3:2 2:2', '1:2 0:2', '0:3 1:1', '2:3 3:1',
  '0:1.5 1:2.5', '2:1.5 3:2.5', '0:1 2:1 1:1 3:1', '0:4'];
function levelBars(names, level) {
  if (level === 'simple') return names.map((n) => strum(n));
  if (names.length === 4) {
    return (level === 'medium' ? MEDIUM : HARD).map((bar) => bar.split(' ').map((x) => {
      const [i, beats] = x.split(':');
      return strum(names[+i], +beats);
    }).join(' '));
  }
  // Longer progressions (the blues) keep their order; the strumming rhythm changes.
  const shapes = level === 'medium' ? [[4], [2, 2]] : [[1.5, 2.5], [1, 1, 2], [2, 1, 1], [3, 1]];
  return names.map((n, k) => shapes[k % shapes.length].map((beats) => strum(n, beats)).join(' '));
}
const PROGRESSIONS = [
  ['Two-chord changes', 'C Am C Am'], ['Two-chord changes', 'C F C F'], ['Two-chord changes', 'F G7 F G7'],
  ['Two-chord changes', 'G C G C'], ['Two-chord changes', 'Am F Am F'], ['Two-chord changes', 'Dm G7 Dm G7'],
  ['Progressions', 'C Am F G'], ['Progressions', 'C G Am F'], ['Progressions', 'Am F C G'], ['Progressions', 'C F G7 C'],
  ['Progressions', 'G Em C D'], ['Progressions', 'Dm G7 C C'], ['Progressions', 'F Bb C7 F'],
  ['Progressions', 'A7 A7 A7 A7 D7 D7 A7 A7 E7 D7 A7 E7', '12-bar blues in A'],
];

function parseBar(text, t0, barNumber) {
  const events = [];
  let t = t0;
  for (let token of text.trim().split(/\s+/)) {
    // A leading [Am] names the chord shape to hold from here; [-] lets go.
    let chord;
    const tag = /^\[([^\]]+)\](.*)$/.exec(token);
    if (tag) { chord = tag[1]; token = tag[2]; }
    const [body, durText] = token.split(':');
    const dur = durText ? parseFloat(durText) : 0.5;
    if (body !== 'r') {
      const notes = body.split('+').map((n) => {
        const m = /^([AECG])(\d+)(h?)$/.exec(n);
        if (!m) throw new Error(`Bad note "${n}" in bar "${text}"`);
        return { s: m[1], f: parseInt(m[2], 10), ...(m[3] ? { h: true } : {}) };
      });
      events.push({ t, dur, notes, bar: barNumber, ...(chord ? { chord } : {}) });
    }
    t += dur;
  }
  return { events, end: t };
}

function build({ id, group, title, bpm, beatsPerBar, bars, firstBar = 1, note = '', kind = 'melody' }) {
  const barStarts = [0];
  const events = [];
  bars.forEach((b, i) => {
    const r = parseBar(b, barStarts[i], i + 1);
    events.push(...r.events);
    barStarts.push(Math.round(r.end * 1000) / 1000);
  });
  // hold: the chord shape in force at each note, carried on from where it was named.
  let hold = null;
  for (const e of events) {
    if (e.chord) hold = e.chord === '-' ? null : e.chord;
    if (e.chord === '-') delete e.chord;
    e.hold = hold;
  }
  // shape: where the fingers go for that chord, taken from the notes played
  // while it is held (the first fret used on each string; open strings left out).
  for (let i = 0; i < events.length;) {
    let j = i;
    while (j < events.length && (j === i || !events[j].chord) && events[j].hold === events[i].hold) j++;
    if (events[i].hold) {
      const first = {};
      for (const e of events.slice(i, j)) for (const n of e.notes) if (!(n.s in first)) first[n.s] = n.f;
      const shape = Object.entries(first).filter(([, f]) => f > 0).map(([str, f]) => ({ s: str, f }));
      for (const e of events.slice(i, j)) e.shape = shape;
    }
    i = j;
  }
  return { id, group, title, bpm, beatsPerBar, barCount: bars.length, barStarts, firstBar, events, note, kind };
}

export const LESSONS = [
  ...EXERCISES.map((e, i) => build({ ...e, group: 'Exercises', title: `${i + 1} · ${e.title}` })),
  ...PIECES.flatMap((p) => [
    ...p.parts.map(([title, from, to], i) => build({
      ...p, id: `${p.id}-${i + 1}`, title: `${p.group} · ${title}`, bars: p.bars.slice(from - 1, to), firstBar: from,
    })),
    build({ ...p, title: `${p.group} · Whole piece` }),
  ]),
  ...PROGRESSIONS.flatMap(([group, names, title]) => ['simple', 'medium', 'hard'].map((level) => ({
    ...build({
      id: `chords-${names.replace(/\s+/g, '-')}-${level}`, group, title: title || names.split(/\s+/).join(' – '), kind: 'chords',
      bpm: 120, beatsPerBar: 4, bars: levelBars(names.split(/\s+/), level),
    }),
    base: `chords-${names.replace(/\s+/g, '-')}`, level,
  }))),
].map((l) => ({ base: l.id, ...l }));

// How many semitones above the open string a note sounds.
export const semitones = (n) => (n.h ? ({ 12: 12, 7: 19, 5: 24 })[n.f] ?? n.f : n.f);


// ---------- songs: words with chords, notes and bits of melody ----------
// A song is plain text, one line of the sheet per line:
//   [C]Row, row, [G7]row your boat      chords in brackets where they change
//   (C)        (G7)                     or a line of chords above a line of words
//   Row, row, row your boat
//   # Chorus                            a section heading (Chorus: or Verse 2 also work)
//   > Strum: D DU UDU                   a note to yourself, shown as the song reaches it
//   tab: A2 A3 E0:1 | [Am]C0+G2:2       a piece of melody: string and fret, :beats, r = rest, | = bar line
const CHORD_NAME = /^[A-G][#b]?(?:maj|min|dim|aug|sus|add|m)?\d*(?:sus[24]|add\d+)?(?:\/[A-G][#b]?)?$/;
const INLINE = /[\[(]([A-G][^\])\s:]*)(?::[\d.]+)?[\])]/g;
// A short line of plain words ending in a colon, or a usual section word, is a heading.
const isHeading = (line) => /^#/.test(line.trim()) || /^[\[(]?[A-Za-z]+( [A-Za-z0-9]+)?[\])]?:$/.test(line.trim())
  || /^[\[(]?(intro|verse|chorus|bridge|outro|ending|solo|instrumental)( \d+)?[\])]?:?$/i.test(line.trim());
const isSpecial = (line) => /^\s*>/.test(line) || /^\s*tab:/i.test(line);
const hasInline = (line) => [...line.matchAll(INLINE)].some((m) => CHORD_NAME.test(m[1]));

// The chords on a line that holds nothing but chords, with their columns; otherwise null.
function chordsOnly(line) {
  const out = [];
  for (const m of line.matchAll(/\S+/g)) {
    for (const part of m[0].match(/[\[(][^\])]*[\])]|[^\[\]()]+/g) || []) {
      const bare = part.replace(/[\[\]()]/g, '');
      if (/^x\d+$/i.test(bare) || bare === '') continue;
      const name = bare.split(':')[0];
      if (!CHORD_NAME.test(name)) return null;
      out.push({ name, col: m.index + m[0].indexOf(part) });
    }
  }
  return out.length ? out : null;
}

// Where a chord placed at `pos` takes effect: the start of the word it sits on,
// or the end of the line if it sits past the last word.
export function wordStart(words, pos) {
  if (pos >= words.length) return words.length;
  let k = pos;
  while (k > 0 && words[k - 1] !== ' ') k--;
  return k;
}

// Text -> the lines of the sheet. A line of words carries its chords by position.
export function readSheet(text) {
  const raw = text.replace(/\r/g, '').split('\n').map((l) => l.replace(/\s+$/, ''));
  const out = [];
  const spread = (names) => names.map((name, k) => ({ pos: k * 8, name }));
  for (let i = 0; i < raw.length; i++) {
    const line = raw[i];
    if (!line.trim()) { if (out.length && out[out.length - 1].type !== 'blank') out.push({ type: 'blank' }); continue; }
    if (/^\s*>/.test(line)) { out.push({ type: 'note', text: line.replace(/^\s*>\s*/, '') }); continue; }
    if (/^\s*tab:/i.test(line)) { out.push({ type: 'tab', text: line.replace(/^\s*tab:\s*/i, '') }); continue; }
    const above = chordsOnly(line);
    if (above) {
      const next = raw[i + 1];
      const words = next !== undefined && next.trim() && !isSpecial(next) && !chordsOnly(next) && !isHeading(next) && !hasInline(next) ? next : null;
      if (words === null) { out.push({ type: 'line', words: '', chords: spread(above.map((c) => c.name)) }); continue; }
      i++;
      out.push({ type: 'line', words, chords: above.map((c) => ({ pos: Math.min(c.col, words.length), name: c.name })) });
      continue;
    }
    if (hasInline(line)) {
      let words = '', last = 0;
      const chords = [];
      for (const m of line.matchAll(INLINE)) {
        if (!CHORD_NAME.test(m[1])) continue;            // (Ah) and the like are words, not chords
        words += line.slice(last, m.index);
        chords.push({ pos: words.length, name: m[1] });
        last = m.index + m[0].length;
      }
      words += line.slice(last);
      out.push(words.trim() ? { type: 'line', words, chords } : { type: 'line', words: '', chords: spread(chords.map((c) => c.name)) });
      continue;
    }
    if (isHeading(line)) { out.push({ type: 'heading', text: line.trim().replace(/^#\s*/, '').replace(/[\[\]():]/g, '') }); continue; }
    out.push({ type: 'line', words: line, chords: [] });
  }
  while (out.length && out[out.length - 1].type === 'blank') out.pop();
  return out;
}

// The lines of the sheet -> text, always with the chords in brackets among the words.
export function writeSheet(lines) {
  return lines.map((l) => {
    if (l.type === 'blank') return '';
    if (l.type === 'heading') return `# ${l.text}`;
    if (l.type === 'note') return `> ${l.text}`;
    if (l.type === 'tab') return `tab: ${l.text}`;
    const chords = [...l.chords].sort((x, y) => x.pos - y.pos);
    if (!l.words.trim()) return chords.map((c) => `[${c.name}]`).join(' ');
    let s = '', last = 0;
    for (const c of chords) { const p = Math.min(c.pos, l.words.length); s += l.words.slice(last, p) + `[${c.name}]`; last = p; }
    return s + l.words.slice(last);
  }).join('\n');
}

// What is wrong with a line of melody, or '' if it reads cleanly.
export function checkTab(text) {
  try { text.split('|').forEach((part) => part.trim() && parseBar(part, 0, 1)); return ''; } catch (e) { return e.message.replace(/ in bar.*$/, ''); }
}

const chordNotes = (name) => (CHORDS[name] ? parseBar(strum(name), 0, 1).events[0].notes : []);

// The lines of the sheet -> what scrolls along the belt, in order. Each item is
// a chord with its words, or one note (or pinch) of a melody.
export function songItems(lines) {
  const items = [];
  let section = '', memo = '', fresh = true;
  const push = (it) => {
    items.push({ ...it, ...(section ? { section } : {}), ...(memo ? { memo } : {}), ...(fresh ? { line: true } : {}) });
    section = ''; memo = ''; fresh = false;
  };
  for (const l of lines) {
    if (l.type === 'blank') continue;
    if (l.type === 'heading') { section = l.text; continue; }
    if (l.type === 'note') { if (l.text.trim()) memo = memo ? `${memo} · ${l.text.trim()}` : l.text.trim(); continue; }
    fresh = true;
    if (l.type === 'tab') {
      let bar = false;
      for (const part of l.text.split('|')) {
        if (!part.trim()) continue;
        let r;
        try { r = parseBar(part, 0, 1); } catch { push({ type: 'chord', name: '', notes: [], lyric: `(melody not understood: ${part.trim()})` }); continue; }
        let end = 0;
        r.events.forEach((e, k) => {
          push({ type: 'note', notes: e.notes, gap: e.t - end, beats: e.dur + (k === r.events.length - 1 ? r.end - e.t - e.dur : 0),
            name: e.chord && e.chord !== '-' ? e.chord : '', ...(bar ? { bar: true } : {}) });
          bar = false; end = e.t + e.dur;
        });
        bar = true;
      }
      continue;
    }
    const chords = [...l.chords].sort((x, y) => x.pos - y.pos);
    if (!l.words.trim()) { chords.forEach((c) => push({ type: 'chord', name: c.name, notes: chordNotes(c.name), lyric: '' })); continue; }
    const cuts = chords.map((c) => wordStart(l.words, c.pos));
    const lead = l.words.slice(0, cuts.length ? cuts[0] : undefined).trim();
    if (lead) push({ type: 'chord', name: '', notes: [], lyric: lead });       // words sung before the first change
    chords.forEach((c, k) => push({ type: 'chord', name: c.name, notes: chordNotes(c.name), lyric: l.words.slice(cuts[k], k + 1 < cuts.length ? cuts[k + 1] : undefined).trim() }));
  }
  return items;
}

// A song as the Songs tab uses it. The lesson fields are only there so the rest
// of the app has something to hold; the belt is drawn from `items`.
export function songLesson({ id, title, text }) {
  const items = songItems(readSheet(text));
  const named = items.filter((it) => it.type === 'chord' && it.name);
  const unknown = [...new Set(named.filter((it) => !CHORDS[it.name]).map((it) => it.name))];
  const known = named.filter((it) => CHORDS[it.name]);
  const lesson = build({
    id, group: 'Built in', title, kind: 'songs', bpm: 100, beatsPerBar: 4,
    bars: known.length ? known.map((it) => strum(it.name)) : [strum('C')],
    note: unknown.length ? `No chord shape for: ${unknown.join(', ')}. They are shown by name only.` : '',
  });
  return { ...lesson, base: id, song: true, items, text };
}

// The built-in song carries chords only. Words belong in your own song files,
// which stay on your computer and are not part of the app.
export const SONGS = [
  songLesson({ id: 'song-bourbon', title: 'Moon over Bourbon Street (chords only)', text: `Intro
Gm6 A7 Dm
Verse
Gm6 A7 Dm
Gm6 A7 Dm
Gm6 A7 Dm
Dm6 E7 Bb A7
Gm6 A7 Dm
Gm6 A7 Dm
Chorus
Gm6 A7 Dm
Gm6 A7 Dm F Gm A7
Dm F Gm A7
Dm F Gm A7
Dm F Gm A7
` }),
];
