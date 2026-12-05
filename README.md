# Powder Keg

Avalanche control as a turn-based puzzle with no dice: each dawn you get three charges to decide what the mountain will do at noon, and tonight's storm is already on the forecast. An entry for OpenGame Game Jam #1. The design is [docs/powder_keg_deep_dive.html](docs/powder_keg_deep_dive.html); the build plan is [docs/PLAN.md](docs/PLAN.md).

Two things are in this repository: the game, a whole season on a 3D mountain, in `avalanche/` (see [below](#the-game-a-whole-season-on-the-mountain)), and the flat prototype the rules were first played on, at the root.

## The flat prototype

A flat, art-free prototype of Powder Keg, made to find out whether the mechanics play well before any time goes into looks. One web page, plain HTML, CSS and JavaScript: no libraries, no build step, no network calls. Portrait and touch first; it also works with a mouse at any window size.

The rules are the ones in [docs/powder_keg_deep_dive.html](docs/powder_keg_deep_dive.html). They are not redesigned here.

### Play

Serve the folder with any static server and open `index.html`:

```
npx serve .
```

To get the whole game as one file that opens from a single link (everything inlined):

```
node tools/make-standalone.js      # writes dist/powder-keg.html
```

What is in it: three fixed teaching dawns (Dawn 1, 2 and 3; each can be retried), then a run of three connected dawns (Dawn 8, 9 and 10) where the mountain carries over and a pressed Noon stands, then a summary and Play again.

The first screen says what the game is; Dawn 1 is then walked through one tap at a time. Tap a loaded or PRIMED cell to preview its slide; tap the same cell again to fire the charge. Charges can be taken back until Noon. **Noon view** shows what noon does as the board stands; **Tomorrow** shows tomorrow's dawn if Noon were pressed now.

`?start=2`, `?start=3` or `?start=run` opens on a later dawn; `?speed=4` speeds the animations up (both for testing).

### Layout

| Path | What |
| --- | --- |
| `src/rules.js` | The rules as a pure module: the mountain, slides, noon, income, night, storms. No DOM. |
| `src/solver.js` | Full search of a dawn and the bots (ported from the model that checked the rules). |
| `src/content.js` | The boards: the teaching dawns and the connected run. |
| `src/main.js`, `src/style.css`, `index.html` | The page. |
| `test/` | Tests for all of the above. |
| `docs/powder_keg_deep_dive.html` | The design document the code implements. |

### Tests

```
npm test                 # rules, the document's diagrams, the bots (Node 20+, no dependencies)
npm run bots             # prints how each kind of player fares over the connected run
node test/e2e/play.mjs   # plays the whole page by taps in headless Chromium (needs Playwright)
```

- `test/document.test.js` reads all 19 board diagrams out of the deep dive and replays the worked dawns (Dawn 1, Dawn 3, Dawn 8) through `src/rules.js`: every board, every slide size in every cell, every stop and hit must match, and so must the solver tallies the document quotes.
- `test/rules.test.js` checks each rule sentence, then compares 250 random dawns with the output of the original bot-checked model (`test/fixtures/model-dawns.json`).
- `test/run.test.js` runs a planning bot and a greedy bot through the connected run and walks every line of play to its end.
- `test/e2e/play.mjs` plays from the first screen to the final summary at 390x844, 360x640 and 430x932 with touch and at 1280x720 with a mouse, and checks that nothing is off screen, nothing scrolls or zooms, and the console stays clean.

### Choices the document left open

- **Dawn 2's board** is not in the document or its model (only its lesson is: primed snow, noon, red spreads). The board here is Dawn 3's Bowl without the Gully: B1 and C1 primed over B2 and B3 loaded, plus one loaded cell at E4.
- **Taking charges back.** The document says a fired charge cannot be recalled; this prototype follows the later agreement that charges can be taken back until Noon. A fired charge still runs at once and changes the board, so the next preview is exact. This also covers a charge that hits the lift or the lodge: it stands only once Noon is pressed.
- **Teaching goals.** The document gives each teaching dawn a lesson, not a pass mark. Here: Dawn 1, all three loaded cells down with every run open; Dawn 2, every run open; Dawn 3, every run open and a tomorrow that needs no charge (the document's two best lines).
- **The connected run** is the document's Dawn 8 board with the storms that followed it in the same model season (west wind and the Face, then a low storm), played for three dawns. The storm forecast on the last dawn never lands.
- **The Tomorrow button** shows tomorrow's dawn as it would be if Noon were pressed now (noon release, then the night and the storm), which is how this prototype does the document's "one key shows tonight's snow landing on the board as it stands".
- **"Possible" income** in the summary is the document's measure, $9k a day. The summary also gives the most any plan can bank on this run with the lodge standing ($22k of $27k), found by full search and pinned by a test.
- Where two storm parts overlap (D2 under "west wind + Face"), the cell is lifted two steps, as in the model.

## The game: a whole season on the mountain

`avalanche/` is Powder Keg as it will be played: the whole season on a low-poly three.js mountain, with sound made in the browser. It is phase 1 of the build plan in [docs/PLAN.md](docs/PLAN.md). The rules are not touched: every slide comes from `src/rules.js`, and every step from dawn to dawn from `src/season.js`.

```
npx serve .                                 # then open /avalanche/
node tools/make-avalanche-standalone.js     # writes dist/powder-keg-avalanche.html, everything in one file
```

**The season.** Twelve dawns. Dawn 1, 2 and 3 are fixed boards with coaching and can be played again. From Dawn 3 the mountain carries over: a fired charge and a pressed Noon stand. The boards and storms are season 18 of the model that checked the rules (the deep dive's Dawn 6 and Dawn 8 are this season). A slide into the lodge ends the season at once; otherwise it ends after Dawn 12 with a summary (banked against the $108k possible, lodge standing or not) and Play again. The season is saved in localStorage after every charge, Noon and night, and nothing else is stored. Where the page may not store anything (a sandboxed frame, storage switched off) the season lasts as long as the page, and the first screen says so.

**A dawn.** Preview a slide, fire up to three charges, press Noon, watch the red come down, read the result (runs opened, income, damage), then night falls, old debris sinks, the storm loads the cells it was forecast for, and the next dawn comes up. Snowflakes on the slope mark tonight's storm. **Noon view** shows what noon does as the mountain stands. **Tomorrow** shows the dawn you would wake to if you pressed Noon now.

| | Touch | Mouse | Keyboard |
| --- | --- | --- | --- |
| Preview a slide | tap a cell | point at it | arrows (or WASD) move a frame over the slope |
| Fire | tap it again | click | Enter or Space |
| Noon | Noon button | Noon button | N |
| Noon view, Tomorrow | buttons | buttons | V, T (Esc leaves) |
| Sound, restart | buttons, top right | buttons | M, R (R is Retry on a teaching dawn) |

A wide window gets a console down its left side and the mountain in the rest; a phone in portrait gets text above and controls below.

`?speed=4` runs the clock faster and `?capture=1` stops it so a test can step it frame by frame (both for testing).

| Path | What |
| --- | --- |
| `src/season.js` | The season as a pure module: dawns, charges, Noon, night, Tomorrow, the summary, saving. |
| `src/coach.js` | The coaching of the three teaching dawns and their goals. Pure. |
| `avalanche/src/main.js` | The page: input, the dawn, noon staged at the lift or the lodge, result, night, summary. |
| `avalanche/src/terrain.js` | The shape of the mountain: board coordinates to world positions. |
| `avalanche/src/world.js` | Terrain, the twenty snow slabs, pistes, forest, lodge, the lift, sky and light round the clock. |
| `avalanche/src/slideplan.js` | Turns a slide's log from the rules into timings and a path and resting place for every share of its snow. Pure, tested. |
| `avalanche/src/snowmass.js` | The snow that has left its slab, as one surface: it flows, heaps up and lies as debris. |
| `avalanche/src/slidefx.js` | Draws a plan: the snow mass, the clods on it, the lit powder cloud. |
| `avalanche/src/storm.js` | The forecast marks and the night's snowfall. |
| `avalanche/src/preview.js` | The fan, sizes, stop bars and warning ring of a preview; the keyboard's cursor; the coach's mark. |
| `avalanche/src/audio.js` | Every sound, synthesised with WebAudio; can render a performance offline. |
| `vendor/three/` | three.js 0.184 (minified ES modules) and its MIT licence. |

Tests:

```
npm test                         # rules, document, season, coach, the drawn plans
npm run e2e:season               # bots play whole seasons through the page (needs Playwright)
```

- `test/season.test.js` plays the season with every kind of player: the planner banks $101k of $108k and keeps the lodge, the greedy player banks $65k, and the players that solve only today, always fire the top or fire nothing lose the lodge at Dawn 8 or 9. Every slide of every one of those seasons is checked against its drawn plan, and a season is saved and loaded at every step.
- `test/coach.test.js` follows the coach tap by tap, by touch, mouse and keys, and checks the goals.
- `test/avalanche-plan.test.js` walks every way Dawn 3 can be played and checks the drawn plan against the rules.
- `test/e2e/season.mjs` plays whole seasons through the real page: a planning bot and a greedy bot by taps at 390x844 and by mouse and by keyboard at 1280x720, and three players that lose the lodge. After every charge, Noon and night the page's season, every slide's size in every cell and what is drawn are compared with `src/season.js` run alongside. It covers a teaching dawn played again, a reload in mid-season, mute, restart and Play again, the layout at 360x640, 430x932, 1920x1080 and 3440x1440, a live resize in mid-slide, the console, the frame rate through the biggest noon slide and the time to the first frame. `--software` runs it on software GL, `--file` on the single-file build, `--only seasons,lodge,layout,resize,fps` picks parts.

Choices made where the deep dive leaves a gap:

- **Dawn 3 is both a teaching dawn and the first kept mountain.** It can be played again from its result card; what is left when night falls carries into Dawn 4.
- **Every dawn pays into the bank**, so the season's possible income is 12 days at $9k, $108k. A teaching dawn played again is banked once, as last played.
- **No Take back.** The deep dive says a fired charge cannot be recalled; the flat prototype allowed it. Here a charge stands, and the teaching dawns have Retry.
- **A charge that takes out the lift does not end the dawn**: the remaining charges still shape tomorrow. A charge into the lodge ends the season at once.
- **Sun days only.** Cold snaps and thaws are in the rules and the checked model but not in this season; they belong with the other season extras in phase 2.
- **A mouse click fires at once** (the hover is the preview); a finger taps twice.
- **Play again starts at Dawn 1**, teaching dawns included.
- **The night can be hurried** with a tap or Enter. Noon cannot.
- The result card says when a lost lodge was already lost the day before (no plan of that morning could have saved it), as the flat prototype does.

