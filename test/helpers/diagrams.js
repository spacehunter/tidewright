// Reads the board diagrams out of docs/powder_keg_deep_dive.html so the tests can
// compare the rules module with what the document shows. The diagrams are SVGs
// drawn from the checked model: 60x50 cells, origin at (20, 20).

import { readFileSync } from 'node:fs';
import { COLS, N, STEEP, idx, rowOf, cellName } from '../../src/rules.js';

const DOC = new URL('../../docs/powder_keg_deep_dive.html', import.meta.url);
const CW = 60;
const CH = 50;
const LEFT = 20;
const TOP = 20;
const cellAt = (x, y) => idx(Math.floor((y - TOP) / CH), Math.floor((x - LEFT) / CW));
const SNOW_BY_FILL = { '#f7fafd': 0, '#f5c04a': 1, '#de4f38': 2 };
const num = (s) => Number(s);
const names = (list) => [...list].sort((a, b) => a - b).map(cellName);

export function loadDiagrams() {
  const html = readFileSync(DOC, 'utf8');
  const diagrams = new Map();
  for (const m of html.matchAll(/<svg[^>]*aria-label="([^"]*)"[^>]*>(.*?)<\/svg>/gs)) {
    diagrams.set(m[1].replace(/’/g, "'"), parse(m[2]));
  }
  return diagrams;
}

function parse(svg) {
  const d = {
    snow: [], debris: new Array(N).fill(0), forest: new Array(N).fill(0),
    released: [], flow: new Array(N).fill(0), stops: [], hits: [], shot: null,
    forecast: [], pills: null, dashed: false,
  };
  // the 35 cells, in board order
  const cells = [...svg.matchAll(/<rect x="([\d.]+)" y="([\d.]+)" width="60" height="50" fill="(#[0-9a-f]+)" stroke="#c3d1de"\/>/g)];
  if (cells.length !== N) throw new Error(`expected ${N} cells in a diagram, found ${cells.length}`);
  cells.forEach((m, i) => {
    if (cellAt(num(m[1]), num(m[2])) !== i) throw new Error('diagram cells out of order');
    if (rowOf(i) < STEEP) {
      if (!(m[3] in SNOW_BY_FILL)) throw new Error(`unknown snow colour ${m[3]}`);
      d.snow.push(SNOW_BY_FILL[m[3]]);
    }
  });
  while (d.snow.length < N) d.snow.push(0);
  for (const m of svg.matchAll(/<rect x="([\d.]+)" y="([\d.]+)" width="52" height="5\.5" rx="2" fill="#8ea3b8"\/>/g)) {
    d.debris[cellAt(num(m[1]), num(m[2]))] += 1;
  }
  for (const m of svg.matchAll(/<text x="([\d.]+)" y="([\d.]+)"[^>]*>(forest|flattened)<\/text>/g)) {
    if (m[3] === 'forest') d.forest[cellAt(num(m[1]), num(m[2]))] = 1;
  }
  for (const m of svg.matchAll(/<rect x="([\d.]+)" y="([\d.]+)" width="56" height="46" fill="none" stroke="#17293b" stroke-width="3" ([^>]*)\/>/g)) {
    d.released.push(cellAt(num(m[1]), num(m[2])));
    if (m[3].includes('stroke-dasharray')) d.dashed = true;
  }
  for (const m of svg.matchAll(/<circle cx="([\d.]+)" cy="([\d.]+)" r="10"[^>]*\/><text[^>]*>(\d+)<\/text>/g)) {
    d.flow[cellAt(num(m[1]), num(m[2]))] = num(m[3]);
  }
  for (const m of svg.matchAll(/<path d="M([\d.]+) ([\d.]+) h26" stroke="#17293b" stroke-width="4"/g)) {
    d.stops.push(cellAt(num(m[1]) + 13, num(m[2]) - 14));
  }
  for (const m of svg.matchAll(/<text x="([\d.]+)" y="([\d.]+)"[^>]*>HIT<\/text>/g)) {
    d.hits.push(cellAt(num(m[1]), num(m[2]) + 14));
  }
  const shot = svg.match(/<circle cx="([\d.]+)" cy="([\d.]+)" r="9"/);
  if (shot) d.shot = cellAt(num(shot[1]), num(shot[2]));
  for (const m of svg.matchAll(/<g stroke="[^"]*" stroke-width="1\.5" stroke-linecap="round"><path d="M([\d.]+) ([\d.]+) h10/g)) {
    d.forecast.push(cellAt(num(m[1]), num(m[2])));
  }
  const pills = [...svg.matchAll(/>(Green|Blue|Black) (open|closed)<\/text>/g)];
  if (pills.length) d.pills = Object.fromEntries(pills.map((m) => [m[1], m[2]]));
  return d;
}

// The board of a state, in the same shape the parser returns.
export function boardOf(s) {
  return { snow: s.snow.slice(), debris: s.debris.slice(), forest: s.forest.slice() };
}

// A slide log reduced to what a diagram draws.
export function overlayOf(log, feat) {
  const hits = [];
  const stops = [];
  for (let i = STEEP * COLS; i < N; i++) {
    if (log.flow[i] > 0 && (feat[i] === 'W' || feat[i] === 'L')) hits.push(i);
  }
  for (const i of log.stops) if (!hits.includes(i)) stops.push(i);
  return { released: names(log.released), flow: log.flow.slice(), stops: names(stops), hits: names(hits) };
}

export function overlayOfDiagram(d) {
  return { released: names(d.released), flow: d.flow.slice(), stops: names(d.stops), hits: names(d.hits) };
}
