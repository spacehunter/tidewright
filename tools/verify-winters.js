// Solves seasons from end to end and writes the list of winters that can be played by seed.
//   node tools/verify-winters.js [--count 60] [--nodes 20000] [--threads n] [--first]
// For each seed from 1 it draws a season, checks it, and solves it exactly (solver.js,
// bestSeason). A draw is thrown away and the seed drawn again when:
//   - the planning bot, which sees no further than tonight's forecast, loses the lodge;
//   - the player who fires nothing keeps the lodge and banks half of the best (too tame);
//   - the search does not finish within `--nodes` boards (its best income would not be known).
// Writes the table in src/winters.js and test/fixtures/winters.json (the best line of each
// winter, which the tests replay). Seeds already in the fixture are kept: raise --count to add.
// `--first` solves the first season instead and writes its best line to the fixture.

import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { availableParallelism } from 'node:os';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { bestSeason } from '../src/solver.js';
import { generateSeason } from '../src/generator.js';
import { FIRST_SEASON } from '../src/content.js';
import * as Season from '../src/season.js';
import { playSeason } from '../test/helpers/players.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const MAX_ATTEMPTS = 60;

function verify({ seed, maxNodes }) {
  let tried = 0;
  const why = { planner: 0, tame: 0, search: 0 };
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    tried += 1;
    const spec = generateSeason(seed, attempt);
    const planner = Season.summary(playSeason('planner2', spec));
    if (!planner.lodgeStands) { why.planner += 1; continue; }
    const idle = Season.summary(playSeason('idle', spec));
    const found = bestSeason(spec, { maxNodes, floor: planner.bank });
    if (!found || found.gaveUp) { why.search += 1; continue; }
    if (idle.lodgeStands && idle.bank * 2 >= found.best) { why.tame += 1; continue; }
    return { seed, attempt, best: found.best, line: found.line, possible: Season.possibleOf(spec), planner: planner.bank, nodes: found.nodes, tried, why };
  }
  return { seed, failed: true, tried, why };
}

function main() {
  const args = process.argv.slice(2);
  const arg = (name, fallback) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback);
  const fixturePath = resolve(root, 'test/fixtures/winters.json');
  const fixture = existsSync(fixturePath) ? JSON.parse(readFileSync(fixturePath, 'utf8')) : { winters: [] };
  const have = new Map(fixture.winters.map((w) => [w.seed, w]));
  let first = fixture.first || null;
  const writeFixture = (nodes) => {
    const all = [...have.values()].sort((a, b) => a.seed - b.seed);
    writeFileSync(fixturePath, `{"nodes":${nodes},\n"first":${JSON.stringify(first)},\n"winters":[\n${all.map((w) => JSON.stringify(w)).join(',\n')}\n]}\n`);
  };
  if (args.includes('--first')) {
    const found = bestSeason(FIRST_SEASON, { maxNodes: Number(arg('--nodes', 400000)) });
    if (!found || found.gaveUp) { console.log('first season: the search did not finish'); return; }
    console.log(`first season: best $${found.best}k of $${Season.possibleOf(FIRST_SEASON)}k (${found.nodes} boards)`);
    if (found.best !== FIRST_SEASON.best) console.log(`src/content.js says $${FIRST_SEASON.best}k: correct it`);
    first = { best: found.best, possible: Season.possibleOf(FIRST_SEASON), line: found.line };
    writeFixture(fixture.nodes || 0);
    return;
  }
  const maxNodes = Number(arg('--nodes', 20000));
  const count = Number(arg('--count', 60));
  const threads = Number(arg('--threads', Math.max(1, availableParallelism() - 2)));
  const tasks = [];
  for (let seed = 1; seed <= count; seed++) if (!have.has(seed)) tasks.push({ seed, maxNodes });

  const write = () => {
    // the list has no gaps: it ends before the first seed that is not solved yet
    const list = [];
    for (let seed = 1; have.has(seed); seed++) list.push(have.get(seed));
    writeFixture(maxNodes);
    const path = resolve(root, 'src/winters.js');
    const src = readFileSync(path, 'utf8');
    const open = src.indexOf('export const WINTERS = [');
    const close = src.indexOf('\n];', open);
    if (open < 0 || close < 0) throw new Error('src/winters.js: the table was not found');
    const cells = list.map((w) => `[${w.attempt}, ${w.best}]`);
    const rows = [];
    for (let k = 0; k < cells.length; k += 10) rows.push(`  ${cells.slice(k, k + 10).join(', ')},`);
    writeFileSync(path, `${src.slice(0, open)}export const WINTERS = [\n${rows.join('\n')}${src.slice(close)}`);
    return list.length;
  };

  let next = 0;
  let live = Math.min(threads, tasks.length);
  if (!live) { console.log(`${write()} winters in the list; nothing to do`); return; }
  const started = Date.now();
  for (let k = 0; k < live; k++) {
    const w = new Worker(new URL(import.meta.url));
    const feed = () => {
      if (next < tasks.length) { w.postMessage(tasks[next++]); return; }
      w.terminate();
      live -= 1;
      if (live === 0) console.log(`${write()} winters in the list (${Math.round((Date.now() - started) / 1000)} s)`);
    };
    w.on('message', (r) => {
      if (r.failed) {
        console.log(`seed ${r.seed}: no draw passed in ${r.tried} (${JSON.stringify(r.why)})`);
      } else {
        have.set(r.seed, { seed: r.seed, attempt: r.attempt, best: r.best, possible: r.possible, planner: r.planner, line: r.line });
        console.log(`seed ${r.seed}: draw ${r.attempt}, best $${r.best}k of $${r.possible}k, planner $${r.planner}k, ${r.nodes} boards (${JSON.stringify(r.why)})`);
        write();
      }
      feed();
    });
    w.on('error', (err) => { throw err; });
    feed();
  }
}

if (isMainThread) main();
else parentPort.on('message', (task) => parentPort.postMessage(verify(task)));
