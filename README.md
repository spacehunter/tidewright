# Tidewright

You are the Moon. Seen from above, the sea heaps up toward wherever you look.

This is step 1 of the game: a water toy of the first rock pool (scene 2 of the
storyboard in `docs/storyboard/`). One screen, no goal, no score, no menu.

## Play

- Move the mouse: the gold disc is your reflection on the water.
- Hold the left button (or Space): the sea heaps up under you. Drag and it follows.
- Let go: it slumps, runs outward as a wave and sloshes back.
- Carry the heap over the rock lip and it spills into the hollow. A hollow that fills comes alive.
- M mutes. R starts over.

Touch works the same way: press and drag.

## Run

It is static files with no build step. Serve the folder and open it:

```
npx serve .
```

Browsers do not load ES modules from `file://`, so the repository version needs that static
server. For a copy that runs by double-clicking, build the single file:

```
node tools/build-standalone.mjs        # writes dist/tidewright.html
```

That script bundles with esbuild, which `npx` fetches for the occasion; the game itself has
no dependencies to install. Add `--no-esbuild` to pack the same file with no tool at all.

Nothing is fetched from the network in either version. Sound starts only after the first click.

## How it is made

| File | What it does |
|---|---|
| `src/world.js` | Lays out the sea, the rock shelf and the hollows for the window's shape |
| `src/sim.js` | The sea: a shallow-water height field on a small grid, on the CPU |
| `src/shaders.js`, `src/render.js` | The chart look: bands of colour for height, ink lines, lace foam, the Moon |
| `src/input.js` | Pointer events and Space: one verb, hold to pull |
| `src/audio.js` | Sound synthesised from the water's motion (Web Audio, no files) |
| `src/main.js` | The loop that ties them together |
| `vendor/three/` | three.js r183, unmodified (MIT, see `docs/LICENSES.md`) |

The water obeys three rules, and everything on screen follows from them:

1. **It heaps toward you.** The Moon is a well in the sea's potential; the sea runs downhill
   into it. The pull holds the sea only, so water that has spilled onto the rock runs by its
   own weight and a hollow keeps what it catches.
2. **There is only so much of it.** Water only moves between neighbouring cells. Raise a heap
   and the far shore draws down.
3. **It remembers its own motion.** Flow has inertia: the sea overshoots, sloshes, and a heap
   let go in mid-stride runs on as a wave.

The numbers that set the feel are the `DEFAULTS` at the top of `src/sim.js`.

## Tools

None of these are needed to play. They need Node 20+, and the last two need Playwright
(set `PLAYWRIGHT` to its install path) and ffmpeg.

```
node tools/feel.mjs                       # the feel in numbers: rise time, lag, slosh, drawdown, fill times
node tools/build-standalone.mjs           # one self-contained HTML file (uses npx esbuild)
node tools/capture.mjs tour out.mp4       # film a recorded cursor path, frame-exact
node tools/verify.mjs http://localhost:3000 out/   # sizes, live resize, console, frame times
```
