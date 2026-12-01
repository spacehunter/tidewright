// Headless playtest: screenshots at several sizes, a resize check, a console
// audit, mouse-driven solutions of the chapter 1 levels, and an fps sample.
//
//   node tools/playtest.mjs <baseUrl> <outDir>
//
// Needs Playwright (set PLAYWRIGHT to its module path, or have `playwright`
// resolvable). The browser is always closed before exit.
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync, readdirSync, renameSync } from 'node:fs';
import { join } from 'node:path';

const [base = 'http://localhost:5180/', out = 'playtest-out'] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT || 'playwright');

const log = [];
const problems = [];
function watch(page, tag) {
  page.on('console', (m) => {
    const line = `[${tag}] ${m.type()}: ${m.text()}`;
    log.push(line);
    if (m.type() === 'error' || m.type() === 'warning' || /webgl|GL_|shader/i.test(m.text())) problems.push(line);
  });
  page.on('pageerror', (e) => { const l = `[${tag}] pageerror: ${e.message}`; log.push(l); problems.push(l); });
  page.on('requestfailed', (r) => { const l = `[${tag}] requestfailed: ${r.url()}`; log.push(l); problems.push(l); });
}

const unlockAll = () => localStorage.setItem('tidewright.progress.v1', JSON.stringify({ '1-1': { shells: 3, best: 1 }, '1-2': { shells: 3, best: 2 } }));

const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const results = {};
try {
  // 1. Screenshots at three sizes, menu and in play.
  // The jam tests 1920x1080 first, then 1366x768, 2560x1440, 3440x1440 and 1024x640.
  const sizes = [[1280, 720], [1920, 1080], [1366, 768], [2560, 1440], [3440, 1440], [1024, 640], [390, 844]];
  results.timeToFirstFrameMs = {};
  for (const [w, h] of sizes) {
    const name = `${w}x${h}`;
    const ctx = await browser.newContext({ viewport: { width: w, height: h } });
    const page = await ctx.newPage();
    watch(page, name);
    const t0 = Date.now();
    await page.goto(base);
    await page.waitForFunction(() => window.tidewright && window.tidewright.screen === 'play');
    results.timeToFirstFrameMs[name] = Date.now() - t0;
    await page.waitForTimeout(800);
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(1500);
    await page.screenshot({ path: join(out, `${name}-play.png`) });
    if (w === 1280) {
      await page.keyboard.press('Escape');
      await page.waitForTimeout(300);
      await page.screenshot({ path: join(out, `${name}-levels.png`) });
    }
    await ctx.close();
  }

  // 2. Resize: desktop -> narrow -> desktop, the canvas must keep filling the window.
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await ctx.newPage();
    watch(page, 'resize');
    await page.goto(base);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(500);
    const sizes = [];
    for (const [w, h] of [[390, 844], [900, 500], [1280, 720]]) {
      await page.setViewportSize({ width: w, height: h });
      await page.waitForTimeout(500);
      sizes.push(await page.evaluate(() => {
        const c = document.getElementById('view');
        return { win: [innerWidth, innerHeight], canvas: [c.clientWidth, c.clientHeight], buffer: [c.width, c.height] };
      }));
      if (w === 390) await page.screenshot({ path: join(out, 'resized-to-390.png') });
    }
    results.resize = sizes;
    await ctx.close();
  }

  // 3. Mouse playthroughs, level 1 recorded to video.
  const solutions = {
    // Each entry is a list of tide targets reached by one mouse drag each.
    '1-1': [4],
    '1-2': [2, 3],
    '1-3': [4, 2, 3],
  };
  {
    const vdir = join(out, 'video');
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, recordVideo: { dir: vdir, size: { width: 1280, height: 720 } } });
    const page = await ctx.newPage();
    watch(page, 'playthrough');
    await page.goto(base);
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await page.waitForTimeout(1000);
    await page.keyboard.press('Escape');
    results.play = {};
    for (const [id, targets] of Object.entries(solutions)) {
      await page.getByRole('button', { name: new RegExp(`^${id}`) }).click();
      await page.waitForTimeout(800);
      for (const target of targets) {
        const { moon, ppt, tide } = await page.evaluate(() => ({ moon: window.tidewright.moonScreen(), ppt: window.tidewright.pxPerTide(), tide: window.tidewright.state.tide }));
        await page.mouse.move(moon.x, moon.y);
        await page.mouse.down();
        const dx = (target - tide) * ppt;
        const steps = 30 * Math.abs(target - tide);
        for (let i = 1; i <= steps; i++) {
          await page.mouse.move(moon.x + (dx * i) / steps, moon.y - 4 * Math.sin((i / steps) * Math.PI));
          await page.waitForTimeout(16);
        }
        await page.mouse.up();
        await page.waitForTimeout(700);
      }
      await page.waitForTimeout(1500);
      const r = await page.evaluate(() => ({ screen: window.tidewright.screen, ...window.tidewright.state }));
      results.play[id] = { status: r.status, moves: r.moves, screen: r.screen };
      await page.screenshot({ path: join(out, `solved-${id}.png`) });
      await page.getByRole('button', { name: /Levels/ }).last().click();
      await page.waitForTimeout(400);
      if (id === '1-1') results.menuAfterWin = await page.locator('#chapters').innerText();
    }
    await page.screenshot({ path: join(out, 'menu-after-progress.png') });
    await ctx.close();
    const v = readdirSync(vdir).filter((f) => f.endsWith('.webm'))[0];
    if (v) renameSync(join(vdir, v), join(out, 'playthrough.webm'));
  }

  // 4. Undo / restart / lose checks with the keyboard on level 1-3.
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await ctx.newPage();
    watch(page, 'keys');
    await page.addInitScript(unlockAll);
    await page.goto(base);
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: /^1-3/ }).click();
    await page.waitForTimeout(300);
    const st = () => page.evaluate(() => ({ ...window.tidewright.state, screen: window.tidewright.screen }));
    const k = async (key, n = 1) => { for (let i = 0; i < n; i++) { await page.keyboard.press(key); await page.waitForTimeout(60); } };
    await k('d', 4); const a = await st();
    await k('a', 1); await k('d', 1); await k('a', 1); await k('d', 1); await k('a', 1);
    const b = await st();
    await page.waitForTimeout(1300); const lostScreen = (await st()).screen;
    await k('z'); const c = await st();
    await k('r'); const d = await st();
    results.keys = { afterUp4: [a.tide, a.boats[0].x, a.moves], afterStorm: [b.status, b.reason, b.moves], lostScreen, afterUndo: [c.status, c.moves, c.tide], afterRestart: [d.tide, d.moves, d.boats[0].x] };
    await ctx.close();
  }

  // 5. Frame rate over 10 seconds in play at 1920x1080 (the jam's main size).
  {
    const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
    const page = await ctx.newPage();
    watch(page, 'fps');
    await page.addInitScript(unlockAll);
    await page.goto(base);
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: /^1-3/ }).click();
    await page.waitForTimeout(800);
    results.fps = await page.evaluate(() => new Promise((res) => {
      let n = 0; const t0 = performance.now();
      const f = (t) => { n++; if (t - t0 < 10000) requestAnimationFrame(f); else res(+(n / ((t - t0) / 1000)).toFixed(1)); };
      requestAnimationFrame(f);
    }));
    results.renderer = await page.evaluate(() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      const ext = gl && gl.getExtension('WEBGL_debug_renderer_info');
      return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'unknown';
    });
    await ctx.close();
  }
} finally {
  await browser.close();
}

results.problems = problems;
writeFileSync(join(out, 'console.log'), log.join('\n') + '\n');
writeFileSync(join(out, 'results.json'), JSON.stringify(results, null, 2));
console.log(JSON.stringify(results, null, 2));
process.exit(problems.length ? 1 : 0);
