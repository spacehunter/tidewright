// A before-and-after sheet of two sets of stills made by tools/polish-shots.mjs: one HTML file
// with the pictures inside it, so it can be attached and opened anywhere. One command:
//   node tools/polish-sheet.mjs --before <stills folder> --after <stills folder> [--out dist/polish/sheet.html]
//        [--before-name "phase 4"] [--after-name "this build"] [--sizes 1920x1080,390x844]
// One row per shot of the 1920x1080 and 390x844 lists, before on the left and after on the right,
// matched by file name and labelled with the checklist line and the moment (and the caption and
// game state from each folder's report.json, where there is one). The pictures are the stills
// themselves made smaller (1920 wide to 960, the phone's to 390) and stored as JPEG; nothing is
// drawn on them. The sheet stays under 20 MB: the JPEG quality steps down until it does.
// Needs ffmpeg.

import { readdirSync, readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const arg = (name, fallback) => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : fallback);
if (!arg('--before') || !arg('--after')) { console.error('usage: node tools/polish-sheet.mjs --before <stills folder> --after <stills folder> [--out sheet.html]'); process.exit(2); }
const sets = { before: resolve(arg('--before')), after: resolve(arg('--after')) };
const names = { before: arg('--before-name', 'Before: phase 4'), after: arg('--after-name', 'After: this build') };
const outFile = resolve(arg('--out', join(here, 'dist/polish/sheet.html')));
const sizes = arg('--sizes', '1920x1080,390x844').split(',');
const LIMIT = 20 * 1024 * 1024;

const NAME = /^([a-z-]+)-(\d+x\d+)-(\d\d)-(.+)\.png$/;
const reports = {};
const have = {};
for (const side of ['before', 'after']) {
  if (!existsSync(sets[side])) { console.error(`${sets[side]} does not exist`); process.exit(2); }
  have[side] = new Set(readdirSync(sets[side]).filter((f) => NAME.test(f)));
  const file = join(sets[side], 'report.json');
  reports[side] = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null;
}
const about = (side, file) => (reports[side] ? reports[side].files.find((f) => f.file === file) : null);
const rows = [...new Set([...have.before, ...have.after])]
  .map((file) => { const [, criterion, size, order, moment] = file.match(NAME); return { file, criterion, size, order: Number(order), moment }; })
  .filter((r) => sizes.includes(r.size))
  .sort((a, b) => sizes.indexOf(a.size) - sizes.indexOf(b.size) || a.order - b.order);
if (!rows.length) { console.error('no stills named <line>-<size>-<nn>-<moment>.png in either folder'); process.exit(2); }

// a still as JPEG data, `wide` pixels across; ffmpeg's -q:v runs from 2 (best) upwards
function jpeg(file, wide, q) {
  const made = spawnSync('ffmpeg', ['-loglevel', 'error', '-i', file, '-vf', `scale=${wide}:-2:flags=lanczos`, '-frames:v', '1', '-q:v', String(q), '-f', 'mjpeg', 'pipe:1'], { maxBuffer: 64 * 1024 * 1024 });
  if (made.status !== 0 || !made.stdout.length) throw new Error(`ffmpeg could not read ${file}: ${made.stderr}`);
  return made.stdout.toString('base64');
}
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const head = (side) => {
  const r = reports[side];
  return `<b>${esc(names[side])}</b>${r ? `: ${esc(r.gl || '')}, quality level ${r.quality ? r.quality.level : '?'}${r.hooks && !r.hooks.look ? '; close-ups are enlarged crops' : ''}` : ''}`;
};

function build(q) {
  const out = [];
  let size = '';
  for (const r of rows) {
    if (r.size !== size) { size = r.size; out.push(`<h2>${size}</h2>`); }
    const wide = Number(r.size.split('x')[0]) < 700 ? 390 : 960;
    const a = about('after', r.file) || about('before', r.file);
    const lines = a ? a.criteria.join(', ') : r.criterion;
    const cell = (side) => {
      if (!have[side].has(r.file)) return `<div class="none" style="width:${wide}px">not in this set</div>`;
      const info = about(side, r.file);
      return `<figure style="width:${wide}px"><img width="${wide}" alt="${esc(names[side])}: ${esc(r.moment)}" src="data:image/jpeg;base64,${jpeg(join(sets[side], r.file), wide, q)}"><figcaption>${esc(names[side])}${info && info.closeup ? ` · ${esc(info.closeup)}` : ''}</figcaption></figure>`;
    };
    out.push(`<section class="${wide < 700 ? 'phone' : 'desk'}"><h3><span>${esc(lines)}</span> ${String(r.order).padStart(2, '0')} ${esc(r.moment.replace(/-/g, ' '))}</h3>${a ? `<p>${esc(a.caption)}</p>` : ''}<div class="pair">${cell('before')}${cell('after')}</div><p class="file">${esc(r.file)}</p></section>`);
  }
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Powder Keg: before and after</title>
<style>body{margin:0;padding:20px;background:#12162c;color:#e8ecf8;font:15px/1.45 system-ui,sans-serif}h1{font-size:22px;margin:0 0 6px}h2{font-size:20px;margin:30px 0 4px;border-top:1px solid #39406a;padding-top:14px;clear:both}h3{font-size:15px;margin:22px 0 2px;text-transform:capitalize}h3 span{background:#ffc94a;color:#1a1d33;border-radius:4px;padding:1px 7px;font-size:12px;text-transform:none;vertical-align:1px}p{margin:2px 0 6px;opacity:.82;max-width:120ch}.file{font-size:11.5px;opacity:.5}.pair{display:flex;gap:10px;align-items:flex-start}figure{margin:0;max-width:calc(50% - 5px)}img{display:block;max-width:100%;height:auto;background:#000;border-radius:6px}figcaption{font-size:12px;opacity:.7;padding:3px 2px}.none{display:grid;place-items:center;min-height:120px;max-width:calc(50% - 5px);border:1px dashed #56609a;border-radius:6px;opacity:.6}section.phone{display:inline-block;vertical-align:top;margin-right:26px;max-width:100%}section.phone p{max-width:790px}</style>
<h1>Powder Keg: before and after</h1>
<p>Left: ${head('before')}.<br>Right: ${head('after')}.</p>
<p>Both sets are stills of the built game taken by <code>tools/polish-shots.mjs</code> at the same moments (the page's clock is stepped, so a moment is the same frame in both), made smaller for this sheet and not retouched. ${rows.length} shots.</p>
${out.join('\n')}
</html>`;
}

let html = '';
let used = 0;
for (const q of [3, 5, 7, 10, 14]) {
  html = build(q);
  used = q;
  if (Buffer.byteLength(html) < LIMIT) break;
}
mkdirSync(dirname(outFile), { recursive: true });
writeFileSync(outFile, html);
const only = (side, other) => rows.filter((r) => have[side].has(r.file) && !have[other].has(r.file)).map((r) => r.file);
console.log(`${outFile}: ${rows.length} shots, ${(Buffer.byteLength(html) / 1048576).toFixed(1)} MB (JPEG -q:v ${used})`);
if (only('before', 'after').length) console.log(`only in before: ${only('before', 'after').join(', ')}`);
if (only('after', 'before').length) console.log(`only in after: ${only('after', 'before').join(', ')}`);
if (Buffer.byteLength(html) >= LIMIT) { console.log('the sheet is over 20 MB'); process.exitCode = 1; }
