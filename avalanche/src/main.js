// Powder Keg: the season, as a mountain you can see and hear.
// The rules (src/rules.js) decide every slide and the season module
// (src/season.js) every step from dawn to dawn; this file is the page: input by
// touch, mouse and keys, the three charges, noon, the result, the night and its
// storm, saving, and the staging of it all.

import * as THREE from 'three';
import {
  COLS, ROWS, STEEP, MOUNTAIN, RUNS, RUN_KEYS, FULL_DAY, RULES,
  canFire, previewSlide, previewNoon, stormMap, runIncome, newState, cloneState, slide,
} from '../../src/rules.js';
import { FIRST_SEASON, stormShort, stormWords } from '../../src/content.js';
import * as Season from '../../src/season.js';
import { coach, dawnGoal, teachingResult } from '../../src/coach.js';
import { bestDay } from '../../src/solver.js';
import { dayBest, grade, furthestDawn } from '../../src/score.js';
import { winter, seedFrom, seedOfTheDay, WINTER_COUNT } from '../../src/winters.js';
import { TITLE, TAGLINE, PLACE, CAST, MAKER } from '../../src/names.js';
import { dawnNote, eveningLines, ending, speaker } from '../../src/story.js';
import { surf, surfLift, rayToBoard } from './terrain.js';
import { createWorld, SNOW_LOOK, DAY } from './world.js';
import { rng } from './kit.js';
import { initShade, AIR } from './shade.js';
import { createPost, postWorks } from './post.js';
import { planSlide } from './slideplan.js';
import { createSnowMass } from './snowmass.js';
import { createSlideFx } from './slidefx.js';
import { createPreview } from './preview.js';
import { createStorm } from './storm.js';
import { createSpray } from './spray.js';
import { createAudio } from './audio.js';
import { ladder, createGovernor } from './quality.js';

const params = new URLSearchParams(location.search);
const CAPTURE = params.has('capture'); // a test drives the clock frame by frame; no live sound
const FIXED_QUALITY = params.has('quality') && params.get('quality') !== 'low'; // "?quality=3" holds one step of the ladder (for testing)
const SPEED = Math.min(12, Math.max(0.25, Number(params.get('speed')) || 1)); // the clock runs faster (tests)
const SAVE_KEY = 'powder-keg-season';
const SETTINGS_KEY = 'powder-keg-settings';
const TOWER = MOUNTAIN.feat.indexOf('W');
const LODGE = MOUNTAIN.feat.indexOf('L');
const FOREST = MOUNTAIN.feat.map((f, i) => (f === 'T' ? i : -1)).filter((i) => i >= 0); // upper, then lower
const START_CELLS = STEEP * COLS;
const SLOW = 0.55; // how far time stretches for the last cells above the lift or the lodge

const $ = (id) => document.getElementById(id);
const lerp = (a, b, t) => a + (b - a) * t;
const clamp01 = (t) => (t < 0 ? 0 : t > 1 ? 1 : t);
const ease = (t) => { t = clamp01(t); return t * t * (3 - 2 * t); };
const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const rowOf = (i) => Math.floor(i / COLS);
const colOf = (i) => i % COLS;
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const list = (items) => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`);
const money = (k) => `$${k}k`;
const capital = (text) => text[0].toUpperCase() + text.slice(1);

// ---- renderer, scene ---------------------------------------------------------------
const canvas = $('view');
// A machine with a graphics card gets smoothed edges and shadows. One that draws on its
// processor (the browser says so when asked for a context that must not be slow) gets
// neither, and starts well down the quality ladder: there every pixel is paid for in full.
const QUALITY_ASK = params.get('quality'); // "low" draws as a machine without a graphics card would (for testing)
let renderer;
let SOFTWARE = QUALITY_ASK === 'low';
try {
  const attrs = { alpha: true, depth: true, stencil: false, premultipliedAlpha: true, preserveDrawingBuffer: false, powerPreference: 'high-performance' };
  // (where the frame goes through post.js the scene's edges are smoothed in its own picture, and
  // the canvas takes one flat draw: smoothing the canvas as well is paid for in every frame, a
  // millisecond of a 4K one, and seen in none. That is fixed when the context is made, so
  // whether post.js can run is asked first.)
  const flat = !SOFTWARE && params.get('post') !== '0' && postWorks();
  let gl = SOFTWARE ? null : canvas.getContext('webgl2', { ...attrs, antialias: !flat, failIfMajorPerformanceCaveat: true });
  if (!gl) {
    SOFTWARE = true;
    gl = canvas.getContext('webgl2', { ...attrs, antialias: false });
  }
  if (!gl) throw new Error('no WebGL 2');
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const name = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : '';
  if (/swiftshader|llvmpipe|softpipe|software|basic render/i.test(name)) SOFTWARE = true;
  renderer = new THREE.WebGLRenderer({ canvas, context: gl });
} catch (err) {
  $('failed').hidden = false;
  throw err;
}
const MAX_RATIO = 2;
const quality = ladder({ dpr: window.devicePixelRatio || 1, maxRatio: MAX_RATIO, software: SOFTWARE });
const governor = createGovernor(quality);
let pixelRatio = quality.steps[quality.start].ratio;
// The biggest picture drawn is a wide desktop's (3440x1440 and a little over). A larger window,
// a 4K screen, is drawn at about four fifths and spread to fit: the card's time for a frame
// follows the count of pixels, and past this size the eye gains less than the frame loses.
const MAX_PIXELS = 5.2e6;
const drawn = (w = Math.max(1, window.innerWidth), h = Math.max(1, window.innerHeight)) => Math.min(pixelRatio, Math.sqrt(MAX_PIXELS / (w * h)));
renderer.setPixelRatio(drawn());
renderer.shadowMap.enabled = !SOFTWARE; // decided before any shader is built, so nothing is built twice
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.CustomToneMapping; // shade.js: the brightest snow rolls off instead of clipping
initShade(renderer, { lean: SOFTWARE });
// with a graphics card the frame goes through post.js (light brighter than the screen, its glow);
// without one the materials fit their own colours to the screen and nothing is drawn twice
const post = SOFTWARE || params.get('post') === '0' ? null : createPost(renderer);
renderer.info.autoReset = false; // (a frame is several draws of the renderer with post.js: its counts are a whole frame's)
const draw = () => { renderer.info.reset(); if (post) post.render(scene, camera); else renderer.render(scene, camera); };
if (post) $('white').style.visibility = 'hidden'; // (the cut inside the powder is drawn as cloud by post.js; the page's own white is for machines without it)
const sizePost = (w, h) => { const r = drawn(w, h); if (post) post.setSize(w * r, h * r, r); };

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(34, 1, 0.3, 500);
const world = createWorld(scene);
const mass = createSnowMass(scene);
const fx = createSlideFx(scene, world, mass);
if (post) post.setPowder(fx.cloud); // the powder is drawn into a picture of its own (post.js)
const preview = createPreview(scene, world);
const rand = rng(5);
const storm = createStorm(scene, rng(9));
const spray = createSpray(scene);
world.onLight = () => { fx.setLight(world.sunColor, world.horizon, world.dark); spray.setLight(world.sunColor, world.dark); };
world.onLight();

let now = 0; // the game's clock, in seconds
let hurry = 1; // the night can be hurried along
const audio = createAudio(() => now, { silent: CAPTURE });

// ---- small timing tools: everything runs on the game clock ----------------------------
const waiting = [];
const wait = (seconds) => new Promise((done) => waiting.push({ at: now + seconds, done }));
const tweens = [];
const tween = (seconds, step, shape = ease) => new Promise((done) => { step(0); tweens.push({ t0: now, seconds, step, shape, done }); });
function runClock() {
  for (let k = tweens.length - 1; k >= 0; k--) {
    const tw = tweens[k];
    const f = clamp01((now - tw.t0) / tw.seconds);
    tw.step(tw.shape(f));
    if (f >= 1) { tweens.splice(k, 1); tw.done(); }
  }
  for (let k = waiting.length - 1; k >= 0; k--) if (now >= waiting[k].at) waiting.splice(k, 1)[0].done();
}
const after = (seconds, fn) => { wait(seconds).then(fn); };

// ---- the game ---------------------------------------------------------------------------
const game = {
  S: Season.newSeason(), // the season: all that is saved
  phase: 'intro', // intro | dawn | busy | noon | result | night | over
  view: 'board', // board | noon | tomorrow: what the mountain is showing during a dawn
  input: window.matchMedia('(pointer: fine)').matches ? 'mouse' : 'touch', // touch | mouse | keys: the last way the player reached for the board
  selected: -1, // the cell a tap has pinned
  hover: -1, // the cell under the mouse
  cursor: 12, // the cell under the keyboard's cursor
  message: '', // a line that stays until the next thing happens
  sawTomorrow: false,
  slides: [], // what was shown this dawn, for the tests: { kind, starts, log }
  noonLog: null, // this dawn's noon slide once it has run: null if nothing let go, undefined if not known (a season loaded after its Noon)
  dawnTime: 0,
  tod: 0,
  confirm: null, // what a question on screen will do if the answer is yes
  card: null, // pause | help | credits: the card that is open over the game
  cardBack: null, // the card to go back to when this one closes
  paused: false,
  staged: false, // a charge's slide is being watched from the valley
  practice: null, // the finished season, while one of its dawns is played again for practice
};
// the season a saved id stands for: 0 is the first season, anything else a winter's seed
const specFor = (id) => (id === FIRST_SEASON.id ? FIRST_SEASON : winter(id));

// Where the page may not keep anything (a sandboxed frame, storage switched off or full) the
// season lasts as long as the page, and the first screen says so, once. Whether it may is
// found out here, by writing and removing one key: reading can work where writing does not,
// and in a sandboxed frame even naming `localStorage` throws.
const store = (() => {
  try {
    const s = window.localStorage;
    s.setItem('powder-keg-probe', '1');
    s.removeItem('powder-keg-probe');
    return s;
  } catch {
    return null;
  }
})();
let canSave = store !== null;
function save() {
  if (!canSave || game.practice) return; // a practice dawn is never kept
  try { store.setItem(SAVE_KEY, Season.serialize(game.S)); } catch { canSave = false; }
}
function load() {
  if (!canSave) return null;
  try { return Season.deserialize(store.getItem(SAVE_KEY), specFor); } catch { return null; }
}
function forget() {
  if (!canSave) return;
  try { store.removeItem(SAVE_KEY); } catch { /* nothing kept, nothing to forget */ }
}

// ---- settings: the sound and music levels, mute, the story notes ---------------------------
// Kept in this browser beside the season, and nowhere else.
const settings = { sound: 0.8, music: 0.6, muted: false, story: true };
function loadSettings() {
  if (!store) return;
  try {
    const kept = JSON.parse(store.getItem(SETTINGS_KEY) || 'null');
    if (!kept || typeof kept !== 'object') return;
    for (const k of ['sound', 'music']) if (typeof kept[k] === 'number') settings[k] = clamp01(kept[k]);
    for (const k of ['muted', 'story']) if (typeof kept[k] === 'boolean') settings[k] = kept[k];
  } catch { /* the defaults */ }
}
function saveSettings() {
  if (!canSave) return; // they last as long as the page
  try { store.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch { canSave = false; }
}
function applySettings() {
  audio.setLevels({ sound: settings.sound, music: settings.music });
  if (audio.muted !== settings.muted) audio.setMuted(settings.muted);
  $('mute').setAttribute('aria-pressed', String(settings.muted));
  $('mute').setAttribute('aria-label', settings.muted ? 'Turn sound on' : 'Mute sound');
  $('set-mute').setAttribute('aria-pressed', String(settings.muted));
  $('set-story').setAttribute('aria-pressed', String(settings.story));
  for (const k of ['sound', 'music']) {
    const el = $(`vol-${k}`);
    el.value = String(Math.round(settings[k] * 100));
    el.style.setProperty('--fill-to', `${el.value}%`);
    $(`vol-${k}-out`).textContent = el.value;
  }
}

const status = (html) => { $('status').innerHTML = html; };
const inSeason = () => !['intro', 'over'].includes(game.phase);
// A drawn icon from the sheet in index.html: every picture on the page is one of these.
const icon = (name, cls = 'ico') => `<svg class="${cls}" aria-hidden="true"><use href="#i-${name}"/></svg>`;
// a button's words (its icon and its key stay where they are)
const label = (id, text) => { const el = $(id); (el.querySelector('.lbl') || el).textContent = text; };

// ---- the story: one line at a time, never in the way ------------------------------------------
const note = { open: false, until: 0 };
function showNote(line) {
  if (!line || !settings.story) return;
  const who = speaker(line.who);
  $('notewho').textContent = who.name;
  $('notetext').textContent = line.text;
  $('note').classList.toggle('short', Boolean(line.short));
  placeNote();
  $('note').classList.add('show');
  document.body.classList.add('noting');
  note.open = true;
  note.until = now + 9;
  audio.play('page');
}
function hideNote() {
  if (!note.open) return;
  note.open = false;
  $('note').classList.remove('show');
  document.body.classList.remove('noting');
}
// The page lies where it covers nothing of the mountain: on a phone on top of the dawn's words
// (it is put away by the first tap), in a wide window in the console between the words and the controls.
function placeNote() {
  const el = $('note');
  const h = window.innerHeight;
  if (wideQuery.matches) {
    el.style.bottom = `${Math.round(h - $('bar').offsetTop + 0.5 * emPx())}px`;
    el.style.minHeight = '';
  } else {
    const brief = $('brief');
    el.style.bottom = `${Math.round(h - brief.offsetTop - brief.offsetHeight)}px`;
    el.style.minHeight = `${brief.offsetHeight}px`;
  }
}
const emPx = () => parseFloat(getComputedStyle(document.body).fontSize);
// the evening's lines, one after the other in the night's banner
const said = { lines: [], k: -1, until: 0 };
function sayLine() {
  const line = said.lines[said.k];
  if (!line) { said.k = -1; game.nightText = ''; $('banner').className = ''; return; }
  const who = speaker(line.who);
  $('banner').innerHTML = `<b>${who.name}</b>${line.text}`;
  $('banner').className = `show ${who.kind}`;
  said.until = now + 1.5 + line.text.length * 0.045;
  if (who.kind === 'radio') audio.play('radio', 0.45); else audio.play('ui', 'open');
}
function speak(lines) {
  said.lines = lines;
  said.k = 0;
  sayLine();
}
function updateStory() {
  if (note.open && now > note.until) hideNote();
  if (said.k >= 0 && now > said.until) { said.k += 1; sayLine(); }
}
const story = {
  open: () => note.open || said.k >= 0,
  skip: () => { hideNote(); if (said.k >= 0) { said.k = said.lines.length; sayLine(); } },
};

// one sentence for what a slide does, straight from the rules' log
function describe(log, before) {
  if (log.lodge) return { text: 'it reaches the lodge', bad: true };
  const bad = [];
  if (log.tower) bad.push(before.towerDown ? 'runs over the lift again' : 'hits the lift');
  for (const i of log.forestLost) bad.push(i === FOREST[0] ? 'flattens the upper forest' : 'flattens the last trees above the lodge');
  if (!log.tower && log.buried.length) bad.push(`buries the ${list(log.buried.map((k) => RUNS[k].name))} run${log.buried.length > 1 ? 's' : ''}${log.buried.includes('k') && Season.raceAt(game.S) ? ' on race day' : ''}`);
  if (bad.length) return { text: `it ${list(bad)}`, bad: true };
  if (log.stops.includes(TOWER - COLS)) return { text: 'it stops one cell above the lift', bad: false };
  if (log.stops.includes(LODGE - COLS)) return { text: before.forest[LODGE - COLS] ? 'it stops in the last trees above the lodge' : 'it stops one cell above the lodge', bad: false };
  return { text: 'it stops short', bad: false };
}
const verdict = (what) => `<span class="${what.bad ? 'bad' : 'good'}">${what.text}</span>`;

// the cell whose slide is being previewed, or -1
function shownCell() {
  if (game.phase !== 'dawn' || game.view !== 'board') return -1;
  const s = game.S.state;
  if (game.input === 'keys') return canFire(s, game.cursor) ? game.cursor : -1;
  if (game.selected >= 0) return game.selected;
  return game.hover;
}

function statusText() {
  const S = game.S;
  const s = S.state;
  if (game.phase !== 'dawn') return game.message;
  const thaw = Season.weatherAt(S) === 'thaw';
  if (game.view === 'noon') {
    const log = previewNoon(s, Season.weatherAt(S));
    const pay = ` Today would pay ${money(Season.tomorrow(S).income)}.`;
    if (!log) return `<b>At noon</b> nothing lets go: ${thaw ? 'the slope is bare' : 'nothing is primed'}.${pay}`;
    return `<b>At noon${thaw ? ', in the thaw,' : ''}</b> ${plural(log.mass, 'cell')} let${log.mass === 1 ? 's' : ''} go: ${verdict(describe(log, s))}.${log.lodge ? '' : pay}`;
  }
  if (game.view === 'tomorrow') {
    const tm = Season.tomorrow(S);
    if (tm.lodge) return '<b>There is no tomorrow:</b> <span class="bad">noon reaches the lodge</span> as the mountain stands.';
    const red = tm.state.snow.filter((v) => v >= RULES.primed).length;
    const amber = tm.state.snow.filter((v) => v === RULES.loaded).length;
    const thawNext = Season.weatherAt(S, S.dawn + 1) === 'thaw';
    const what = thawNext
      ? (red + amber ? `<span class="bad">${plural(red + amber, 'cell')} that all let go at noon, in the thaw</span>` : '<span class="good">a bare slope for the thaw</span>')
      : `${red ? `<span class="bad">${red} primed</span>` : '<span class="good">nothing primed</span>'}, ${amber} loaded`;
    return `<b>If you press Noon now</b> today pays ${money(tm.income)}, and you wake to this: ${what}.${Season.raceAt(S, S.dawn + 1) ? ' It is race day.' : ''}${tm.state.towerDown ? ' The lift is still out.' : ''}`;
  }
  const shown = shownCell();
  if (shown >= 0) {
    const log = previewSlide(s, [shown]);
    const fireWord = s.charges === 0 ? ' No charges left.' : game.input === 'mouse' ? ' Click to fire.' : game.input === 'keys' ? ' Enter fires.' : ' Tap again to fire.';
    return `${plural(log.mass, 'cell')} would slide: ${verdict(describe(log, s))}.${fireWord}`;
  }
  if (game.message) return game.message;
  if (s.charges === 0) return 'No charges left. <b>Press Noon.</b>';
  if (s.towerDown && S.shots.length === 0) return '<span class="bad">The lift is out today: no income.</span> The charges still decide what the mountain does tomorrow.';
  if (S.shots.length === 0) {
    if (game.input === 'mouse') return 'Point at coloured snow to see its slide. Click to fire a charge.';
    if (game.input === 'keys') return 'Arrows move over the slope. Enter fires a charge on the framed cell.';
    return 'Tap coloured snow to see its slide. Tap it again to fire a charge.';
  }
  return `${plural(s.charges, 'charge')} left.`;
}

const thawToday = (S) => Season.weatherAt(S) === 'thaw';
// "Dawn 5 of 12", and the seed of a winter that has one
function dawnTitle(S) {
  return `Dawn ${S.dawn} <small>of ${Season.DAWNS}${S.spec.id ? ` · seed ${S.spec.id}` : ''}</small>`;
}
// what is coming: tonight's storm, tomorrow's weather, race day while it is on the notice board
function forecastLine(S, kind) {
  const parts = [];
  if (kind) parts.push(`<span class="nb">${icon(/WW|EW/.test(kind) ? 'wind' : 'snow')}Tonight:</span> <b>${stormShort(kind)}</b>`);
  if (Season.carriesOver(S) && Season.weatherAt(S, S.dawn + 1) === 'thaw') parts.push(`<span class="nb">${icon('drop')}Tomorrow:</span> <b>the thaw</b>`);
  const race = Season.raceIn(S);
  if (race > 0) parts.push(`<span class="nb">${icon('flag')}<b>Race day</b></span> ${race === 1 ? 'tomorrow' : `in ${race} dawns`}`);
  if (!parts.length && S.dawn === Season.DAWNS) return 'The last day: no storm to plan for.';
  // (on a narrow screen each takes a line of its own and the dots between them go: style.css)
  return parts.map((part) => `<span class="fc">${part}</span>`).join('<span class="dot"> · </span>');
}
// the marks of the season on the mountain: the thaw's wet snow, the race course
function showSeasonMarks(S, dawn = S.dawn) {
  world.setThaw(Season.weatherAt(S, dawn) === 'thaw');
  const race = Season.raceIn(S, dawn);
  world.setRace(race === 0 ? 2 : race > 0 ? 1 : 0);
}

// Everything on the page that follows from the game: called after every change.
function refresh() {
  const S = game.S;
  const s = S.state;
  const dawn = game.phase === 'dawn';
  document.body.classList.toggle('intro', game.phase === 'intro');
  document.body.classList.toggle('over', game.phase === 'over');
  document.body.classList.toggle('busy', game.phase === 'busy');
  document.body.classList.toggle('cinema', game.staged || ['noon', 'result', 'night'].includes(game.phase));
  document.body.classList.toggle('keys', game.input === 'keys');
  document.body.classList.toggle('paused', game.paused);

  $('dawnno').innerHTML = dawnTitle(S);
  $('bankno').textContent = game.practice ? 'practice' : money(S.bank);
  const tag = game.practice ? ['practice', 'PRACTICE'] : thawToday(S) ? ['thaw', 'THAW'] : Season.raceAt(S) ? ['race', 'RACE DAY'] : null;
  $('daytag').hidden = !tag;
  if (tag) { $('daytag').className = tag[0]; $('daytag').innerHTML = `${icon(tag[0] === 'race' ? 'flag' : tag[0] === 'thaw' ? 'drop' : 'retry')}${tag[1]}`; }
  const tip = coach(S, { input: game.input, shown: shownCell(), view: game.view, sawTomorrow: game.sawTomorrow });
  if (dawn || game.phase === 'busy') {
    if (tip) game.lastTip = tip.text;
    // while a coached charge runs, the coach's last line stays up
    $('goal').innerHTML = tip ? tip.text : (game.phase === 'busy' && S.spec.id === 0 && S.dawn < 3 && game.lastTip) || dawnGoal(S);
  }
  status(statusText());

  const left = s.charges;
  $('charges').querySelectorAll('i').forEach((p, k) => p.classList.toggle('used', k >= left));
  $('charges').setAttribute('aria-label', `${plural(left, 'charge')} left`);
  $('noon').classList.toggle('ready', dawn && (left === 0 || Boolean(tip && tip.button === 'noon')));
  $('noon').querySelector('span').textContent = thawToday(S) ? 'red and amber let go' : 'the red lets go';
  $('noonview').hidden = S.spec.id === 0 && S.dawn < 2;
  $('tomorrow').hidden = !Season.carriesOver(S);
  $('noonview').setAttribute('aria-pressed', String(game.view === 'noon'));
  $('tomorrow').setAttribute('aria-pressed', String(game.view === 'tomorrow'));
  for (const id of ['noonview', 'tomorrow', 'retrydawn']) $(id).classList.toggle('pulse', Boolean(dawn && tip && tip.button === id));
  $('retrydawn').hidden = !(Season.canRetry(S) && S.shots.length > 0);
  const kind = Season.stormAfter(S);
  const viewing = dawn ? game.view : 'board';
  $('forecast').className = viewing === 'board' ? '' : viewing;
  $('forecast').innerHTML = viewing === 'noon' ? '<b>NOON VIEW</b> what noon does as the mountain stands'
    : viewing === 'tomorrow' ? (Season.tomorrow(S).lodge ? '<b>NO TOMORROW</b> noon reaches the lodge' : '<b>TOMORROW’S DAWN</b> if you press Noon now')
      : forecastLine(S, kind);
  $('keys').textContent = `Arrows move · Enter fires · N noon${$('noonview').hidden ? '' : ' · V noon view'}${Season.carriesOver(S) ? ' · T tomorrow' : ''} · M sound · R ${Season.canRetry(S) ? 'retry' : 'restart'}`;

  // on the mountain: the preview, the frames, the forecast
  const view = dawn ? game.view : 'board';
  const shown = shownCell();
  if (view === 'noon') {
    const log = previewNoon(s, Season.weatherAt(S));
    if (log) preview.show(log, -1, s); else preview.clear();
  } else if (view === 'tomorrow') {
    const tm = Season.tomorrow(S);
    if (tm.lodge) preview.show(tm.noonLog, -1, s); else preview.clear();
  } else if (shown >= 0) {
    preview.show(previewSlide(s, [shown]), s.charges > 0 ? shown : -1, s);
  } else {
    preview.clear();
  }
  preview.setCursor(dawn && view === 'board' && game.input === 'keys' ? game.cursor : -1, s);
  preview.setMark(dawn && tip && tip.cell !== undefined && view !== 'tomorrow' ? tip.cell : -1, s);
  // the night says what it brings (the evening's lines take the banner while they are said)
  if (said.k < 0) {
    $('banner').innerHTML = game.phase === 'night' && game.nightText ? `<b>Night</b>${game.nightText}` : '';
    $('banner').className = game.phase === 'night' && game.nightText ? 'show night' : '';
  }
  fitGuard();
}

// ---- what the mountain shows ------------------------------------------------------------------
function showBoard(state) {
  world.setSnow(state.snow);
  world.resetTrees(state.forest);
  if (state.towerDown > 0) { if (!world.lift.down || !world.lift.falling) world.lift.setDown(); } else if (world.lift.down) world.lift.reset();
  world.lodge.set(state.lodgeHit);
}
function showForecast() {
  const S = game.S;
  const kind = Season.stormAfter(S);
  if (game.staged || (game.phase !== 'dawn' && game.phase !== 'busy')) return storm.showForecast(null);
  if (game.view === 'tomorrow') {
    const tm = Season.tomorrow(S);
    if (tm.lodge) return storm.showForecast(null);
    const steps = new Array(START_CELLS).fill(0);
    for (const i of tm.lifted) steps[i] = 1;
    return storm.showForecast(steps, tm.state.snow, true);
  }
  return storm.showForecast(kind ? stormMap(kind) : null, S.state.snow);
}

// Tonight's storm stands on the horizon it will come from, a little nearer with every charge,
// overhead by night. A thaw has its haze. `gloomGoal` is how much of the sun the weather takes.
let gloomGoal = 0;
function showSky() {
  const S = game.S;
  const out = game.phase === 'intro' || game.phase === 'over';
  const kind = out ? '' : Season.stormAfter(S);
  const amount = game.phase === 'night' ? 1 : game.phase === 'result' || game.phase === 'noon' ? 0.6 : 0.3 + 0.07 * S.shots.length;
  world.sky.setStorm(kind, amount);
  const thaw = !out && thawToday(S);
  gloomGoal = game.phase === 'night' && kind ? (kind === 'A' ? 1 : 0.7) : thaw ? 0.2 : kind && (game.phase === 'result' || game.phase === 'noon') ? 0.12 : 0;
}

// the Noon view and the Tomorrow view: another board on the mountain for a moment
function setView(view) {
  if (game.phase !== 'dawn') return;
  hideNote();
  const S = game.S;
  if (view === 'noon' && $('noonview').hidden) return;
  if (view === 'tomorrow' && !Season.carriesOver(S)) return;
  if (game.view === view) view = 'board';
  const was = game.view;
  game.view = view;
  game.selected = -1;
  game.message = '';
  if (view === 'tomorrow') {
    game.sawTomorrow = true;
    const tm = Season.tomorrow(S);
    if (!tm.lodge) {
      showSeasonMarks(S, S.dawn + 1);
      showBoard(tm.state);
      mass.peek(tm.state.debris);
      fx.clods.visible = false;
      for (const k of RUN_KEYS) world.setRunClosed(k, false);
    }
  } else if (was === 'tomorrow') {
    showSeasonMarks(S);
    showBoard(S.state);
    mass.peek(null);
    fx.clods.visible = true;
    for (const k of RUN_KEYS) world.setRunClosed(k, S.buried.includes(k));
  }
  audio.play('tick', view === 'board' ? 0.9 : 1.25);
  showForecast();
  refresh();
}

function select(i) {
  game.selected = i;
  game.message = '';
  refresh();
}

// a finger: the first tap on a cell shows its slide, the second fires
function tapCell(i) {
  if (game.phase !== 'dawn') return;
  const s = game.S.state;
  if (i < 0 || i >= START_CELLS) { select(-1); return; }
  if (!canFire(s, i)) {
    game.selected = -1;
    game.message = 'Settled snow: nothing there to set off.';
    refresh();
    return;
  }
  if (game.selected === i) {
    if (s.charges > 0) { fire(i); return; }
    game.message = 'No charges left. <b>Press Noon.</b>';
    game.selected = -1;
    refresh();
    return;
  }
  audio.play('tick', s.snow[i] >= RULES.primed ? 0.8 : 1);
  select(i);
}

// a mouse or the keyboard: the preview is already up, so one press fires
function fireAt(i) {
  if (game.phase !== 'dawn') return;
  const s = game.S.state;
  if (i < 0 || i >= START_CELLS) return;
  if (!canFire(s, i)) { game.message = 'Settled snow: nothing there to set off.'; refresh(); return; }
  if (s.charges === 0) { game.message = 'No charges left. <b>Press Noon.</b>'; refresh(); return; }
  fire(i);
}

function moveCursor(dc, dr) {
  if (game.phase !== 'dawn') return;
  if (game.view !== 'board') setView('board');
  const c = Math.min(COLS - 1, Math.max(0, colOf(game.cursor) + dc));
  const r = Math.min(STEEP - 1, Math.max(0, rowOf(game.cursor) + dr));
  game.cursor = r * COLS + c;
  game.selected = -1;
  game.message = canFire(game.S.state, game.cursor) ? '' : 'Settled snow: nothing there to set off.';
  audio.play('tick', 1.1);
  refresh();
}

// ---- slides on screen ------------------------------------------------------------------------
const runs = [];
const _p = V3();
const _v = V3();
function burst(u, v, n, o = {}) {
  for (let k = 0; k < n; k++) {
    const uu = u + (rand() - 0.5) * (o.spread ?? 0.7);
    const vv = v + (rand() - 0.5) * (o.spread ?? 0.7);
    surf(uu, vv, _p);
    surf(uu, vv + 0.3, _v).sub(_p).normalize().multiplyScalar((o.speed ?? 1) * (0.5 + rand()));
    _v.x += (rand() - 0.5) * (o.side ?? 1.2);
    _v.y += o.up ?? 0.6;
    _p.y += 0.3 + rand() * 0.4;
    fx.puff(_p, _v, { life: (o.life ?? 1.8) * (0.7 + rand() * 0.6), size0: o.size0 ?? 0.6, size1: (o.size1 ?? 2.4) * (0.75 + rand() * 0.5), alpha: o.alpha ?? 0.85, soot: o.soot ?? 0, drag: o.drag ?? 1.4, rise: o.rise ?? 0.4, deep: rand() * 0.5 });
  }
}

// fine snow thrown out and down the fall line from a cell
function fling(u, v, n, o = {}) {
  n = Math.round(n * fx.detail);
  for (let k = 0; k < n; k++) {
    const uu = u + (rand() - 0.5) * (o.spread ?? 0.8);
    const vv = v + (rand() - 0.5) * (o.spread ?? 0.8);
    surf(uu, vv, _p);
    surf(uu, vv + 0.3, _v).sub(_p).normalize().multiplyScalar((o.speed ?? 3) * (0.3 + rand()));
    _v.x += (rand() - 0.5) * (o.side ?? 2);
    _v.y += (o.up ?? 2) * (0.3 + rand());
    _p.y += 0.2 + rand() * 0.3;
    spray.emit(_p, _v, { life: (o.life ?? 1.1) * (0.6 + rand() * 0.8), size: (o.size ?? 0.11) * (0.6 + rand() * 0.9), gravity: o.gravity ?? 5, drag: o.drag ?? 0.9 });
  }
}

function startSlide(plan) {
  const run = fx.begin(plan, (cell) => {
    world.hideSlab(cell);
    burst(colOf(cell) + 0.5, rowOf(cell) + 0.5, 6, { speed: 1.4, size0: 0.7, size1: 2.3, up: 0.9 });
  });
  run.time = 0;
  run.scale = 1;
  run.next = 0;
  run.finished = new Promise((done) => { run.resolve = done; });
  runs.push(run);
  return run;
}

let shake = 0;
let liftLevel = 0.55; // how loud the lift is in the mix right now
function setLift(level, rate = 1, slew = 0.25) { liftLevel = level; audio.play('lift', level, rate, slew); }

function slideEvent(run, e) {
  const u = colOf(e.cell) + 0.5;
  const v = rowOf(e.cell) + 0.5;
  if (e.type === 'release') {
    if (e.pickup || e.spread) { audio.play('crack', e.pickup ? 0.45 : 0.6); shake += 0.12; }
  } else if (e.type === 'enter') {
    burst(u, v - 0.3, 2 + e.size, { speed: 1.6, size1: 2.4 });
    fling(u, v - 0.4, 6 + 3 * e.size, { speed: 3 + e.size * 0.6, up: 1.8, side: 2.2 });
  } else if (e.type === 'trees') {
    world.shakeTrees(e.cell, 1);
    if (e.flatten) world.flattenTrees(e.cell);
    for (let k = 0; k < (e.flatten ? 7 : 4); k++) audio.play('clack', e.flatten ? 0.4 : 0.3, 900 + rand() * 900);
    if (e.flatten) after(0.1, () => audio.play('snap', 0.5));
    burst(u, v, 6, { speed: 0.5, up: 1.1, size1: 1.8 });
  } else if (e.type === 'bury') {
    world.setRunClosed(e.run, true);
  } else if (e.type === 'tower') {
    burst(u, v, 10, { speed: 2.5, size1: 3.2, up: 1.2 });
    if (world.lift.down) return; // it already lies in the snow
    world.lift.hit();
    shake += 1.5;
    audio.play('duck', 0.3, 2.6);
    audio.play('impact', 1);
    audio.play('metal', 1);
    setLift(0.9, 0.08, 0.45); // the motor runs down
    after(0.12, () => audio.play('groan', 1.3, 1));
    after(1.9, () => setLift(0, 0.05, 0.3));
    if (navigator.vibrate) navigator.vibrate([60, 40, 120]);
    if (!run.staged) after(1.3, () => { audio.play('snap', 0.9); world.lift.fall(); after(1.0, () => { audio.play('thud', 1); shake += 1; }); });
  } else if (e.type === 'lodge') {
    world.lodge.hit();
    shake += 1.8;
    audio.play('duck', 0.3, 2.2);
    audio.play('impact', 1);
    audio.play('snap', 1);
    after(0.15, () => audio.play('groan', 1.4, 0.9));
    for (let k = 0; k < 6; k++) after(0.05 + k * 0.07, () => audio.play('clack', 0.35, 500 + rand() * 700));
    if (navigator.vibrate) navigator.vibrate([80, 40, 160]);
    burst(u, v, 14, { speed: 2, size1: 3.4, up: 1.3 });
  } else if (e.type === 'stop') {
    // the dense snow stops; the powder rolls on a little and hangs
    burst(u, v + 0.3, 5 + e.size * 3, { speed: 1.6 + e.size * 0.5, size1: 2.8 + e.size * 0.4, life: 2.6, drag: 1.1, up: 0.5 });
    fling(u, v + 0.1, 10 + 5 * e.size, { speed: 3.5 + e.size * 0.7, up: 2.4, side: 2.6 });
    audio.play('settle', 0.05 + 0.03 * Math.min(4, run.plan.log.mass), 2.4);
  }
}

let rumbleSent = -1;
let rumbleTick = 0;
function updateSlides(dt) {
  let moving = 0;
  let snow = 0;
  mass.beginFrame();
  for (const run of runs) {
    run.time += dt * run.scale;
    fx.update(run, run.time);
  }
  mass.commit(now);
  for (let k = runs.length - 1; k >= 0; k--) {
    const run = runs[k];
    fx.place(run);
    const events = run.plan.events;
    while (run.next < events.length && events[run.next].t <= run.time) slideEvent(run, events[run.next++]);
    fx.emitFromRun(run, run.time, dt * run.scale, rand);
    fx.updateCloud(run, run.time, rand);
    // the roar holds while the front is still running, and dies when it stops
    run.peak = Math.max(run.peak || 0, run.mass);
    snow += Math.max(run.mass, run.frontSpeed > 0.3 ? run.peak * 0.85 : 0);
    moving += run.moving;
    if (run.marks) for (let m = run.marks.length - 1; m >= 0; m--) if (run.done || run.time >= run.marks[m].t) run.marks.splice(m, 1)[0].done();
    if (run.done) { fx.finish(run); fx.place(run); runs.splice(k, 1); run.resolve(); }
  }
  // the rumble follows the snow in motion; clods knock as they tumble
  rumbleTick += dt;
  if (rumbleTick > 0.03) {
    const level = Math.round(snow * 20) / 20;
    if (level !== rumbleSent) { audio.play('rumble', level, Math.min(1, level / 2)); rumbleSent = level; }
    if (moving > 0) {
      const knocks = Math.min(0.7, rumbleTick * (3 + moving * 0.22));
      if (rand() < knocks) audio.play('clack', 0.08 + 0.16 * rand() * Math.min(1, snow / 2 + 0.4), 320 + rand() * 900);
    }
    rumbleTick = 0;
  }
  shake += snow * dt * (0.5 + cameraNear * 1.6);
}
// (A slide that has already ended has no later moment to wait for. Its marks are only looked at
// while it runs, so a wait that began after its end would never be over, and the noon it belongs
// to would never reach its result: this happened when frames were long enough for the slide to
// end during the tween before the wait.)
const waitSlide = (run, t) => new Promise((done) => {
  if (run.done) { done(); return; }
  run.marks = run.marks || [];
  run.marks.push({ t, done });
});

// ---- the charge -----------------------------------------------------------------------------
const flashTex = (() => {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)'); grad.addColorStop(0.3, 'rgba(255,220,150,0.8)'); grad.addColorStop(1, 'rgba(255,160,60,0)');
  g.fillStyle = grad; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
})();
const flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: flashTex, color: new THREE.Color(5.5, 3.6, 1.7), blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false, transparent: true, fog: false })); // (brighter than the screen: it glows, post.js)
flash.visible = false;
flash.renderOrder = 30;
scene.add(flash);
const ring = new THREE.Mesh(new THREE.RingGeometry(0.82, 1, 28), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 2.0, 1.7), transparent: true, depthWrite: false, side: THREE.DoubleSide }));
ring.visible = false;
ring.renderOrder = 6;
scene.add(ring);
// where a charge went off: a scorched crater that stays on the slope until the night's snow covers it
const sootTex = (() => {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 2, 32, 32, 31);
  grad.addColorStop(0, 'rgba(20,18,24,0.85)'); grad.addColorStop(0.3, 'rgba(40,36,44,0.55)'); grad.addColorStop(0.62, 'rgba(70,74,96,0.22)'); grad.addColorStop(1, 'rgba(70,74,96,0)');
  g.fillStyle = grad; g.fillRect(0, 0, 64, 64);
  g.strokeStyle = 'rgba(30,26,34,0.5)';
  g.lineWidth = 1.6;
  for (let k = 0; k < 11; k++) { const a = k * 0.571 + (k % 3) * 0.2; g.beginPath(); g.moveTo(32 + Math.cos(a) * 7, 32 + Math.sin(a) * 7); g.lineTo(32 + Math.cos(a) * (16 + (k % 4) * 4), 32 + Math.sin(a) * (16 + (k % 4) * 4)); g.stroke(); }
  return new THREE.CanvasTexture(c);
})();
const craters = Array.from({ length: RULES.chargesPerDawn }, () => {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1.25, 1.25), new THREE.MeshBasicMaterial({ map: sootTex, transparent: true, depthWrite: false, opacity: 0.9 }));
  m.visible = false;
  m.renderOrder = 2;
  scene.add(m);
  return m;
});
function showCraters(shots) {
  craters.forEach((m, k) => {
    m.visible = k < shots.length;
    if (!m.visible) return;
    const i = shots[k];
    surfLift(colOf(i) + 0.5 + ((k * 0.13) % 0.2) - 0.1, rowOf(i) + 0.42, 0.045, m.position);
    m.lookAt(surfLift(colOf(i) + 0.5, rowOf(i) + 0.42, 3, _p));
  });
}

function detonate(i, before) {
  const u = colOf(i) + 0.5;
  const v = rowOf(i) + 0.5;
  const thick = SNOW_LOOK[before.snow[i]]?.thick ?? 0.3;
  surfLift(u, v, 0.4, flash.position);
  surfLift(u, v, 0.1, ring.position);
  ring.lookAt(surfLift(u, v, 3, _p));
  flash.visible = ring.visible = true;
  tween(0.45, (k) => {
    flash.scale.setScalar(lerp(1.2, 5.5, Math.min(1, k * 3)));
    flash.material.opacity = 1 - k;
    ring.scale.setScalar(lerp(0.3, 2.6, k));
    ring.material.opacity = 0.9 * (1 - k);
    $('flash').style.opacity = (0.3 * Math.max(0, 1 - k * 2.5)).toFixed(3);
  }, (t) => 1 - (1 - t) * (1 - t)).then(() => { flash.visible = ring.visible = false; });
  // black smoke up, snow out
  burst(u, v, 6, { spread: 0.25, speed: 0.3, side: 0.6, up: 2.6, size0: 0.5, size1: 1.9, alpha: 0.9, soot: 0.85, life: 1.7, drag: 1.6, rise: 0.9 });
  burst(u, v, 9, { spread: 0.5, speed: 1.4, side: 3.2, up: 1.6, size0: 0.5, size1: 2.2, life: 1.3, drag: 2.2 });
  // and a fan of thrown snow, up and out
  fling(u, v, 46, { spread: 0.3, speed: 2.2, side: 7, up: 6.5, life: 1.25, size: 0.13, gravity: 9, drag: 0.5 });
  shake += 0.75 + thick;
  audio.play('thump', 1);
  if (navigator.vibrate) navigator.vibrate(45);
}

async function fire(i) {
  const S = game.S;
  const fired = Season.fire(S, i); // the rules change the state and say what happened
  if (!fired) return;
  save();
  hideNote();
  const { log, before } = fired;
  game.phase = 'busy';
  if (game.view !== 'board') game.view = 'board';
  game.selected = -1;
  game.hover = -1;
  game.slides.push({ kind: 'charge', starts: [i], log });
  const what = describe(log, before);
  game.message = `Charge ${S.shots.length}: ${plural(log.mass, 'cell')}…`;
  refresh();
  showForecast();
  detonate(i, before);
  const plan = planSlide(before, log, [i]);
  const target = log.lodge ? 'lodge' : log.tower && before.towerDown === 0 ? 'tower' : null;
  if (target) {
    // a charge that brings it down on the lift or the lodge is watched from the valley, like a noon
    game.staged = true;
    refresh();
    showForecast();
    await wait(0.12);
  }
  const run = startSlide(plan);
  showCraters(S.shots);
  if (target) await stageSlide(plan, run, target, { noon: false });
  else await run.finished;
  game.staged = false;
  game.message = `Charge ${S.shots.length}: ${plural(log.mass, 'cell')}, ${verdict(what)}.`;
  if (S.phase === 'result') { showResult(); return; } // the lodge: the season ends here
  game.phase = 'dawn';
  refresh();
  showForecast();
  showSky();
  // a coached charge that went as the coach meant: a small yes
  if (S.spec.id === 0 && Season.isTeaching(S) && !game.practice && !what.bad) audio.play('chime', 1);
  const shown = game.message;
  await wait(2.2);
  if (game.phase === 'dawn' && game.message === shown) { game.message = ''; refresh(); }
}

// ---- the camera ---------------------------------------------------------------------------------
const pose = { pos: V3(0, 20, 30), look: V3(), fov: 34 };
let overview = { pos: V3(), look: V3(), fov: 34 };
let resultView = null; // the same, clear of the result card
let cameraNear = 0; // 0 in the overview, 1 down by the tower: how hard a slide shakes the camera
let cameraDriver = null; // (dt) => void while a sequence owns the camera
let resultSettled = false; // the camera has moved clear of the result card
const probe = new THREE.PerspectiveCamera();
const wideQuery = window.matchMedia('(min-width: 600px) and (min-aspect-ratio: 5/4)');

// The whole board, as large as it fits inside the window less what the page covers
// (`inset`: pixels kept clear at the top, right, bottom and left).
function fit(inset, withHut = false) {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const fov = h > w ? 33 : 30;
  const el = (30 * Math.PI) / 180;
  const dir = V3(0, Math.sin(el), Math.cos(el));
  const pts = [];
  // (a short phone has no room to spare above the top row or below the lodge's)
  const tight = h > w && h < 700;
  for (const u of [0, COLS]) for (const v of [tight ? -0.12 : -0.35, 0, STEEP, ROWS, ROWS + (h > w ? 0.04 : 0.25)]) pts.push(surfLift(u, v, v < STEEP ? 0.5 : 0, V3()));
  pts.push(world.lift.towerBase.clone().add(V3(0, world.lift.towerHeight + 0.2, 0)));
  for (const c of lodgeBox()) pts.push(c); // no panel may lie on the lodge
  if (withHut) pts.push(world.resort.patrolHut.clone().add(V3(0, 0.9, 0))); // where there is room, the patrol hut on the crest is in the picture
  // `inset.sky`: pixels of open sky kept between the top of the safe area and the crest behind
  // the board, where tonight's storm stands (the crest itself may rise into the safe area's top)
  const crest = inset.sky ? crestPoints() : [];
  const skyNdc = inset.sky ? (2 * inset.sky) / h : 0;
  const safe = { x0: -1 + (2 * (inset.left + 12)) / w, x1: 1 - (2 * (inset.right + 12)) / w, y0: -1 + (2 * inset.bottom) / h, y1: 1 - (2 * inset.top) / h };
  const target = surf(COLS / 2, 3.5, V3());
  probe.fov = fov;
  probe.aspect = w / h;
  probe.near = 0.3; probe.far = 500;
  probe.updateProjectionMatrix();
  const extent = (d) => {
    probe.position.copy(target).addScaledVector(dir, d);
    probe.lookAt(target);
    probe.updateMatrixWorld();
    const e = { x0: 9, x1: -9, y0: 9, y1: -9 };
    for (const p of pts) { _p.copy(p).project(probe); e.x0 = Math.min(e.x0, _p.x); e.x1 = Math.max(e.x1, _p.x); e.y0 = Math.min(e.y0, _p.y); e.y1 = Math.max(e.y1, _p.y); }
    for (const p of crest) { _p.copy(p).project(probe); e.y1 = Math.max(e.y1, _p.y + skyNdc); }
    return e;
  };
  let d = 40;
  for (let pass = 0; pass < 4; pass++) {
    let lo = 8; let hi = 160;
    for (let k = 0; k < 22; k++) {
      d = (lo + hi) / 2;
      const e = extent(d);
      if (e.x1 - e.x0 <= safe.x1 - safe.x0 && e.y1 - e.y0 <= safe.y1 - safe.y0) hi = d; else lo = d;
    }
    d = hi;
    const e = extent(d);
    // slide the target so the board sits in the middle of the free part of the screen
    const half = d * Math.tan((fov * Math.PI) / 360);
    const right = V3().setFromMatrixColumn(probe.matrixWorld, 0);
    const up = V3().setFromMatrixColumn(probe.matrixWorld, 1);
    target.addScaledVector(right, ((e.x0 + e.x1) / 2 - (safe.x0 + safe.x1) / 2) * half * probe.aspect);
    target.addScaledVector(up, ((e.y0 + e.y1) / 2 - (safe.y0 + safe.y1) / 2) * half);
  }
  return { pos: target.clone().addScaledVector(dir, d), look: target.clone(), fov };
}

// the corners of the lodge and of the lift tower, for keeping the page off them
function lodgeBox() {
  const at = world.resort.lodge.pos;
  const out = [];
  for (const x of [-1.25, 1.25]) for (const y of [0, 1.75]) for (const z of [-0.95, 0.95]) out.push(V3(at.x + x, at.y + y, at.z + z));
  return out;
}
function towerBox() {
  const at = world.lift.towerBase;
  const out = [];
  for (const x of [-0.55, 0.55]) for (const y of [0, world.lift.towerHeight + 0.2]) for (const z of [-0.45, 0.45]) out.push(V3(at.x + x, at.y + y, at.z + z));
  return out;
}
// the skyline behind the board: the highest ground above each of its columns
let crestCache = null;
function crestPoints() {
  if (crestCache) return crestCache;
  crestCache = [];
  for (let u = 1.25; u <= COLS - 1.25 + 1e-6; u += 0.5) { // (the ridges either side of it stand higher and frame the sky)
    let best = null;
    for (let v = -0.4; v >= -3.5; v -= 0.2) { const p = surf(u, v, V3()); if (!best || p.y > best.y) best = p; }
    crestCache.push(best);
  }
  return crestCache;
}
// The console on a phone: the dawn's words lie on top of the controls. `--bar-h` is where
// the controls begin, measured from the bottom of the window.
function syncConsole() {
  const bar = $('bar');
  document.body.style.setProperty('--bar-h', `${Math.round(window.innerHeight - bar.offsetTop)}px`);
  if (note.open) placeNote();
}
if (window.ResizeObserver) new ResizeObserver(syncConsole).observe($('bar'));

let fitted = { top: 0, height: 0 }; // where the dawn's words began when the mountain was last fitted
function fitOverview() {
  const h = window.innerHeight;
  const em = emPx();
  const tools = $('mute').getBoundingClientRect();
  syncConsole();
  if (wideQuery.matches) {
    // the console is on the left: the mountain has the rest of the window
    const left = Math.max($('top').offsetLeft + $('top').offsetWidth, $('bar').offsetLeft + $('bar').offsetWidth) + 0.2 * em;
    // (a band of open sky is kept above the crest here too: the country beyond the ridge and tonight's storm are seen in it)
    overview = fit({ top: 0.8 * em, right: 0.5 * em, bottom: 0.8 * em, left, sky: h * 0.085 * clamp01((h - 520) / 200) }, true);
    resultView = overview;
    fitted = { top: 0, height: h };
  } else {
    // the title row above, the dawn's words and the controls below: the mountain between them,
    // and on a screen tall enough a band of open sky above its crest, where the weather is seen coming
    const brief = $('brief');
    const top = $('titlerow').getBoundingClientRect().bottom + 0.35 * em;
    const sky = h * 0.115 * clamp01((h - 690) / 110);
    overview = fit({ top, right: 0, bottom: Math.max(0, h - brief.offsetTop + 0.35 * em), left: 0, sky });
    fitted = { top: brief.offsetTop, height: h };
    const card = $('result').getBoundingClientRect();
    resultView = fit({ top: tools.bottom + 6, right: 0, bottom: card.height + 26, left: 0 });
  }
  // the storm's banks stand in the sky this view leaves free (sky.js)
  {
    const w = window.innerWidth;
    const wide = wideQuery.matches;
    const left = wide ? $('top').getBoundingClientRect().right : 0;
    const top = wide ? 0 : $('titlerow').getBoundingClientRect().bottom;
    world.sky.frame(overview, w / h, { x0: -1 + (2 * left) / w, x1: 1, top: 1 - (2 * (top + 6)) / h });
  }
}

// The dawn's words can run to another line. If they would come up over the foot of the mountain
// the mountain is fitted again; at the start of a dawn it is fitted to them either way.
function fitGuard() {
  if (wideQuery.matches || game.phase !== 'dawn' || fitted.height !== window.innerHeight) return;
  const top = $('brief').offsetTop;
  if (top < fitted.top - 1 || (game.dawnTime < 0.05 && top > fitted.top + 1)) { fitOverview(); if (!cameraDriver) setPose(overview); }
}

function setPose(p) { pose.pos.copy(p.pos); pose.look.copy(p.look); pose.fov = p.fov; }
function mixPose(a, b, k, out = pose) {
  out.pos.lerpVectors(a.pos, b.pos, k);
  out.look.lerpVectors(a.look, b.look, k);
  out.fov = lerp(a.fov, b.fov, k);
  return out;
}
const clonePose = (p) => ({ pos: p.pos.clone(), look: p.look.clone(), fov: p.fov });

// The first screen looks up at the cirque from the valley, drifting a little.
function titleView() {
  const wide = wideQuery.matches;
  const portrait = window.innerHeight > window.innerWidth;
  const drift = Math.sin(now * 0.11);
  if (portrait) return { pos: V3(1.2 + drift * 1.4, 9.2, 38), look: V3(0, 4.3, 0), fov: 46 };
  return { pos: V3((wide ? -7.5 : 0) + drift * 1.6, 7.2, 29), look: V3(wide ? -5.2 : 0, 5.0, 0), fov: 34 };
}
// A close look at one thing on the mountain, for the stills (`__pk.look`).
let closeup = null;
function applyCamera(dt) {
  if (closeup) setPose(closeup);
  else if (cameraDriver) cameraDriver(dt);
  else if (game.phase === 'intro') setPose(titleView());
  else if (game.phase === 'result' && resultSettled) setPose(resultView);
  else if (game.phase !== 'result') setPose(overview);
  shake = Math.min(2.2, shake) * Math.exp(-dt * 5.5);
  const s = shake * 0.16 * (0.35 + cameraNear * 0.65);
  camera.position.copy(pose.pos);
  camera.position.x += Math.sin(now * 53.1) * s;
  camera.position.y += Math.sin(now * 61.7 + 1.3) * s;
  camera.position.z += Math.sin(now * 47.3 + 2.1) * s * 0.6;
  if (camera.fov !== pose.fov) { camera.fov = pose.fov; camera.updateProjectionMatrix(); }
  camera.lookAt(pose.look);
}

function resize() {
  const w = Math.max(1, window.innerWidth);
  const h = Math.max(1, window.innerHeight);
  renderer.setPixelRatio(drawn(w, h));
  renderer.setSize(w, h, false);
  sizePost(w, h);
  spray.resize(h * drawn(w, h) * 1.6);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  fitOverview();
  governor.rest(); // a window being dragged is not a slow machine
}

// ---- noon ----------------------------------------------------------------------------------------
let white = 0; // how white the picture is: 1 at the cut inside the powder
const setWhite = (a) => { white = a; if (post) post.setWhite(a); else $('white').style.opacity = a.toFixed(3); };

// what a noon slide is watched from: down by the lift, down by the lodge, or from above
function stageTarget(plan, before) {
  const reaches = (col) => plan.top[START_CELLS + col] !== Infinity;
  if (plan.log.lodge) return 'lodge';
  if (reaches(colOf(TOWER)) && before.towerDown === 0) return 'tower';
  if (reaches(colOf(LODGE))) return 'lodge';
  return null;
}

// the powder that rolls on when the snow has stopped: it comes over the camera in billows
function rollOver(from, amount) {
  const n = Math.round((9 + 8 * amount) * fx.detail);
  for (let k = 0; k < n; k++) {
    const f = 0.1 + 0.6 * rand();
    _p.lerpVectors(from, pose.pos, f);
    _p.x += (rand() - 0.5) * 7 * (1 - f * 0.5);
    _p.y += 0.4 + rand() * 2.6;
    _v.subVectors(pose.pos, _p).normalize().multiplyScalar(1.6 + rand() * 2.4);
    fx.puff(_p, _v, { life: 2.6 + rand() * 2.2, size0: 2.2 + rand() * 1.5, size1: 6 + rand() * 5, alpha: 0.96, drag: 0.35, rise: 0.15 + rand() * 0.3, deep: rand() * 0.8 });
  }
}

// Inside the powder: while `engulf.rate` is above zero, billows keep arriving round the
// camera, lit and shaded, so being in the cloud is a churning thing and not a blank screen.
const engulf = { rate: 0, debt: 0 };
let watching = false; // a slide is being watched from the valley
const _right = V3();
const _up = V3();
const _fwd = V3();
function updateEngulf(dt) {
  if (engulf.rate <= 0) return;
  engulf.debt += engulf.rate * fx.detail * dt;
  camera.matrixWorld.extractBasis(_right, _up, _fwd); // the camera looks along -_fwd
  const tan = Math.tan((camera.fov * Math.PI) / 360);
  while (engulf.debt >= 1) {
    engulf.debt -= 1;
    const dist = 4 + rand() * 9;
    const span = dist * tan * 1.25;
    _p.copy(camera.position).addScaledVector(_fwd, -dist).addScaledVector(_right, (rand() * 2 - 1) * span * camera.aspect).addScaledVector(_up, (rand() * 2 - 1) * span);
    // it drifts down the valley, past the camera
    _v.copy(_fwd).multiplyScalar(0.8 + rand() * 1.6).addScaledVector(_right, (rand() - 0.5) * 1.6).addScaledVector(_up, (rand() - 0.3) * 0.7);
    // many billows of many sizes, some in the light and some deep in shade: that is what gives the white its depth
    const size = dist * tan * (0.45 + rand() * 0.75);
    fx.puff(_p, _v, { life: 1.3 + rand() * 1.3, size0: size * 0.75, size1: size * 1.3, alpha: 0.97, drag: 0.3, rise: 0, deep: rand() < 0.5 ? 0.7 + rand() * 0.3 : rand() * 0.2 });
  }
}

// The camera goes down into the valley and watches the slide come at the lift or
// the lodge. Used at noon, and for a charge that takes either out.
async function stageSlide(plan, run, target, { noon: isNoon }) {
  const cell = target === 'tower' ? TOWER : LODGE;
  const col = colOf(cell);
  const entry = START_CELLS + col; // where this lane's slide comes onto the apron
  const tongue = plan.tongues.find((t) => t.cells.includes(entry)) || plan.tongues[0];
  const hit = target === 'tower' ? plan.log.tower : plan.log.lodge;
  const lastCell = tongue.last;
  const margin = hit ? 0 : rowOf(cell) - rowOf(lastCell); // 1: dies in the cell above
  const tApron = plan.top[entry]; // the front reaches the apron
  const from = clonePose(pose);
  const liftRuns = !world.lift.down;
  run.staged = true;
  watching = true; // from here until the camera is back above, the picture's quality stands still
  // down in the valley, looking up the lane through a long lens: the tower or the lodge
  // stands in the lower part of the picture and the slide comes straight at it
  const portrait = window.innerHeight > window.innerWidth;
  const base = target === 'tower' ? world.lift.towerBase : world.lodge.pos;
  const sign = target === 'tower' ? -1 : 1; // the tower is watched from the west, the lodge from the east
  const low = {
    pos: target === 'tower' ? V3(base.x - 1.3, base.y + 1.1, base.z + 10.5) : V3(base.x - 1.7, base.y + 1.5, base.z + 9.2), // clear of the valley station
    look: surfLift(col + 0.5, 4.5, 1.6, V3()),
    fov: portrait ? 47 : 33,
  };
  // after the powder clears: from high on one side, looking across the fall line,
  // where the bare snow between the debris and what it nearly reached can be seen
  const sideLook = surfLift(col + 0.5, hit ? 6.85 : 6.25, 0.4, V3());
  const side = {
    pos: V3(base.x + sign * (portrait ? 10.5 : 9), base.y + (portrait ? 8.2 : 7), sideLook.z + 1.2),
    look: sideLook,
    fov: portrait ? 42 : 28,
  };
  const SWOOP = 1.3;
  let settled = 0;
  const stage = { reveal: false, t: 0 };
  // no tree of the scenery may stand between the camera and what it watches, from below or from the side
  world.clearSight(low.pos, low.look);
  world.clearSight(side.pos, side.look);
  tween(0.5, (k) => world.duckWoods(k));
  cameraDriver = (dt) => {
    if (stage.reveal) {
      // the quiet after: a slow push in
      stage.t += dt;
      const k = Math.min(1, stage.t / 7);
      pose.pos.lerpVectors(side.pos, side.look, 0.12 * k);
      pose.look.copy(side.look);
      pose.fov = side.fov;
      return;
    }
    const k = ease(run.time / SWOOP);
    pose.pos.lerpVectors(from.pos, low.pos, k);
    pose.pos.y += Math.sin(k * Math.PI) * 1.0; // a shallow arc on the way down
    pose.look.lerpVectors(from.look, low.look, k);
    pose.fov = lerp(from.fov, low.fov, k);
    cameraNear = k;
    if (k >= 1) {
      settled += dt;
      pose.pos.z -= Math.min(1.4, settled * 0.22); // creep in while it all comes down
    }
  };

  // the lift goes under the roar as the slide grows
  if (liftRuns) after(Math.max(0, tApron - 0.9), () => setLift(0.3, 1, 0.4));

  // time stretches as the front crosses the last cells
  waitSlide(run, tApron + plan.cross[entry] * 0.3).then(() => tween(0.5, (k) => { run.scale = lerp(1, SLOW, k); }));

  if (hit) {
    const tHit = plan.events.find((e) => e.type === target).t;
    await waitSlide(run, tHit + 0.22);
    tween(0.6, (k) => { run.scale = lerp(SLOW, 1, k); });
    // the cloud swallows it
    rollOver(base, 1);
    engulf.rate = 20;
    await tween(0.55, (k) => setWhite(0.4 * k));
    audio.play('settle', 0.12, 3.2);
    audio.play('wind', 0.5, 0.8);
    await wait(1.25);
    // the cut to the other side hides in the thickest of it
    await tween(0.22, (k) => setWhite(lerp(0.4, 1, k)));
    stage.reveal = true;
    await wait(0.08);
    await tween(0.3, (k) => setWhite(lerp(1, 0.4, k)));
    engulf.rate = 0;
    if (target === 'tower') {
      // the powder thins on a tower that is still standing, just: then the cable parts and it goes
      after(0.35, () => audio.play('groan', 1.0, 0.8));
      after(1.25, () => { audio.play('snap', 0.9); shake += 0.6; world.lift.fall(); });
      after(2.25, () => {
        audio.play('thud', 1); shake += 1.2;
        const top = world.lift.towerTop;
        for (let k = 0; k < 8; k++) fx.puff(_p.set(top.x + (rand() - 0.5) * 2, top.y + 0.3, top.z + (rand() - 0.5) * 2), _v.set((rand() - 0.5) * 2.5, 1.2, (rand() - 0.5) * 2.5), { life: 1.8, size0: 0.7, size1: 2.8, alpha: 0.85, drag: 1.6, deep: (k % 3) * 0.35 });
        for (let k = 0; k < 5; k++) after(0.15 + k * 0.11 + rand() * 0.05, () => audio.play('clack', 0.25, 1400 + rand() * 1200));
        if (navigator.vibrate) navigator.vibrate(120);
      });
    } else {
      // what is left of the lodge shows through the thinning powder
      after(0.5, () => audio.play('groan', 1.3, 0.7));
      after(1.7, () => { audio.play('thud', 0.8); shake += 0.5; });
      if (liftRuns) after(1.0, () => setLift(0, 0.2, 1.2)); // nobody is left to ride it
    }
    after(2.6, () => audio.play('wind', 1.5, 1.6)); // what is left: wind
    after(4.4, () => audio.play('groan', 0.6, 0.25));
    await tween(1.6, (k) => setWhite(0.4 * (1 - k)));
    await wait(3.4);
  } else {
    const tIn = plan.top[lastCell];
    await waitSlide(run, tIn + plan.stopDur[lastCell] * 0.42);
    // the snow has stopped up there, but the powder rolls on over the camera
    const near = margin <= 1;
    const peak = near ? 0.22 : 0.16;
    tween(0.8, (k) => { run.scale = lerp(SLOW, 1, k); });
    if (liftRuns) setLift(0, 1, 0.25);
    audio.play('wind', 0.15, 0.3);
    rollOver(surfLift(col + 0.5, rowOf(lastCell) + 0.6, 0.8, V3()), near ? 1 : 0.5);
    after(0.35, () => { engulf.rate = near ? 20 : 14; });
    await tween(0.9, (k) => setWhite(peak * k));
    await waitSlide(run, tongue.tStop - 0.15); // the roar dies in the white
    await wait(near ? 1.25 : 0.8); // and for a moment there is nothing
    if (liftRuns) {
      // the lift is heard before it is seen: the motor, and a chair clattering over the tower
      setLift(0.75, 1, 0.9);
      after(0.35, () => audio.play('clank', 1.1));
    } else {
      audio.play('wind', 0.9, 1.2);
    }
    await wait(0.3);
    // the cut to the other side hides in the thickest of it
    await tween(0.22, (k) => setWhite(lerp(peak, 1, k)));
    stage.reveal = true;
    await wait(0.08);
    await tween(0.3, (k) => setWhite(lerp(1, peak, k)));
    engulf.rate = 0;
    await tween(2.0, (k) => setWhite(peak * (1 - k)));
    await wait(2.0);
  }
  await run.finished;
  // back up to the whole mountain
  const back = clonePose(pose);
  cameraDriver = () => {};
  await tween(1.7, (k) => { mixPose(back, overview, k); cameraNear = 1 - k; });
  cameraNear = 0;
  cameraDriver = null;
  watching = false;
  tween(0.7, (k) => world.duckWoods(1 - k, k >= 1)); // the trees come back
  if (!isNoon) setLift(world.lift.down ? 0 : 0.55, world.lift.down ? 0.05 : 1, 0.6);
  audio.play('wind', 1, 1.5);
}

async function noon() {
  if (game.phase !== 'dawn') return;
  const S = game.S;
  if (game.view !== 'board') setView('board');
  hideNote();
  const liftRuns = S.state.towerDown === 0;
  const { before, starts, noonLog } = Season.pressNoon(S); // the rules: the noon slide, then what opens
  save();
  game.phase = 'noon';
  audio.play('music', 'held'); // the held breath
  game.selected = -1;
  game.hover = -1;
  game.message = '';
  game.noonLog = noonLog;
  if (noonLog) game.slides.push({ kind: 'noon', starts, log: noonLog });
  refresh();
  showForecast();
  fpsLog.recording = true;
  fpsLog.frames = [];
  // What this dawn could have paid is worked out now, in the frame of the press, while nothing
  // moves yet: it is a search, and on a slow machine it would hold up the frame the result
  // comes in on. (It depends on how the dawn began, not on what was fired.)
  game.bestAhead = S.state.lodgeHit ? null : { of: S, dawn: S.dawn, best: dayBest(S) };

  // the light comes round to noon and the mountain goes quiet
  const tod0 = game.tod;
  audio.play('wind', 0.3, 1.0);
  if (liftRuns) setLift(0.4, 1, 0.8);
  const from = clonePose(pose);
  const watch = clonePose(overview);
  if (noonLog) {
    // lean in towards the red
    const band = starts.reduce((acc, i) => acc.add(surf(colOf(i) + 0.5, rowOf(i) + 0.5, V3())), V3()).multiplyScalar(1 / starts.length);
    watch.look.lerp(band, 0.55);
    watch.pos.lerp(band, 0.3);
  }
  cameraDriver = () => {};
  after(0.4, () => { if (game.phase === 'noon' && game.S === S) fillResult(); }); // (the result's card is written now, out of sight: see fillResult)
  await tween(2.8, (k) => {
    game.tod = lerp(tod0, DAY.noon, k);
    mixPose(from, watch, k);
  });
  if (!noonLog) {
    await wait(1.2);
    const back = clonePose(pose);
    await tween(0.8, (k) => mixPose(back, overview, k));
    cameraDriver = null;
    return showResult();
  }
  audio.play('wind', 0.08, 0.25);
  audio.play('music', 'silence');
  if (liftRuns) setLift(0.22, 1, 0.3);
  // (the slide's path is worked out here, in the stillness, and not in the frame it starts in)
  const plan = planSlide(before, noonLog, starts);
  await wait(0.85); // the silence before noon

  // the red cracks across the ridge
  audio.play('crack', 1);
  shake += 0.5;
  tween(0.3, (k) => world.gapeCracks(k), (t) => t);
  await wait(0.5);

  const run = startSlide(plan);
  const target = stageTarget(plan, before);
  if (target) {
    await stageSlide(plan, run, target, { noon: true });
  } else {
    // nothing near the lift or the lodge: watched from above, coming back out as it dies
    await run.finished;
    await wait(0.8);
    const back = clonePose(pose);
    await tween(1.2, (k) => mixPose(back, overview, k));
    cameraDriver = null;
  }
  showResult();
}

// ---- the day's result ---------------------------------------------------------------------------------
// The day's result is settled the moment Noon is pressed (the rules run at once; the slide is
// their picture). Its words and numbers are written into the card then, out of sight, in a quiet
// frame while the light comes round to noon (noon()), so that the frame the result arrives in has
// only to show it: on a slow machine writing and laying out the card was that frame's longest job.
let filled = null; // what the card was last filled for, and what showing it needs
function fillResult() {
  const S = game.S;
  const s = S.state;
  const day = S.day;
  const noonLog = game.noonLog;
  const hitToday = s.towerDown === RULES.towerDownDays;
  const good = day.income > 0;
  let headline;
  const detail = [];
  if (s.lodgeHit) {
    headline = 'The lodge is gone.';
    detail.push('A slide reached it. The season ends here.');
    // was there anything to be done this morning? If not, say when it was lost
    const yesterday = S.log[S.log.length - 1];
    if (!Season.isTeaching(S) && !game.practice && yesterday && bestDay(S.start, Season.weatherAt(S), Season.raceAt(S)) === null) detail.push(`No plan could have saved it this morning: it was lost yesterday, on a ${money(yesterday.income)} day.`);
  } else if (hitToday) {
    headline = 'The lift is down.';
    detail.push(`${noonLog && noonLog.tower ? `The noon slide reached the tower with ${noonLog.flow[TOWER]} still in it.` : 'A slide came down on the tower.'} No lift, no skiers: nothing today, nothing tomorrow.`);
  } else if (s.towerDown > 0) {
    headline = 'The lift is still out.';
    detail.push('Nothing today. It runs again tomorrow.');
  } else {
    headline = day.open.length === RUN_KEYS.length ? 'Every run is open.' : day.open.length ? 'The lift is turning.' : 'Every run is buried.';
    if (Season.raceAt(S)) detail.push(day.open.includes('k') ? 'The race is run: Black pays double.' : 'No race today: the Black run is buried.');
    const near = (cell, what) => {
      if (!noonLog) return;
      const stop = noonLog.stops.find((i) => colOf(i) === colOf(cell));
      if (stop === undefined) return;
      const gap = rowOf(cell) - rowOf(stop);
      if (gap === 1) detail.push(`The noon slide died one cell above the ${what}.`);
      else if (gap === 2) detail.push(`The noon slide died two cells above the ${what}.`);
    };
    near(TOWER, 'lift');
    near(LODGE, 'lodge');
    if (noonLog === null) detail.push('Nothing came down at noon.');
    else if (noonLog && thawToday(S)) detail.push(`The thaw brought down ${noonLog.mass === 1 ? 'the last cell' : `all ${noonLog.mass} cells`} that were left.`);
    if (day.closed.length && day.open.length) detail.push(`${list(day.closed.map((k) => RUNS[k].name))} ${day.closed.length > 1 ? 'are' : 'is'} buried and stay${day.closed.length > 1 ? '' : 's'} shut today.`);
  }
  const lost = FOREST.filter((i) => S.start.forest[i] && !s.forest[i]);
  if (lost.length && !s.lodgeHit) detail.push(lost.length > 1 || !s.forest.some(Boolean) ? 'The forest above the lodge is flattened, for good.' : 'The upper forest is flattened, for good.');
  $('headline').textContent = headline;
  $('detail').textContent = detail.join(' ');
  $('runs').innerHTML = RUN_KEYS.map((k) => {
    const open = day.open.includes(k);
    const why = s.lodgeHit ? 'closed' : s.towerDown ? 'no lift' : 'buried';
    return `<li class="${k}${open ? '' : ' shut'}">${icon(`run-${k}`)}${RUNS[k].name}<b>${open ? money(runIncome(k, Season.raceAt(S))) : why}</b></li>`;
  }).join('');
  const lesson = S.spec.id === 0 && !game.practice ? teachingResult(S) : null;
  // what the dawn could have paid, by the solver: the most on a line that keeps the lodge tomorrow too
  const ahead = game.bestAhead && game.bestAhead.of === S && game.bestAhead.dawn === S.dawn ? game.bestAhead : null; // worked out when Noon was pressed
  game.bestAhead = null;
  const best = lesson || s.lodgeHit ? null : ahead ? ahead.best : dayBest(S);
  game.dayBest = best ? best.income : null;
  let par = '';
  if (best && !best.doomed) {
    if (day.income < best.income) par = `This dawn could pay <b>${money(best.income)}</b> with the lodge safe tomorrow.`;
    else if (day.income === best.income && best.income < Season.dayPossible(S)) par = `<span class="good">${money(best.income)} is the most this dawn could pay.</span>`;
    else if (day.income > best.income) par = `<span class="bad">More than the dawn can safely pay:</span> the careful best was ${money(best.income)}.`;
  }
  if (game.practice) {
    // a practice dawn is scored the way it was picked: today, and what the mountain it leaves can pay tomorrow
    const was = game.practice.worst;
    let then = null;
    if (Season.carriesOver(S) && !s.lodgeHit) {
      const tm = Season.tomorrow(S); // noon has gone: only the night and its storm are left
      const next = tm.lodge ? null : bestDay(tm.state, Season.weatherAt(S, S.dawn + 1), Season.raceAt(S, S.dawn + 1));
      then = next ? next.income : 0;
    }
    par = then === null
      ? `Practice: ${money(day.income)} this time. In the season: ${money(was.income)}.`
      : `Practice: ${money(day.income)} today, and tomorrow could then pay ${money(then)}. In the season: ${money(was.income)}, then ${money(was.worth - was.income)}.`;
  }
  $('lesson').innerHTML = lesson ? (lesson.met ? `<span class="good">Goal met.</span> ${lesson.tomorrow || ''}` : `<span class="bad">Goal missed.</span> ${lesson.tomorrow || ''} ${lesson.hint}`) : par;
  $('total').innerHTML = `<b style="--to:${day.income}">${money(day.income)}</b> of ${money(Season.dayPossible(S))} today<span>${game.practice ? 'Nothing is banked' : `Bank ${money(S.bank + day.income)}`}</span>`;
  const last = s.lodgeHit || S.dawn >= Season.DAWNS;
  $('retry').hidden = !Season.canRetry(S);
  label('next', game.practice ? 'Back to the season' : last ? 'The season' : S.dawn + 1 <= S.spec.boards.length && S.dawn + 1 <= S.spec.retry ? `Dawn ${S.dawn + 1}` : 'Night falls');
  const retryFirst = Boolean(lesson && !lesson.met);
  $('retry').classList.toggle('primary', retryFirst);
  $('next').classList.toggle('primary', !retryFirst);
  filled = { S, dawn: S.dawn, day, practice: game.practice, good, lesson };
  return filled;
}
function showResult() {
  const T0 = performance.now();
  const S = game.S;
  const s = S.state;
  const day = S.day;
  game.phase = 'result';
  game.message = '';
  fpsLog.recording = false;
  const { good, lesson } = filled && filled.S === S && filled.dawn === S.dawn && filled.day === day && filled.practice === game.practice ? filled : fillResult();
  filled = null;
  $('result').className = `show ${good ? 'good' : 'bad'}${game.practice ? ' practice' : ''}`;
  refresh();
  showForecast();
  // lift the mountain clear of the card, so what happened can still be seen
  fitOverview();
  resultSettled = false;
  const back = clonePose(pose);
  cameraDriver = () => {};
  tween(0.9, (k) => mixPose(back, resultView, k)).then(() => { cameraDriver = null; resultSettled = true; });
  fpsLog.resultMs = performance.now() - T0; // what putting the result up cost this frame
  // the resort opens: skiers on the runs that opened and nobody on the ones that did not
  const out = s.lodgeHit || s.towerDown > 0 ? [] : day.open;
  world.resort.setOpen(out);
  showSky();
  audio.play('skiers', out.length / RUN_KEYS.length, 1.5);
  audio.play('crowd', Season.raceAt(S) && out.includes('k') ? 1 : Season.raceAt(S) && out.length ? 0.4 : 0, 1.2);
  audio.play('music', good ? 'release' : 'loss', good ? Math.min(1, day.income / Season.dayPossible(S)) : 0);
  if (good) {
    setLift(0.6, 1, 0.8);
    audio.play('wind', 0.8, 1.5);
    after(0.35, () => audio.play('till', Math.min(1, day.income / FULL_DAY)));
    if (lesson && lesson.met) after(0.9, () => audio.play('chime', 3));
  } else {
    audio.play('wind', 1.1, 2);
  }
}

// a dawn starts (or starts again): the mountain as the season holds it
function enterDawn() {
  const S = game.S;
  warm();
  $('result').className = '';
  resultSettled = false;
  setWhite(0);
  game.phase = S.phase === 'dawn' ? 'dawn' : 'result';
  game.view = 'board';
  game.selected = -1;
  game.hover = -1;
  game.message = '';
  game.sawTomorrow = false;
  game.lastTip = '';
  game.slides = [];
  game.noonLog = S.phase === 'dawn' ? null : undefined;
  game.staged = false;
  game.dawnTime = 0;
  game.tod = S.phase === 'dawn' ? Math.min(0.6, 0.16 * S.shots.length) : DAY.noon;
  runs.length = 0;
  fx.reset();
  fx.clods.visible = true;
  mass.setDebris(S.state.debris);
  storm.stop();
  spray.clear();
  world.duckWoods(0, true);
  showCraters(S.phase === 'over' ? [] : S.shots);
  world.resort.clearPeople();
  hideNote();
  said.k = -1;
  game.nightText = '';
  showSeasonMarks(S);
  showBoard(S.state);
  for (const k of RUN_KEYS) world.setRunClosed(k, S.phase === 'dawn' ? S.buried.includes(k) : S.day.closed.includes(k) && !S.state.lodgeHit);
  world.setTimeOfDay(game.tod);
  cameraDriver = null;
  cameraNear = 0;
  shake = 0;
  hurry = 1;
  engulf.rate = 0;
  watching = false;
  fitOverview();
  setPose(overview);
  setLift(S.state.towerDown > 0 || S.state.lodgeHit ? 0 : 0.55, 1, 0.4);
  audio.play('wind', 1, 0.5);
  audio.play('rumble', 0, 0);
  audio.play('skiers', 0, 0.4);
  audio.play('hush', 0, 0.4);
  audio.play('drip', thawToday(S) && S.phase !== 'over' ? 0.8 : 0, 1);
  audio.play('crowd', Season.raceAt(S) && S.phase === 'dawn' ? 0.35 : 0, 1);
  rumbleSent = -1;
  if (S.phase === 'over') { refresh(); showForecast(); showSky(); return; } // a finished season: the summary goes on top
  if (game.phase === 'result') { showResult(); setPose(resultView); return; } // a season saved after its Noon
  audio.play('music', 'dawn', S.dawn / Season.DAWNS);
  refresh();
  showForecast();
  showSky();
  world.sky.setStorm(world.sky.kind, world.sky.storm, !game.cameFromNight);
  // a page of the notebook as the dawn comes up: once a dawn, not again on a Retry
  const page = `${S.spec.id}:${S.dawn}`;
  if (S.shots.length === 0 && game.notePage !== page) { game.notePage = page; showNote(dawnNote(S)); }
}
// as the camera comes down from the title the pieces of the page arrive one after the other (style.css)
function arrive() {
  const b = document.body;
  b.classList.remove('arrive');
  void b.offsetWidth;
  b.classList.add('arrive');
}
$('bar').addEventListener('animationend', (e) => { if (e.target === $('bar') && e.animationName === 'hud-in') document.body.classList.remove('arrive'); });
// The page's own motion (cards, the medal, the title leaving) keeps the game's clock while a
// recording steps it a frame at a time: every transition and animation is held and moved on by hand.
function stepPage(dt) {
  for (const a of document.getAnimations()) {
    if (a.playState === 'running') a.pause();
    if (a.playState !== 'paused') continue;
    const end = a.effect ? Number(a.effect.getComputedTiming().endTime) : Infinity;
    a.currentTime = Math.min(end, (Number(a.currentTime) || 0) + dt * 1000);
    if (Number.isFinite(end) && a.currentTime >= end) a.finish();
  }
}
// from the title down onto the mountain, or wherever the camera was
function sweepIn(from, seconds = 1.5) {
  const mine = () => {};
  cameraDriver = mine;
  tween(seconds, (k) => { if (cameraDriver === mine) mixPose(from, overview, k); }).then(() => { if (cameraDriver === mine) cameraDriver = null; });
}

function retryDawn() {
  const S = game.S;
  if (!(game.phase === 'dawn' || game.phase === 'result') || !Season.retry(S)) return;
  save();
  audio.play('tick', 1.2);
  enterDawn();
}

// ---- night: the piles sink, the storm loads the mountain, the next dawn comes up -------------------------
async function goNext() {
  if (game.phase !== 'result') return;
  if (game.practice) { endPractice(); return; }
  const S = game.S;
  const lines = eveningLines(S); // what is said about the day, before the season moves on
  const step = Season.next(S);
  save();
  $('result').className = '';
  resultSettled = false;
  if (step.over) { showSummary(true); return; }
  await night(step, lines);
  game.cameFromNight = true;
  enterDawn();
  game.cameFromNight = false;
  audio.play('tick', 1.2);
}

async function night({ from, to, storm: kind }, lines = []) {
  const S = game.S;
  game.phase = 'night';
  game.nightText = kind ? stormWords(kind) : 'snow is on its way';
  hurry = 1;
  // the evening: Ines on the takings, Tobi if the lift is hurt; the radio comes in with the storm
  const told = settings.story ? lines : [];
  const radio = told.find((l) => l.who === 'radio');
  if (told.length) speak(told.filter((l) => l.who !== 'radio'));
  refresh();
  showForecast();
  // tonight's storm is the one that was forecast this morning: it comes over the rim
  world.sky.setStorm(kind, kind ? 1 : 0);
  gloomGoal = kind ? (kind === 'A' ? 1 : 0.7) : 0;
  world.resort.setOpen([]);
  setLift(0, 0.3, 1.2);
  audio.play('wind', 1.3, 1.5);
  audio.play('music', 'night');
  audio.play('skiers', 0, 1.5);
  audio.play('crowd', 0, 1.5);
  audio.play('drip', 0, 1.5);
  const back = clonePose(pose);
  const tod0 = game.tod;
  cameraDriver = () => {};
  await tween(2.4, (k) => {
    game.tod = lerp(tod0, DAY.night, k);
    mixPose(back, overview, Math.min(1, k * 2));
  });
  cameraDriver = null;
  // in the dark: pistes are groomed, old debris sinks a layer, the lift crew has had a day
  fx.reset();
  showCraters([]);
  mass.groomTo(to.debris);
  for (const k of RUN_KEYS) world.setRunClosed(k, false);
  if (to.towerDown === 0 && world.lift.down) world.lift.reset();
  world.resetTrees(to.forest);
  // the snow the storm finds: a teaching dawn's board is its own, so what was left melts into it
  const base = from.snow.map((v, i) => Math.min(v, to.snow[i]));
  world.setSnow(base);
  await tween(0.9, (k) => mass.groom(k));
  // the storm: snow falls on the cells it hits, and they load, one step each
  const cells = [];
  for (let i = 0; i < START_CELLS; i++) if (to.snow[i] > base[i]) cells.push(i);
  const drift = kind.includes('WW') ? 1 : kind.includes('EW') ? -1 : 0;
  // the radio comes in with the storm, after whoever is still speaking
  if (radio) { if (said.k >= 0) said.lines.push(radio); else speak([radio]); }
  if (cells.length) {
    storm.begin(cells, drift, kind === 'A' ? 1 : 0.6);
    audio.play('wind', 2.4, 0.7);
    audio.play('gust', kind === 'A' ? 1 : 0.7);
    audio.play('hush', 1, 0.8);
    audio.play('settle', 0.1, 3.5);
    await wait(0.7);
    // the snow arrives with the wind: from the west, from the east, or from the ridge down
    const order = (i) => (drift > 0 ? colOf(i) : drift < 0 ? COLS - 1 - colOf(i) : 0) * 2 + rowOf(i);
    cells.sort((a, b) => order(a) - order(b));
    const loads = cells.map((i, k) => wait(k * (1.5 / cells.length)).then(() => { audio.play('whumpf', 0.5 + 0.3 * (to.snow[i] - base[i])); return tween(1.0, (f) => world.blendSlab(i, base[i], to.snow[i], f)); }));
    await Promise.all(loads);
    await wait(0.4);
    storm.end();
  } else {
    await wait(0.8);
  }
  // the lines get their time, unless the night is hurried
  for (let k = 0; k < 110 && said.k >= 0 && hurry === 1; k++) await wait(0.1);
  story.skip();
  world.setSnow(to.snow);
  audio.play('wind', 1, 2);
  audio.play('hush', 0, 1.5);
  world.sky.setStorm(world.sky.kind, 0); // it has passed
  gloomGoal = 0;
  $('dawnno').innerHTML = dawnTitle(S);
  await tween(2.2, (k) => { game.tod = lerp(DAY.night, DAY.nextDawn, k); });
  game.tod = 0;
  hurry = 1;
}

// ---- the season's end -------------------------------------------------------------------------------------
const MEDAL_WORDS = { gold: 'Gold medal', silver: 'Silver medal', bronze: 'Bronze medal', none: 'No medal' };
function showSummary(ceremony = false) {
  const S = game.S;
  const sum = Season.summary(S);
  const mark = grade(sum);
  game.phase = 'over';
  game.message = '';
  game.grade = mark.medal;
  hideNote();
  story.skip();
  // how it ends: the last page of the notebook, blank and signed, or the page it stops on
  const end = ending(sum, mark.medal);
  $('medal').className = mark.medal;
  $('sumpagetext').textContent = end.lines[0].text;
  $('sign').textContent = end.sign;
  $('sumowner').textContent = end.lines[1] ? `${speaker(end.lines[1].who).name}: “${end.lines[1].text}”` : '';
  $('summary').classList.toggle('lost', !sum.lodgeStands);
  $('sumtitle').textContent = sum.lodgeStands ? 'The season is over. The lodge stands.' : `The lodge was lost at Dawn ${sum.lostAt}.`;
  $('summedal').className = mark.medal;
  $('summedal').textContent = mark.perfect ? 'Gold medal · a perfect season' : MEDAL_WORDS[mark.medal];
  $('sumbank').innerHTML = `Banked <b style="--to:${sum.bank}">${money(sum.bank)}</b> of the ${money(sum.best)} the best line banks (${Math.floor(mark.share * 100)}%)`;
  const full = sum.days.filter((d) => d.open.length === RUN_KEYS.length).length;
  $('sumnote').textContent = `${sum.lodgeStands ? `${full} of ${Season.DAWNS} days with every run open.` : `${plural(Season.DAWNS - sum.played, 'dawn')} never came. A lost lodge earns no medal.`} Gold from 90% of the best, silver from 70%, bronze from 50%.${S.spec.id ? ` This winter is seed ${S.spec.id}.` : ''}`;
  let cells = '';
  for (let d = 1; d <= Season.DAWNS; d++) {
    const day = sum.days.find((x) => x.dawn === d);
    const race = S.spec.race === d ? ' race' : '';
    if (!day) cells += `<li class="unplayed${race}" style="--k:${d}">${d}<b>–</b></li>`;
    else cells += `<li class="${day.lodgeLost ? 'lost' : day.open.length === RUN_KEYS.length ? 'full' : day.income === 0 ? 'zero' : ''}${race}" style="--k:${d}">${d}<b>${day.lodgeLost ? 'lodge' : money(day.income)}</b></li>`;
  }
  $('sumdays').innerHTML = cells;
  // the dawn where the line played and the solver's best were furthest apart, ready to be played
  // again. The search takes a moment, so the card is up first.
  game.worst = undefined;
  $('sumworst').hidden = true;
  setTimeout(() => {
    if (game.S !== S || game.phase !== 'over') return;
    const worst = furthestDawn(S);
    game.worst = worst;
    $('sumworst').hidden = !worst;
    if (!worst) return;
    $('sumworsttext').innerHTML = worst.lodgeLost
      ? `<b>Dawn ${worst.dawn}</b> cost the lodge. It could still be kept that morning.`
      : worst.worth === worst.income && worst.best === worst.bestToday
        ? `<b>Dawn ${worst.dawn}</b> is where you were furthest from the best: you banked ${money(worst.income)}, the best line ${money(worst.best)}.`
        : `<b>Dawn ${worst.dawn}</b> is where you were furthest from the best: your day and the next were worth ${money(worst.worth)}, the best line ${money(worst.best)}.`;
    label('replay', `Replay Dawn ${worst.dawn}`);
  }, 60);
  label('again', S.spec.id ? `Play seed ${S.spec.id} again` : 'Play again');
  $('result').className = '';
  $('summary').classList.remove('ceremony');
  if (ceremony) { void $('summary').offsetWidth; $('summary').classList.add('ceremony'); }
  $('summary').classList.add('show');
  refresh();
  showForecast();
  showSky();
  // behind the card: the last evening, the lodge lit and people still skiing; or snow falling on what is left
  const kept = sum.lodgeStands;
  const tod0 = game.tod;
  tween(3.5, (k) => { if (game.phase === 'over') game.tod = lerp(tod0, kept ? 1.4 : 1.62, k); });
  gloomGoal = kept ? 0 : 0.8;
  if (kept) world.resort.setOpen(S.state.towerDown > 0 ? [] : RUN_KEYS.slice());
  else { world.resort.setOpen([]); storm.begin([], 0.4, 0.5); }
  audio.play('wind', kept ? 0.7 : 1.3, 1.5);
  audio.play('hush', kept ? 0 : 0.8, 2);
  audio.play('skiers', kept && S.state.towerDown === 0 ? 0.6 : 0, 2);
  audio.play('crowd', 0, 1);
  audio.play('drip', 0, 1);
  audio.play('music', kept ? 'kept' : 'lost');
  setLift(kept && S.state.towerDown === 0 ? 0.4 : 0, 1, 1);
  if (ceremony) {
    after(0.55, () => { if (game.phase === 'over') audio.play('medal', mark.medal); });
    for (let k = 0; k < sum.played; k++) after(1.2 + k * 0.09, () => { if (game.phase === 'over') audio.play('stamp', k / (Season.DAWNS - 1)); });
    if (end.sign) after(2.5, () => { if (game.phase === 'over') audio.play('pencil', 1.4); });
  }
}

// a new season: the first one, or the winter of a seed
function newSeason(spec = FIRST_SEASON) {
  const from = clonePose(pose);
  const title = game.phase === 'intro';
  game.practice = null;
  game.S = Season.newSeason(spec);
  game.notePage = '';
  save();
  $('summary').classList.remove('show');
  $('intro').classList.remove('show');
  closeConfirm();
  showCard(null);
  enterDawn();
  if (title) { sweepIn(from); arrive(); }
  audio.play('tick', 1.2);
}
const sameSeason = () => newSeason(game.practice ? game.practice.S.spec : game.S.spec);

function continueSeason() {
  const from = clonePose(pose);
  $('intro').classList.remove('show');
  showCard(null);
  if (game.S.phase === 'over') { enterDawn(); showSummary(); return; }
  game.notePage = `${game.S.spec.id}:${game.S.dawn}`; // a season picked up again does not start with a page
  enterDawn();
  if (game.phase === 'dawn') { sweepIn(from); arrive(); }
}

// ---- a winter by its seed ---------------------------------------------------------------------------
function playSeed(id = 'seed') {
  const field = $(id);
  const seed = seedFrom(field.value) || seedFrom(field.placeholder);
  const spec = winter(seed);
  if (!spec) return;
  field.value = String(seed);
  // leave nothing selected in the field as the first screen fades
  try { field.setSelectionRange(0, 0); } catch { /* not a text field */ }
  field.blur();
  // from the pause menu, in the middle of a season: ask first
  if (inSeason() && !game.practice && (game.S.log.length || game.S.shots.length)) {
    if (!(game.phase === 'dawn' || game.phase === 'result')) return;
    ask({ title: `Play seed ${seed}?`, text: 'The season you are in is left behind and that winter begins at Dawn 1.', yes: `Play seed ${seed}`, no: 'Keep playing', run: () => newSeason(spec) });
    return;
  }
  newSeason(spec);
}
// the first screen again, to pick another winter: the field holds one that is not this one
function chooseWinter() {
  if (game.phase !== 'over') return;
  let seed = seedOfTheDay();
  if (seed === game.S.spec.id) seed = (seed % WINTER_COUNT) + 1;
  $('seed').value = String(seed);
  $('summary').classList.remove('show');
  showIntro();
}
function showIntro() {
  const S = game.S;
  const sum = Season.summary(S);
  const kept = S.log.length > 0 || S.shots.length > 0 || S.phase !== 'dawn' || S.spec.id !== 0;
  const warn = !canSave && !game.toldNoSave; // said once, on the first screen
  $('saved').hidden = !(kept || warn);
  if (kept) {
    const which = S.spec.id ? `Seed ${S.spec.id}` : 'The first season';
    $('saved').textContent = S.phase === 'over'
      ? `${which}, your last: ${money(sum.bank)} banked${sum.lodgeStands ? '' : `, the lodge lost at Dawn ${sum.lostAt}`}.`
      : `${canSave ? 'Saved' : 'In play'}: ${which.toLowerCase()}, Dawn ${S.dawn} of ${Season.DAWNS}, ${money(S.bank)} banked.`;
    if (warn) $('saved').textContent += ' This page cannot save here: it lasts until you close the page.';
  } else if (warn) {
    $('saved').textContent = 'This page cannot save here: your season lasts until you close it.';
  }
  if (!canSave) game.toldNoSave = true;
  $('continue').hidden = !kept || S.phase === 'over';
  label('continue', `Continue at Dawn ${S.dawn}`);
  label('start', kept ? 'The first season' : 'Start the season');
  $('start').classList.toggle('primary', $('continue').hidden);
  $('seed').placeholder = String(seedOfTheDay());
  $('seednote').textContent = `Seeds 1 to ${WINTER_COUNT}: each a different winter, the same for everyone who types it. No coaching. Today’s is ${seedOfTheDay()}.`;
  game.phase = 'intro';
  $('intro').classList.add('show');
  hideNote();
  story.skip();
  world.resort.clearPeople();
  storm.stop();
  cameraDriver = null;
  gloomGoal = 0;
  refresh();
  showForecast();
  showSky();
  audio.play('music', 'title');
  audio.play('skiers', 0, 1);
  audio.play('hush', 0, 1);
  audio.play('crowd', 0, 1);
  audio.play('drip', 0, 1);
}
// out of a season to the first screen; the season stays saved
function quitToTitle() {
  if (!(game.phase === 'dawn' || game.phase === 'result')) return;
  if (game.practice) { game.S = game.practice.S; game.practice = null; }
  showCard(null);
  $('result').className = '';
  resultSettled = false;
  enterDawn();
  $('summary').classList.remove('show');
  game.tod = 0;
  showIntro();
}

// ---- one dawn of a finished season, played again for practice ------------------------------------------
function startPractice() {
  if (game.phase !== 'over' || !game.worst) return;
  const R = Season.replayDawn(game.S, game.worst.dawn);
  if (!R) return;
  game.practice = { S: game.S, worst: game.worst };
  game.S = R;
  $('summary').classList.remove('show');
  enterDawn();
  audio.play('tick', 1.2);
}
function endPractice() {
  game.S = game.practice.S;
  game.practice = null;
  $('result').className = '';
  resultSettled = false;
  enterDawn();
  showSummary();
}

// a question before something that cannot be undone: `run` is what yes does
function ask({ title, text, yes, no, run }) {
  showCard(null);
  game.confirm = run;
  $('confirmtitle').textContent = title;
  $('confirmtext').textContent = text;
  label('confirm-yes', yes);
  label('confirm-no', no);
  $('confirm').classList.add('show');
  $('confirm-no').focus({ preventScroll: true });
  syncPause();
}
function askRestart() {
  if (game.confirm || !(game.phase === 'dawn' || game.phase === 'result')) return;
  ask({ title: 'Start the season again?', text: 'This season’s progress is erased and you begin at Dawn 1.', yes: 'Start again', no: 'Keep playing', run: () => { forget(); sameSeason(); } });
}
function closeConfirm() {
  game.confirm = null;
  $('confirm').classList.remove('show');
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  syncPause();
}
function answerYes() {
  const run = game.confirm;
  closeConfirm();
  if (run) run();
}

// The game's clock stands still while a card or a question is up in the middle of a season.
function syncPause() {
  const on = (Boolean(game.card) || Boolean(game.confirm)) && inSeason();
  if (on !== game.paused) { game.paused = on; audio.pause(on); }
  document.body.classList.toggle('paused', game.paused);
  document.body.classList.toggle('carded', Boolean(game.card) || Boolean(game.confirm)); // the mountain steps back behind a card
  // what cannot be done in the middle of a slide or a night is not offered then
  document.body.classList.toggle('locked', inSeason() && !(game.phase === 'dawn' || game.phase === 'result'));
}
// pause and settings, how to play, credits: one at a time; `back` is the card to return to
function showCard(id, back = null) {
  const was = game.card;
  if (!id && !was) return;
  for (const c of ['pause', 'help', 'credits']) $(c).classList.toggle('show', c === id);
  game.card = id;
  game.cardBack = id ? back : null;
  if (id === 'pause') {
    $('pausetitle').textContent = inSeason() ? 'Paused' : 'Settings';
    label('resume', inSeason() ? 'Resume' : 'Done');
    $('pseed').placeholder = String(seedOfTheDay());
  }
  audio.play('ui', id ? 'open' : 'close');
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  if (id && game.input === 'keys') $(id).querySelector('.primary').focus({ preventScroll: true });
  syncPause();
}
function closeCard() {
  const back = game.cardBack;
  showCard(back && back !== game.card ? back : null);
}

// ---- input ----------------------------------------------------------------------------------------
const ray = new THREE.Raycaster();
const ndc = new THREE.Vector2();
function cellAt(x, y) {
  ndc.set((x / window.innerWidth) * 2 - 1, -(y / window.innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const hit = rayToBoard(ray.ray.origin, ray.ray.direction);
  if (!hit || hit.u < 0 || hit.u >= COLS || hit.v < 0 || hit.v >= ROWS) return -1;
  return Math.floor(hit.v) * COLS + Math.floor(hit.u);
}
function setInput(kind) {
  if (game.input === kind) return;
  game.input = kind;
  if (kind !== 'mouse') game.hover = -1;
  if (kind !== 'touch') game.selected = -1;
  refresh();
}
let press = null;
// Sound may start with the first press. A mouse button going down already counts as one for
// the browser, so the sound engine starts there, under the finger, and not as the click lands;
// a finger counts when it lifts. Any later press wakes the sound if the system put it to sleep
// (a phone call, another app).
document.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse') audio.unlock(); }, true);
document.addEventListener('pointerup', () => audio.unlock(), true);
document.addEventListener('touchend', () => audio.unlock(), true);
canvas.addEventListener('pointerdown', (e) => {
  if (!e.isPrimary || (e.pointerType === 'mouse' && e.button !== 0)) return; // the left button plays; the others do nothing
  press = { id: e.pointerId, x: e.clientX, y: e.clientY };
});
canvas.addEventListener('pointerup', (e) => {
  if (!press || press.id !== e.pointerId) return;
  const moved = Math.hypot(e.clientX - press.x, e.clientY - press.y);
  press = null;
  if (moved > 14) return;
  if (game.card) return; // (a tap beside a card puts it away: see below)
  if (game.confirm) return;
  if (game.phase === 'night') { hurry = 6; story.skip(); return; }
  if (game.phase !== 'dawn') return;
  const mouse = e.pointerType === 'mouse';
  setInput(mouse ? 'mouse' : 'touch');
  // a press on the mountain ends a look ahead; a finger's tap then counts as a tap on today's board
  const viewing = game.view !== 'board';
  if (viewing) setView('board');
  if (viewing && mouse) return;
  const i = cellAt(e.clientX, e.clientY);
  hideNote(); // any tap on the mountain puts the notebook away
  if (mouse) { game.hover = i >= 0 && i < START_CELLS && canFire(game.S.state, i) ? i : -1; fireAt(i); } else tapCell(i);
});
canvas.addEventListener('pointercancel', () => { press = null; });
// a tap beside a card puts it away, wherever it lands
document.addEventListener('pointerup', (e) => {
  if (game.card && e.target && e.target.closest && !e.target.closest('.card') && !e.target.closest('#tools')) closeCard();
});
// a mouse previews what it points at
canvas.addEventListener('pointermove', (e) => {
  if (e.pointerType !== 'mouse' || game.phase !== 'dawn' || game.paused) return;
  const i = cellAt(e.clientX, e.clientY);
  const cell = i >= 0 && i < START_CELLS && canFire(game.S.state, i) ? i : -1;
  canvas.style.cursor = cell >= 0 && game.view === 'board' ? 'pointer' : 'default';
  if (cell === game.hover && game.input === 'mouse') return;
  game.hover = cell;
  game.input = 'mouse';
  game.selected = -1;
  if (game.message && cell >= 0) game.message = '';
  refresh();
});
canvas.addEventListener('pointerleave', (e) => {
  if (e.pointerType !== 'mouse' || game.hover < 0) return;
  game.hover = -1;
  if (game.phase === 'dawn') refresh();
});

function toggleMute() {
  settings.muted = !settings.muted;
  applySettings();
  saveSettings();
}
const QUIET = new Set(['noon', 'mute', 'set-mute', 'menu', 'resume', 'closehelp', 'closecredits', 'openhelp', 'opensettings', 'opencredits', 'pausehelp', 'pausecredits', 'sumcredits', 'playseed', 'pplayseed']); // these make their own sound, or open a card that does
const button = (id, fn) => $(id).addEventListener('click', (e) => {
  audio.unlock();
  // a button pressed with a pointer must not keep the keyboard's focus, or Enter would press it again
  if (e.detail > 0) e.currentTarget.blur();
  if (!QUIET.has(id)) audio.play('ui', 'tap');
  fn();
});
button('noon', noon);
button('noonview', () => setView('noon'));
button('tomorrow', () => setView('tomorrow'));
button('retrydawn', retryDawn);
button('retry', retryDawn);
button('next', goNext);
button('mute', toggleMute);
button('set-mute', toggleMute);
button('set-story', () => { settings.story = !settings.story; if (!settings.story) { hideNote(); story.skip(); } applySettings(); saveSettings(); });
button('menu', () => showCard(game.card ? null : 'pause'));
button('resume', () => showCard(null));
button('restart', askRestart);
button('quit', quitToTitle);
button('opensettings', () => showCard('pause'));
button('openhelp', () => showCard('help'));
button('opencredits', () => showCard('credits'));
button('sumcredits', () => showCard('credits'));
button('pausehelp', () => showCard('help', 'pause'));
button('pausecredits', () => showCard('credits', 'pause'));
button('closehelp', closeCard);
button('closecredits', closeCard);
// A seed is played with its button or with Enter in its field. The rows are not forms: a page
// in a frame that is sandboxed without "allow-forms" (how a portal may embed a game) is never
// told that a form was submitted, and Play would do nothing there.
function seedRow(field, play) {
  button(play, () => playSeed(field));
  $(field).addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); audio.unlock(); playSeed(field); } });
}
seedRow('pseed', 'pplayseed');
// the two levels: a drag or a tap anywhere along the track, or the arrow keys
for (const k of ['sound', 'music']) {
  const el = $(`vol-${k}`);
  const set = (v) => {
    v = Math.round(clamp01(v) * 20) / 20;
    if (v === settings[k]) return;
    settings[k] = v;
    applySettings();
    saveSettings();
    audio.play('ui', 'slide');
  };
  const drag = (e) => { const r = el.getBoundingClientRect(); set((e.clientX - r.left - 12) / (r.width - 24)); };
  el.addEventListener('input', () => set(Number(el.value) / 100));
  el.addEventListener('pointerdown', (e) => { audio.unlock(); e.preventDefault(); el.setPointerCapture(e.pointerId); drag(e); });
  el.addEventListener('pointermove', (e) => { if (el.hasPointerCapture(e.pointerId)) drag(e); });
}
button('start', () => newSeason());
button('continue', continueSeason);
button('again', sameSeason);
button('another', chooseWinter);
button('replay', startPractice);
seedRow('seed', 'playseed');
button('confirm-yes', answerYes);
button('confirm-no', closeConfirm);

// the keyboard does everything the pointer does
const MOVES = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1], a: [-1, 0], d: [1, 0], w: [0, -1], s: [0, 1] };
window.addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  // typing a seed: the letters are for the field (Enter plays it, Escape leaves it)
  if (e.target && e.target.tagName === 'INPUT') {
    if (e.key === 'Escape') { e.target.blur(); if (game.card) closeCard(); }
    if (e.target.type !== 'range' || e.key.startsWith('Arrow') || e.key === 'Escape' || e.key === 'Tab') return;
  }
  const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  const go = key === 'Enter' || key === ' ';
  // a button that has the focus takes Enter and Space itself
  if (go && document.activeElement && document.activeElement.tagName === 'BUTTON') { audio.unlock(); return; }
  const done = () => { e.preventDefault(); audio.unlock(); };
  if (key === 'm') { done(); toggleMute(); return; }
  if (game.confirm) {
    if (key === 'Escape' || key === 'n') { done(); closeConfirm(); } else if (go || key === 'y') { done(); answerYes(); }
    return;
  }
  // a card is up: Escape puts it away (a focused button takes Enter itself)
  if (game.card) { if (key === 'Escape' || (key === 'p' && game.card === 'pause')) { done(); closeCard(); } return; }
  if (key === 'Escape' && note.open) { done(); hideNote(); return; } // Escape puts the notebook away first
  if (key === 'p' && inSeason()) { done(); showCard('pause'); return; }
  if (key === 'Escape' && !(game.phase === 'dawn' && (game.view !== 'board' || game.selected >= 0))) { done(); showCard('pause'); return; }
  if (key === 'h' || key === '?') { done(); showCard('help'); return; }
  if (game.phase === 'intro') { if (go) { done(); if (!$('continue').hidden) continueSeason(); else newSeason(); } else if (key === 's') { done(); $('seed').focus(); $('seed').select(); } return; }
  if (game.phase === 'over') { if (go) { done(); sameSeason(); } else if (key === 'w') { done(); chooseWinter(); } else if (key === 'p' && game.worst) { done(); startPractice(); } return; }
  if (game.phase === 'night') { if (go) { done(); hurry = 6; story.skip(); } return; }
  if (game.phase === 'result') {
    if (go) { done(); if ($('retry').classList.contains('primary')) retryDawn(); else goNext(); } else if (key === 'r') { done(); if (Season.canRetry(game.S)) retryDawn(); else askRestart(); } else if (key === 'n' && !e.repeat) { done(); goNext(); }
    return;
  }
  if (game.phase !== 'dawn') return;
  if (MOVES[key]) { done(); setInput('keys'); moveCursor(...MOVES[key]); return; }
  if (go) { done(); if (e.repeat) return; setInput('keys'); if (game.view !== 'board') setView('board'); else fireAt(game.cursor); return; }
  if (key === 'n') { done(); if (!e.repeat) noon(); return; }
  if (key === 'v') { done(); setView('noon'); return; }
  if (key === 't') { done(); setView('tomorrow'); return; }
  if (key === 'r') { done(); if (Season.canRetry(game.S) && game.S.shots.length) retryDawn(); else if (!Season.canRetry(game.S)) askRestart(); return; }
  if (key === 'Escape') { done(); if (game.view !== 'board') setView('board'); else select(-1); }
});

// nothing on the page should zoom, scroll, select or open a menu
// (the seed field is the one place where text is typed and selected)
for (const type of ['gesturestart', 'gesturechange', 'dblclick', 'contextmenu', 'selectstart']) document.addEventListener(type, (e) => { if (!(e.target && e.target.tagName === 'INPUT')) e.preventDefault(); });
document.addEventListener('touchmove', (e) => { if (!(e.target && e.target.tagName === 'INPUT')) e.preventDefault(); }, { passive: false });
window.addEventListener('resize', resize);
window.addEventListener('orientationchange', resize);

// Before a night of wind, snow is already streaming off the crest the way the wind blows:
// a west wind carries it east, onto the slopes it will load.
let driftDebt = 0;
function spindrift(dt) {
  if (game.phase === 'intro' || game.phase === 'over' || dt <= 0) return;
  const kind = game.phase === 'night' ? world.sky.kind : Season.stormAfter(game.S);
  const wind = kind.includes('WW') || kind === 'A' ? 1 : kind.includes('EW') ? -1 : 0;
  if (!wind) return;
  const rate = (game.phase === 'night' ? 46 : game.phase === 'dawn' || game.phase === 'busy' ? 16 + 4 * game.S.shots.length : 28) * fx.detail;
  driftDebt += rate * dt;
  while (driftDebt >= 1) {
    driftDebt -= 1;
    const u = -0.4 + rand() * (COLS + 0.8);
    surf(u, -0.82 + rand() * 0.2, _p);
    _p.y += 0.1 + rand() * 0.25;
    _v.set(wind * (2.6 + rand() * 2.6), 0.5 + rand() * 0.9, 0.4 + rand() * 0.8);
    spray.emit(_p, _v, { life: 1.2 + rand() * 1.3, size: 0.09 + rand() * 0.08, gravity: 0.9, drag: 0.35 });
  }
}

// ---- the frame --------------------------------------------------------------------------------------
const fpsLog = { recording: false, frames: [], gl: '', firstFrameMs: 0 };
let shadowTick = 0;

// What a step of the quality ladder (quality.js) means on this page. The governor picks the
// step from how long the frames take; this draws at it.
const WOODS = world.woods.count;
const SHADOW_STRENGTH = world.sun.shadow.intensity;
let qualityLevel = -1;
let shadowEvery = 1;
function applyQuality(level) {
  if (level === qualityLevel) return;
  qualityLevel = level;
  const q = quality.steps[level];
  if (q.ratio !== pixelRatio) {
    pixelRatio = q.ratio;
    renderer.setPixelRatio(drawn());
    renderer.setSize(Math.max(1, window.innerWidth), Math.max(1, window.innerHeight), false);
    sizePost(Math.max(1, window.innerWidth), Math.max(1, window.innerHeight));
    spray.resize(window.innerHeight * drawn() * 1.6);
  }
  if (renderer.shadowMap.enabled) {
    // fewer redraws of the shadow map, then a smaller one, then none (the light stays as it
    // is, so no shader is rebuilt: the shadows fade out of it)
    const sun = world.sun;
    shadowEvery = q.shadows;
    renderer.shadowMap.autoUpdate = q.shadows === 1;
    sun.shadow.intensity = q.shadows ? SHADOW_STRENGTH : 0;
    if (sun.shadow.mapSize.x !== q.shadowMap * 2) {
      sun.shadow.mapSize.set(q.shadowMap * 2, q.shadowMap * 2);
      if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
    }
    if (q.shadows) renderer.shadowMap.needsUpdate = true;
  }
  fx.detail = q.powder;
  storm.setDetail(q.powder);
  world.sky.detail = q.clouds;
  if (post) post.glow = q.shadows ? 1 : 0; // the glow goes with the shadows, far down the ladder
  world.woods.count = Math.max(1, Math.ceil(WOODS * q.woods));
}
if (FIXED_QUALITY) governor.level = governor.want = Math.max(0, Math.min(quality.steps.length - 1, Math.round(Number(QUALITY_ASK)) || 0));
applyQuality(governor.level);

function frame(dt, realMs) {
  dt = game.paused ? 0 : dt * hurry;
  now += dt;
  runClock();
  updateStory();
  // the weather's share of the sun eases to where it should be
  if (world.gloom !== gloomGoal) world.gloom = Math.abs(gloomGoal - world.gloom) < 0.004 ? gloomGoal : world.gloom + (gloomGoal - world.gloom) * Math.min(1, dt * 0.9);
  if (game.phase === 'dawn' || game.phase === 'busy') {
    // the sun climbs a little with every charge, and slowly by itself
    game.dawnTime += dt;
    const target = Math.min(0.6, 0.02 + 0.16 * game.S.shots.length + 0.003 * game.dawnTime);
    game.tod += (target - game.tod) * Math.min(1, dt * 0.9);
  }
  // the Tomorrow view is lit like the hour before that dawn
  world.setTimeOfDay(game.phase === 'dawn' && game.view === 'tomorrow' && !preview.shown ? 2.82 : game.tod);
  updateSlides(dt);
  preview.update(now);
  applyCamera(dt);
  camera.updateMatrixWorld();
  storm.update(now, dt, world.dark, camera);
  world.update(now, dt, camera);
  spindrift(dt);
  spray.update(dt);
  updateEngulf(dt);
  fx.updatePuffs(dt, camera);
  if (shadowEvery > 1 && (shadowTick = (shadowTick + 1) % shadowEvery) === 0) renderer.shadowMap.needsUpdate = true;
  AIR.time.value = now;
  if (post && white > 0) post.setCloud(fx.cloudLight.lit.value, fx.cloudLight.shade.value, fx.cloudLight.sunView.value);
  draw();
  if (!fpsLog.firstFrameMs) fpsLog.firstFrameMs = performance.now(); // the first screen is up and can be played

  if (fpsLog.recording && realMs) fpsLog.frames.push(realMs);
  // if the machine cannot keep up, draw less, a step at a time. While a slide is watched from
  // the valley nothing that can be seen changes, except under the white of the cut.
  if (!CAPTURE && realMs && !FIXED_QUALITY && warmed) applyQuality(governor.feed(game.paused ? 0 : pretendMs || realMs, { hold: watching, cut: white > 0.9 }));
}
let pretendMs = 0; // a test can tell the governor every frame took this long

// ---- start ------------------------------------------------------------------------------------------
world.lift.onClank = () => { if (liftLevel > 0.02 && game.phase !== 'intro') audio.play('clank', Math.min(1.3, liftLevel * 1.6)); };
{
  const saved = load();
  if (saved) game.S = saved;
}
loadSettings();
applySettings();
document.title = TITLE;
$('introtitle').innerHTML = TITLE.split(' ').map((word) => `<span>${word}</span>`).join(' '); // the lockup sets each word on its own line
$('introplace').textContent = PLACE.resort;
$('introline').textContent = TAGLINE;
$('creditlist').innerHTML = [
  ['The game', `<b>${TITLE}</b>, an entry for OpenGame Game Jam #1. Design, code, pictures and sound by ${MAKER}.`],
  ['The mountain', `Drawn with <b>three.js</b> r${THREE.REVISION} (MIT licence, © 2010–2026 three.js authors). Every shape and texture is made by the game’s own code: it ships no image files.`],
  ['The lettering', '<b>Barlow Condensed</b> (© 2017 The Barlow Project Authors), under the SIL Open Font License 1.1.'],
  ['Sound and music', 'Synthesised in the browser as you play. No recordings.'],
  ['The people', `${CAST.patroller}, ${CAST.mentor}, ${CAST.owner} and ${CAST.liftman} are invented, and so is the ${PLACE.resort}.`],
].map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('');
resize();
// the first screen: the mountain as the season holds it, behind the card
{
  const S = game.S;
  mass.setDebris(S.state.debris);
  showBoard(S.state);
  game.tod = 0;
  world.setTimeOfDay(0);
  setPose(overview);
  showSeasonMarks(S);
  showBoard(S.state);
  showIntro();
  audio.play('wind', 1, 0.4);
  audio.play('lift', 0, 1, 0.4);
}
// the numbers on the mountain are drawn in the page's own lettering once it has loaded
if (document.fonts && document.fonts.load) document.fonts.load('800 54px "PK Sign"').then(() => preview.relabel()).catch(() => {});
{
  const gl = renderer.getContext();
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  fpsLog.gl = info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : 'unknown';
}

// Every shader is built behind the first screen, and not when the first charge goes off.
// All of them are handed to the graphics driver at once, which builds them side by side
// without holding the page up; the first screen is drawn as soon as its own are ready, and
// when the rest are, one unseen frame with everything in it puts every shape and texture on
// the card (it is drawn over before the browser shows anything). A player who starts before
// that is done gets the unseen frame at that moment instead.
// The first slide and the first result must not be the first time their code runs: on a slow
// processor code that has never run costs several times what it costs afterwards, and that was a
// late frame at the release and another as the result came up. So a small slide is played through
// unseen (nothing of it is drawn or heard, and the mountain is put back as it was), and the result
// card is laid out once with a day's worth of words while it is still out of sight.
function rehearse() {
  if (!runs.length && !fx.restingBlocks.length && !fx.clods.count) {
    const before = newState();
    for (const i of [1, 2, 3, COLS + 1, COLS + 2, COLS + 3, 2 * COLS + 2, 2 * COLS + 3]) before.snow[i] = 2;
    const starts = [1, 2, 3];
    const log = slide(cloneState(before), starts);
    const plan = planSlide(before, log, starts);
    const kept = mass.keep();
    const quiet = rng(4242);
    const run = fx.begin(plan, () => {});
    for (let t = 0; t < plan.end + 0.2; t += 0.05) {
      mass.beginFrame();
      fx.update(run, t);
      mass.commit(t);
      fx.place(run);
      fx.emitFromRun(run, t, 0.05, quiet);
      fx.updateCloud(run, t, quiet);
      fx.updatePuffs(0.05, camera);
    }
    fx.finish(run);
    fx.reset();
    mass.put(kept);
    mass.commit(0);
  }
  const card = $('result');
  if (!card.classList.contains('show')) {
    const ids = ['headline', 'detail', 'runs', 'lesson', 'total'];
    const was = ids.map((id) => $(id).innerHTML);
    $('headline').textContent = 'Every run is open.';
    $('detail').textContent = 'The noon slide died one cell above the lift. The upper forest is flattened, for good.';
    $('runs').innerHTML = RUN_KEYS.map((k, n) => `<li class="${k}${n ? '' : ' shut'}">${icon(`run-${k}`)}${RUNS[k].name}<b>${n ? money(runIncome(k, false)) : 'buried'}</b></li>`).join('');
    $('lesson').innerHTML = '<span class="good">Goal met.</span> Tomorrow every run opens with no charge needed. <span class="bad">Goal missed.</span>';
    $('total').innerHTML = `<b style="--to:9">${money(9)}</b> of ${money(9)} today<span>Bank ${money(27)}</span>`;
    card.style.transition = 'none';
    card.style.animation = 'none';
    card.classList.add('show', 'good');
    card.style.visibility = 'hidden';
    card.getBoundingClientRect();
    card.classList.remove('show', 'good');
    card.getBoundingClientRect();
    card.style.visibility = '';
    card.style.transition = '';
    card.style.animation = '';
    ids.forEach((id, k) => { $(id).innerHTML = was[k]; });
  }
}

let warmed = false;
function warm() {
  if (warmed) return;
  warmed = true;
  rehearse();
  // (everything is drawn this once, in sight of the camera or not: a thing first seen when the
  // view cuts to the valley in the middle of a slide would be sent to the graphics card in that frame)
  const hidden = [];
  const culled = [];
  scene.traverse((o) => {
    if (!o.visible) { hidden.push(o); o.visible = true; }
    if (o.frustumCulled) { culled.push(o); o.frustumCulled = false; }
  });
  fx.warm(true);
  draw();
  fx.warm(false);
  for (const o of hidden) o.visible = false;
  for (const o of culled) o.frustumCulled = true;
  fpsLog.warmMs = performance.now();
  governor.rest(900);
}

if (CAPTURE) {
  warm();
  frame(0, 0);
} else {
  const later = () => requestAnimationFrame(() => { if (!warmed) { warm(); frame(0, 0); } });
  // (a browser that cannot build shaders side by side builds them in that one frame, behind the first screen)
  if (renderer.getContext().getExtension('KHR_parallel_shader_compile')) {
    // (built for the picture they will be drawn into: post.js's, where there is one)
    if (post) renderer.setRenderTarget(post.target);
    const built = renderer.compileAsync(scene, camera);
    renderer.setRenderTarget(null);
    built.then(later, later);
  }
  else requestAnimationFrame(later);
  let last = performance.now();
  const loop = (time) => {
    const ms = time - last;
    last = time;
    frame(Math.min(0.05, Math.max(0, ms / 1000)) * SPEED, ms);
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  // a tab that was away comes back without a jump in time, and its absence is not a slow frame
  document.addEventListener('visibilitychange', () => { last = performance.now(); governor.rest(1200); });
}

// What the tests look at and drive.
window.__pk = {
  game, world, fx, mass, storm, spray, audio, fpsLog, runs, Season, story, settings,
  settingsKey: SETTINGS_KEY,
  title: TITLE,
  paused: () => game.paused,
  settled: () => cameraDriver === null,
  // put a saved season on the mountain as it stands (the recorder cuts from dawn to dawn with it)
  load: (text) => {
    const S = Season.deserialize(text, specFor);
    if (!S) return false;
    game.practice = null;
    game.S = S;
    game.notePage = '';
    $('summary').classList.remove('show');
    $('intro').classList.remove('show');
    $('result').className = '';
    showCard(null);
    enterDawn();
    return true;
  },
  winters: WINTER_COUNT,
  capture: CAPTURE,
  saveKey: SAVE_KEY,
  canSave: () => canSave,
  step: (dt = 1 / 30) => { frame(dt, 0); if (CAPTURE) stepPage(dt); },
  stepsPage: CAPTURE, // a stepped clock moves the page's animations too: a recorder must not move them again
  now: () => now,
  pixelRatio: () => pixelRatio,
  detail: () => fx.detail,
  // the step of the quality ladder the page draws at, and how it got there
  quality: () => ({ level: governor.level, of: quality.steps.length - 1, ...quality.steps[governor.level], software: SOFTWARE, capped: governor.capped, moves: governor.history.slice() }),
  setQuality: (level) => { governor.level = governor.want = Math.max(0, Math.min(quality.steps.length - 1, level)); applyQuality(governor.level); },
  watching: () => watching,
  white: () => white,
  pretend: (ms) => { pretendMs = ms; },
  steps: quality.steps,
  warmed: () => warmed,
  // a close look at 'skiers', 'patroller', 'lift', 'lodge', 'trees' or 'slide'; null goes back
  look: (name) => {
    closeup = null;
    document.body.classList.toggle('closeup', Boolean(name)); // (the page steps aside for a close look)
    if (!name) return true;
    let v = null;
    if (name === 'slide' || name === 'cloud') {
      const run = runs[0];
      const front = run && fx.frontOf ? fx.frontOf(run) : null;
      if (!front) { document.body.classList.remove('closeup'); return false; }
      const side = front.x > 0 ? 1 : -1; // from the outer side of the mountain, looking in across the slope
      v = name === 'slide'
        ? { eye: front.clone().add(V3(side * 8.5, 2.6, 6.5)), target: front.clone().add(V3(0, 1.0, -1.3)), fov: 24 }
        : { eye: front.clone().add(V3(side * 7.5, 4.6, 7.5)), target: front.clone().add(V3(0, 1.5, -2.6)), fov: 34 };
    } else v = world.closeup ? world.closeup(name) : null;
    if (!v) { document.body.classList.remove('closeup'); return false; }
    closeup = { pos: v.eye.clone(), look: v.target.clone(), fov: v.fov || 28 };
    return true;
  },
  renderInfo: () => ({ calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, programs: renderer.info.programs.length }),
  wide: () => wideQuery.matches,
  // Where the lift tower, the lodge and tonight's storm are on the screen (CSS pixels), which of
  // the page's panels lie on any of them, and the band of open sky above the crest on a phone.
  panels: () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const box = (pts) => {
      const b = { x0: 1e9, y0: 1e9, x1: -1e9, y1: -1e9 };
      for (const q of pts) {
        _p.copy(q).project(camera);
        const x = ((_p.x + 1) / 2) * w;
        const y = ((1 - _p.y) / 2) * h;
        b.x0 = Math.min(b.x0, x); b.x1 = Math.max(b.x1, x); b.y0 = Math.min(b.y0, y); b.y1 = Math.max(b.y1, y);
      }
      for (const k of Object.keys(b)) b[k] = Math.round(b[k]);
      return b;
    };
    const tower = box(towerBox());
    const lodge = box(lodgeBox());
    const cloud = world.sky.frontBox ? world.sky.frontBox(camera, w, h) : null;
    const shown = (el) => { for (let e = el; e && e !== document.documentElement; e = e.parentElement) { const st = getComputedStyle(e); if (e.hidden || st.display === 'none' || st.visibility === 'hidden' || Number(st.opacity) < 0.05) return false; } return true; };
    const hits = (r, b) => b && r.left < b.x1 && r.right > b.x0 && r.top < b.y1 && r.bottom > b.y0;
    const covered = [];
    for (const id of [wideQuery.matches ? 'top' : 'dawnchip', 'bank', 'brief', 'bar', 'mute', 'menu', 'note', 'banner', 'result', 'introbody', 'lockup', 'summary', 'pause', 'help', 'credits', 'confirm']) {
      const el = $(id);
      const r = el.getBoundingClientRect();
      if (r.width > 0 && shown(el) && (hits(r, tower) || hits(r, lodge) || hits(r, cloud))) covered.push(id);
    }
    const crest = box(crestPoints());
    return { tower, lodge, cloud, covered, sky: { top: Math.round($('titlerow').getBoundingClientRect().bottom), crest: crest.y0 } };
  },
  // where a cell is on the screen, in CSS pixels
  cellPoint: (i) => {
    const thick = i < START_CELLS ? SNOW_LOOK[game.S.state.snow[i]].thick : 0;
    surfLift(colOf(i) + 0.5, rowOf(i) + 0.5, thick, _p).project(camera);
    return { x: ((_p.x + 1) / 2) * window.innerWidth, y: ((1 - _p.y) / 2) * window.innerHeight };
  },
  cellAt,
};
