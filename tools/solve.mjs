// Level checker: finds the fewest tides that bring every boat home, and
// prints one optimal sequence of tide levels. Usage: node tools/solve.mjs [levelIndex]
import { LEVELS } from '../data/levels.js';
import { initialState, step } from '../src/sim.js';

export function solve(level, cap = 200000) {
  const key = (s) => `${s.tide}|${s.dir}|${s.boats.map((b) => b.x).join(',')}`;
  const start = initialState(level);
  const best = new Map([[key(start), 0]]);
  const prev = new Map();
  const dq = [start];
  let head = 0;
  // 0-1 BFS with a deque emulated by two arrays.
  let front = [start];
  let back = [];
  let seen = 0;
  while (front.length || back.length) {
    if (!front.length) { front = back; back = []; }
    const s = front.pop();
    const k = key(s);
    if (best.get(k) < s.moves) continue;
    if (++seen > cap) return { error: 'state cap' };
    if (s.status === 'won') {
      const path = [];
      let c = k;
      while (c) { path.unshift(Number(c.split('|')[0])); c = prev.get(c); }
      return { moves: s.moves, path, explored: seen };
    }
    for (const d of [1, -1]) {
      const { state: n } = step(level, s, d);
      if (n === s || n.status === 'lost') continue;
      const nk = key(n);
      if (!best.has(nk) || best.get(nk) > n.moves) {
        best.set(nk, n.moves);
        prev.set(nk, k);
        (n.moves === s.moves ? front : back).push(n);
      }
    }
  }
  void dq; void head;
  return { moves: null, explored: seen };
}

// Collapse a step-by-step path into the tide levels where it turns.
export function turns(path) {
  const out = [path[0]];
  for (let i = 1; i < path.length; i++) {
    const d = Math.sign(path[i] - path[i - 1]);
    const pd = i > 1 ? Math.sign(path[i - 1] - path[i - 2]) : 0;
    if (pd !== 0 && d !== pd) out.push(path[i - 1]);
  }
  out.push(path[path.length - 1]);
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const only = process.argv[2];
  let bad = 0;
  LEVELS.forEach((lv, i) => {
    if (only !== undefined && String(i) !== only) return;
    const r = solve(lv);
    const ok = r.moves !== null && r.moves === lv.par && lv.par <= lv.budget;
    if (!ok) bad++;
    console.log(`${ok ? 'ok ' : 'BAD'} ${i + 1}. ${lv.name}: best ${r.moves} tides (par ${lv.par}, budget ${lv.budget}), tide turns ${r.path ? turns(r.path).join(' > ') : '-'}, ${r.explored} states`);
  });
  process.exit(bad ? 1 : 0);
}
