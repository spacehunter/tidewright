// Plays the prototype from the first screen to the final summary in headless
// Chromium, by taps, at three phone sizes and on a desktop with a mouse.
//   node test/e2e/play.mjs [--out <dir>] [--video] [--file <standalone.html>]
// Needs Playwright: set HARNESS_PLAYWRIGHT to its folder, or install `playwright`.
// --video records one teaching dawn and one connected dawn at 390x844 at normal speed.
// --explain records the first screen, Dawn 1 and Dawn 2 slowly, with a caption for every step.
// --file plays one dawn of a built single-file copy opened straight from disk.

import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { mkdirSync, renameSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.HARNESS_PLAYWRIGHT || 'playwright');
const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const args = process.argv.slice(2);
const arg = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : null);
const outDir = resolve(arg('--out') || join(root, 'dist/e2e'));
mkdirSync(outDir, { recursive: true });

const PROFILES = [
  { name: 'phone-390x844', width: 390, height: 844, touch: true },
  { name: 'small-phone-360x640', width: 360, height: 640, touch: true },
  { name: 'large-phone-430x932', width: 430, height: 932, touch: true },
  { name: 'desktop-1280x720', width: 1280, height: 720, touch: false },
];
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };

function serve() {
  const server = createServer(async (req, res) => {
    try {
      const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^([/\\])+/, '');
      const file = resolve(root, path || 'index.html');
      if (!file.startsWith(root)) throw new Error('outside');
      const body = await readFile(file);
      res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
      res.end(body);
    } catch {
      res.writeHead(404);
      res.end('not found');
    }
  });
  return new Promise((done) => { server.listen(0, '127.0.0.1', () => done(server)); });
}

// shows where each tap lands (for the video); test-only
const TAP_DOT = () => {
  window.addEventListener('pointerdown', (e) => {
    const dot = document.createElement('div');
    dot.style.cssText = `position:fixed;left:${e.clientX - 22}px;top:${e.clientY - 22}px;width:44px;height:44px;border-radius:50%;background:rgba(11,92,173,.35);border:3px solid #0b5cad;z-index:99;pointer-events:none;transition:opacity .5s .25s;`;
    document.body.appendChild(dot);
    requestAnimationFrame(() => { dot.style.opacity = '0'; });
    setTimeout(() => dot.remove(), 900);
  }, true);
};

class Player {
  constructor(page, profile, pause = 0) {
    this.page = page;
    this.profile = profile;
    this.pause = pause;
    this.errors = [];
    page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') this.errors.push(`${m.type()}: ${m.text()}`); });
    page.on('pageerror', (e) => this.errors.push(`pageerror: ${e.message}`));
    page.on('requestfailed', (r) => this.errors.push(`request failed: ${r.url()}`));
  }

  async tap(selector) {
    const el = this.page.locator(selector);
    await el.waitFor({ state: 'visible' });
    if (selector === '#btn-noon') await this.page.waitForSelector('#btn-noon:not([disabled])', { timeout: 3000 }); // Noon wakes a moment after a dawn opens
    assert.equal(await el.isEnabled(), true, `${selector} is enabled`);
    const box = await el.boundingBox();
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    // the point must be on screen and must really belong to that control
    assert.ok(x > 0 && y > 0 && x < this.profile.width && y < this.profile.height, `${selector} is on screen`);
    const hit = await this.page.evaluate(([sel, px, py]) => { const top = document.elementFromPoint(px, py); return Boolean(top && top.closest(sel)); }, [selector, x, y]);
    assert.ok(hit, `${selector} is not covered by anything`);
    if (this.profile.touch) await this.page.touchscreen.tap(x, y);
    else await this.page.mouse.click(x, y);
    if (this.pause) await this.page.waitForTimeout(this.pause);
  }

  cell(name) { return `#board [data-cell="${name}"]`; }
  async text(selector) { return (await this.page.locator(selector).innerText()).replace(/\s+/g, ' ').trim(); }
  async snow(name) { return this.page.locator(this.cell(name)).getAttribute('data-snow'); }
  async debris(name) { return this.page.locator(this.cell(name)).getAttribute('data-debris'); }
  async phase(want) { await this.page.waitForSelector(`#app[data-phase="${want}"]`, { timeout: 30000 }); }
  async dawn(title) { await this.page.waitForSelector(`#app[data-phase="dawn"][data-dawn="${title}"]`, { timeout: 30000 }); }

  // one tap previews, the second tap on the same cell fires
  async fire(name) {
    await this.tap(this.cell(name));
    assert.match(await this.text('#status'), new RegExp(`Charge on ${name}: .*Tap ${name} again to fire`));
    assert.equal(await this.snow(name) !== '0', true, `${name}: the first tap only previews`);
    await this.tap(this.cell(name));
    await this.page.waitForSelector(`#app[data-phase="dawn"] ${this.cell(name)}[data-snow="0"]`, { timeout: 30000 });
    assert.equal(await this.snow(name), '0', `${name} has let go`);
  }

  async noon() {
    await this.tap('#btn-noon');
    await this.phase('result');
    if (this.pause) await this.page.waitForTimeout(this.pause * 2);
    return this.text('#resultpanel');
  }

  // nothing off screen, nothing to scroll, targets big enough for a finger
  async layout(label) {
    const { width, height } = this.profile;
    const m = await this.page.evaluate(() => {
      const box = (el) => { const r = el.getBoundingClientRect(); return { id: el.id || el.dataset.cell || el.tagName, x: r.left, y: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; };
      const visible = (el) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
      const de = document.documentElement;
      return {
        scrollW: de.scrollWidth, scrollH: de.scrollHeight, innerW: window.innerWidth, innerH: window.innerHeight,
        scale: window.visualViewport ? window.visualViewport.scale : 1, scrollY: window.scrollY,
        cells: [...document.querySelectorAll('#board .cell')].filter(visible).map(box),
        buttons: [...document.querySelectorAll('button.btn')].filter(visible).map(box),
        blocks: [...document.querySelectorAll('#top, #boardwrap, #dawnpanel, #resultpanel, #summary, #status, #note, #legend')].filter(visible).map(box),
        clipped: [...document.querySelectorAll('#note, #status, #resulttext, #caption, #subtitle, .btn, #legend, #dawnpanel, #resultpanel, #bottom')].filter(visible).filter((el) => el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1).map((el) => el.id || el.textContent),
        selection: String(window.getSelection()),
      };
    });
    assert.equal(m.innerW, width, `${label}: viewport width`);
    assert.ok(m.scrollW <= width, `${label}: no sideways scroll (${m.scrollW})`);
    assert.ok(m.scrollH <= height, `${label}: no scrolling needed (${m.scrollH} > ${height})`);
    assert.equal(m.scrollY, 0, `${label}: page has not scrolled`);
    assert.equal(m.scale, 1, `${label}: not zoomed`);
    assert.equal(m.selection, '', `${label}: no text selected`);
    assert.deepEqual(m.clipped, [], `${label}: no clipped text`);
    for (const b of [...m.cells, ...m.buttons, ...m.blocks]) {
      assert.ok(b.x >= -0.5 && b.y >= -0.5 && b.r <= width + 0.5 && b.b <= height + 0.5, `${label}: ${b.id} is on screen (${JSON.stringify(b)})`);
    }
    if (m.cells.length) {
      assert.equal(m.cells.length, 35, `${label}: 35 cells`);
      for (const c of m.cells) assert.ok(c.w >= 44 && c.h >= 40, `${label}: cell ${c.id} is finger-sized (${c.w.toFixed(0)}x${c.h.toFixed(0)})`);
    }
    for (const b of m.buttons) assert.ok(b.h >= 44 && b.w >= 60, `${label}: button ${b.id} is finger-sized (${b.w.toFixed(0)}x${b.h.toFixed(0)})`);
    return m;
  }

  async shot(name) { await this.page.waitForTimeout(300); await this.page.screenshot({ path: join(outDir, `${name}.png`) }); }
}

async function fullPath(browser, base, profile, notes) {
  const context = await browser.newContext({
    viewport: { width: profile.width, height: profile.height },
    hasTouch: profile.touch, isMobile: profile.touch, deviceScaleFactor: profile.touch ? 2 : 1,
  });
  const page = await context.newPage();
  const p = new Player(page, profile);
  const tag = profile.name;
  await page.goto(`${base}/index.html?speed=5`);

  // ---- first screen: what the game is ----
  await p.phase('intro');
  assert.match(await p.text('#intro'), /You keep a ski resort safe from avalanches\./);
  await p.layout(`${tag} intro`);
  if (profile.name === 'phone-390x844') await p.shot('390x844-intro');
  await p.tap('#btn-start');

  // ---- Dawn 1, walked through: preview, a bad plan, the result, Retry, take a charge back ----
  await p.dawn('Dawn 1');
  await p.layout(`${tag} Dawn 1`);
  assert.equal(await page.locator('#btn-noonview').isVisible(), false, 'Dawn 1 has no Noon view yet');
  assert.match(await p.text('#note'), /Tap D3 to see what a charge there would do/);
  assert.equal(await page.locator(`${p.cell('D3')}.pulse`).count(), 1, 'the coach points at D3');
  assert.equal(await page.locator('#btn-back').isDisabled(), true);
  await p.tap(p.cell('D3'));
  assert.match(await p.text('#status'), /Charge on D3: 2 cells let go\. Closes Blue today\. Stops at D6\. Tap D3 again to fire\./);
  assert.match(await p.text('#note'), /runs onto the Blue run.*Tap D4\./);
  assert.equal(await page.locator(`${p.cell('D4')}.pulse`).count(), 1, 'the coach points at D4');
  assert.equal(await page.locator(`${p.cell('D6')} .badge`).innerText(), '1');
  assert.equal(await p.snow('D3'), '1', 'a preview changes nothing');
  await p.layout(`${tag} Dawn 1 preview`);
  if (profile.name === 'phone-390x844') await p.shot('390x844-dawn1-coach');
  await p.tap(p.cell('D3'));
  await page.waitForSelector(`#app[data-phase="dawn"] ${p.cell('D3')}[data-snow="0"]`);
  assert.equal(await page.locator('#charges').getAttribute('data-left'), '2');
  assert.match(await p.text('#note'), /Blue is closed today.*Take back/);
  assert.equal(await page.locator('#btn-back.pulse').count(), 1);
  await p.layout(`${tag} Dawn 1 after a bad charge`);
  assert.match(await p.noon(), /Blue closed .*Today: \$6k.*Goal missed/);
  await p.layout(`${tag} Dawn 1 result`);
  await p.tap('#btn-retry');
  await p.dawn('Dawn 1');
  assert.equal(await p.snow('D3'), '1', 'Retry puts the board back');
  assert.equal(await page.locator('#charges').getAttribute('data-left'), '3');
  await p.fire('D4');
  assert.equal(await p.debris('D5'), '1');
  assert.match(await p.text('#note'), /left a strip of debris in D5.*Now tap D3/);
  await p.fire('D3');
  assert.equal(await p.debris('D5'), '2');
  await p.tap('#btn-back');
  assert.match(await p.text('#status'), /Took back the charge on D3/);
  assert.equal(await p.snow('D3'), '1', 'the charge is back');
  assert.equal(await p.debris('D5'), '1');
  assert.equal(await page.locator('#charges').getAttribute('data-left'), '2');
  await p.fire('D3');
  assert.match(await p.text('#note'), /Tap E4/);
  await p.fire('E4');
  assert.equal(await page.locator('#charges').getAttribute('data-left'), '0');
  assert.match(await p.text('#note'), /Press NOON/);
  assert.equal(await page.locator('#btn-noon.pulse').count(), 1);
  assert.match(await p.noon(), /Green \+\$2k Blue \+\$3k Black \+\$4k Today: \$9k.*Goal met/);
  await p.tap('#btn-next');

  // ---- Dawn 2: Noon view, double taps, let noon work ----
  await p.dawn('Dawn 2');
  await p.layout(`${tag} Dawn 2`);
  assert.equal(await page.locator('#btn-tomorrow').isVisible(), false, 'Dawn 2 has no Tomorrow view yet');
  assert.match(await p.text('#note'), /Red is PRIMED.*Tap Noon view/);
  assert.equal(await page.locator('#btn-noonview.pulse').count(), 1, 'the coach points at Noon view');
  await p.tap('#btn-noonview');
  assert.match(await p.text('#note'), /reaches the lift tower.*Tap B3\./);
  assert.match(await p.text('#status'), /At noon: 4 cells let go\. HITS THE LIFT TOWER/);
  assert.equal(await page.locator(`${p.cell('B7')} .badge.hit`).count(), 1);
  await p.layout(`${tag} Dawn 2 noon view`);
  // double taps: on text, on a cell and on a button; nothing may zoom or select
  for (const sel of ['#note', p.cell('A3'), p.cell('D6'), '#btn-noonview']) {
    const box = await page.locator(sel).boundingBox();
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    if (profile.touch) { await page.touchscreen.tap(x, y); await page.touchscreen.tap(x, y); } else await page.mouse.dblclick(x, y);
  }
  await p.layout(`${tag} Dawn 2 after double taps`);
  assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).touchAction), 'manipulation');
  assert.equal(await page.evaluate(() => getComputedStyle(document.body).userSelect), 'none');
  await p.tap(p.cell('B2'));
  assert.match(await p.text('#status'), /Charge on B2: 4 cells let go\. HITS THE LIFT TOWER/);
  assert.match(await p.text('#note'), /Not this one\. Tap B3\./);
  await p.layout(`${tag} Dawn 2 coach`);
  await p.fire('B3');
  assert.match(await p.text('#note'), /Press NOON and watch it stop short of the lift/);
  assert.equal(await page.locator('#btn-noon.pulse').count(), 1);
  await p.tap('#btn-noonview');
  assert.match(await p.text('#status'), /3 cells let go\. Stops at B5; C5\. Today would pay \$9k/);
  assert.match(await p.noon(), /Today: \$9k.*two cells above the lift tower.*Goal met/);
  await p.tap('#btn-next');

  // ---- Dawn 3: the forecast and the count above the tower ----
  await p.dawn('Dawn 3');
  await p.layout(`${tag} Dawn 3`);
  assert.match(await p.text('#caption'), /Tonight: west wind \(D, E\)/);
  assert.equal(await page.locator('#board .flake').count(), 8);
  await p.tap(p.cell('B1'));
  assert.match(await p.text('#status'), /Charge on B1: 5 cells let go\. HITS THE LIFT TOWER/);
  await p.fire('B4');
  await p.tap('#btn-noonview');
  assert.match(await p.text('#status'), /4 cells let go\. Stops at C5; B6, one cell above the lift tower\./);
  if (profile.name === 'phone-390x844') await p.shot('390x844-dawn3-noon-view');
  await p.tap('#btn-tomorrow');
  assert.match(await p.text('#status'), /If you press Noon now: today pays \$9k, and this is tomorrow.s dawn\. 3 cells PRIMED/);
  assert.equal(await p.snow('D3'), '2', 'the Tomorrow view shows the storm landed');
  await p.layout(`${tag} Dawn 3 tomorrow view`);
  await p.fire('D4');
  assert.equal(await p.snow('D3'), '1', 'back on today’s board');
  await p.fire('E2');
  assert.match(await p.noon(), /Today: \$9k.*one cell above the lift tower.*every run opens with no charge needed.*Goal met/);
  await p.layout(`${tag} Dawn 3 result`);
  if (profile.name === 'phone-390x844') await p.shot('390x844-dawn3-result');
  await p.tap('#btn-next');

  // ---- the run, greedy: a full day, then the lodge ----
  await p.dawn('Dawn 8');
  await p.layout(`${tag} Dawn 8`);
  assert.equal(await page.locator('#btn-retry').isVisible(), false);
  assert.match(await p.text('#bank'), /Bank \$0k/);
  await p.tap(p.cell('C1'));
  assert.match(await p.text('#status'), /HITS THE LODGE/);
  await p.shot(`${tag}-dawn8-preview`);
  await p.fire('A4');
  await p.fire('B4');
  await p.fire('D4');
  await p.tap(p.cell('C2'));
  assert.match(await p.text('#status'), /Charge on C2: .*No charges left\./);
  await p.tap(p.cell('C2'));
  assert.equal(await p.snow('C2'), '1', 'no charge left: the second tap fires nothing');
  await p.tap('#btn-tomorrow');
  assert.match(await p.text('#status'), /today pays \$9k, and this is tomorrow.s dawn\. 8 cells PRIMED/);
  await p.layout(`${tag} Dawn 8 tomorrow view`);
  if (profile.name === 'phone-390x844') await p.shot('390x844-dawn8-tomorrow-view');
  assert.match(await p.noon(), /Today: \$9k/);
  assert.equal(await page.locator('#btn-retry').isVisible(), false, 'no retry in the run');
  assert.match(await p.text('#bank'), /Bank \$9k/);
  {
    // a double tap on "Night falls" must not also press Noon on the dawn it opens
    const box = await page.locator('#btn-next').boundingBox();
    const x = box.x + box.width * 0.8;
    const y = box.y + box.height / 2;
    if (profile.touch) { await page.touchscreen.tap(x, y); await page.touchscreen.tap(x, y); } else await page.mouse.dblclick(x, y);
  }
  await p.dawn('Dawn 9');
  await page.waitForTimeout(400);
  assert.equal(await page.locator('#app').getAttribute('data-phase'), 'dawn', 'still at dawn after the double tap');
  await p.layout(`${tag} Dawn 9`);
  await p.tap('#btn-noonview');
  assert.match(await p.text('#status'), /HITS THE LODGE/);
  await p.tap('#btn-tomorrow');
  assert.match(await p.text('#status'), /there is none/);
  assert.match(await p.noon(), /Today: \$0k.*The lodge is hit\. The season ends here\. No plan could have saved it this morning\. It was lost yesterday, on a \$9k day\./);
  await p.layout(`${tag} Dawn 9 lodge lost`);
  if (profile.name === 'phone-390x844') await p.shot('390x844-dawn9-lodge-lost');
  await p.tap('#btn-next');
  await p.phase('summary');
  await p.layout(`${tag} summary, lodge lost`);
  assert.match(await p.text('#summary'), /The lodge was lost at Dawn 9: decided at Dawn 8, on a \$9k day\. Banked \$9k of \$27k possible\..*Dawn 10 not played.*can bank with the lodge standing is \$22k/);
  if (profile.name === 'phone-390x844') await p.shot('390x844-summary-lodge-lost');
  await p.tap('#btn-again');

  // ---- the run again, reading the forecast ----
  await p.dawn('Dawn 8');
  assert.match(await p.text('#bank'), /Bank \$0k/);
  assert.equal(await p.snow('A4'), '1', 'Play again starts from the same board');
  await p.fire('C2');
  await p.fire('B3');
  await p.tap(p.cell('E3'));
  assert.match(await p.text('#status'), /Charge on E3: 6 cells let go\. Closes Blue today/);
  await p.tap(p.cell('E3'));
  await page.waitForSelector(`#app[data-phase="dawn"] ${p.cell('E3')}[data-snow="0"]`);
  assert.match(await p.noon(), /Green closed Blue closed Black \+\$4k Today: \$4k.*two cells above the lift tower/);
  await p.tap('#btn-next');
  await p.dawn('Dawn 9');
  assert.match(await p.text('#bank'), /Bank \$4k/);
  await p.fire('C3');
  await p.fire('E3');
  await p.fire('D4');
  assert.match(await p.noon(), /Today: \$9k/);
  await p.tap('#btn-next');
  await p.dawn('Dawn 10');
  await p.layout(`${tag} Dawn 10`);
  assert.match(await p.noon(), /Today: \$9k/);
  await p.tap('#btn-next');
  await p.phase('summary');
  assert.match(await p.text('#summary'), /The lodge stands\. Banked \$22k of \$27k possible\./);
  await p.layout(`${tag} summary`);
  await p.shot(`${tag}-summary`);
  await p.tap('#btn-restart');
  await p.dawn('Dawn 1');
  await p.layout(`${tag} back at Dawn 1`);

  assert.deepEqual(p.errors, [], `${tag}: console is clean`);
  await context.close();
  notes.push(`ok  ${tag}: played Dawn 1 to the summary twice (lodge lost, then lodge standing), 0 console errors`);
}

// one teaching dawn and one connected dawn at the pace a person plays, recorded
async function video(browser, base, notes) {
  const profile = PROFILES[0];
  const context = await browser.newContext({
    viewport: { width: profile.width, height: profile.height }, hasTouch: true, isMobile: true, deviceScaleFactor: 2,
    recordVideo: { dir: outDir, size: { width: profile.width, height: profile.height } },
  });
  await context.addInitScript(TAP_DOT);
  const page = await context.newPage();
  const p = new Player(page, profile, 900);
  await page.goto(`${base}/index.html?start=3`);
  await p.dawn('Dawn 3');
  await page.waitForTimeout(1500);
  await p.tap(p.cell('B1'));
  await page.waitForTimeout(1400);
  await p.fire('B4');
  await p.tap('#btn-noonview');
  await page.waitForTimeout(1600);
  await p.fire('D4');
  await p.fire('E2');
  await p.noon();
  await page.waitForTimeout(2500);
  await p.tap('#btn-next');
  await p.dawn('Dawn 8');
  await page.waitForTimeout(1500);
  await p.tap('#btn-noonview');
  await page.waitForTimeout(1800);
  await p.fire('C2');
  await p.fire('B3');
  await p.tap(p.cell('D3'));
  await page.waitForTimeout(1200);
  await p.tap('#btn-back');
  await page.waitForTimeout(900);
  await p.fire('B3');
  await p.fire('E3');
  await p.tap('#btn-tomorrow');
  await page.waitForTimeout(2000);
  await p.noon();
  await page.waitForTimeout(2500);
  await p.tap('#btn-next');
  await p.dawn('Dawn 9');
  await page.waitForTimeout(2500);
  assert.deepEqual(p.errors, []);
  await context.close();
  const made = readdirSync(outDir).filter((f) => f.endsWith('.webm') && f !== 'powder-keg-390x844.webm');
  renameSync(join(outDir, made[made.length - 1]), join(outDir, 'powder-keg-390x844.webm'));
  notes.push('ok  video: Dawn 3 and Dawn 8 played by taps at 390x844 (powder-keg-390x844.webm)');
}

// The first two dawns from the first screen, slowly, with a caption under the game saying
// what is happening at every step. The captions belong to the video, not to the game.
async function explained(browser, base, notes) {
  const profile = { name: 'explained', width: 390, height: 844, touch: true };
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2,
    recordVideo: { dir: outDir, size: { width: 390, height: 844 } },
  });
  await context.addInitScript(TAP_DOT);
  await context.addInitScript(() => {
    window.addEventListener('DOMContentLoaded', () => {
      const style = document.createElement('style');
      style.textContent = '#app{height:calc(100dvh - 132px)!important;min-height:0!important}#cap{position:fixed;left:0;right:0;bottom:0;height:132px;box-sizing:border-box;padding:10px 14px;background:#101c28;color:#fff;font:700 17px/1.3 system-ui,sans-serif;display:flex;align-items:center;z-index:200}#cap b{color:#ffd400}';
      document.head.appendChild(style);
      const cap = document.createElement('div');
      cap.id = 'cap';
      document.body.appendChild(cap);
    });
  });
  const page = await context.newPage();
  const p = new Player(page, profile, 0);
  const say = async (html, ms = 3600) => { await page.evaluate((h) => { document.getElementById('cap').innerHTML = `<div>${h}</div>`; }, html); await page.waitForTimeout(ms); };
  await page.goto(`${base}/index.html`);
  await p.phase('intro');
  await say('You run avalanche safety at a small ski resort. This screen says how it works.', 4500);
  await p.tap('#btn-start');
  await p.dawn('Dawn 1');
  await say('The board is a mountain seen from the front. <b>Top 4 rows: the snow slope.</b> Bottom 3 rows: ski runs, the lift, the lodge.', 5000);
  await say('<b>Amber squares</b> are snow ready to slide. The 3 dots are your explosive charges for this morning.', 4500);
  await p.tap(p.cell('D3'));
  await say('Tap a square to <b>preview</b> a charge there. The numbers are the slide: it grows to 2 and runs onto the Blue ski run. Blue would close.', 5500);
  await p.tap(p.cell('D4'));
  await say('Try the square below it. Only 1, and it <b>stops right away</b>. Much better.', 3800);
  await p.tap(p.cell('D4'));
  await page.waitForSelector(`#app[data-phase="dawn"] ${p.cell('D4')}[data-snow="0"]`);
  await say('Tap again to <b>fire</b>. The snow came down and left a grey strip of debris.', 3800);
  await p.tap(p.cell('D3'));
  await say('Now the upper square: the debris <b>stops it short</b> of the run. Lesson one: bottom first.', 4200);
  await p.tap(p.cell('D3'));
  await page.waitForSelector(`#app[data-phase="dawn"] ${p.cell('D3')}[data-snow="0"]`);
  await p.tap(p.cell('E4'));
  await page.waitForTimeout(700);
  await p.tap(p.cell('E4'));
  await page.waitForSelector(`#app[data-phase="dawn"] ${p.cell('E4')}[data-snow="0"]`);
  await say('Slope clear, no ski run touched. Press <b>NOON</b>: the resort opens.', 3000);
  await p.noon();
  await say('All three runs open: <b>$9k</b> for the day. That is a perfect morning.', 3800);
  await p.tap('#btn-next');
  await p.dawn('Dawn 2');
  await say('Dawn 2. <b>Red squares</b> are about to go: at noon they come down by themselves, whatever you do.', 4500);
  await p.tap('#btn-noonview');
  await say('<b>Noon view</b> shows what they will do. 4 squares of snow pour down and hit the purple <b>lift tower</b>. That costs two days of income.', 5500);
  await p.tap(p.cell('B3'));
  await say('You cannot stop the red. But you can take away what it would pick up on the way. This square, alone, is harmless.', 4800);
  await p.tap(p.cell('B3'));
  await page.waitForSelector(`#app[data-phase="dawn"] ${p.cell('B3')}[data-snow="0"]`);
  await p.tap('#btn-noonview');
  await say('Check again: now the slide is <b>smaller</b> and dies on the debris, two squares above the lift.', 4500);
  await say('Press NOON and watch the mountain do it.', 1500);
  await p.tap('#btn-noon');
  await p.phase('result');
  await say('It stopped short. The lift is safe, every run opens: <b>$9k</b>.', 3800);
  await say('That is the game: <b>count the slide so it stops short.</b> Later mornings add tonight\u2019s storm and a lodge you must never hit.', 6000);
  assert.deepEqual(p.errors, []);
  await context.close();
  const made = readdirSync(outDir).filter((f) => f.endsWith('.webm') && !f.startsWith('powder-keg-'));
  renameSync(join(outDir, made[made.length - 1]), join(outDir, 'powder-keg-explained.webm'));
  notes.push('ok  explained video: first screen, Dawn 1 and Dawn 2 with captions (powder-keg-explained.webm)');
}

// the single-file copy, opened the way a tapped link opens it: one whole dawn by touch
async function standalone(browser, target, notes) {
  const profile = PROFILES[0];
  const context = await browser.newContext({ viewport: { width: profile.width, height: profile.height }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  const page = await context.newPage();
  const p = new Player(page, profile);
  const requests = [];
  page.on('request', (r) => requests.push(r.url()));
  const url = /^https?:/.test(target) ? target : pathToFileURL(resolve(target)).href;
  await page.goto(url);
  await p.phase('intro');
  await p.layout('standalone intro');
  await p.tap('#btn-start');
  await p.dawn('Dawn 1');
  await p.layout('standalone Dawn 1');
  await p.tap(p.cell('D3'));
  assert.match(await p.text('#status'), /Closes Blue today/);
  await p.fire('D4');
  await p.fire('D3');
  await p.tap('#btn-back');
  await p.fire('D3');
  await p.fire('E4');
  assert.match(await p.noon(), /Today: \$9k.*Goal met/);
  await p.tap('#btn-next');
  await p.dawn('Dawn 2');
  await p.layout('standalone Dawn 2');
  await p.shot('standalone-390x844');
  assert.deepEqual(requests, [url], 'the single file asks for nothing else');
  assert.deepEqual(p.errors, []);
  await context.close();
  notes.push(`ok  standalone: ${url.slice(0, 80)} played Dawn 1 by touch, 1 request, 0 console errors`);
}

const notes = [];
const server = await serve();
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ headless: true });
let failed = null;
try {
  if (arg('--file')) await standalone(browser, arg('--file'), notes);
  else if (args.includes('--video')) await video(browser, base, notes);
  else if (args.includes('--explain')) await explained(browser, base, notes);
  else for (const profile of PROFILES) await fullPath(browser, base, profile, notes);
} catch (e) {
  failed = e;
} finally {
  await browser.close();
  await new Promise((done) => { server.close(done); });
}
for (const n of notes) console.log(n);
if (failed) { console.error(`FAILED: ${failed.message}`); process.exit(1); }
console.log('e2e passed');
