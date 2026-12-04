// How much the page draws, and when it draws less.
// A machine that cannot hold sixty frames a second gets a cheaper picture, one small step at
// a time: fewer pixels first, then shadows redrawn less often, less powder, simpler clouds,
// fewer trees. Nothing here touches the page or three.js: `ladder()` lists the steps for a
// screen, and the governor reads frame times and says which step to stand on. The page
// applies it (main.js).
// Pure, tested (test/quality.test.js).

// A step is everything the page needs to know to draw at that cost:
//   ratio    device pixels drawn per CSS pixel
//   shadows  how many frames pass between redraws of the shadow map (1: every frame; 0: no shadows)
//   shadowMap  the shadow map's size in pixels
//   powder   share of the powder, spray and falling snow that is made (1 = all)
//   clouds   share of the sky's billows that is drawn (the rest grow to fill the gaps)
//   woods    share of the scenery's trees that is drawn
//   loud     true if stepping onto it can be seen as a change in the picture (clouds, trees or
//            shadows that are suddenly different): such a step never happens while a slide is
//            watched from the valley. A few pixels fewer, or less new powder, cannot be seen.
export function ladder({ dpr = 1, maxRatio = 2, software = false } = {}) {
  const top = Math.max(0.5, Math.min(dpr || 1, maxRatio));
  const steps = [];
  const at = { ratio: top, shadows: 1, shadowMap: 1024, powder: 1, clouds: 1, woods: 1 };
  const add = (change, loud = false) => { Object.assign(at, change); steps.push({ ...at, loud }); };
  add({});
  // a sharp screen first gives up the pixels nobody can count, a quarter at a time
  for (let r = top - 0.25; r > 1.001; r -= 0.25) add({ ratio: +r.toFixed(2) });
  if (top > 1) add({ ratio: 1 });
  add({ shadows: 3 }); // shadows move a little less smoothly
  add({ powder: 0.75 });
  add({ clouds: 0.5 }, true);
  add({ powder: 0.55 });
  add({ ratio: +(Math.min(1, top) * 0.85).toFixed(3) }); // from here the picture is softer than the screen
  add({ shadows: 6, shadowMap: 512 }, true);
  add({ woods: 0.5 }, true);
  add({ ratio: +(Math.min(1, top) * 0.7).toFixed(3) });
  add({ shadows: 0 }, true);
  add({ ratio: +(Math.min(1, top) * 0.55).toFixed(3), powder: 0.4 });
  add({ ratio: +(Math.min(1, top) * 0.45).toFixed(3), woods: 0.25 }, true);
  // a machine that draws on its processor starts at the foot of the ladder, not at the top of it:
  // measured on software GL at 1920x1080, only the last step holds the title at sixty
  const start = software ? steps.length - 1 : 0;
  return { steps, start };
}

const BUDGET = 1000 / 60;
const ROUNDS = 4; // rounds of steps that change nothing before the frame rate is taken to be capped

// Reads the time each frame took and decides when to step down.
//   feed(ms, { hold, cut }) -> the step to stand on
//     hold  a slide is being watched from the valley: nothing that can be seen may change
//           (a step that is not `loud` still may: a few pixels fewer, less new powder)
//     cut   the picture is white for a moment (the cut inside the powder): anything may change
// It looks at a stretch of about three quarters of a second at a time, leaves out its longest
// frames (a tab coming back, a pause for memory, the sound starting), and steps down when
// the rest ran more than a tenth over: on a sixty-hertz screen, when about one frame in five
// was late. It steps at once if the stretch was far over, on the second such stretch if it
// was near. It never steps up: a machine that was slow a moment ago is slow again in the
// next slide, and a picture that keeps changing is worse than one that is a little soft.
// A browser that holds every page to a steady thirty frames a second (a phone saving its
// battery) cannot be told from a struggling one by the clock, so when four rounds of steps
// have changed nothing at all the steps are taken back and the picture is left alone: it is
// no slower for being whole.
export function createGovernor({ steps, start = 0, budget = BUDGET } = {}) {
  const g = {
    level: start, // the step the page should be drawing at
    want: start, // the step asked for: ahead of `level` while a loud step waits for its moment
    capped: false, // frames come at a steady slower rate that drawing less does not change
    history: [], // every move, for the tests and the measurements: { from, to, mean, why }
  };
  const last = steps.length - 1;
  let frames = [];
  let span = 0;
  let cool = 0; // milliseconds still to leave out: after a step, a resize, a return to the tab
  let mild = 0; // stretches in a row that ran a little under
  let tried = []; // the last rounds of steps: { level, mean } before each, and whether it helped

  // move towards the step asked for, as far as the moment allows
  function settle(hold, cut, why, mean) {
    let to = g.level;
    while (to < g.want && !(hold && !cut && steps[to + 1].loud)) to += 1;
    if (to === g.level) return;
    g.history.push({ from: g.level, to, mean, why });
    g.level = to;
    cool = 450; // the step itself costs a frame or two
    frames = [];
    span = 0;
  }

  // leave the next while out of the reckoning (the page calls this when the window changes)
  g.rest = (ms = 600) => { frames = []; span = 0; mild = 0; cool = Math.max(cool, ms); };

  g.feed = (ms, { hold = false, cut = false } = {}) => {
    if (g.want > g.level) settle(hold, cut, 'waited');
    if (!(ms > 0) || g.capped) return g.level;
    if (cool > 0) { cool -= ms; return g.level; }
    frames.push(ms);
    span += ms;
    if (!(span >= 750 && frames.length >= 5) && !(span >= 3000 && frames.length >= 3)) return g.level;

    // a stall or two in a stretch is not the machine being slow: the longest tenth is left out
    const sorted = frames.slice().sort((a, b) => a - b);
    sorted.length -= Math.max(1, Math.floor(sorted.length / 10));
    const mean = sorted.reduce((a, b) => a + b, 0) / sorted.length;
    const steady = sorted[sorted.length - 1] - sorted[0] < 0.35 * mean;
    frames = [];
    span = 0;
    if (g.want > g.level) return g.level; // a step is still waiting for its moment

    // did the last round of steps change anything?
    const round = tried[tried.length - 1];
    if (round && round.helped === undefined) round.helped = !(steady && Math.abs(mean - round.mean) < 0.03 * round.mean);
    if (tried.length === ROUNDS && tried.every((r) => r.helped === false)) {
      const back = tried[0].level;
      g.history.push({ from: g.level, to: back, mean: +mean.toFixed(1), why: 'capped' });
      g.level = back;
      g.want = back;
      g.capped = true;
      return g.level;
    }

    const over = mean / budget;
    if (over <= 1.1 || g.level >= last) { mild = 0; return g.level; }
    if (over < 1.5 && ++mild < 2) return g.level;
    mild = 0;
    tried.push({ level: g.level, mean });
    if (tried.length > ROUNDS) tried.shift();
    g.want = Math.min(last, g.level + (over >= 2.2 ? 3 : over >= 1.5 ? 2 : 1));
    settle(hold, cut, 'slow', +mean.toFixed(1));
    return g.level;
  };

  return g;
}
