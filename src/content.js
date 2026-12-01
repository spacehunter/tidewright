// The boards of the prototype: three fixed teaching dawns, then one short run
// of connected dawns. Boards and storms come from docs/powder_keg_deep_dive.html
// and the model behind it (Dawn 2's board is not in either; see README).

import { stateFromRows } from './rules.js';

// Snow rows are ridge first, one digit per lane A-E: 0 settled, 1 loaded, 2 primed.
export const TEACHING = [
  {
    id: 'dawn1',
    title: 'Dawn 1',
    rows: ['00000', '00000', '00010', '00011'],
    storm: '',
    note: 'Tap an amber cell to preview its slide, then fire. A slide grows with each loaded cell it crosses.',
    goal: 'Bring down all three; keep every run open.',
    hint: 'Bottom first: D4 stops short and leaves debris, then D3 stops on it.',
  },
  {
    id: 'dawn2',
    title: 'Dawn 2',
    rows: ['02200', '01000', '01000', '00001'],
    storm: '',
    note: 'Red is PRIMED: it goes by itself at noon and takes the red beside it. Noon view shows it reach the lift tower.',
    goal: 'Make it stop short.',
    hint: 'Don’t shoot the red or the cell under it. Take B3 away, then let noon work.',
  },
  {
    id: 'dawn3',
    title: 'Dawn 3',
    rows: ['02200', '01001', '01010', '01010'],
    storm: 'WW',
    note: '❄ marks tonight’s storm: each cell it hits goes up one step. Red cells that touch can’t be split tomorrow.',
    goal: 'Open every run; leave nothing to turn red.',
    hint: 'One charge low in the Bowl for the lift, two on the Gully, bottom first.',
  },
];

// The connected run: the document's Dawn 8 board (season 18 of the model, reached
// by careful play) and the storms that followed it in that season.
export const RUN = {
  firstDawn: 8,
  start: {
    rows: ['12112', '21112', '11111', '11111'],
    debris: { B5: 1, D5: 1, E5: 1 },
    forestLost: ['C5'],
  },
  // storms[d] falls on the night after the run's dawn d; the last is forecast only
  storms: ['WW+CF', 'LO', 'EW+LO'],
  notes: [
    'Five dawns on. The mountain now carries over and Noon stands. The upper forest is flat: only C6 shields the lodge. Check Tomorrow before Noon.',
    'Last night’s storm landed on the mountain you left. Check Noon view first.',
    'Last dawn of this run.',
  ],
  // the most any plan can bank over the run with the lodge standing (checked in test/run.test.js)
  bestBank: 22,
};

export const teachingState = (dawn) => stateFromRows(dawn.rows);
export const runStartState = () => stateFromRows(RUN.start.rows, RUN.start);

const STORM_TEXT = {
  WW: 'west wind (D, E)',
  EW: 'east wind (A, B)',
  RG: 'ridge (rows 1, 2)',
  LO: 'low (rows 3, 4)',
  CF: 'Face (C, B2, D2)',
  A: 'everywhere',
};

export function stormText(kind) {
  if (!kind || kind === '0') return 'clear';
  return kind.split('+').map((part) => STORM_TEXT[part]).join(' + ');
}
