# Powder Keg: plain playable prototype

A flat, art-free prototype of Powder Keg, made to find out whether the mechanics play well before any time goes into looks. One web page, plain HTML, CSS and JavaScript: no libraries, no build step, no network calls. Portrait and touch first; it also works with a mouse at any window size.

The rules are the ones in [docs/powder_keg_deep_dive.html](docs/powder_keg_deep_dive.html). They are not redesigned here.

## Play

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

## Layout

| Path | What |
| --- | --- |
| `src/rules.js` | The rules as a pure module: the mountain, slides, noon, income, night, storms. No DOM. |
| `src/solver.js` | Full search of a dawn and the bots (ported from the model that checked the rules). |
| `src/content.js` | The boards: the teaching dawns and the connected run. |
| `src/main.js`, `src/style.css`, `index.html` | The page. |
| `test/` | Tests for all of the above. |
| `docs/powder_keg_deep_dive.html` | The design document the code implements. |

## Tests

```
npm test                 # rules, the document's diagrams, the bots (Node 20+, no dependencies)
npm run bots             # prints how each kind of player fares over the connected run
node test/e2e/play.mjs   # plays the whole page by taps in headless Chromium (needs Playwright)
```

- `test/document.test.js` reads all 19 board diagrams out of the deep dive and replays the worked dawns (Dawn 1, Dawn 3, Dawn 8) through `src/rules.js`: every board, every slide size in every cell, every stop and hit must match, and so must the solver tallies the document quotes.
- `test/rules.test.js` checks each rule sentence, then compares 250 random dawns with the output of the original bot-checked model (`test/fixtures/model-dawns.json`).
- `test/run.test.js` runs a planning bot and a greedy bot through the connected run and walks every line of play to its end.
- `test/e2e/play.mjs` plays from the first screen to the final summary at 390x844, 360x640 and 430x932 with touch and at 1280x720 with a mouse, and checks that nothing is off screen, nothing scrolls or zooms, and the console stays clean.

## Choices the document left open

- **Dawn 2's board** is not in the document or its model (only its lesson is: primed snow, noon, red spreads). The board here is Dawn 3's Bowl without the Gully: B1 and C1 primed over B2 and B3 loaded, plus one loaded cell at E4.
- **Taking charges back.** The document says a fired charge cannot be recalled; this prototype follows the later agreement that charges can be taken back until Noon. A fired charge still runs at once and changes the board, so the next preview is exact. This also covers a charge that hits the lift or the lodge: it stands only once Noon is pressed.
- **Teaching goals.** The document gives each teaching dawn a lesson, not a pass mark. Here: Dawn 1, all three loaded cells down with every run open; Dawn 2, every run open; Dawn 3, every run open and a tomorrow that needs no charge (the document's two best lines).
- **The connected run** is the document's Dawn 8 board with the storms that followed it in the same model season (west wind and the Face, then a low storm), played for three dawns. The storm forecast on the last dawn never lands.
- **The Tomorrow button** shows tomorrow's dawn as it would be if Noon were pressed now (noon release, then the night and the storm), which is how this prototype does the document's "one key shows tonight's snow landing on the board as it stands".
- **"Possible" income** in the summary is the document's measure, $9k a day. The summary also gives the most any plan can bank on this run with the lodge standing ($22k of $27k), found by full search and pinned by a test.
- Where two storm parts overlap (D2 under "west wind + Face"), the cell is lifted two steps, as in the model.
