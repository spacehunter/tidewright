# Powder Keg, phase 4b (graphics polish): results

Written by `tools/polish-results.mjs` on 2026-12-05 09:23 UTC. "Before" is the phase-4 build, measured again in the same run on the same machine; "after" is this build. Every command's full output is in `logs/`.

## In short

- **The four checks pass** on the built game: `npm test` (97 of 97), `test/e2e/jam.mjs --build dist/jam` (10 parts), `test/e2e/season.mjs --build dist/jam` (35 parts), `tools/perf.mjs` on every machine phase 4 measured.
- **Laptop stand-in (Chrome slowed 4x at 3840x2160): 60 fps with no late frame in the title, a dawn, the biggest noon slide and the night storm.** Phase 4 in the same run: 60 fps, no late frame in the noon slide.
- **The noon slide and the near miss at the lift are timed exactly as in phase 4** (every moment in the table below is the same to the last digit).
- **The build is still `dist/jam/` with `index.html` at its root and no request to any other host**; 951 kB (302 kB gzipped), 45 kB more than phase 4.
- Pixel: 60 fps with no late frame in all four parts, as phase 4. Mac Chrome at 1080p: the same. WebKit: no worse than phase 4 (it drops a few frames in both).
- **What got worse: a machine with no graphics card.** Software GL draws the new look at 26 fps on the title and 15 fps in the noon slide; phase 4, which drew plain materials, ran at 51 and 30 there. Such a machine is given a lean build of the new materials (it was 14 and 6 fps before that), and starts and stays at the foot of the quality ladder as before. Getting it back to phase 4's rate would mean a second, plain set of materials for it.
- The first playable frame comes about 0.1 s later on every machine (769 against 628 ms on the stand-in): the slide is rehearsed once, unseen, while the page loads, so that its first frames in play are not late.

## The four checks, on the built game

| Check | Command | Result |
|---|---|---|
| build | `node tools/build.mjs` | **pass** |
| npm-test | `npm test --silent` | **pass** (9 s) |
| jam | `node test/e2e/jam.mjs --build dist/jam` | **pass** (261 s) |
| season-build | `node test/e2e/season.mjs --build dist/jam --browser chrome` | **pass** (1795 s) |
| perf | `node tools/perf.mjs --root dist/jam … (each machine below)` | **pass** |
| timing | `node tools/polish-timing.mjs --root dist/jam --out dist/polish/timing.json --compare tools/polish-timing-phase4.json` | **pass** (8 s) |

<details><summary>npm-test: last lines</summary>

```
# tests 97
# suites 0
# pass 97
# fail 0
# cancelled 0
# skipped 0
# todo 0
# duration_ms 8895.753125
```
</details>

<details><summary>jam: last lines</summary>

```
  - all 12 steps of the ladder draw at 1920x1080: from 1x with shadows every frame to 0.45x with none
  - the near miss at the lift (Dawn 7 of the planner2 player: 6 cells die one cell above it) with every frame reported as 45 ms: 4 quiet steps were taken while it was watched, 1 that can be seen were taken under the white of the cut and 0 after the camera was back above; none in view. It ended on step 5 of 11.
  - the same moment of the near miss drawn at each step and compared (mean difference of 255 per pixel, at 960x540): quiet steps change the picture by at most 0.345; a tenth of a second of the slide's own motion changes it by 10.637; the steps that can be seen change it by 0, 0.031, 0, 0.283, 0.354 and are never taken in view
longframes: ok (1 checks, 39.9 s)
  - 29 noon slides of the first season and of seeds 2 and 13, each stepped in frames of 0.1 s and of 0.4 s: all 58 reach their result with the season the rules give
bot: ok (1 checks, 4.8 s)
  - pressing only Enter, Space and the arrow keys from the first screen: in Dawn 1 after 0.4 s, a charge fired after 4.0 s
all 10 parts passed in chrome; results and screenshots in dist/e2e-jam
```
</details>

<details><summary>season-build: last lines</summary>

```
frame rate at large-phone-430x932: 60 fps avg, 1% low 59.5, worst frame 16.8 ms over 17 s, drawn at 2x, first frame 265 ms  (ANGLE (Apple, ANGLE Metal Renderer: Apple M2 Max, Unspecified Version))
frame rate at desktop-1280x720: 60 fps avg, 1% low 59.5, worst frame 16.8 ms over 17 s, drawn at 1x, first frame 228 ms  (ANGLE (Apple, ANGLE Metal Renderer: Apple M2 Max, Unspecified Version))
frame rate at desktop-1920x1080: 60 fps avg, 1% low 59.5, worst frame 16.8 ms over 17 s, drawn at 1x, first frame 249 ms  (ANGLE (Apple, ANGLE Metal Renderer: Apple M2 Max, Unspecified Version))
frame rate at laptop-1366x768: 59.9 fps avg, 1% low 54.6, worst frame 33.3 ms over 17 s, drawn at 1x, first frame 254 ms  (ANGLE (Apple, ANGLE Metal Renderer: Apple M2 Max, Unspecified Version))
frame rate at desktop-2560x1440: 60 fps avg, 1% low 59.5, worst frame 16.8 ms over 17 s, drawn at 1x, first frame 255 ms  (ANGLE (Apple, ANGLE Metal Renderer: Apple M2 Max, Unspecified Version))
frame rate at small-window-1024x640: 60 fps avg, 1% low 59.5, worst frame 16.8 ms over 17 s, drawn at 1x, first frame 220 ms  (ANGLE (Apple, ANGLE Metal Renderer: Apple M2 Max, Unspecified Version))
frame rate at ultrawide-3440x1440: 59.9 fps avg, 1% low 54.6, worst frame 33.3 ms over 17 s, drawn at 1x, first frame 286 ms  (ANGLE (Apple, ANGLE Metal Renderer: Apple M2 Max, Unspecified Version))
all 35 parts passed; screenshots and results in dist/e2e-season
```
</details>

<details><summary>timing: last lines</summary>

```
near miss: Dawn 12, charge C4, then Noon: 15 cells slide, stopping at B6, C6, E6, A7, D7 (the lift tower is B7, the lodge C7); runs open none, income 0
GL: ANGLE (Apple, ANGLE Metal Renderer: Apple M2 Max, Unspecified Version); quality level 0 of 11
noon: the sun at noon 2.8 s after the press, the slide from 4.1667 to 11.3 (428 frames, its own clock to 6.0967), watched from the valley 4.1667 to 17.75, white from 8.7167, the cut at 11.6, lift down null, result at 17.75; plan: 38 events, end 6.0511
charge B1 on Dawn 2 (takes the tower): the slide from 0.1333 to 7.35, watched 0.1333 to 14.7, the cut at 7.5833, lift down 5.15, back at 14.7
dist/polish/timing.json
timing identical to tools/polish-timing-phase4.json
```
</details>

## Frame rate (tools/perf.mjs)

Late = frames over 20 ms. The noon slide is the season's biggest (the thaw brings down 16 cells).

| Machine | Part | Before: fps (1% low), late | After: fps (1% low), late |
|---|---|---|---|
| Laptop stand-in: Chrome slowed 4x, 3840x2160 window at 1x | title | 60 (59.5), 0 late of 360 | 60 (59.5), 0 late of 360 |
|  | dawn | 59.7 (39.9), 1 late of 179 | 60 (59.5), 0 late of 180 |
|  | noon slide | 60 (59.5), 0 late of 1024 | 60 (59.5), 0 late of 1024 |
|  | night storm | 59.9 (51.2), 1 late of 557 | 60 (59.5), 0 late of 557 |
|  | first playable frame; quality in the noon slide | 628 ms; step 0 of 11 | 769 ms; step 0 of 11 |
| Mac, Chrome, 1920x1080 | title | 60 (59.5), 0 late of 360 | 60 (59.5), 0 late of 360 |
|  | dawn | 60 (59.5), 0 late of 181 | 60 (59.5), 0 late of 180 |
|  | noon slide | 60 (59.5), 0 late of 1030 | 60 (59.5), 0 late of 1030 |
|  | night storm | 60 (59.5), 0 late of 547 | 60 (59.5), 0 late of 547 |
|  | first playable frame; quality in the noon slide | 195 ms; step 0 of 11 | 275 ms; step 0 of 11 |
| Mac, WebKit, 1920x1080 | title | 59.8 (35.1), 3 late of 359 | 60 (52.6), 0 late of 360 |
|  | dawn | 60 (40.8), 1 late of 180 | 60 (47.6), 1 late of 181 |
|  | noon slide | 59.9 (45.3), 5 late of 1030 | 59.9 (42.1), 4 late of 1029 |
|  | night storm | 60 (44.1), 3 late of 546 | 59.9 (46.9), 1 late of 546 |
|  | first playable frame; quality in the noon slide | 224 ms; step 0 of 11 | 226 ms; step 0 of 11 |
| Software GL (no graphics card), 1920x1080 | title | 50.9 (15), 45 late of 306 | 25.9 (20), 155 late of 155 |
|  | dawn | 35.9 (1.8), 17 late of 121 | 26.7 (20), 80 late of 80 |
|  | noon slide | 29.7 (4.6), 305 late of 609 | 15.5 (3.9), 387 late of 390 |
|  | night storm | 39.8 (14.1), 180 late of 372 | 16.1 (8), 192 late of 192 |
|  | first playable frame; quality in the noon slide | 3307 ms; step 11 of 11 | 3559 ms; step 11 of 11 |
| Pixel (Chrome on Android over adb) | title | 60 (58.5), 0 late of 360 | 60 (58.1), 0 late of 360 |
|  | dawn | 60 (58.8), 0 late of 181 | 60 (58), 0 late of 180 |
|  | noon slide | 60 (57.5), 0 late of 1023 | 60 (58), 0 late of 1022 |
|  | night storm | 60 (58), 0 late of 557 | 60 (58.5), 0 late of 557 |
|  | first playable frame; quality in the noon slide | 490 ms; step 0 of 15 | 621 ms; step 0 of 15 |

**Laptop stand-in, noon slide, after: 60 fps, 0 late frames.** Before: 60 fps, 0 late frames.


### The stand-in's noon slide, measured 5 times more

The stand-in is Chrome slowed four times over at 3840x2160, so whatever else the Mac is doing at that moment (other tasks run on it) shows as a stray late frame in either build. Before each run the tool waits, two minutes at most, for other programs to be quiet, and names any that were not. Each line is one more run of `tools/perf.mjs --size 3840x2160 --cpu 4 --only noon`, phase 4 and this build in turn.

| Run | Phase 4 | This build |
|---|---|---|
| 1 | 60 fps (1% low 59.5), 0 late, worst 16.8 ms | 60 fps (1% low 59.5), 0 late, worst 16.8 ms |
| 2 | 59.9 fps (1% low 54.6), 1 late, worst 33.3 ms | 59.8 fps (1% low 46.9), 3 late, worst 33.4 ms |
| 3 | 59.9 fps (1% low 54.6), 1 late, worst 33.4 ms | 60 fps (1% low 59.5), 0 late, worst 16.8 ms |
| 4 | 60 fps (1% low 59.5), 0 late, worst 16.8 ms | 59.9 fps (1% low 54.6), 1 late, worst 33.3 ms |
| 5 | 59.9 fps (1% low 50.5), 2 late, worst 33.3 ms | 60 fps (1% low 59.5), 0 late, worst 16.8 ms |

Runs with no late frame: phase 4 2 of 5, this build 3 of 5.

## The noon slide and the near miss: timing against phase 4

`tools/polish-timing.mjs` steps the game's own clock a sixtieth of a second at a time through the biggest noon near miss and a staged charge at the lift, and records when each thing happens. **Identical to phase 4.**

| Moment | Phase 4 | Now |
|---|---|---|
| tool | tools/polish-timing.mjs | tools/polish-timing.mjs |
| step | 1/60 s | 1/60 s |
| scenario.dawn | 12 | 12 |
| scenario.shots | 1 entries | 1 entries |
| scenario.mass | 15 | 15 |
| scenario.stops | 5 entries | 5 entries |
| noon.noon | 2.8 | 2.8 |
| noon.slideStart | 4.1667 | 4.1667 |
| noon.slideEnd | 11.3 | 11.3 |
| noon.slide.time | 428 entries | 428 entries |
| noon.slide.scale | 428 entries | 428 entries |
| noon.watching.from | 4.1667 | 4.1667 |
| noon.watching.to | 17.75 | 17.75 |
| noon.whiteFrom | 8.7167 | 8.7167 |
| noon.white | 316 entries | 316 entries |
| noon.cut | 11.6 | 11.6 |
| noon.liftDown | null | null |
| noon.result | 17.75 | 17.75 |
| noon.back | 17.75 | 17.75 |
| noon.frames | 1065 | 1065 |
| noon.plan.events | 38 entries | 38 entries |
| noon.plan.end | 6.0511 | 6.0511 |
| charge.dawn | 2 | 2 |
| charge.cell | B1 | B1 |
| charge.noon | null | null |
| charge.slideStart | 0.1333 | 0.1333 |
| charge.slideEnd | 7.35 | 7.35 |
| charge.slide.time | 433 entries | 433 entries |
| charge.slide.scale | 433 entries | 433 entries |
| charge.watching.from | 0.1333 | 0.1333 |
| charge.watching.to | 14.7 | 14.7 |
| charge.whiteFrom | 5.5667 | 5.5667 |
| charge.white | 240 entries | 240 entries |
| charge.cut | 7.5833 | 7.5833 |
| charge.liftDown | 5.15 | 5.15 |
| charge.result | null | null |
| charge.back | 14.7 | 14.7 |
| charge.frames | 882 | 882 |
| charge.plan.events | 12 entries | 12 entries |
| charge.plan.end | 5.989 | 5.989 |
| about.build | phase 4: the build of 36b8ee6 (PR #7's head), npm run build | dist/jam **(differs)** |
| about.made | 2026-12-05T04:02:08.579Z | 2026-12-05T09:23:31.909Z **(differs)** |
| about.browser | Google Chrome 158.0.8127.108 | Google Chrome 158.0.8127.108 |
| about.gl | ANGLE (Apple, ANGLE Metal Renderer: Apple M2 Max, Unspecified Version) | ANGLE (Apple, ANGLE Metal Renderer: Apple M2 Max, Unspecified Version) |
| about.quality | 0 | 0 |

## The build folder

| File | Size | Gzipped | Phase 4 |
|---|---|---|---|
| LICENSES.txt | 6.7 kB | 2.7 kB | 11.4 kB |
| game.js | 844.2 kB | 248.0 kB | 777.9 kB |
| index.html | 19.3 kB | 5.6 kB | 8.5 kB |
| style.css | 80.8 kB | 45.8 kB | 107.9 kB |
| **total (page weight)** | **951.0 kB** | **302.0 kB** | 905.7 kB |

- `index.html` at the root of `dist/jam/`: **yes**.
- Addresses of other hosts that the page could fetch from: **none** (and `test/e2e/jam.mjs` "offline" watches every request the running game makes: none leaves the folder).
- The single-file game, `dist/powder-keg-avalanche.html`: 934.9 kB.
- The upload, `dist/powder-keg-jam.zip`: 301.7 kB.
