// Play a recorded cursor path with real mouse events and film it, frame by frame.
//   node tools/capture.mjs <path> <out.mp4> [--size 1280x720] [--fps 30] [--sheet out.jpg] [--every 0.5] [--url http://...]
// The page's clock is stepped by hand (1/60 s per step), so the film runs at true speed
// however slowly the machine draws, and the same path always gives the same film.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { serveStatic, launch } from './lib.mjs';
import { PATHS, sample } from './paths.mjs';

const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf(`--${name}`); return i < 0 ? def : args[i + 1]; };
const [pathName, out] = args;
if (!PATHS[pathName] || !out) { console.error(`usage: capture.mjs <${Object.keys(PATHS).join('|')}> <out.mp4> [--size WxH] [--fps 30] [--sheet out.jpg]`); process.exit(2); }
const [width, height] = opt('size', '1280x720').split('x').map(Number);
const fps = Number(opt('fps', 30));
const stepsPerFrame = Math.round(60 / fps);

const srv = opt('url') ? null : await serveStatic();
const url = opt('url') || srv.url;
const browser = await launch();
const dir = mkdtempSync(join(tmpdir(), 'tw-frames-'));
const problems = [];
try {
  const page = await browser.newPage({ viewport: { width, height } });
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) problems.push(`[${m.type()}] ${m.text()}`); });
  page.on('pageerror', (e) => problems.push(`[pageerror] ${e.message}`));
  await page.goto(url + (opt('query') ? '?' + opt('query') : ''), { waitUntil: 'load' });
  await page.waitForFunction(() => window.tidewright && tidewright.perf.frames > 2);
  const hollows = await page.evaluate(() => { tidewright.stepFrame(1 / 60); const w = tidewright.world; return { width: w.width, height: w.height, start: w.moonStart, hollows: w.hollows.map((p) => ({ x: p.x, y: p.y, r: p.r, nx: p.nxDir, ny: p.nyDir })) }; });
  const keys = PATHS[pathName](hollows);
  const duration = keys[keys.length - 1].t;
  const frames = Math.ceil(duration * fps);
  let down = false; const log = [];
  for (let f = 0; f < frames; f++) {
    for (let s = 0; s < stepsPerFrame; s++) {
      const t = (f * stepsPerFrame + s) / 60;
      const k = sample(keys, t);
      await page.mouse.move(k.x * width, k.y * height);
      if (k.down !== down) { down = k.down; await (down ? page.mouse.down() : page.mouse.up()); }
      await page.evaluate(() => tidewright.stepFrame(1 / 60));
    }
    log.push(await page.evaluate(() => { const s = tidewright.sea; return { heap: +s.stats.heapHeight.toFixed(3), level: +s.stats.seaLevel.toFixed(4), energy: +s.stats.energy.toFixed(5), surge: +s.stats.surge.toFixed(4), fill: Array.from(s.poolFill, (v) => +v.toFixed(3)), alive: [...tidewright.alive] }; }));
    await page.screenshot({ path: join(dir, `f${String(f).padStart(5, '0')}.jpg`), type: 'jpeg', quality: 92 });
  }
  if (down) await page.mouse.up();
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(fps), '-i', join(dir, 'f%05d.jpg'), '-c:v', 'libx264', '-crf', '20', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out]);
  if (opt('sheet')) {
    const every = Number(opt('every', 0.5)), n = Math.ceil(duration / every), cols = Number(opt('cols', 4));
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', out, '-vf', `fps=${1 / every},scale=${Number(opt('tile', 480))}:-1,tile=${cols}x${Math.ceil(n / cols)}:padding=4:color=white`, '-frames:v', '1', '-q:v', '3', opt('sheet')]);
  }
  writeFileSync(out.replace(/\.mp4$/, '.json'), JSON.stringify(log));
  console.log(`${out}: ${frames} frames, ${duration.toFixed(1)} s; console problems: ${problems.length ? '\n' + problems.join('\n') : 'none'}`);
  const last = log[log.length - 1];
  console.log('final fill', last.fill, 'alive', last.alive);
} finally {
  await browser.close();
  if (srv) await srv.close();
  rmSync(dir, { recursive: true, force: true });
}
