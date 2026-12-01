// Tidewright level data. Plain data only: the engine reads it, never the
// other way round.
//
// bed[x]     seabed height of cell x, in tide levels (water depth = tide - bed)
// arches[x]  underside height of a rock arch over cell x
// harbour    first harbour cell; a boat that reaches it is moored for good
// boats      { x, draft, mast, kind }: floats when depth >= draft,
//            fits under an arch when tide + mast <= arch height
// budget     tides before the storm arrives; par = fewest tides (tools/solve.mjs)

export const CHAPTERS = [
  { id: 'moonrise', name: 'Moonrise', levels: [0, 1, 2] },
];

export const LEVELS = [
  {
    id: '1-1',
    name: 'First Flood',
    hint: 'Drag the moon up the sky. The rising tide carries the boat over the reef.',
    maxTide: 6,
    startTide: 0,
    budget: 3,
    par: 1,
    bed: [0, 0, 1, 3, 1, 1, 1],
    arches: {},
    harbour: 6,
    boats: [{ x: 0, draft: 1, mast: 2, kind: 'skiff' }],
  },
  {
    id: '1-2',
    name: 'The Low Arch',
    hint: 'The mast will not clear the arch at this tide. Let the water fall: the sandbar holds the boat.',
    maxTide: 6,
    startTide: 4,
    budget: 4,
    par: 2,
    bed: [0, 3, 1, 1, 1, 1, 1],
    arches: { 4: 5, 5: 5 },
    harbour: 6,
    boats: [{ x: 3, draft: 1, mast: 2, kind: 'skiff' }],
  },
  {
    id: '1-3',
    name: 'Bar and Arch',
    hint: 'High water to cross the bar, low water to pass the arch. Mind the mast.',
    maxTide: 6,
    startTide: 0,
    budget: 5,
    par: 3,
    bed: [0, 0, 3, 1, 1, 1, 1, 1],
    arches: { 5: 5, 6: 5 },
    harbour: 7,
    boats: [{ x: 0, draft: 1, mast: 2, kind: 'skiff' }],
  },
];
