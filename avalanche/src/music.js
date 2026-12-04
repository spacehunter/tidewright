// The music and the busy beds: which notes, and when. No sound is made here and
// nothing is left to chance: the same question always gets the same answer, so the
// page and an offline render of the same log play the same thing.
//
// The key is D lydian (D E F# G# A B C#), with B minor for the dark states. One
// motif runs through the title, the dawns, the release and both endings.

const STEPS = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
export function midi(name) {
  const m = /^([A-G])(#?)(\d)$/.exec(name);
  return STEPS[m[1]] + (m[2] ? 1 : 0) + 12 * (Number(m[3]) + 1);
}

export const KEY = 'D lydian';
export const MOTIF = ['F#4', 'A4', 'E5', 'D5', 'B4'];
export const ANSWER = ['F#4', 'A4', 'E5', 'C#5', 'D5']; // the motif come home
export const MOTIF_MINOR = ['D4', 'F#4', 'C#5', 'B4', 'G4']; // a third lower, in B minor: the lost lodge
export const STATES = ['title', 'dawn', 'held', 'silence', 'release', 'loss', 'night', 'kept', 'lost'];

// a number in 0..1 from three whole numbers
function rnd(seed, a, b = 0) {
  let h = (Math.imul(seed | 0, 0x9e3779b1) ^ Math.imul(a | 0, 0x85ebca6b) ^ Math.imul(b | 0, 0xc2b2ae35)) >>> 0;
  h = (h + 0x6d2b79f5) >>> 0;
  let t = Math.imul(h ^ (h >>> 15), h | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

const M = MOTIF.map(midi);
const HOME = ANSWER.map(midi);
const MINOR = MOTIF_MINOR.map(midi);
const UP = ['A4', 'D5', 'F#5', 'E5', 'C#5'].map(midi); // the motif a step up the chord, for the middle of the theme
const LONG = [1, 1, 2, 1, 3]; // how many beats each note of the motif lasts
const LEAN = [0.8, 0.85, 1, 0.85, 0.9]; // and how hard it is played

// the chords, low to high; nothing below A2 (110 Hz): a phone could not play it
const D = [50, 57, 66, 64]; // D A F# E
const E_D = [50, 59, 64, 68]; // E over D: the lydian colour
const Bm = [47, 54, 57, 62];
const A = [45, 52, 57, 61];

const pad = (t, chord, vel, dur, rise) => chord.map((note) => ({ t, inst: 'pad', note, vel, dur, rise }));
const one = (t, inst, note, vel) => ({ t, inst, note, vel });
function tune(list, t, beat, vel, inst = 'pluck', shift = 0) {
  let at = t;
  return list.map((note, i) => {
    const e = one(at, inst, note + shift, vel * LEAN[i]);
    at += LONG[i] * beat;
    return e;
  });
}

// Each state is cut into bars; a bar's notes depend only on its number, how intense the
// state is and the seed. Times are seconds from the start of the bar and stay inside it.
const SCORE = {
  // the theme, unhurried: four chords, the motif and its answer, small changes each time round
  title: {
    bar: 8 * 0.88,
    events(k, x, seed) {
      const b = 0.88, j = k % 4, round = Math.floor(k / 4);
      const r = (i) => rnd(seed + 101, round, i);
      const out = pad(0, [D, E_D, Bm, A][j], 0.42, 8 * b + 2.2, 1.8);
      if (j === 0) {
        const high = round > 0 && r(1) < 0.3;
        out.push(one(0, 'pluck', 50, 0.5), ...tune(M, 0.5 * b, b, high ? 0.6 : 0.8, 'pluck', high ? 12 : 0));
      } else if (j === 1) {
        const pick = round === 0 ? 0 : r(2);
        if (pick < 0.4) out.push(one(2 * b, 'bell', 86, 0.45), one(3.5 * b, 'bell', 83, 0.4));
        else if (pick < 0.75) out.push(one(3 * b, 'pluck', 69, 0.55), one(5 * b, 'pluck', 76, 0.6));
      } else if (j === 2) {
        const turn = round > 0 && r(3) < 0.35;
        out.push(one(0, 'pluck', 47, 0.5), ...tune(turn ? UP : HOME, 0.5 * b, b, 0.8));
        if (r(4) < 0.5) out.push(one(5.5 * b, 'bell', (turn ? 73 : 74) + 12, 0.35));
      } else {
        const fig = [[64, 69], [69, 73], [61, 64]][Math.floor(r(5) * 3)];
        out.push(one(0, 'pluck', 45, 0.45), one(2 * b, 'pluck', fig[0], 0.5), one(4 * b, 'pluck', fig[1], 0.55));
        if (r(6) < 0.4) out.push(one(6 * b, 'bell', 81, 0.35));
      }
      return out;
    },
  },

  // sparse: one note or a two-note piece of the motif, then seconds of nothing
  dawn: {
    bar: 8,
    events(k, x, seed) {
      const r = (i) => rnd(seed + 211, k, i);
      const out = pad(0, [[50, 57], [57, 64], [50, 57], [52, 59], [47, 54]][Math.floor(r(0) * 5)], 0.045 + 0.05 * x, 11.5, 4);
      if (x > 0.15) out.push({ t: 0, inst: 'drone', note: 50, vel: 0.05 + 0.28 * x, dur: 11 });
      if (k === 0 || r(1) >= 0.14 - 0.1 * x) {
        const i = k === 0 ? 0 : Math.floor(r(3) * 5);
        const kind = k === 0 ? 0.5 : r(4);
        const gap = 0.9 + r(5) * 0.5;
        const more = kind >= 0.4 && i < 4 ? (kind > 0.88 && i < 3 ? 2 : 1) : 0; // notes after the first
        const at = k === 0 ? 1.2 : 0.8 + r(2) * (3.4 - more * gap); // over by 4.2 s, whatever comes later in the bar
        const low = k > 0 && r(6) < 0.2 ? -12 : 0;
        out.push(one(at, 'pluck', M[i] + low, 0.75));
        if (more > 0) out.push(one(at + gap, 'pluck', M[i + 1] + low, 0.7));
        if (more > 1 && x > 0.3) out.push(one(at + 2 * gap, 'pluck', M[i + 2] + low, 0.65));
      }
      if (r(7) < 0.5 * x) {
        const bell = r(9) < 0.4;
        out.push(one(5.8 + r(8) * 1.3, bell ? 'bell' : 'pluck', M[Math.floor(r(10) * 5)] + (bell ? 12 : 0), 0.5));
      } else if (r(7) >= 0.5 && r(11) < 0.2) out.push(one(5.8 + r(8) * 1.3, 'bell', r(12) < 0.5 ? 81 : 88, 0.3));
      return out;
    },
  },

  // the held breath: one high thin note and the faintest fifth over it, no pulse at all
  held: {
    bar: 3600,
    events(k) {
      return k ? [] : [{ t: 0, inst: 'tone', note: 81, vel: 0.65, hold: true }, { t: 0, inst: 'tone', note: 88, vel: 0.14, hold: true }];
    },
  },

  silence: { bar: 3600, events: () => [] },

  // the motif back, warm and full, and a cadence; then a brighter kind of dawn
  release: {
    bar: 9.6,
    events(k, x, seed) {
      const r = (i) => rnd(seed + 307, k, i);
      if (k === 0) {
        const full = 0.3 + 0.2 * x, b = 0.55;
        const thin = (chord) => (x > 0.4 ? chord : chord.slice(0, 3));
        const out = [
          ...pad(0, thin(D), full, 4.8, 1.1), ...pad(4.1, thin(A), full * 0.9, 3.5, 0.9), ...pad(6.9, D, full, 5.6, 1),
          one(0.9, 'pluck', 50, 0.4), ...tune(M, 0.9, b, 0.45 + 0.18 * x),
          one(4.1, 'pluck', 45, 0.38), one(5.2, 'pluck', 73, 0.42 + 0.13 * x),
          one(6.9, 'pluck', 50, 0.4), one(6.9, 'pluck', 74, 0.45 + 0.18 * x),
        ];
        if (x > 0.55) out.push(...tune(M, 0.9, b, 0.3 * x, 'bell', 12), one(6.9, 'bell', 86, 0.4 * x), one(7.2, 'bell', 90, 0.3 * x), one(7.5, 'bell', 93, 0.25 * x));
        return out;
      }
      // the afternoon
      const out = pad(0, [50, 57, 66], 0.13, 12.6, 4);
      if (r(1) >= 0.15 * (1 - x)) {
        const at = 1 + r(2) * 4, i = Math.floor(r(3) * 4), high = r(4) < 0.35;
        out.push(one(at, high ? 'bell' : 'pluck', M[i] + (high ? 12 : 0), high ? 0.45 : 0.7), one(at + 0.8 + r(5) * 0.4, high ? 'bell' : 'pluck', M[i + 1] + (high ? 12 : 0), high ? 0.4 : 0.65));
      }
      if (r(6) < 0.25 + 0.3 * x) out.push(one(6.5 + r(7) * 2, 'pluck', [62, 66, 69, 74][Math.floor(r(8) * 4)], 0.55));
      return out;
    },
  },

  // low and hollow: a bare fifth, two falling notes, then next to nothing
  loss: {
    bar: 14,
    events(k, x, seed) {
      const r = (i) => rnd(seed + 401, k, i);
      if (k === 0) return [{ t: 0, inst: 'drone', note: 47, vel: 0.6, dur: 17 }, { t: 0, inst: 'drone', note: 54, vel: 0.45, dur: 17 }, one(1.6, 'pluck', 69, 0.6), one(3.6, 'pluck', 66, 0.55)];
      const out = [{ t: 0, inst: 'drone', note: 47, vel: 0.25, dur: 17 }, { t: 0, inst: 'drone', note: 54, vel: 0.18, dur: 17 }];
      if (r(1) < 0.45) out.push(one(4 + r(2) * 6, 'pluck', [54, 59, 62][Math.floor(r(3) * 3)], 0.4));
      return out;
    },
  },

  // three slow deep chords, and now and then a bell high up like a star
  night: {
    bar: 14,
    events(k, x, seed) {
      const r = (i) => rnd(seed + 503, k, i);
      const out = pad(0, [[47, 54, 62], [50, 57, 64], [50, 59, 68]][k % 3], 0.13, 18, 6);
      if (r(1) < 0.45) out.push(one(2 + r(2) * 10, 'bell', [86, 88, 90, 93][Math.floor(r(3) * 4)], 0.3));
      return out;
    },
  },

  // the season kept: the whole theme, resolved, and a soft major chord held under the summary
  kept: {
    bar: 8 * 0.9,
    events(k, x, seed) {
      const b = 0.9;
      const r = (i) => rnd(seed + 601, k, i);
      if (k === 0) return [...pad(0, D, 0.6, 9.2, 1.5), one(0, 'pluck', 50, 0.55), ...tune(M, 0.5 * b, b, 0.85)];
      if (k === 1) {
        return [...pad(0, E_D, 0.6, 5.4, 1.5), ...pad(4 * b, Bm, 0.6, 5.6, 1.5), one(0, 'pluck', 50, 0.5), one(4 * b, 'pluck', 47, 0.5),
          ...tune(UP, 0.5 * b, b, 0.85), ...tune(UP, 0.5 * b, b, 0.3, 'bell', 12)];
      }
      if (k === 2) {
        const end = 5.5 * b; // where the answer lands on D
        return [...pad(0, A, 0.6, 6.4, 1.5), ...pad(end, D, 0.6, 10, 1.2), one(0, 'pluck', 45, 0.5), one(end, 'pluck', 50, 0.6),
          ...tune(HOME, 0.5 * b, b, 0.9), ...tune(HOME, 0.5 * b, b, 0.35, 'bell', 12),
          one(end + 0.3, 'bell', 78, 0.4), one(end + 0.6, 'bell', 81, 0.4), one(end + 0.9, 'bell', 86, 0.4), one(end + 1.3, 'bell', 90, 0.35)];
      }
      const out = pad(0, [50, 57, 62, 66], 0.22, 10.4, 3);
      if (r(1) < 0.3) out.push(one(2 + r(2) * 4, 'bell', [78, 81, 86][Math.floor(r(3) * 3)], 0.3));
      return out;
    },
  },

  // the lodge lost: the motif alone, slow, in the minor, left hanging; then a low drone
  lost: {
    bar: 15,
    events(k) {
      if (k === 0) return [...tune(MINOR, 1.2, 1.5, 0.75), { t: 11, inst: 'drone', note: 47, vel: 0.35, dur: 8 }, { t: 11, inst: 'drone', note: 54, vel: 0.24, dur: 8 }];
      return [{ t: 0, inst: 'drone', note: 47, vel: 0.35, dur: 19 }, { t: 0, inst: 'drone', note: 54, vel: 0.24, dur: 19 }];
    },
  },
};

const byTime = (a, b) => a.t - b.t;

// The notes of `state` that start in the span from..to, in seconds since the state began:
// [{ t, inst: 'pluck' | 'pad' | 'bell' | 'drone' | 'tone', note (midi), vel 0..1, dur?, rise?, hold? }]
export function notes(state, intensity, from, to, seed = 0) {
  const part = SCORE[state];
  if (!part || !(to > from)) return [];
  const x = Math.max(0, Math.min(1, intensity || 0));
  const out = [];
  for (let k = Math.max(0, Math.floor(from / part.bar)); k * part.bar < to; k++) {
    for (const e of part.events(k, x, seed)) {
      const t = k * part.bar + e.t;
      if (e.t >= 0 && e.t < part.bar && t >= from && t < to) out.push({ ...e, t });
    }
  }
  return out.sort(byTime);
}

// ---- the busy beds: skiers, the thaw's drips, the cowbells at the finish -----------------

// each skier comes down in linked turns, nearer and then away
function skiers(level, from, to, seed) {
  const SLOT = 2.6;
  const out = [];
  for (let k = Math.max(0, Math.floor(from / SLOT) - 3); k * SLOT < to; k++) {
    for (let who = 0; who < 2; who++) {
      const r = (i) => rnd(seed + 31 * who + 1, k, i);
      if (r(0) >= (who ? Math.max(0, level - 0.4) * 0.9 : k ? 0.25 + 0.6 * level : 1)) continue; // someone is on the run as it opens
      const start = (k + r(1)) * SLOT;
      const turns = 3 + Math.floor(r(2) * 4);
      const every = 0.72 + r(3) * 0.4;
      const pitch = 2300 + r(4) * 1300;
      const far = 0.35 + r(5) * 0.65;
      for (let n = 0; n < turns; n++) {
        const t = start + n * every + (r(10 + n) - 0.5) * 0.1;
        if (t < from || t >= to) continue;
        const arc = Math.sin((Math.PI * (n + 0.7)) / (turns + 0.4));
        out.push({ t, dur: every * 0.82, freq: pitch * (n % 2 ? 1.12 : 0.94), gain: far * (0.35 + 0.65 * arc) });
      }
    }
  }
  return out.sort(byTime);
}

// each icicle drips at its own pace and its own pitch: [seconds between drops, Hz]
const ICICLES = [[2.3, 1760], [3.7, 2217], [5.3, 1397], [4.1, 2637], [8.9, 1175]];
function drips(level, from, to, seed) {
  const out = [];
  const n = Math.min(ICICLES.length, Math.ceil(level * ICICLES.length));
  for (let i = 0; i < n; i++) {
    const [every, freq] = ICICLES[i];
    for (let k = Math.max(0, Math.floor(from / every) - 1); k * every < to; k++) {
      const r = (j) => rnd(seed + 17 * i + 3, k, j);
      const t = (k + 0.5 + (r(0) - 0.5) * 0.7) * every;
      if (t < from || t >= to || r(1) < 0.15) continue;
      out.push({ t, freq: freq * (1 + (r(2) - 0.5) * 0.06), gain: 0.5 + 0.5 * r(3), twice: r(4) < 0.25 });
    }
  }
  return out.sort(byTime);
}

// someone at the fence shakes a cowbell for a second or two; three bells, tuned D F# A
const COWBELLS = [587.3, 740, 880];
function cowbells(level, from, to, seed) {
  const SLOT = 3.2;
  const out = [];
  const n = Math.min(COWBELLS.length, 1 + Math.floor(level * 2.99));
  for (let who = 0; who < n; who++) {
    for (let k = Math.max(0, Math.floor(from / SLOT) - 1); k * SLOT < to; k++) {
      const r = (i) => rnd(seed + 13 * who + 5, k, i);
      if (r(0) >= 0.3 + 0.45 * level) continue;
      const start = (k + r(1)) * SLOT;
      const strikes = 3 + Math.floor(r(2) * 7);
      const every = 0.15 + r(3) * 0.08;
      const loud = 0.5 + 0.5 * r(4);
      for (let j = 0; j < strikes; j++) {
        const t = start + j * every + (r(10 + j) - 0.5) * 0.03;
        if (t < from || t >= to) continue;
        const arc = Math.sin((Math.PI * (j + 0.8)) / (strikes + 0.6));
        out.push({ t, freq: COWBELLS[who], gain: loud * (j % 2 ? 0.6 : 1) * (0.4 + 0.6 * arc) });
      }
    }
  }
  return out.sort(byTime);
}

const BEDS = { skiers, drip: drips, crowd: cowbells };

// What a busy bed plays in the span from..to, in seconds since it began; `level` 0..1 is how busy.
export function bedEvents(kind, level, from, to, seed = 0) {
  const x = Math.max(0, Math.min(1, level || 0));
  if (!BEDS[kind] || !(x > 0) || !(to > from)) return [];
  return BEDS[kind](x, Math.max(0, from), to, seed);
}
