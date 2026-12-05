# Powder Keg phase 4: results

Phase 4 of the [build plan](PLAN.md): performance and jam compliance. The rules, the boards, the seeds, the scoring and the story are untouched (`src/` has no changes in this phase), and the noon slide and the near miss at the lift play the same sequence with the same timings. What changed is how fast and how reliably the game runs, and what is uploaded.

The jam's requirements, line by line, are in [JAM-CHECKLIST.md](JAM-CHECKLIST.md): every line that can be checked before an upload passes.

## In short

| | Phase 3 | Phase 4 |
| --- | --- | --- |
| What is uploaded | the repository's `avalanche/` page, unminified: 31 files, 1,211 kB (381 kB gzipped) | `dist/jam/` from `npm run build`: 4 files, 884 kB (292 kB gzipped; the ZIP is 292 kB), nothing fetched, no source maps, `LICENSES.txt` inside |
| First frame, cold, Chrome on the Mac at 1920x1080 | 287 ms | 195 ms |
| Frame rate through the biggest noon slide, Mac, Chrome and WebKit | 60 fps | 60 fps |
| The same on the laptop stand-in (Chrome slowed 4x, 3840x2160 window) | 60 fps, one late frame (33 ms) as the slide starts, one in the night; first frame 652 ms | 60 fps, no late frame in the slide or the night; first frame 593 ms |
| The same with no graphics card at all (software GL, 1920x1080) | 7.6 fps (title 17 fps) | 33 fps (title 60 fps), a median frame of 16.7 ms, drawn at 0.45x |
| A real phone (Pixel 10 Pro Fold, Chrome) | 60 fps, first frame 612 ms | 60 fps, first frame 483 ms |
| Where storage is refused (a sandboxed frame) | played, but the fonts failed and a typed seed did nothing | plays, in its own lettering, says once that it cannot save, seeds work |
| A slide that ends during a very long frame | the noon never reached its result (seed 2, Dawn 7, at frames of 0.1 s) | reaches it at any frame length |
| Unit tests | 86 pass | 97 pass (the same 86, 11 for the quality ladder) |
| Seasons played through the page by bots | 15, in Chromium, on the source | the same 15 and the title and menus, on the built folder, in Chrome and in WebKit |
| Console errors and WebGL warnings | 0 in the test's Chromium; Google Chrome itself logged a 404 for a missing icon on every load | 0 in Google Chrome and in WebKit |

The honest headline: on every real machine that was to hand, phase 3 already ran at sixty frames a second. The Mac is fast, the Pixel is fast, and Chrome slowed four times with a 4K window is still not slow enough to trouble it: the whole scene costs 1.4 to 5 ms a frame at 1080p. So the frame-rate work went where a weak machine would really hurt (no graphics card: 8 fps to 33 on the slide and 60 on the title), into the stalls that were there on any machine (the frame a slide starts in, the frame the result comes in on), into a quality governor that is exercised by tests because no real device here needs it, and into load time and size.

## 1. The build folder

`npm run build` (`tools/build.mjs`, esbuild as the only development dependency; the source stays build-free ES modules):

| File | Size | Gzipped | What |
| --- | --- | --- | --- |
| `index.html` | 8.3 kB | 2.8 kB | the page, comments and indentation removed |
| `game.js` | 759.6 kB | 218.0 kB | one minified classic script: the game (190 kB) and three.js r184 (570 kB, what the game uses of it) |
| `style.css` | 105.3 kB | 68.4 kB | the styles, minified, with the three fonts inside as data (62 kB of fonts) |
| `LICENSES.txt` | 11.2 kB | 2.7 kB | credits, what ships and what does not, and the three licences in full |
| **4 files** | **884.4 kB** | **291.9 kB** | ZIP: 292.2 kB |

- **Before the first frame** the page loads `index.html`, `style.css` and `game.js`: 873 kB, 289 kB gzipped. After it, nothing: the game makes no request at all.
- The build stops if a built file points outside the folder, names a source map, contains `../`, or if anything but those four files is in the folder.
- The script is a classic script, not a module, and the fonts are inside the stylesheet, so the folder also runs opened straight from a disk and inside a sandboxed frame, where module scripts and font files are cross-origin requests and are refused.
- The same build as one file is `dist/powder-keg-avalanche.html` (867 kB, 288 kB gzipped).
- Tried and dropped: bundling three.js from its source instead of the vendored minified module saved 12 kB of 760. Not worth a second copy of the library in the repository.

## 2. Performance, measured

All numbers are from `tools/perf.mjs` on the served folder: three cold loads (a new browser each, cache off), then six seconds of the title, three of a dawn, the biggest noon slide of the first season from the press of Noon to the result (the thaw of Dawn 12: sixteen cells into the lodge), and the night of the dump from the result to the next dawn. "Before" is phase 3's page at its last commit; "after" is the built folder. Frame times are the gaps between animation frames as the page sees them; a display here refreshes sixty times a second, so 16.7 ms is a frame on time and 33 ms is one missed.

| Machine |  | First frame, cold (three loads) | Title, 6 s | A dawn, 3 s | Biggest noon slide | Night storm | Quality during the slide |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Mac, Google Chrome 158 (M2 Max, Metal), 1920x1080 | before | 287 ms (343 / 287 / 273) | 60 fps, no late frame | 60 fps, no late frame | 60 fps, no late frame | 60 fps, no late frame | full |
|  | after | 195 ms (270 / 195 / 191) | 60 fps, no late frame | 60 fps, no late frame | 60 fps, no late frame | 60 fps, no late frame | step 0 of 11, 1x |
| Mac, WebKit (Safari's engine, "Apple GPU"), 1920x1080 | before | 246 ms (2133 / 246 / 244) | 60 fps, 1 late of 361, worst 21 ms | 60 fps, no late frame | 60 fps, 2 late of 1026, worst 109 ms | 60 fps, 4 late of 559, worst 56 ms | full |
|  | after | 183 ms (238 / 183 / 180) | 60 fps, 1 late of 360, worst 25 ms | 60 fps, 1 late of 181, worst 23 ms | 60 fps, 4 late of 1029, worst 48 ms | 60 fps, 3 late of 545, worst 38 ms | step 0 of 11, 1x |
| Laptop stand-in: Chrome slowed 4x, 3840x2160 window at 1x | before | 652 ms (652 / 645 / 662) | 60 fps, no late frame | 60 fps, no late frame | 60 fps, 1 late of 1024, worst 33 ms | 60 fps, 1 late of 557, worst 33 ms | full |
|  | after | 593 ms (593 / 606 / 590) | 60 fps, no late frame | 60 fps, no late frame | 60 fps, no late frame | 60 fps, no late frame | step 0 of 11, 1x |
| The same slowdown at 1920x1080 | before | 613 ms (640 / 613 / 608) | 60 fps, no late frame | 60 fps, no late frame | 60 fps, no late frame | 60 fps, no late frame | full |
|  | after | 554 ms (574 / 548 / 554) | 60 fps, no late frame | 60 fps, no late frame | 60 fps, no late frame | 60 fps, 1 late of 556, worst 33 ms | step 0 of 11, 1x |
| Harsher: Chrome slowed 4x, 7680x4320 window at 1x | before | not measured | 60 fps, no late frame | 60 fps, 1 late of 179, worst 33 ms | 60 fps, 5 late of 1030, worst 67 ms | 60 fps, no late frame | full |
|  | after | not measured | 60 fps, no late frame | 60 fps, no late frame | 60 fps, 5 late of 1018, worst 50 ms | 60 fps, no late frame | step 0 of 11, 1x |
| No graphics card: Chrome on software GL (SwiftShader), 1920x1080 | before | 4741 ms (4743 / 4741 / 4665) | 16.8 fps, 101 late of 101, worst 83 ms | 12.1 fps, 36 late of 36, worst 1100 ms | 7.6 fps, 343 late of 343, worst 467 ms | 10.8 fps, 185 late of 185, worst 167 ms | full |
|  | after | 3356 ms (3278 / 3356 / 3458) | 60 fps, 2 late of 358, worst 33 ms | 40.6 fps, 5 late of 140, worst 1050 ms | 33.2 fps, 286 late of 646, worst 250 ms | 40.5 fps, 171 late of 377, worst 83 ms | step 11 of 11, 0.45x |
| Pixel 10 Pro Fold, Chrome 158 (PowerVR), 851x720 at 2.44x, drawn 1702x1440 | before | 612 ms (612 / 613 / 559) | 60 fps, no late frame | 60 fps, no late frame | 60 fps, no late frame | 60 fps, no late frame | full |
|  | after | 483 ms (495 / 483 / 476) | 60 fps, no late frame | 60 fps, no late frame | 60 fps, no late frame | 60 fps, no late frame | step 0 of 15, 2x |

What the stand-ins are, plainly:

- **The laptop stand-in** is headless Google Chrome on this Mac (an M2 Max) with its processor slowed four times through DevTools and a 3840x2160 window drawn at 1x: four times the pixels of 1080p. It stands in for an integrated-graphics laptop: a slow processor and a graphics chip asked for a lot. It is not one. The M2 Max's GPU is not slowed by anything Chrome offers, and it draws this scene at 4K without effort.
- **Software GL** is Chrome with SwiftShader: no graphics card at all, everything drawn on the processor. It is far below any laptop a judge will use and is the floor, not the target.
- **WebKit** is Playwright's WebKit build, the engine Safari uses, headless. It is not Safari itself: agents may not drive Joe's own browsers.
- **The Pixel 10 Pro Fold** was to be the weak-GPU proxy. It is not weak: it holds sixty at 1702x1440.
- No ordinary Windows laptop with integrated graphics was available, and the jam does not name its test GPU. The first review's frame-rate line is the real answer.

### What was slow, and what was done

| What | Before | After | How |
| --- | --- | --- | --- |
| The first click or key | one frame of 150 to 170 ms inside the click that starts the season: the browser opening its audio device as the sound engine is made | the same 150 ms, but for a mouse it now falls on the press of the button, on the first screen, and the click that follows starts the sweep on time; with a key it is still the frame of the press | `main.js`: the engine is made on `pointerdown` for a mouse (`pointerup` for a finger, which a phone requires). It cannot be made before the first input: browsers forbid it, and Chrome logs a warning. Not fixed, moved. |
| First frame | 287 ms Chrome, 4.7 s software GL | 195 ms, 3.4 s | one script instead of 31 files; every shader handed to the driver at once and built side by side (`compileAsync`), with the first screen drawn as soon as its own are ready; the rest warmed behind it |
| The frame a noon slide starts in | 33 ms on the stand-in (the slide's whole path was planned in that frame) | on time: no late frame in the slide on the stand-in (0 of 1,022) | the plan is worked out in the stillness after Noon is pressed (the same moment in the sequence, 0.85 s before the cracks) |
| The frame the result comes in on | 9 to 34 ms of script on the stand-in (a full search of the dawn for "what it could have paid") | 3 to 5 ms | the search runs in the frame of the Noon press, while nothing moves |
| No graphics card | title 17 fps, slide 7.6 fps, 45 s to play a 17 s slide | title 60 fps, slide 33 fps with a median frame of 16.7 ms: the 17 s slide plays in 19.5 s | found out at start-up (`failIfMajorPerformanceCaveat`, the renderer's name); starts at the foot of the quality ladder: 0.45x pixels, no shadows, 40% powder, a quarter of the scenery trees |
| Quality dropping when it should not | one long frame (a tab coming back, the sound starting) could cost detail for the rest of the session | never on one frame | the governor below |
| A missing icon | a 404 in the console on every load | none | an inline icon |

### The quality governor

`avalanche/src/quality.js`, pure and unit-tested; `main.js` applies its steps.

- **The ladder** (12 steps on a 1x screen, 16 on a 2x one): pixel ratio down a quarter at a time to 1x; shadows redrawn every third frame; powder to 75%; clouds to half as many, larger billows; powder to 55%; pixels to 0.85x; shadows every sixth frame from a 512 map; half the scenery trees; pixels to 0.7x; no shadows; pixels to 0.55x and powder to 40%; pixels to 0.45x and a quarter of the trees.
- **When it steps.** It reads frame times in stretches of three quarters of a second, leaves out the longest tenth, and steps down when the rest ran more than a tenth over budget: at once if far over (two or three steps), on the second such stretch if near. It never steps back up.
- **What it ignores.** One long frame; a tab hidden and shown; a resize; the first second after a step. A browser that holds the page to a steady thirty frames a second (a phone saving its battery) looks exactly like a struggling machine by the clock, so when four rounds of steps have changed nothing it takes them back and leaves the picture whole.
- **Never during the near miss.** While a slide is watched from the valley only steps nobody can see are taken (fewer pixels, less new powder). A step that changes clouds, trees or shadows waits for the white of the cut inside the powder, or for the camera to be back above.
- **Checked** (`test/e2e/jam.mjs`, `quality`): with every frame of the near miss at the lift reported as 45 ms, four quiet steps were taken while it was watched, one visible step under the white of the cut, none in view. The same moment drawn at each step and compared pixel by pixel at 960x540: a quiet step changes the picture by at most 0.06 of 255 per pixel on average, where a tenth of a second of the slide's own motion changes it by 1.9.
- **On real hardware** it has nothing to do: the Mac, the stand-in and the Pixel all stayed on step 0. On software GL it starts at the foot and stays there.

## 3. Saving wherever the game is hosted

The page probes `localStorage` once as it starts (a write and a remove inside a `try`). If that fails, the season and the settings are kept in memory, the first screen says once "This page cannot save here: your season lasts until you close it.", and after that reads "In play:" where it would read "Saved:". Nothing throws and nothing waits.

Checked in Chrome and WebKit (`test/e2e/jam.mjs`, `storage`): outside a frame a charge survives a reload; inside `<iframe sandbox="allow-scripts">`, where even naming `localStorage` throws, a teaching dawn is played by mouse and keys, the settings change, the title screen and Continue work, and a winter is played by its seed; and with a storage whose every write is refused.

Two things were wrong in a sandboxed frame besides saving, and are fixed: the font files were refused (the page has no origin there, so they are cross-origin), and the two seed rows were forms, which such a frame never submits, so Play did nothing.

## 4. Desktop play as the reviewer meets it

`test/e2e/jam.mjs`, ten parts, all on the built folder, all passing in Google Chrome 158 and in WebKit:

| Part | What it shows |
| --- | --- |
| `offline` | Served with every other host unreachable, the page asks for its three files and nothing else. Opened from the disk with the network off, it plays, in its own lettering. |
| `storage` | Section 3. |
| `inputs` | The three teaching dawns, their Noons and the first night by mouse only, by keyboard only, and alternating; the page's season equals the rules' after every step. A click on any text or control outside the canvas leaves the arrow keys working; letters typed in the seed field stay in it. The right button, the middle button and the wheel fire nothing, scroll nothing and open no menu. |
| `sizes` | Loaded at the jam's five sizes and at 800x600 and 640x480: the picture fills the window, nothing scrolls, every control and all twenty start cells take a click. One page resized 63 times at seven moments (first screen, dawn, a charge's slide, mid-slide at noon from the valley, the result, the night, the next dawn) through 1366x768, 3440x1440, 320x240, 3840x480, 480x1600, 200x200, 1024x640, 2560x1440 and 1920x1080: the picture follows and the season ends as the rules say. |
| `zoom` | 80, 90, 100, 110, 125 and 150%. |
| `hidden` | Hidden, the sound engine is suspended; shown, it runs; the clock moved 0.7 s over 3.7 s away; the gap is not taken for a slow machine. |
| `sound` | No sound engine exists before the first key or click; it starts with either, and sounds at about -27 dBFS; M mutes it. |
| `quality` | Section 2. |
| `longframes` | See below. |
| `bot` | Pressing only Enter, Space and the arrows: in Dawn 1 after 0.4 s, a charge fired after 4.0 s. |

**A hang, found and fixed.** The whole-season run in WebKit stopped at a Noon that never ended. The staged noon slide waits for moments of the slide ("the front has reached the last cells"); a wait that began after the slide had already ended was never over, because a finished slide is no longer looked at. It needs frames long enough for the slide to end during the 0.9 s before that wait: frames of 0.1 s did it on seed 2's Dawn 7, which the tests reach at eight times speed, and a machine at ten frames a second would reach at normal speed. It was in phase 3; Chrome's timing had always just missed it. Now a wait on an ended slide is over at once, and `longframes` steps 30 noon slides (the first season by two players, seeds 2 and 13) in frames of 0.1 s and 0.4 s: all reach their result with the season the rules give.

## 5. Real devices

**Pixel 10 Pro Fold, Android 17, Chrome 158** (`test/e2e/android.mjs`: the phone's own taps over adb, the unfolded screen, 851x720 CSS pixels at 2.44x). All eleven checks pass:

| What | Result |
| --- | --- |
| Sound | No sound engine before the first tap; "running" after it. Home for 4 s: the page is hidden, the engine "suspended", the game's clock stands still; back in Chrome it is "running" again without a tap. |
| The address bar | The page starts 396 px down the screen, under the status bar and Chrome's bar; the picture fills all of it and nothing scrolls, so the bar never moves. Turned on its side and back in mid-dawn (883x689, then 851x720) the picture follows and all twenty start cells still take a tap. |
| Safe areas | Insets here are 0/0/32/0 px; every control of the first screen is inside them and at least 40 px in both directions. |
| Accidental zoom | A double tap and a pinch outwards leave the page at 1x. |
| Text selection | A 1.1 s press on the title selects nothing. |
| Pull to refresh | A fast pull down from the top neither reloads nor scrolls. |
| Play | Start to Dawn 1 in 0.5 s; four charges (a tap to look, a tap to fire), two Noons and two nights; after every one the page holds exactly what the rules module holds. |
| Frame rate | 60 fps through the title, a dawn, the biggest slide and the night, no late frame, at full quality (2x, 1702x1440 drawn). First frame 483 ms (612 ms in phase 3). |
| Console | Clean from the reload to the end. |

Nothing needed fixing on the Pixel: phase 3's page already had the viewport, touch and overscroll rules that these checks exercise. The tap run was made again on the final build, after the guard for a slide that ended during a long frame: all 11 checks pass.

**The iPad** (an iPad 8th generation on iPadOS 26.5) was not reached. It is on USB, paired and in developer mode, but its developer connection to the Mac stayed at "connecting" for the whole of this work, and Safari's Remote Automation switch (Settings, Apps, Safari, Advanced) is off, so Safari on it could not be opened, driven or recorded. Joe chose to finish the phase without it. Nothing in this phase has run on an iPad or an iPhone; with that switch on, Safari can be driven over USB without the developer connection.

What was changed for phones and tablets without a device to prove it on, from how iOS Safari is documented to behave: the sound engine is made in `pointerup` and `touchend` (iOS wants the end of a touch, not its start); any later press wakes an engine the system has put to sleep ("suspended", or "interrupted" after a call or another app); `pagehide` and `pageshow` suspend and resume it as well as `visibilitychange`; and the audio session is asked for `playback`, as phase 3 already did, so that the ring switch does not silence the game.

## 6. The whole path, on the built folder

- `npm test`: 97 pass.
- Every slide still matches the rules module cell for cell: the season test compares, after every charge, Noon and night, the page's whole saved season, every slide's size in every cell, and what is drawn (slabs, debris, trees, lift, lodge, closed runs, race gates, thaw cracks) with `src/season.js` run alongside. `test/avalanche-plan.test.js` and `test/season.test.js` check every drawn plan against the rules.
- `test/e2e/season.mjs --build dist/jam`, in Google Chrome 158 and again in WebKit, 26 parts each, all passing: the first season and seeds 2 and 13 by touch at 390x844 and by mouse and by keyboard at 1280x720, from the first screen to the summary (nine seasons, gold); then the solver's best line (gold, a perfect season), the today-only player (bronze), and the players who lose the lodge at Dawn 9 and Dawn 10 (the other ending, no medal); the title and menus by each input; the layout at seven more sizes from 360x640 to 3440x1440; a live resize in mid-slide.
- Frame rate through the biggest noon slide at all nine sizes, Chrome on the Mac: 60 fps, no frame over 16.8 ms, at every one.
- The single-file build: `dist/powder-keg-avalanche.html` played from the file on disk: the whole first season by taps at 390x844 and the title and menus by all three inputs; and served as the only file of a folder, the jam test's `offline`, `storage` (the sandboxed frame included) and `bot` parts pass on it.
- Zero console errors or WebGL warnings in both. No message is left out of that count.

## What could not be checked

- **The iPad.** Not reached (section 5): no frame rate, no load time, no recording, and none of the iOS Safari sound behaviour (first-tap unlock, coming back from the background) has been seen on a device.
- **Safari itself on the Mac.** Agents may not drive Joe's own browsers, so "Safari" here is Playwright's WebKit build: the same engine, not the same application.
- **An ordinary integrated-graphics laptop.** None was to hand. The stand-ins are described in section 2 and none of them slows the GPU; software GL is the only run in which the picture's cost mattered.
- **The jam's own measurements**: its test GPU, its memory run, its estimate of time to playable without the SDK, and its two playtests.
- **Sound by ear.** The tests read the sound engine's state and its output level inside the page; nobody listened. The Pixel's media volume was held at 0 during its test.
- **A hardware ring switch.** The Pixel has none, and an iPad has none either: the `playback` audio session that makes an iPhone sound with its switch set to silent is requested, but only an iPhone can show it.

## Choices made

- **A classic script, not a module**, and fonts inside the stylesheet: so one folder works from a server, from a sandboxed frame and from a disk.
- **esbuild** is the one development dependency (exact version, lock file committed). The source runs without it.
- **The governor never steps back up.** A picture that keeps changing is worse than one that is a little soft, and a machine that was slow a moment ago is slow again in the next slide.
- **The jam's SDK is not used.** It is optional; without `og.ready()` the jam estimates time to playable from when the picture stops changing, and the first screen is a live view. If the first review warns on that line, calling `og.ready()` after the first frame is the fix (the SDK must then be bundled, not loaded from a CDN).
- **No controller**, as the brief says.
- **`tools/make-avalanche-standalone.js` is gone**: `tools/build.mjs` writes the single file as well.
- **WebKit's test pages are silenced at the speaker** by a script the tests add (`test/helpers/quiet.js`): Playwright's WebKit has no mute switch and plays through the Mac's speakers even when headless.
