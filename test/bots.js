// Prints how each kind of player fares over the connected run.  node test/bots.js
import { FULL_DAY, cellName } from '../src/rules.js';
import { bots, playRun, bestRun } from '../src/solver.js';
import { RUN, runStartState } from '../src/content.js';

const PLAYERS = [
  ['planner2', 'Solves the dawn and reads tonight\'s forecast'],
  ['planner', 'Solves each dawn perfectly, ignores the forecast'],
  ['greedy', 'Takes the best-looking preview, one shot at a time'],
  ['undercut', 'Habit: always undercut the lowest loaded cell'],
  ['topdown', 'Habit: always the reddest, highest cell'],
  ['idle', 'Fires nothing'],
];
const possible = FULL_DAY * RUN.storms.length;
const line = (shots) => shots.map(cellName).join('>') || 'no charge';
console.log(`Connected run: Dawn ${RUN.firstDawn} to Dawn ${RUN.firstDawn + RUN.storms.length - 1}, storms ${RUN.storms.join(', ')}; $${possible}k possible`);
for (const [name, what] of PLAYERS) {
  const r = playRun(runStartState(), RUN.storms, bots[name]);
  const days = r.days.map((d, k) => `Dawn ${RUN.firstDawn + k}: ${line(d.shots)} = $${d.income}k${d.lodgeLost ? ' LODGE LOST' : d.towerHit ? ' (lift hit)' : ''}`).join(' | ');
  console.log(`${what.padEnd(52)} banked $${String(r.bank).padStart(2)}k  ${r.lodgeLostOn < 0 ? 'lodge stands' : `lodge lost at Dawn ${RUN.firstDawn + r.lodgeLostOn}`}`);
  console.log(`    ${days}`);
}
const best = bestRun(runStartState(), RUN.storms);
console.log(`Full search, lodge standing: $${best.bank}k  (${best.line.map(line).join(' | ')})`);
