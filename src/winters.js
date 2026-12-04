// The winters that can be played by their seed. Each one was drawn by the generator and then
// solved from end to end (tools/verify-winters.js): there is a line of play that keeps the
// lodge, and the most such a line can bank is known and written here. A draw the solver could
// not finish, or that failed a check, was thrown away and the seed drawn again (`attempt`).

import { generateSeason } from './generator.js';

// one entry per seed, from seed 1: [attempt, best]
export const WINTERS = [
  [3, 110], [0, 112], [8, 112], [12, 108], [6, 112], [3, 110], [0, 110], [0, 110], [10, 112], [6, 112],
  [0, 108], [2, 110], [0, 110], [4, 107], [2, 110], [0, 112], [0, 110], [1, 107], [2, 109], [0, 112],
  [2, 109], [3, 110], [3, 110], [0, 110], [3, 106], [0, 107], [1, 110], [7, 112], [0, 112], [5, 107],
  [3, 110], [3, 109], [1, 107], [1, 112], [0, 112], [3, 112], [1, 109], [1, 112], [2, 110], [5, 108],
  [2, 112], [0, 109], [0, 110], [1, 109], [3, 109], [0, 112], [5, 99], [1, 110], [1, 109], [3, 110],
  [3, 110], [2, 108], [0, 110], [3, 103], [3, 112], [1, 109], [3, 106], [4, 107], [7, 109], [3, 112],
  [2, 110], [1, 112], [2, 110], [6, 105], [0, 107], [1, 112], [0, 109], [0, 104], [0, 110], [0, 110],
  [5, 112], [0, 109], [0, 109], [0, 109], [2, 110], [3, 110], [3, 108], [2, 110], [1, 108], [0, 107],
];
export const WINTER_COUNT = WINTERS.length;

// the season for a seed, or null if there is none
export function winter(seed) {
  if (!Number.isInteger(seed) || seed < 1 || seed > WINTER_COUNT) return null;
  const [attempt, best] = WINTERS[seed - 1];
  return { ...generateSeason(seed, attempt), best };
}

// What a player typed, as a seed: a number is taken as it is (wrapped round into the list),
// anything else is hashed, so a word works too. 0 for nothing typed.
export function seedFrom(text) {
  const typed = String(text ?? '').trim().toLowerCase();
  if (!typed) return 0;
  if (/^\d+$/.test(typed)) {
    const n = Number(typed.slice(-9));
    return n >= 1 && n <= WINTER_COUNT ? n : ((n + WINTER_COUNT - 1) % WINTER_COUNT) + 1;
  }
  let h = 2166136261;
  for (let k = 0; k < typed.length; k++) { h ^= typed.charCodeAt(k); h = Math.imul(h, 16777619); }
  return ((h >>> 0) % WINTER_COUNT) + 1;
}

// One winter a day, the same for everyone, with no server: the days since 2026 began, wrapped.
export function seedOfTheDay(date = new Date()) {
  const days = Math.floor((Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) - Date.UTC(2026, 0, 1)) / 86400000);
  return (((days % WINTER_COUNT) + WINTER_COUNT) % WINTER_COUNT) + 1;
}
