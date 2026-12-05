# Powder Keg, phase 4b (graphics polish): results

Written by `tools/polish-results.mjs` on 2026-12-05 14:00 UTC. "Before" is the phase-4 build, measured again in the same run on the same machine; "after" is this build. Every command's full output is in `logs/`.

Steps not run again in this pass (their results are from the run before on this same build, minutes earlier): npm-test, jam, season-build, perf-standin-before, perf-standin-after, perf-mac-before, perf-mac-after, perf-webkit-before, perf-webkit-after, perf-software-before, perf-software-after, perf-pixel-before, perf-pixel-after, standin-noon-before-1, standin-noon-after-1, standin-noon-before-2, standin-noon-after-2, standin-noon-before-3, standin-noon-after-3, standin-noon-before-4, standin-noon-after-4, standin-noon-before-5, standin-noon-after-5, standin-noon-before-6, standin-noon-after-6, standin-noon-before-7, standin-noon-after-7, standin-noon-before-8, standin-noon-after-8, standin-noon-before-9, standin-noon-after-9, standin-noon-before-10, standin-noon-after-10, timing.

## In short (round 2)

- **The four checks pass** on the built game: `npm test` (97 of 97), `test/e2e/jam.mjs --build dist/jam` (10 parts), `test/e2e/season.mjs --build dist/jam` (35 parts), `tools/perf.mjs` on every machine phase 4 measured.
- **Software GL (no graphics card) is back, and past phase 4.** At the same foot of the quality ladder (step 11, drawn at 0.45x): title 60 fps (phase 4: 57), a dawn 60 (41), the noon slide 36 (32), the night storm 54 (41). A second pair gave 58 / 60 / 38 / 59 against 57 / 38 / 31 / 38. Round 1 had 26 fps on the title and 15 in the noon slide. What did it: on such a machine the people, the chalets and every round part are built of few triangles, the mountain is lit plainly with its colour and its haze worked out at the corners of its triangles, the cloud takes one look-up and two billows in three.
- **Laptop stand-in (Chrome slowed 4x, 3840x2160): 60 fps with no late frame in the title, a dawn and the night storm. In the noon slide it is level with phase 4: of 19 paired runs each, 12 had no late frame in this build and 12 in phase 4; the late frames in all were 11 in this build and 16 in phase 4.** Every one of the 19 pairs is below. Zero late frames in every run was not reached by either build: this Mac is shared with other tasks, and a stray 33 ms frame lands in either build when they are busy. When the Mac was quieter (8 pairs) phase 4 was clean in 8 and this build in 6, with one 33 ms frame in each of the other two; when it was busier (10 pairs) this build was clean in 6 and phase 4 in 4.
- What was changed for the stand-in, and what each was measured to do: no picture larger than 5.2 million pixels is drawn, so a 4K window is drawn at four fifths (the graphics card's time for a frame before the slide 6.5 → 3.8 ms; inside the cloud 7.2 ms, the same as phase 4); the canvas is not smoothed a second time where `post.js` smooths the scene (0.5 to 1.1 ms a frame at 4K); the result card is filled while the view comes back and not in the frame it shows (that frame's work on the slowed processor 23.8 → 14 ms); the title's spark turns only on the title; every buffer is drawn once in the warm-up.
- What the profiles say about the late frames that remain: the script's time for a frame through the slide is the same in both builds (median 1.4 ms on the slowed processor in both; the rare long frames, 14 to 20 ms, come in both and in clusters in which every part of the frame is slow at once, which is the machine and not the game); after the slide's first frame no shader is built, no buffer made and no texture sent; the garbage collector's pauses are 1 to 4 ms on the slowed processor in both builds (one of 65 ms was seen once in this build, while the Mac's load average was 11).
- **The noon slide and the near miss at the lift are timed exactly as in phase 4** (every moment in the table below is the same to the last digit).
- **The build is still `dist/jam/` with `index.html` at its root and no request to any other host**; 961 kB (305 kB gzipped), 55 kB more than phase 4.
- Pixel: 60 fps with no late frame in all four parts, as phase 4. Mac Chrome at 1080p: the same. WebKit: no worse than phase 4 (it drops a few frames in both).
- The first playable frame comes about 0.15 s later (764 against 591 ms on the stand-in, 263 against 199 ms on the Mac): the slide is rehearsed once, unseen, while the page loads, so that its first frames in play are not late.

## The four checks, on the built game

| Check | Command | Result |
|---|---|---|
| build | `node tools/build.mjs` | **pass** |
| npm-test | `npm test --silent` | **pass** (9 s) |
| jam | `node test/e2e/jam.mjs --build dist/jam` | **pass** (257 s) |
| season-build | `node test/e2e/season.mjs --build dist/jam --browser chrome` | **pass** (1801 s) |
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
# duration_ms 9125.612709
```
</details>

<details><summary>jam: last lines</summary>

```
  - all 12 steps of the ladder draw at 1920x1080: from 1x with shadows every frame to 0.45x with none
  - the near miss at the lift (Dawn 7 of the planner2 player: 6 cells die one cell above it) with every frame reported as 45 ms: 4 quiet steps were taken while it was watched, 1 that can be seen were taken under the white of the cut and 0 after the camera was back above; none in view. It ended on step 5 of 11.
  - the same moment of the near miss drawn at each step and compared (mean difference of 255 per pixel, at 960x540): quiet steps change the picture by at most 0.357; a tenth of a second of the slide's own motion changes it by 9.968; the steps that can be seen change it by 0, 0.044, 0, 0.431, 0.365 and are never taken in view
longframes: ok (1 checks, 36 s)
  - 29 noon slides of the first season and of seeds 2 and 13, each stepped in frames of 0.1 s and of 0.4 s: all 58 reach their result with the season the rules give
bot: ok (1 checks, 4.8 s)
  - pressing only Enter, Space and the arrow keys from the first screen: in Dawn 1 after 0.4 s, a charge fired after 3.9 s
all 10 parts passed in chrome; results and screenshots in dist/e2e-jam
```
</details>

<details><summary>season-build: last lines</summary>

```
frame rate at large-phone-430x932: 60 fps avg, 1% low 59.5, worst frame 16.8 ms over 17 s, drawn at 2x, first frame 236 ms  (ANGLE (Apple, ANGLE Metal Renderer: Apple M2 Max, Unspecified Version))
frame rate at desktop-1280x720: 60 fps avg, 1% low 59.5, worst frame 16.8 ms over 17 s, drawn at 1x, first frame 243 ms  (ANGLE (Apple, ANGLE Metal Renderer: Apple M2 Max, Unspecified Version))
frame rate at desktop-1920x1080: 59.9 fps avg, 1% low 50.5, worst frame 50 ms over 17 s, drawn at 1x, first frame 236 ms  (ANGLE (Apple, ANGLE Metal Renderer: Apple M2 Max, Unspecified Version))
frame rate at laptop-1366x768: 60 fps avg, 1% low 59.5, worst frame 16.8 ms over 17 s, drawn at 1x, first frame 237 ms  (ANGLE (Apple, ANGLE Metal Renderer: Apple M2 Max, Unspecified Version))
frame rate at desktop-2560x1440: 60 fps avg, 1% low 59.5, worst frame 16.8 ms over 17 s, drawn at 1x, first frame 269 ms  (ANGLE (Apple, ANGLE Metal Renderer: Apple M2 Max, Unspecified Version))
frame rate at small-window-1024x640: 60 fps avg, 1% low 59.5, worst frame 16.8 ms over 17 s, drawn at 1x, first frame 228 ms  (ANGLE (Apple, ANGLE Metal Renderer: Apple M2 Max, Unspecified Version))
frame rate at ultrawide-3440x1440: 60 fps avg, 1% low 59.5, worst frame 16.8 ms over 17 s, drawn at 1x, first frame 239 ms  (ANGLE (Apple, ANGLE Metal Renderer: Apple M2 Max, Unspecified Version))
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
|  | dawn | 60 (59.5), 0 late of 180 | 60 (59.5), 0 late of 180 |
|  | noon slide | 59.6 (36.5), 3 late of 1018 | 59.9 (54.6), 1 late of 1021 |
|  | night storm | 60 (59.5), 0 late of 557 | 60 (59.5), 0 late of 556 |
|  | first playable frame; quality in the noon slide | 591 ms; step 0 of 11 | 764 ms; step 0 of 11 |
| Mac, Chrome, 1920x1080 | title | 60 (59.5), 0 late of 360 | 60 (59.5), 0 late of 360 |
|  | dawn | 60 (59.5), 0 late of 180 | 60 (59.5), 0 late of 180 |
|  | noon slide | 60 (59.5), 0 late of 1030 | 60 (59.5), 0 late of 1032 |
|  | night storm | 60 (59.5), 0 late of 546 | 60 (59.5), 0 late of 546 |
|  | first playable frame; quality in the noon slide | 199 ms; step 0 of 11 | 263 ms; step 0 of 11 |
| Mac, WebKit, 1920x1080 | title | 60 (51.9), 1 late of 360 | 59.9 (40), 2 late of 360 |
|  | dawn | 60 (44.4), 1 late of 180 | 60 (48.8), 1 late of 180 |
|  | noon slide | 59.9 (43.7), 6 late of 1029 | 59.9 (43.3), 7 late of 1030 |
|  | night storm | 59.9 (41.7), 3 late of 547 | 60 (52.6), 0 late of 546 |
|  | first playable frame; quality in the noon slide | 203 ms; step 0 of 11 | 269 ms; step 0 of 11 |
| Software GL (no graphics card), 1920x1080 | title | 56.8 (29.9), 19 late of 342 | 60 (59.5), 0 late of 360 |
|  | dawn | 40.9 (1.8), 3 late of 137 | 60 (59.5), 0 late of 180 |
|  | noon slide | 32.3 (6.9), 286 late of 635 | 36.2 (7.5), 262 late of 679 |
|  | night storm | 40.7 (17.1), 172 late of 377 | 54.4 (20), 46 late of 508 |
|  | first playable frame; quality in the noon slide | 3467 ms; step 11 of 11 | 3413 ms; step 11 of 11 |
| Pixel (Chrome on Android over adb) | title | 59.9 (56.8), 0 late of 361 | 60 (58.7), 0 late of 360 |
|  | dawn | 59.9 (58.1), 0 late of 181 | 59.9 (58.1), 0 late of 181 |
|  | noon slide | 59.9 (57.8), 0 late of 1023 | 60 (58), 0 late of 1022 |
|  | night storm | 59.9 (57.6), 0 late of 557 | 60 (58.5), 0 late of 557 |
|  | first playable frame; quality in the noon slide | 520 ms; step 0 of 15 | 665 ms; step 0 of 15 |

**Laptop stand-in, noon slide, after: 59.9 fps, 1 late frames.** Before: 59.6 fps, 3 late frames.

- long frames in noon slide: 33 ms at 6.55 s (noon, slide 1.92 s)

### The stand-in's noon slide, measured 10 times more

The stand-in is Chrome slowed four times over at 3840x2160, so whatever else the Mac is doing at that moment (other tasks run on it) shows as a stray late frame in either build. Before each run the tool waits, two minutes at most, for other programs to be quiet, and names any that were not. Each line is one more run of `tools/perf.mjs --size 3840x2160 --cpu 4 --only noon`, phase 4 and this build in turn.

| Run | Phase 4 | This build |
|---|---|---|
| 1 | 60 fps (1% low 59.5), 0 late, worst 16.8 ms | 60 fps (1% low 59.5), 0 late, worst 16.8 ms |
| 2 | 60 fps (1% low 59.5), 0 late, worst 16.8 ms | 59.8 fps (1% low 43.8), 1 late, worst 83.4 ms |
| 3 | 60 fps (1% low 59.5), 0 late, worst 16.8 ms | 60 fps (1% low 59.5), 0 late, worst 16.8 ms |
| 4 | 60 fps (1% low 59.5), 0 late, worst 16.8 ms | 60 fps (1% low 59.5), 0 late, worst 16.8 ms |
| 5 | 59.4 fps (1% low 31.3), 4 late, worst 100 ms | 60 fps (1% low 59.5), 0 late, worst 16.8 ms |
| 6 | 59.8 fps (1% low 43.8), 3 late, worst 50 ms | 59.8 fps (1% low 46.9), 1 late, worst 66.7 ms |
| 7 | 59.9 fps (1% low 54.6), 1 late, worst 33.4 ms | 60 fps (1% low 59.5), 0 late, worst 16.8 ms |
| 8 | 59.8 fps (1% low 46.9), 3 late, worst 33.3 ms | 60 fps (1% low 59.5), 0 late, worst 16.8 ms |
| 9 | 59.7 fps (1% low 41), 1 late, worst 100 ms | 59.6 fps (1% low 36.5), 3 late, worst 100 ms |
| 10 | 59.9 fps (1% low 54.6), 1 late, worst 33.3 ms | 59.8 fps (1% low 43.8), 3 late, worst 50 ms |

Runs with no late frame: phase 4 4 of 10, this build 6 of 10.

### An earlier series the same morning, on a quieter Mac (load average about 3)

Eight more pairs of `tools/perf.mjs --size 3840x2160 --cpu 4 --only noon`, this build and phase 4 in turn, taken an hour before the table above while fewer other tasks were running. Kept here so that every paired trial of the round is on the page.

| Run | Phase 4 | This build |
|---|---|---|
| 1 | 60 fps (1% low 59.5), 0 late, worst 16.8 ms | 60 fps (1% low 59.5), 0 late, worst 16.8 ms |
| 2 | 60 fps (1% low 59.5), 0 late, worst 16.8 ms | 60 fps (1% low 59.5), 0 late, worst 16.8 ms |
| 3 | 60 fps (1% low 59.5), 0 late, worst 16.8 ms | 59.9 fps (1% low 54.6), 1 late, worst 33.4 ms (33 ms at 6.82 s (noon, slide 2.07 s)) |
| 4 | 60 fps (1% low 59.5), 0 late, worst 16.8 ms | 60 fps (1% low 59.5), 0 late, worst 16.8 ms |
| 5 | 60 fps (1% low 59.5), 0 late, worst 16.8 ms | 60 fps (1% low 59.5), 0 late, worst 16.8 ms |
| 6 | 60 fps (1% low 59.5), 0 late, worst 16.8 ms | 60 fps (1% low 59.5), 0 late, worst 16.8 ms |
| 7 | 60 fps (1% low 59.5), 0 late, worst 16.8 ms | 59.9 fps (1% low 54.6), 1 late, worst 33.4 ms (33 ms at 11.28 s (noon, slide 5.94 s)) |
| 8 | 60 fps (1% low 59.5), 0 late, worst 16.8 ms | 60 fps (1% low 59.5), 0 late, worst 16.8 ms |

Runs with no late frame: phase 4 8 of 8, this build 6 of 8.

**All 19 paired runs of the round together** (the full run in the table at the top, the ten above and these eight): phase 4 ran the noon slide with no late frame in 12 of 19 and had 16 late frames in all; this build in 12 of 19 with 11 late frames in all. Each late frame is one or a few missed screen refreshes out of about 1,020.

### Software GL, a second pair

The same command once more for each build (`tools/perf.mjs --angle swiftshader --size 1920x1080`), because this is the number the last round got wrong:

| Build | Title | Dawn | Noon slide | Night storm |
|---|---|---|---|---|
| This build | 57.8 fps (1% low 17.1) | 60 fps (1% low 59.5) | 37.7 fps (1% low 7.9) | 58.7 fps (1% low 22.5) |
| Phase 4 | 56.7 fps (1% low 26.6) | 37.6 fps (1% low 1.8) | 31.2 fps (1% low 5.4) | 38.1 fps (1% low 11.4) |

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
| about.made | 2026-12-05T04:02:08.579Z | 2026-12-05T13:48:29.254Z **(differs)** |
| about.browser | Google Chrome 158.0.8127.108 | Google Chrome 158.0.8127.108 |
| about.gl | ANGLE (Apple, ANGLE Metal Renderer: Apple M2 Max, Unspecified Version) | ANGLE (Apple, ANGLE Metal Renderer: Apple M2 Max, Unspecified Version) |
| about.quality | 0 | 0 |

## The build folder

| File | Size | Gzipped | Phase 4 |
|---|---|---|---|
| LICENSES.txt | 6.7 kB | 2.7 kB | 11.4 kB |
| game.js | 853.7 kB | 250.8 kB | 777.9 kB |
| index.html | 19.3 kB | 5.6 kB | 8.5 kB |
| style.css | 80.9 kB | 45.8 kB | 107.9 kB |
| **total (page weight)** | **960.5 kB** | **304.9 kB** | 905.7 kB |

- `index.html` at the root of `dist/jam/`: **yes**.
- Addresses of other hosts that the page could fetch from: **none** (and `test/e2e/jam.mjs` "offline" watches every request the running game makes: none leaves the folder).
- The single-file game, `dist/powder-keg-avalanche.html`: 944.2 kB.
- The upload, `dist/powder-keg-jam.zip`: 304.6 kB.
