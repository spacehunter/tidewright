// The season as phase 1 had it, for the "before" half of the bot table: three
// fixed boards, then storms drawn the way the deep dive's model drew them, every
// day a sun day, no exploder and no race.

import { TEACHING } from '../../src/content.js';
import { mulberry } from '../../src/generator.js';

const POOL = ['WW', 'EW', 'RG', 'LO', 'WW+CF', 'EW+CF', 'RG', 'LO', 'A', 'CF+RG', 'CF+LO', 'WW+RG', 'EW+LO'];
export function modelStorms(seed) {
  const rand = mulberry(seed * 104729);
  const storms = ['WW'];
  for (let k = 0; k < 8; k++) storms.push(POOL[Math.floor(rand() * POOL.length)]);
  return storms;
}
export function phase1Season(seed) {
  return {
    id: 0, // coached like the first season
    boards: TEACHING.map((dawn) => dawn.rows),
    retry: 3,
    storms: ['', '', '', ...modelStorms(seed), ''],
    weather: ['', ...new Array(12).fill('sun')],
    race: 0,
    exploder: 0,
    best: 0,
  };
}
