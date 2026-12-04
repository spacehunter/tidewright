// Seasons from a seed. Pure and repeatable: the same seed always gives the same
// winter, so a season can be shared by its number. Nothing here is random at
// play time: a season is drawn once, and every storm in it is forecast.
//
// A generated season has no teaching dawns: the mountain is kept from Dawn 1.
// Like the first season it has an arc: one-sided storms early, two-front storms
// later, a cold snap, the exploder, a race day, the dump and a thaw on the last morning.

export function mulberry(seed) {
  let a = seed;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ONE = ['WW', 'EW', 'RG', 'LO', 'CF'];
const TWO = ['WW+CF', 'EW+CF', 'CF+RG', 'CF+LO', 'WW+RG', 'EW+LO', 'WW+LO', 'EW+RG'];
const DAWNS = 12;

// What a season is made of. The switches exist so the model check can run the
// same winters with one thing left out.
export const DEFAULTS = Object.freeze({ cold: true, thaw: true, dump: true, exploder: true, race: true });

// `attempt` draws another winter for the same seed (used when one fails the solver's checks).
export function generateSeason(seed, attempt = 0, options = DEFAULTS) {
  const rand = mulberry(Math.imul(seed, 104729) + Math.imul(attempt + 1, 7919));
  const pick = (list) => list[Math.floor(rand() * list.length)];
  const between = (lo, hi) => lo + Math.floor(rand() * (hi - lo + 1));

  // Dawn 1: a light board, a handful of loaded cells and a little red on the ridge
  const snow = new Array(20).fill(0);
  for (let i = 0; i < 20; i++) if (rand() < 0.32) snow[i] = 1;
  snow[between(0, 4)] = 2;
  if (rand() < 0.5) snow[between(0, 9)] = 2;
  const rows = [0, 1, 2, 3].map((r) => snow.slice(r * 5, r * 5 + 5).join(''));

  // the dawns of the season's events, each on a dawn of its own
  const cold = between(4, 6);
  let exploder = between(5, 8);
  if (exploder === cold) exploder += 1;
  const dumpDawn = between(9, 11);
  let race = between(8, 11);
  if (race === dumpDawn) race = race === 11 ? 8 : race + 1;
  if (race === exploder) race += 1;
  if (race === dumpDawn) race += 1; // (exploder 8, dump 9: the race moves to 10)

  const storms = new Array(DAWNS + 1).fill('');
  for (let d = 1; d < DAWNS; d++) {
    const two = d >= 7 ? rand() < 0.8 : d >= 4 ? rand() < 0.4 : false;
    storms[d] = pick(two ? TWO : ONE);
  }
  if (options.dump) storms[(options.dump === 'eve' ? DAWNS - 1 : dumpDawn) - 1] = 'A';
  const weather = new Array(DAWNS + 1).fill('sun');
  weather[0] = '';
  if (options.cold) weather[cold] = 'cold';
  if (options.cold === 2) weather[cold + 1] = 'cold';
  if (options.cold === 'late') { weather[cold] = 'sun'; weather[cold + 3] = 'cold'; }
  if (options.cold === 'late2') { weather[cold] = 'sun'; weather[cold + 3] = 'cold'; weather[cold + 4] = 'cold'; }
  if (options.cold === 'storm') { storms[cold - 1] = 'RG'; storms[cold] = pick(TWO); }
  if (options.thawMid) weather[options.thawMid === true ? 8 : options.thawMid] = 'thaw';
  if (options.thaw) weather[DAWNS] = 'thaw';
  return {
    id: seed,
    boards: [rows],
    retry: 0,
    storms,
    weather,
    race: options.race ? race : 0,
    exploder: options.exploder ? exploder : 0,
    exploderAuto: options.exploder === 'auto',
    best: 0,
  };
}
