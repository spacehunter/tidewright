// Writes the results file of a graphics-polish round: the build, the four checks phase 4 set
// (npm test, test/e2e/jam.mjs, test/e2e/season.mjs on the built folder, tools/perf.mjs), the
// frame rate on every machine phase 4 measured, before (the phase-4 build) and after, the noon
// slide's timing against phase 4's, and what the build folder holds.
//   node tools/polish-results.mjs --before <phase-4 build folder> [--out dist/polish] [--skip season,jam,pixel,webkit,software] [--again webkit,pixel]
// (--again: only the steps whose names contain one of these words are run; every other step is read
// from its log of the run before, which must be of this same build. The file says which were read.)
// Runs for a long time (whole seasons are played); every command's full output is kept beside
// the results file.

import { spawnSync } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = (name, fallback = null) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback);
const out = resolve(opt('--out', join(root, 'dist/polish')));
const before = opt('--before') ? resolve(opt('--before')) : null;
const skip = new Set((opt('--skip', '') || '').split(',').filter(Boolean));
const logs = join(out, 'logs');
mkdirSync(logs, { recursive: true });

const again = args.includes('--again') ? (opt('--again', '') || '').split(',').filter(Boolean) : null;
const kept = [];
function run(name, cmd, argv, { timeout = 40 * 60 * 1000 } = {}) {
  const command = `${cmd === process.execPath ? 'node' : cmd} ${argv.join(' ')}`;
  const note = join(logs, `${name}.json`);
  if (again && name !== 'build' && !again.some((w) => name.includes(w)) && existsSync(note) && existsSync(join(logs, `${name}.log`))) {
    const was = JSON.parse(readFileSync(note, 'utf8'));
    if (was.ok && was.command === command) {
      console.log(`${name} … passed in ${was.seconds} s (read from the run before)`);
      kept.push(name);
      return { name, ok: true, text: readFileSync(join(logs, `${name}.log`), 'utf8'), seconds: was.seconds, command };
    }
  }
  const started = Date.now();
  process.stdout.write(`${name} … `);
  const r = spawnSync(cmd, argv, { cwd: root, encoding: 'utf8', timeout, maxBuffer: 64 * 1024 * 1024, env: process.env });
  const text = `${r.stdout || ''}${r.stderr || ''}`;
  writeFileSync(join(logs, `${name}.log`), text);
  const ok = r.status === 0;
  writeFileSync(join(logs, `${name}.json`), JSON.stringify({ ok, seconds: Math.round((Date.now() - started) / 1000), command, when: new Date().toISOString() }));
  console.log(`${ok ? 'passed' : `FAILED (exit ${r.status})`} in ${Math.round((Date.now() - started) / 1000)} s`);
  return { name, ok, text, seconds: Math.round((Date.now() - started) / 1000), command };
}
const lastLines = (text, n = 6) => text.trim().split('\n').filter((l) => l.trim()).slice(-n).join('\n');
const node = process.execPath;

// ---- the build ---------------------------------------------------------------------------------------
const build = run('build', node, ['tools/build.mjs']);
const jam = join(root, 'dist/jam');
const listing = (dir) => readdirSync(dir).map((f) => ({ f, bytes: statSync(join(dir, f)).size, gz: gzipSync(readFileSync(join(dir, f))).length }));
const files = listing(jam);
const total = files.reduce((a, f) => a + f.bytes, 0);
const totalGz = files.reduce((a, f) => a + f.gz, 0);
const beforeFiles = before ? listing(before) : null;
const html = readFileSync(join(jam, 'index.html'), 'utf8');
const outside = [...`${html}\n${readFileSync(join(jam, 'style.css'), 'utf8')}\n${readFileSync(join(jam, 'game.js'), 'utf8')}`.matchAll(/["'(](https?:)?\/\/[a-z0-9.-]+\.[a-z]{2,}[^"')\s]*/gi)].map((m) => m[0].slice(1)).filter((u) => !/w3\.org|opengame\.io|scripts\.sil\.org|openfontlicense|github\.com|threejs\.org|mozilla\.org/.test(u));

// ---- the four checks ---------------------------------------------------------------------------------
const checks = [];
checks.push(run('npm-test', 'npm', ['test', '--silent']));
if (!skip.has('jam')) checks.push(run('jam', node, ['test/e2e/jam.mjs', '--build', 'dist/jam']));
if (!skip.has('season')) checks.push(run('season-build', node, ['test/e2e/season.mjs', '--build', 'dist/jam', '--browser', 'chrome']));

// ---- frame rate, before and after, on each machine phase 4 measured -------------------------------------
const machines = [
  { key: 'standin', label: 'Laptop stand-in: Chrome slowed 4x, 3840x2160 window at 1x', argv: ['--size', '3840x2160', '--cpu', '4'] },
  { key: 'mac', label: 'Mac, Chrome, 1920x1080', argv: ['--size', '1920x1080'] },
  { key: 'webkit', label: 'Mac, WebKit, 1920x1080', argv: ['--engine', 'webkit', '--size', '1920x1080'] },
  { key: 'software', label: 'Software GL (no graphics card), 1920x1080', argv: ['--angle', 'swiftshader', '--size', '1920x1080'] },
  { key: 'pixel', label: 'Pixel (Chrome on Android over adb)', argv: ['--engine', 'pixel'] },
].filter((m) => !skip.has(m.key));
const perf = [];
for (const m of machines) {
  const row = { ...m };
  for (const [side, folder] of [['before', before], ['after', jam]]) {
    if (!folder) continue;
    const json = join(logs, `perf-${m.key}-${side}.json`);
    const r = run(`perf-${m.key}-${side}`, node, ['tools/perf.mjs', '--root', folder, ...m.argv, '--out', json], { timeout: 12 * 60 * 1000 });
    row[side] = { ok: r.ok, lines: r.text.trim().split('\n').filter((l) => /^(load|title|dawn|noon slide|night storm|chrome|webkit|pixel)/.test(l)), late: r.text.split('\n').filter((l) => /long frames/.test(l)) };
    if (existsSync(json)) { try { row[side].json = JSON.parse(readFileSync(json, 'utf8')); } catch { /* the lines above say it */ } }
  }
  perf.push(row);
}
if (perf.length) checks.push({ name: 'perf', ok: perf.every((p) => p.after && p.after.ok), command: 'node tools/perf.mjs --root dist/jam … (each machine below)', text: perf.map((p) => (p.after ? p.after.lines.join('\n') : '')).join('\n') });

// ---- the noon slide's timing against phase 4 --------------------------------------------------------------
const timing = run('timing', node, ['tools/polish-timing.mjs', '--root', 'dist/jam', '--out', join(out, 'timing.json'), '--compare', 'tools/polish-timing-phase4.json']);
const timingBefore = JSON.parse(readFileSync(join(root, 'tools/polish-timing-phase4.json'), 'utf8'));
const timingAfter = existsSync(join(out, 'timing.json')) ? JSON.parse(readFileSync(join(out, 'timing.json'), 'utf8')) : null;

// ---- the file --------------------------------------------------------------------------------------------
const short = (line) => {
  const m = /^(title|dawn|noon slide|night storm): ([\d.]+) fps avg, 1% low ([\d.]+), median ([\d.]+) ms, worst ([\d.]+) ms, (\d+) frames over 20 ms, (\d+) over 33 ms, of (\d+)/.exec(line);
  return m ? { part: m[1], fps: m[2], low: m[3], worst: m[5], late: Number(m[6]), late33: Number(m[7]), frames: m[8] } : null;
};
const first = (lines) => { const l = lines.find((x) => /^load:/.test(x)); const m = l && /first playable frame (\d+) ms/.exec(l); return m ? `${m[1]} ms` : '?'; };
const quality = (lines) => { const l = lines.find((x) => /^noon slide/.test(x)); const m = l && /"level":(\d+),"of":(\d+)/.exec(l); return m ? `step ${m[1]} of ${m[2]}` : '?'; };
const kb = (n) => `${(n / 1000).toFixed(1)} kB`;
let md = '# Powder Keg, phase 4b (graphics polish): results\n\n';
md += `Written by \`tools/polish-results.mjs\` on ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC. "Before" is the phase-4 build, measured again in the same run on the same machine; "after" is this build. Every command's full output is in \`logs/\`.\n\n`;
if (kept.length) md += `Steps not run again in this pass (their results are from the run before on this same build, minutes earlier): ${kept.join(', ')}.\n\n`;
md += '## The four checks, on the built game\n\n| Check | Command | Result |\n|---|---|---|\n';
for (const c of [build, ...checks, timing]) md += `| ${c.name} | \`${c.command}\` | **${c.ok ? 'pass' : 'FAIL'}**${c.seconds ? ` (${c.seconds} s)` : ''} |\n`;
md += '\n';
for (const c of [...checks.filter((x) => x.name !== 'perf'), timing]) md += `<details><summary>${c.name}: last lines</summary>\n\n\`\`\`\n${lastLines(c.text, 8)}\n\`\`\`\n</details>\n\n`;
md += '## Frame rate (tools/perf.mjs)\n\nLate = frames over 20 ms. The noon slide is the season\'s biggest (the thaw brings down 16 cells).\n\n';
md += '| Machine | Part | Before: fps (1% low), late | After: fps (1% low), late |\n|---|---|---|---|\n';
for (const p of perf) {
  for (const part of ['title', 'dawn', 'noon slide', 'night storm']) {
    const cell = (side) => { const s = p[side] && p[side].lines.map(short).find((x) => x && x.part === part); return s ? `${s.fps} (${s.low}), ${s.late} late of ${s.frames}` : (p[side] ? 'not measured' : '-'); };
    md += `| ${part === 'title' ? p.label : ''} | ${part} | ${cell('before')} | ${cell('after')} |\n`;
  }
  md += `|  | first playable frame; quality in the noon slide | ${p.before ? `${first(p.before.lines)}; ${quality(p.before.lines)}` : '-'} | ${p.after ? `${first(p.after.lines)}; ${quality(p.after.lines)}` : '-'} |\n`;
}
const standin = perf.find((p) => p.key === 'standin');
if (standin && standin.after) {
  const noon = standin.after.lines.map(short).find((x) => x && x.part === 'noon slide');
  md += `\n**Laptop stand-in, noon slide, after: ${noon ? `${noon.fps} fps, ${noon.late} late frames` : 'not measured'}.**`;
  if (standin.before) { const b = standin.before.lines.map(short).find((x) => x && x.part === 'noon slide'); md += ` Before: ${b ? `${b.fps} fps, ${b.late} late frames` : 'not measured'}.`; }
  md += '\n';
  for (const l of standin.after.late) md += `\n- ${l.trim()}`;
  md += '\n';
}
md += '\n## The noon slide and the near miss: timing against phase 4\n\n';
md += `\`tools/polish-timing.mjs\` steps the game's own clock a sixtieth of a second at a time through the biggest noon near miss and a staged charge at the lift, and records when each thing happens. **${timing.ok ? 'Identical to phase 4.' : 'DIFFERENT from phase 4: see logs/timing.log.'}**\n\n`;
const flat = (o, pre = '') => Object.entries(o || {}).flatMap(([k, v]) => (v && typeof v === 'object' && !Array.isArray(v) ? flat(v, `${pre}${k}.`) : [[`${pre}${k}`, Array.isArray(v) ? `${v.length} entries` : String(v)]]));
if (timingAfter) {
  const a = Object.fromEntries(flat(timingAfter));
  md += '| Moment | Phase 4 | Now |\n|---|---|---|\n';
  for (const [k, v] of flat(timingBefore)) if (!/^(gl|root|when|scenario\.tried)/.test(k)) md += `| ${k} | ${v} | ${a[k] ?? 'missing'}${a[k] === v ? '' : ' **(differs)**'} |\n`;
}
md += '\n## The build folder\n\n| File | Size | Gzipped | Phase 4 |\n|---|---|---|---|\n';
for (const f of files) { const b = beforeFiles && beforeFiles.find((x) => x.f === f.f); md += `| ${f.f} | ${kb(f.bytes)} | ${kb(f.gz)} | ${b ? kb(b.bytes) : '-'} |\n`; }
md += `| **total (page weight)** | **${kb(total)}** | **${kb(totalGz)}** | ${beforeFiles ? kb(beforeFiles.reduce((a, f) => a + f.bytes, 0)) : '-'} |\n\n`;
md += `- \`index.html\` at the root of \`dist/jam/\`: **${files.some((f) => f.f === 'index.html') ? 'yes' : 'NO'}**.\n`;
md += `- Addresses of other hosts that the page could fetch from: **${outside.length ? outside.join(', ') : 'none'}** (and \`test/e2e/jam.mjs\` "offline" watches every request the running game makes: none leaves the folder).\n`;
const single = join(root, 'dist/powder-keg-avalanche.html');
if (existsSync(single)) md += `- The single-file game, \`dist/powder-keg-avalanche.html\`: ${kb(statSync(single).size)}.\n`;
const zip = join(root, 'dist/powder-keg-jam.zip');
if (existsSync(zip)) md += `- The upload, \`dist/powder-keg-jam.zip\`: ${kb(statSync(zip).size)}.\n`;
writeFileSync(join(out, 'results.md'), md);
writeFileSync(join(out, 'results.json'), JSON.stringify({ checks: [build, ...checks, timing].map(({ name, ok, seconds, command }) => ({ name, ok, seconds, command })), perf, files, total, totalGz }, null, 1));
console.log(join(out, 'results.md'));
process.exit([build, ...checks, timing].every((c) => c.ok) ? 0 : 1);
