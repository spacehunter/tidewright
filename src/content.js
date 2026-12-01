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
    note: 'Amber snow is loaded. Tap a cell to see its slide, then fire. A slide grows with every loaded cell it crosses, and a run it reaches is closed today.',
    goal: 'Bring down all three loaded cells and keep every run open.',
    hint: 'Bottom first: D4 stops short and leaves debris, then D3 stops on it.',
  },
  {
    id: 'dawn2',
    title: 'Dawn 2',
    rows: ['02200', '01000', '01000', '00001'],
    storm: '',
    note: 'Red snow is PRIMED: at noon it lets go by itself, and red takes the red beside it. Look at Noon view. It reaches the lift tower.',
    goal: 'Make the noon slide stop short of the lift tower, with every run open.',
    hint: 'Don’t shoot the red, and not the cell under it: that wakes it. Take B3 away, then let noon work.',
  },
  {
    id: 'dawn3',
    title: 'Dawn 3',
    rows: ['02200', '01001', '01010', '01010'],
    storm: 'WW',
    note: 'Snowflakes show tonight’s storm: each lifts a cell one step, loaded to PRIMED. Red cells that touch cannot be taken apart tomorrow.',
    goal: 'Open every run today, and leave the storm nothing to turn red.',
    hint: 'One charge low in the Bowl saves the lift. Spend the other two on the Gully, bottom first, while it is still amber.',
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
    'Five dawns later. From here the mountain carries over and a pressed Noon stands. The upper forest is already flat: only C6 shields the lodge. Look at Tomorrow before you press Noon.',
    'Last night’s storm has landed on the mountain you left. Check Noon view first.',
    'Last dawn of this run.',
  ],
  // the most any plan can bank over the run with the lodge standing (checked in test/run.test.js)
  bestBank: 22,
};

export const teachingState = (dawn) => stateFromRows(dawn.rows);
export const runStartState = () => stateFromRows(RUN.start.rows, RUN.start);

const STORM_TEXT = {
  WW: 'west wind on the Gully and Horn (D, E)',
  EW: 'east wind on the Nursery and Bowl (A, B)',
  RG: 'ridge storm on rows 1 and 2',
  LO: 'low storm on rows 3 and 4',
  CF: 'snow on the Face (C, B2, D2)',
  A: 'snow on every cell',
};

export function stormText(kind) {
  if (!kind || kind === '0') return 'clear';
  return kind.split('+').map((part) => STORM_TEXT[part]).join(', and ');
}
