// The polish pass's four videos, with sound, from a built game on the real GPU. One command a size:
//   node tools/polish-video.mjs [--root dist/jam] [--out dist/polish/video] [--size 1920x1080|390x844]
//        [--only title,noon,night,medal] [--scenario 12:C4]
//   interface-<size>-title-into-first-dawn.mp4        4 s of the title, Start, the sweep down, 5 s of Dawn 1
//   snow-<size>-biggest-noon-slide-near-miss.mp4      from 2 s before Noon is pressed to 5 s after the result
//                                                     card: the biggest noon near miss at the lift of the
//                                                     first season (found by search, see polish-common.mjs)
//   weather-phone-<size>-night-storm.mp4              from the result of Dawn 3 (B4, D4, E2, Noon: every run
//                                                     open): Next, the whole night with its west wind and its
//                                                     story lines, 3 s of the next dawn
//   interface-<size>-medal.mp4                        the last result of the planner2 season, Next, the
//                                                     summary and its ceremony, 9 s
// Made as tools/record-season.mjs makes its video: the page runs with ?capture=1 and is stepped one
// frame of 1/30 s at a time, its CSS animations with it, and each frame is saved, so every frame is
// drawn however long it takes. A 390 px window is played by taps (a ring shows each), a wide one
// by mouse (an arrow shows the pointer). Nothing sounds while it records: each clip's sound is
// rendered afterwards from the log of what the page played during that clip (audio.renderWav)
// and joined to the frames with ffmpeg. Each clip has a page of its own, so its sound is its own.
// 1920x1080 is saved at that size; the phone is drawn at 2 pixels to 1 and saved 780 wide
// (H.264, CRF 20 or --crf; a clip over 24 MB is made again 3 steps coarser until it fits).
// video-<size>.json lists each clip's length, loudness and the console. Exits non-zero on a
// console error or warning, software drawing, a quality level below the top, or a silent clip.
// Needs Playwright and ffmpeg.

import { mkdirSync, writeFileSync, rmSync, statSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { arg, here, serve, launch, open, savedAt, findScenario, scenarioLine, scenarioSave, sizeOf, shown } from './polish-common.mjs';

const site = await serve(arg('--root', join(here, 'dist/jam')));
const outDir = resolve(arg('--out', join(here, 'dist/polish/video')));
const size = arg('--size', '1920x1080');
const [W, H] = sizeOf(size);
const TOUCH = W < 700;
const only = arg('--only', '').split(',').filter(Boolean);
const want = (name) => !only.length || only.includes(name);
const FPS = 30;
const CRF = Number(arg('--crf', 20));
const WIDTH = TOUCH ? W * 2 : W;
const MOST = 24 * 1024 * 1024; // of a clip's file
mkdirSync(outDir, { recursive: true });
const started = Date.now();
const scenario = findScenario();
console.log(scenarioLine(scenario));

const problems = [];
const clips = [];
const failures = [];
let first = null;
const { browser, engine } = await launch();

// One clip: a page of its own; `before` gets it to where the clip starts (not recorded), `body` is recorded.
async function clip(name, file, save, before, body) {
  if (!want(name)) return;
  const t0 = Date.now();
  const frameDir = join(outDir, `.frames-${size}-${name}`);
  rmSync(frameDir, { recursive: true, force: true });
  mkdirSync(frameDir, { recursive: true });
  let p = null;
  try {
    p = await open(browser, site, W, H, { save, problems, label: `${size} ${name}` });
    if (!first) { first = p.info; console.log(`GL: ${p.info.gl}; quality level ${p.info.quality.level} of ${p.info.quality.of}`); }
    const { page, pk } = p;
    // what shows the hand: a ring where each tap lands, or an arrow for the mouse
    await pk((touch) => {
      const dot = document.createElement('div');
      dot.id = 'tapdot';
      dot.style.cssText = touch
        ? 'position:fixed;width:44px;height:44px;margin:-22px 0 0 -22px;border-radius:50%;border:3px solid #fff;background:rgba(255,255,255,0.35);box-shadow:0 0 0 2px rgba(0,0,30,0.5);pointer-events:none;opacity:0;z-index:99'
        : 'position:fixed;width:0;height:0;border-left:24px solid #fff;border-top:15px solid transparent;border-bottom:15px solid transparent;transform:rotate(55deg);transform-origin:0 0;filter:drop-shadow(0 0 2px #000) drop-shadow(0 0 1px #000);pointer-events:none;opacity:1;z-index:99;left:60%;top:60%';
      document.body.appendChild(dot);
    }, TOUCH);
    if (before) await before(p);
    const from = await pk(() => window.__pk.now());
    let n = 0;
    const frame = async () => {
      await pk(([dt, touch]) => {
        window.__polishStep(dt);
        const d = document.getElementById('tapdot');
        if (touch && d.style.opacity > 0) d.style.opacity = String(Math.max(0, d.style.opacity - 0.09));
      }, [1 / FPS, TOUCH]);
      await page.screenshot({ path: join(frameDir, `f${String(n++).padStart(6, '0')}.jpg`), type: 'jpeg', quality: 92 });
    };
    const hand = { x: W * 0.6, y: H * 0.6 };
    const r = { p };
    r.hold = async (seconds) => { for (let k = 0; k < Math.round(seconds * FPS); k++) await frame(); };
    r.until = async (test, a, most = 150) => { for (let k = 0; k < most * FPS; k++) { if (await pk(test, a)) return; await frame(); } throw new Error(`still waiting after ${most} s: ${test}`); };
    // bring the hand to a point: the mouse glides there, a finger just arrives
    const reach = async (x, y) => {
      if (TOUCH) { hand.x = x; hand.y = y; return; }
      const start = { ...hand };
      const steps = Math.max(4, Math.round(Math.hypot(x - start.x, y - start.y) / 55));
      for (let k = 1; k <= steps; k++) {
        const f = k / steps;
        const e = f * f * (3 - 2 * f);
        hand.x = start.x + (x - start.x) * e;
        hand.y = start.y + (y - start.y) * e;
        await page.mouse.move(hand.x, hand.y);
        await pk(([px, py]) => { const d = document.getElementById('tapdot'); d.style.left = `${px}px`; d.style.top = `${py}px`; }, [hand.x, hand.y]);
        await frame();
      }
    };
    r.press = async (id) => {
      const box = await page.locator(`#${id}`).boundingBox();
      if (!box) throw new Error(`#${id} is not on the screen`);
      const x = box.x + box.width / 2;
      const y = box.y + box.height / 2;
      await reach(x, y);
      if (TOUCH) {
        await pk(([px, py]) => { const d = document.getElementById('tapdot'); d.style.left = `${px}px`; d.style.top = `${py}px`; d.style.opacity = '1'; }, [x, y]);
        await frame();
        await page.touchscreen.tap(x, y);
      } else {
        await r.hold(0.15);
        await page.mouse.click(x, y);
      }
      await r.hold(0.2);
    };
    const marks = [];
    r.mark = (what) => marks.push(`${(n / FPS).toFixed(1)} s: ${what}`);
    await body(r);

    // the sound is what the page played while the clip ran
    const seconds = n / FPS;
    const wav = await pk(([s, f]) => window.__pk.audio.renderWav(undefined, s, f), [seconds, from]);
    const wavFile = join(frameDir, 'sound.wav');
    writeFileSync(wavFile, Buffer.from(wav, 'base64'));
    const state = await p.state();
    await p.close();
    p = null;
    const out = join(outDir, file);
    // a file that can be attached: under 24 MB, stepping the quality down only if it has to
    let crf = CRF;
    for (; ; crf += 3) {
      const made = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', join(frameDir, 'f%06d.jpg'), '-i', wavFile,
        '-vf', `scale=${WIDTH}:-2:flags=lanczos`, '-c:v', 'libx264', '-preset', 'medium', '-crf', String(crf), '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '160k', '-shortest', '-movflags', '+faststart', out], { stdio: 'inherit' });
      if (made.status !== 0) throw new Error('ffmpeg could not join the frames and the sound');
      if (statSync(out).size < MOST || crf >= CRF + 12) break;
    }
    // how loud the clip's sound is: a clip with no sound in it is a failure
    const heard = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', out, '-vn', '-af', 'volumedetect', '-f', 'null', '-'], { encoding: 'utf8' });
    const mean = Number((/mean_volume: (-?[\d.]+|-inf) dB/.exec(heard.stderr) || [])[1]);
    const peak = Number((/max_volume: (-?[\d.]+|-inf) dB/.exec(heard.stderr) || [])[1]);
    if (!(peak > -60)) throw new Error(`the clip has no sound (peak ${peak} dB)`);
    if (state.quality > 0) throw new Error(`drawn at quality level ${state.quality}, not the top`);
    clips.push({ name, file, seconds: Number(seconds.toFixed(2)), frames: n, crf, megabytes: Number((statSync(out).size / 1048576).toFixed(1)), by: TOUCH ? 'taps' : 'mouse', sound: { meanDb: mean, peakDb: peak }, marks, took: Number(((Date.now() - t0) / 1000).toFixed(0)) });
    console.log(`${file}: ${seconds.toFixed(1)} s, ${n} frames, ${(statSync(out).size / 1048576).toFixed(1)} MB at CRF ${crf}, sound mean ${mean} dB peak ${peak} dB; made in ${((Date.now() - t0) / 1000).toFixed(0)} s\n  ${marks.join('; ')}`);
  } catch (err) {
    failures.push(`${name}: ${err.message.split('\n')[0]}`);
    console.log(`FAILED ${name}: ${err.message.split('\n')[0]}`);
  } finally {
    if (p) await p.close();
    rmSync(frameDir, { recursive: true, force: true });
  }
}

const resultUp = () => window.__pk.game.phase === 'result' && document.getElementById('result').classList.contains('show') && window.__pk.runs.length === 0;
try {
  await clip('title', `interface-${size}-title-into-first-dawn.mp4`, null, null, async (r) => {
    r.mark('the title');
    await r.hold(4);
    r.mark('Start');
    await r.press('start');
    await r.until(() => window.__pk.game.phase === 'dawn' && window.__pk.settled());
    r.mark('Dawn 1');
    await r.hold(5);
  });
  await clip('noon', `snow-${size}-biggest-noon-slide-near-miss.mp4`, scenarioSave(scenario), async (p) => { await p.enter(); await p.step(1); }, async (r) => {
    r.mark(`Dawn ${scenario.dawn}, ${scenario.shots.join(', ') || 'no charge'} fired`);
    await r.hold(2);
    r.mark('Noon');
    await r.press('noon');
    await r.until(resultUp);
    r.mark('the result');
    await r.hold(5);
    if (await r.p.pk(() => Boolean(window.__pk.world.lift.down))) throw new Error('the lift tower fell: not a near miss');
  });
  await clip('night', `weather-phone-${size}-night-storm.mp4`, savedAt(3, { shots: ['B4', 'D4', 'E2'], noon: true }), async (p) => { await p.enter(); await p.step(7.5); }, async (r) => {
    r.mark('the result of Dawn 3');
    await r.hold(2);
    r.mark('Next: night falls');
    await r.press('next');
    await r.until(() => window.__pk.game.phase === 'dawn');
    r.mark('Dawn 4');
    await r.hold(3);
  });
  await clip('medal', `interface-${size}-medal.mp4`, savedAt(12, { botShots: true, noon: true }), async (p) => { await p.enter(); await p.step(3); }, async (r) => {
    r.mark('the last result');
    await r.hold(2);
    r.mark('Next');
    await r.press('next');
    await r.until(() => window.__pk.game.phase === 'over' && window.__pk.game.worst !== undefined);
    r.mark('the summary');
    await r.hold(9);
  });
} finally {
  // nothing is left running: the browser and the server stop here whatever happened
  await browser.close();
  await site.close();
}

writeFileSync(join(outDir, `video-${size}.json`), JSON.stringify({ tool: 'tools/polish-video.mjs', root: shown(site.root), made: new Date().toISOString(), browser: engine, gl: first ? first.gl : null, quality: first ? first.quality.level : null, size, fps: FPS, crf: CRF, scenario: { ...scenario, line: scenarioLine(scenario) }, clips, problems, failures }, null, 1));
console.log(`${clips.length} clips in ${outDir}, ${((Date.now() - started) / 1000).toFixed(0)} s`);
console.log(problems.length ? `console:\n  ${[...new Set(problems)].join('\n  ')}` : 'console clean');
process.exitCode = problems.length || failures.length ? 1 : 0;
