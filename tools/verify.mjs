// Check the toy in headless Chromium the way the brief asks, with real mouse events.
//   node tools/verify.mjs <url> <outdir> [--seconds 10]
// For each window size: load, screenshot at rest, hold and drag for N seconds while timing
// frames, carry the heap to the first hollow until it turns green, screenshot again. Then a
// live resize through several sizes. Writes screenshots and report.json / report.md to outdir
// and exits non-zero if the console had an error or warning, or a hollow failed to fill.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { launch, GL_INFO } from './lib.mjs';

const [url, outArg] = process.argv.slice(2);
if (!url || !outArg) { console.error('usage: verify.mjs <url> <outdir> [--seconds 10]'); process.exit(2); }
const out = resolve(outArg); mkdirSync(out, { recursive: true });
const si = process.argv.indexOf('--seconds');
const seconds = si > 0 ? Number(process.argv[si + 1]) : 10;
const SIZES = [[1280, 720], [1920, 1080], [3440, 1440], [390, 844]];

const browser = await launch();
const report = { url, date: new Date().toISOString(), sizes: [], resize: null, problems: [] };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const watch = (page, tag) => {
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') report.problems.push(`${tag} [${m.type()}] ${m.text()}`); });
  page.on('pageerror', (e) => report.problems.push(`${tag} [pageerror] ${e.message}`));
  page.on('requestfailed', (r) => report.problems.push(`${tag} [requestfailed] ${r.url()}`));
};
const world = (page) => page.evaluate(() => { const w = tidewright.world; return { width: w.width, height: w.height, start: w.moonStart, hollows: w.hollows.map((p) => ({ x: p.x, y: p.y, r: p.r, nx: p.nxDir, ny: p.nyDir })) }; });

// move the real mouse along a line over `ms`, one event per animation frame or so
async function glide(page, from, to, ms) {
  const t0 = Date.now();
  for (;;) {
    const u = Math.min(1, (Date.now() - t0) / ms), e = u * u * (3 - 2 * u);
    await page.mouse.move(from[0] + (to[0] - from[0]) * e, from[1] + (to[1] - from[1]) * e);
    if (u >= 1) break;
    await sleep(8);
  }
}

try {
  for (const [w, h] of SIZES) {
    const tag = `${w}x${h}`;
    const ctx = await browser.newContext({ viewport: { width: w, height: h } });
    const page = await ctx.newPage();
    watch(page, tag);
    const requests = [];
    page.on('request', (r) => requests.push(r.url()));
    const t0 = Date.now();
    await page.goto(url, { waitUntil: 'commit' });
    await page.waitForFunction(() => window.tidewright && tidewright.perf.frames >= 1, null, { timeout: 30000 });
    const entry = { size: tag, gl: await page.evaluate(GL_INFO) };
    entry.firstFrameMs = Math.round(await page.evaluate(() => tidewright.perf.firstFrameMs)); // from script start to first drawn frame
    entry.loadToFirstFrameMs = Date.now() - t0;                                               // from navigation start, as this script saw it
    entry.offOrigin = requests.filter((r) => !r.startsWith(new URL(url).origin) && !r.startsWith('data:') && !r.startsWith('blob:'));
    await sleep(600);
    entry.audioBeforeClick = await page.evaluate(() => (tidewright.sound.ctx ? tidewright.sound.ctx.state : 'none'));
    await page.screenshot({ path: join(out, `rest-${tag}.png`) });

    const wd = await world(page);
    const px = (x, y) => [x / wd.width * w, y / wd.height * h];
    const a = px(wd.start.x, wd.start.y);
    await page.mouse.move(...a);
    await page.mouse.down();
    await sleep(300);
    entry.audioAfterClick = await page.evaluate(() => (tidewright.sound.ctx ? tidewright.sound.ctx.state : 'none'));

    // drag in a figure of eight for N seconds while the page times its own frames
    await page.evaluate(() => { tidewright.perf.lastTimes.length = 0; });
    const t1 = Date.now(); let peakSound = 0;
    while (Date.now() - t1 < seconds * 1000) {
      const t = (Date.now() - t1) / 1000;
      const x = wd.start.x + 0.24 * Math.min(wd.width, 1.6) * Math.sin(t * 1.7), y = wd.start.y + 0.2 * Math.sin(t * 3.4);
      await page.mouse.move(...px(x, y));
      if (Math.floor(t * 4) !== Math.floor((t - 0.02) * 4)) peakSound = Math.max(peakSound, await page.evaluate(() => tidewright.sound.peak()));
      await sleep(6);
    }
    const perf = await page.evaluate(() => {
      const t = tidewright.perf.lastTimes.slice().sort((p, q) => p - q), n = t.length;
      const mean = t.reduce((s, v) => s + v, 0) / n;
      const size = tidewright.renderer.renderer.getDrawingBufferSize({ x: 0, y: 0, set(x, y) { this.x = x; this.y = y; return this; } });
      return { frames: n, meanMs: mean, p50: t[n >> 1], p95: t[Math.floor(n * 0.95)], p99: t[Math.floor(n * 0.99)], worst: t[n - 1], simMs: tidewright.perf.simMs, drawCallMs: tidewright.perf.drawMs, buffer: `${size.x}x${size.y}`, grid: `${tidewright.world.nx}x${tidewright.world.ny}` };
    });
    entry.drag = { seconds, fps: +(1000 / perf.meanMs).toFixed(1), frameMs: { mean: +perf.meanMs.toFixed(2), p50: +perf.p50.toFixed(2), p95: +perf.p95.toFixed(2), p99: +perf.p99.toFixed(2), worst: +perf.worst.toFixed(1) }, simMs: +perf.simMs.toFixed(2), drawCallMs: +perf.drawCallMs.toFixed(2), frames: perf.frames, drawingBuffer: perf.buffer, grid: perf.grid, peakSound: +peakSound.toFixed(3) };
    await page.screenshot({ path: join(out, `drag-${tag}.png`) });

    // carry the heap to the lip of the first hollow and hold it there until the pool is alive
    const p = wd.hollows[0];
    const lip = px(p.x + p.nx * (p.r + 0.05), p.y + p.ny * (p.r + 0.05));
    const here = px(wd.start.x, wd.start.y);
    await page.mouse.move(...here);
    await glide(page, here, lip, 1800);
    const t2 = Date.now(); let alive = false;
    while (Date.now() - t2 < 8000 && !alive) { await sleep(100); alive = await page.evaluate(() => tidewright.alive[0]); }
    entry.fill = { alive, secondsAtLip: +((Date.now() - t2) / 1000).toFixed(1) };
    await glide(page, lip, here, 1200);
    await page.mouse.up();
    await sleep(3500);
    entry.fill.keptAfterLeaving = +(await page.evaluate(() => tidewright.sea.poolFill[0])).toFixed(2);
    entry.fill.titleShown = await page.evaluate(() => document.getElementById('title').classList.contains('show'));
    entry.fill.voices = await page.evaluate(() => tidewright.sound.voices.filter(Boolean).length);
    if (!alive) report.problems.push(`${tag}: the first hollow did not come alive`);
    await page.screenshot({ path: join(out, `filled-${tag}.png`) });
    report.sizes.push(entry);
    console.log(tag, JSON.stringify(entry));
    await ctx.close();
  }

  // live resize: one page, dragged through several shapes while a heap is held
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await ctx.newPage();
    watch(page, 'resize');
    await page.goto(url, { waitUntil: 'load' });
    await page.waitForFunction(() => window.tidewright && tidewright.perf.frames >= 1);
    const steps = [[1280, 720], [1100, 720], [900, 700], [700, 700], [520, 760], [390, 844], [844, 390], [1600, 600], [2200, 900], [1280, 720]];
    const seen = [];
    await page.mouse.move(400, 360); await page.mouse.down();
    for (const [w, h] of steps) {
      await page.setViewportSize({ width: w, height: h });
      await page.mouse.move(Math.round(w * 0.3), Math.round(h * 0.5));
      await sleep(350);
      const s = await page.evaluate(() => ({ canvas: `${document.getElementById('sea').clientWidth}x${document.getElementById('sea').clientHeight}`, grid: `${tidewright.world.nx}x${tidewright.world.ny}`, heap: +tidewright.sea.stats.heapHeight.toFixed(2), finite: Number.isFinite(tidewright.sea.stats.volume) }));
      seen.push({ window: `${w}x${h}`, ...s });
      if (s.canvas !== `${w}x${h}` || !s.finite) report.problems.push(`resize to ${w}x${h}: canvas ${s.canvas}, volume finite ${s.finite}`);
    }
    await page.mouse.up();
    await page.screenshot({ path: join(out, 'after-resize-1280x720.png') });
    report.resize = seen;
    await ctx.close();
  }
} finally {
  await browser.close();
}

const software = /swiftshader|llvmpipe|software/i.test(report.sizes[0]?.gl || '');
report.softwareGL = software;
writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 2));
const md = [
  `# Tidewright verification`, ``, `${report.date}  ·  ${url}`, ``,
  `GPU as the page sees it: ${report.sizes[0]?.gl}${software ? '  (software GL)' : '  (hardware GL)'}`, ``,
  `| window | drawing buffer | grid | fps while dragging ${seconds} s | frame ms mean / p95 / p99 / worst | sim ms | first frame ms | pool alive | kept | audio before / after click |`,
  `|---|---|---|---|---|---|---|---|---|---|`,
  ...report.sizes.map((e) => `| ${e.size} | ${e.drag.drawingBuffer} | ${e.drag.grid} | ${e.drag.fps} | ${e.drag.frameMs.mean} / ${e.drag.frameMs.p95} / ${e.drag.frameMs.p99} / ${e.drag.frameMs.worst} | ${e.drag.simMs} | ${e.firstFrameMs} | ${e.fill.alive ? 'yes, ' + e.fill.secondsAtLip + ' s at the lip' : 'NO'} | ${e.fill.keptAfterLeaving} | ${e.audioBeforeClick} / ${e.audioAfterClick} |`),
  ``, `Live resize (heap held throughout): ${report.resize.map((r) => `${r.window}→grid ${r.grid}`).join(', ')}`, ``,
  `Requests to other origins: ${report.sizes.flatMap((e) => e.offOrigin).length}`, ``,
  `Console errors and warnings: ${report.problems.length ? '\n\n' + report.problems.map((p) => '- ' + p).join('\n') : 'none'}`, ``,
].join('\n');
writeFileSync(join(out, 'report.md'), md);
console.log(md);
process.exit(report.problems.length ? 1 : 0);
