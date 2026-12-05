# Powder Keg

Avalanche control as a turn-based puzzle with no dice: each dawn you get three charges to decide what the mountain will do at noon, and tonight's storm is already on the forecast. An entry for OpenGame Game Jam #1. The design is [docs/powder_keg_deep_dive.html](docs/powder_keg_deep_dive.html); the build plan is [docs/PLAN.md](docs/PLAN.md).

Two things are in this repository: the game, whole seasons on a 3D mountain, in `avalanche/` (see [below](#the-game-a-whole-season-on-the-mountain)), and the flat prototype the rules were first played on, at the root. What the bots say about the game's depth is in [docs/PHASE2_RESULTS.md](docs/PHASE2_RESULTS.md); how the look, sound and story pass was checked is in [docs/PHASE3_RESULTS.md](docs/PHASE3_RESULTS.md); everything that ships and its licence is in [docs/LICENSES.md](docs/LICENSES.md).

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

`avalanche/` is Powder Keg as it will be played: the whole season on a low-poly three.js mountain, with sound and music made in the browser. Phases 1 to 4 of the build plan in [docs/PLAN.md](docs/PLAN.md) are in it. Every slide comes from `src/rules.js`, and every step from dawn to dawn from `src/season.js`.

```
npx serve .          # the source, as it is written: then open /avalanche/
npm install          # once: esbuild, for the build only
npm run build        # dist/jam/ (the folder to upload), dist/powder-keg-jam.zip and dist/powder-keg-avalanche.html (one file)
```

**The build.** The source stays ES modules that run without a build step. `npm run build` (`tools/build.mjs`) makes the folder that is uploaded to the jam: `index.html` at its root, one minified script with three.js inside, the styles with the three fonts inside them, and `LICENSES.txt`. Four files, 884 kB (292 kB gzipped or zipped) where phase 3's page loaded 31 files and 1,211 kB. It asks the network for nothing, has no source maps, and runs from a server, from a sandboxed frame and straight off a disk. The requirements of the jam, each with how it was checked, are in [docs/JAM-CHECKLIST.md](docs/JAM-CHECKLIST.md); the measurements are in [docs/PHASE4_RESULTS.md](docs/PHASE4_RESULTS.md).

**How much it draws.** The page watches its own frame times and steps down a ladder when they run long (`avalanche/src/quality.js`): fewer pixels first, then shadows redrawn less often, less powder, simpler clouds, a smaller shadow map, fewer scenery trees, and at the foot no shadows at all and less than half the pixels. A step that could be seen as a change (clouds, trees, shadows) is never taken while a slide is watched from the valley, except under the white of the cut inside the powder. One long frame, a tab coming back or a resize is not taken for a slow machine; a browser that holds every page to thirty frames a second is recognised and left at full quality. A machine with no graphics card starts at the foot of the ladder. Apart from the ladder, no picture larger than 5.2 million pixels is drawn (a 3440x1440 window is drawn whole; a 4K window at about four fifths, spread to fit), because the graphics card's time for a frame follows the count of pixels. `?quality=N` holds step N, `?quality=low` starts at the foot.

**Saving.** The season and the sound settings are kept in `localStorage`. Where the page is refused its storage (a sandboxed frame, a private window that blocks it), the game finds out as it starts, keeps the season in memory, and says so once on the first screen: "This page cannot save here: your season lasts until you close it."

**The season.** Twelve dawns. In the first season Dawn 1, 2 and 3 are fixed boards with coaching and can be played again; from Dawn 3 the mountain carries over: a fired charge and a pressed Noon stand. A slide into the lodge ends the season at once; otherwise it ends after Dawn 12 with a summary. The season is saved in localStorage after every charge, Noon and night; the only other thing kept is the sound settings (levels, mute, story notes). Where the page may not store anything (a sandboxed frame, storage switched off) the season lasts as long as the page, and the first screen says so.

**A dawn.** Preview a slide, fire up to three charges, press Noon, watch the red come down, read the result (runs opened, income, damage, and what the dawn could have paid), then night falls, old debris sinks, the storm loads the cells it was forecast for, and the next dawn comes up. Snowflakes on the slope mark tonight's storm. **Noon view** shows what noon does as the mountain stands. **Tomorrow** shows the dawn you would wake to if you pressed Noon now.

**The season has an arc.** Each idea arrives on a dawn of its own, with a line or two of coaching under the dawn's number, and everything that varies is on the forecast before it happens:

| Dawn (first season) | What is new | How it shows |
| --- | --- | --- |
| 1, 2, 3 | Loaded snow and the preview; primed snow and noon; the forecast and the kept mountain | coached tap by tap |
| 4, 5 | Storms from one side or one height | snowflakes on the cells tonight's storm hits |
| 6, 7, 8 | Two storms at once: where they overlap a cell goes up two steps | two snowflakes on a cell |
| 8, 9, 10 | **Race day** at Dawn 10, on the notice board two dawns ahead: the Black run pays double ($8k), a full day $13k | gates go up on the Black run at the notice, a finish arch on the day; a RACE DAY tag; the forecast counts the dawns |
| 10, 11 | **The dump**: every cell goes up a step overnight | "the dump" on the forecast, a snowflake on all twenty cells, the Tomorrow view |
| 11, 12 | **The thaw** on the last morning, forecast the day before: at noon loaded snow lets go as well as primed | a THAW tag; amber snow cracks and breathes like the red; the Noon view and the Noon button count it; the Tomorrow view of the day before shows it |

These three extras are the ones that passed the model check; the cold snap and the exploder of the deep dive did not and are not in the game ([docs/PHASE2_RESULTS.md](docs/PHASE2_RESULTS.md)).

**Scoring.** Every season is solved from end to end before it is offered (`tools/verify-winters.js`), so the most any line of play can bank with the lodge standing is known: $110k of the first season's $112k. The summary sets the bank against that best: **gold** from 90% of it, **silver** from 70%, **bronze** from 50%, and no medal for a lost lodge. Each result card says what the dawn could have paid on a line that still keeps the lodge tomorrow. The summary also names the dawn where the line played and the solver's best were furthest apart over two days, and **Replay** plays that dawn again for practice: nothing is banked or saved.

**Seeds.** Besides the first season there are 80 winters, each drawn from a seed (`src/generator.js`): the mountain is kept from Dawn 1, there is no coaching, and race day, the dump and the thaw fall on different dawns. Type a seed on the first screen (a number from 1 to 80; anything else is turned into one) and Play; the seed is shown beside the dawn's number and on the summary, so a winter can be played again or shared by typing it. The field offers the seed of the day, which is the same for everyone on that date without any server. Every winter in the list passed the same checks as the first season: the planning bot keeps the lodge, firing nothing does not get you through, and the search found its best line and proved nothing banks more.

**The place.** The Kegelalp is a three-run resort in a cirque under the Keg. The light is the clock: at first light the sun touches only the crest and the valley is in blue shade, and the edge of the sunlight comes down the mountain with every charge until noon fills the bowl; dusk takes it away again and the night is lit by the moon and the lodge's windows. The protection forest (the Bannwald) stands above the lodge and leaves stumps where a slide goes through it. When the resort opens after noon, skiers come down the runs that opened and ride the chairs back up, and nobody is on a run that is buried: the day's result is on the mountain as well as on the card. At night the snowcat grooms the pistes, which is why debris on them is gone by morning.

**The weather is seen coming.** Tonight's storm stands behind the rim of the cirque on the side it will come from (a west wind over the west wall, a ridge storm along the crest, snow on the Face straight above the summit, a low storm as fog in the valley), and a windy forecast already pulls spindrift off the crest at dawn. It comes nearer with every charge and is overhead by night. The thaw has its haze, wet cracked slabs and drips; race day has gates from its notice on, then a finish arch, bunting, a crowd with cowbells and racers through the gates.

**Told apart without colour.** Settled snow is the bare slope; loaded snow is a smooth amber slab with wind ripples; primed snow is a thicker red slab broken into plates, with a crack across it that breathes. In a thaw the amber is cracked and streaked too. How to play (title screen and pause menu) shows the three.

**The story** is told in single lines at the edges of play and never stops it. A page of Anselm's notebook comes up with each dawn of the first season (it goes away with the first charge, a tap off the slope, Escape, or after a few seconds); as night falls Ines says a word about the day's takings, Tobi speaks when the lift is hurt, and the radio reads tonight's forecast (a tap or Enter hurries the night and skips them). Anselm's notes shrink to a few words once half of his grandfather's forest is gone. A season ends one of two ways: the lodge stands, and the last page of the notebook is blank for Mara to sign under the medal; or the lodge is lost and the notebook stops at that dawn. The lines are in `src/story.js`; every name, and the working title, are in `src/names.js`. Story notes can be switched off in Settings.

**Sound and music** are synthesised in the browser (`avalanche/src/audio.js`, `avalanche/src/music.js`): nothing sounds before the first input. The music is sparse at dawn, thins to one held tone when Noon is pressed, is silent for the slide, and comes back warm when the runs open; the night, the title and the two endings have their own. Sound and music have separate levels (Settings), and M mutes everything.

| | Touch | Mouse | Keyboard |
| --- | --- | --- | --- |
| Preview a slide | tap a cell | point at it | arrows (or WASD) move a frame over the slope |
| Fire | tap it again | click | Enter or Space |
| Noon | Noon button | Noon button | N |
| Noon view, Tomorrow | buttons | buttons | V, T (Esc leaves) |
| Pause and settings | menu button, top right | menu button | Esc or P (Esc again resumes) |
| Sound | speaker button; levels in Settings | the same | M; arrows on a level |
| Retry, restart | Retry; Restart season in the pause menu | the same | R (Retry on a teaching or practice dawn) |
| How to play | title screen, pause menu | the same | H |
| A winter by its seed | tap the field, type, Play (title screen or pause menu) | click the field, type, Play | S, type, Enter |
| Hurry the night | tap | click | Enter |
| At the summary | Play again, Another winter, Replay, Credits | the same buttons | Enter, W, P |

A wide window gets a console down its left side and the mountain in the rest; a phone in portrait gets text above and controls below.

`?speed=4` runs the clock faster, `?capture=1` stops it so a test can step it frame by frame, and `?quality=N` holds a step of the quality ladder (all for testing).

| Path | What |
| --- | --- |
| `src/season.js` | The season as a pure module: a season's description (boards, storms, weather, race day, best), dawns, charges, Noon, night, Tomorrow, the summary, a dawn replayed for practice, saving. |
| `src/content.js` | The teaching boards and the first season. |
| `src/generator.js` | A season from a seed. |
| `src/winters.js` | The list of winters that can be played by seed, each with the best its solved line banks; what a typed seed means; the seed of the day. |
| `src/solver.js` | Full search of a dawn, the bots, and the whole-season search with a bound (`bestSeason`). |
| `src/score.js` | What a dawn could pay, a dawn's worth over two days, the medal, the dawn furthest from the best. |
| `src/coach.js` | The coaching of the three teaching dawns and their goals, and the line each dawn opens with. Pure. |
| `src/names.js` | The working title and every name (the resort, the peak, the forest, the four people), in one place. |
| `src/story.js` | The story's lines: the notebook's page for a dawn, the evening's lines, the two endings. Pure. |
| `avalanche/src/main.js` | The page: title screen, input, the dawn, noon staged at the lift or the lodge, result, night, summary, seeds, practice, pause and settings, credits. |
| `avalanche/src/terrain.js` | The shape of the mountain: board coordinates to world positions. |
| `avalanche/src/kit.js` | Shared tools: repeatable random numbers, joining shapes flat or smooth. On a machine that draws on its processor a round part is rebuilt with fewer sides before it is joined. |
| `avalanche/src/shade.js` | How everything is lit and seen through the air: the haze that distance fades into, the soft shoulder for bright snow, the edge of the sunlight, and the snow's own surface (drifts, glints, pistes, ski tracks, the lines between cells, the three snow states), from two pattern textures the graphics card draws at start-up. On a machine that draws on its processor the same materials are built lean (`PK_LEAN`: the mountain lit plainly, its colour and its haze worked out at the corners of its triangles and not in every pixel, no glints or sheen, the powder with one look-up and two billows in three, no far ranges), because there every sum in every pixel is paid for in full. |
| `avalanche/src/post.js` | On a machine with a graphics card: the frame drawn brighter than the screen can show, its glow, the powder cloud drawn as a picture of its own and laid over the scene (smaller than the screen on a very large one), the cut inside the powder drawn as cloud, and the fit to the screen. The scene is smoothed here, so the page's own canvas is not smoothed a second time. |
| `avalanche/src/world.js` | Terrain, the twenty snow slabs, pistes, the forest, the lift, and the light round the clock. |
| `avalanche/src/sky.js` | The sky dome, sun and moon, stars, the far ranges, and tonight's storm on the rim of the cirque. |
| `avalanche/src/models.js` | The modelled things, each built from rounded shapes in code: skiers, the patroller, lift riders and the race crowd, lattice lift towers and chairs, the chalet with its lit room, layered firs, the snowcat, signs. On a machine that draws on its processor the people and the chalets are built again from a few flat parts (same outline, same colours, lit panes), at the size they are drawn there. |
| `avalanche/src/resort.js` | The lodge, the valley's huts, the patrol hut and the patroller, the snowcat, skiers and lift riders, race day's gates, finish and crowd. |
| `avalanche/src/spray.js` | Fine snow in the air: a charge's fan, a slide's spray, spindrift off the crest. |
| `avalanche/src/slideplan.js` | Turns a slide's log from the rules into timings and a path and resting place for every share of its snow. Pure, tested. |
| `avalanche/src/snowmass.js` | The snow that has left its slab, as one surface: it flows, heaps up and lies as debris. |
| `avalanche/src/slidefx.js` | Draws a plan: the snow mass, the clods on it, the lit powder cloud. |
| `avalanche/src/storm.js` | The forecast marks, the night's snowfall leaning with the wind, and the snow blowing across the slopes. |
| `avalanche/src/preview.js` | The fan, sizes, stop bars and warning ring of a preview; the keyboard's cursor; the coach's mark. |
| `avalanche/src/quality.js` | The quality ladder for a screen, and the governor that reads frame times and says which step to stand on. Pure, tested. |
| `avalanche/src/audio.js` | Every sound, synthesised with WebAudio, with separate sound and music levels; can render a performance offline. |
| `avalanche/src/music.js` | The music's notes for each part of the day. Pure. |
| `tools/build.mjs` | Builds the folder to upload (`dist/jam/`), its ZIP and the single-file game, and checks that nothing in them points outside. |
| `tools/perf.mjs` | Measures a served folder: cold load to the first frame, and frame times through the title, a dawn, the biggest noon slide and the night storm, in Chrome, WebKit, software GL or Chrome on a phone over adb, at any window size and processor slowdown. |
| `tools/verify-winters.js` | Solves the first season and the winters and writes the list and the best lines. |
| `tools/record-season.mjs` | Records the season's key moments as a video with sound, by taps or by mouse. |
| `tools/shots.mjs` | Stills of the key moments at any window size, from this checkout or an earlier one, for comparing. |
| `tools/polish-shots.mjs`, `polish-video.mjs`, `polish-sheet.mjs`, `polish-timing.mjs`, `polish-results.mjs` | The graphics pass's fixed evidence, from a built folder on the real graphics card: the shot list at four window sizes with close-ups, four videos with sound at two sizes, a before-and-after sheet, the noon slide's timing against phase 4's (`polish-timing-phase4.json`), and the results file (the four checks, frame rates before and after, the build's files). |
| `tools/audio-check.mjs` | Renders every sound and every part of the music and measures its level. |
| `vendor/three/` | three.js 0.184 (minified ES modules) and its MIT licence. |
| `vendor/fonts/` | Barlow Condensed (two weights, Latin subsets) and its SIL Open Font Licence. |

Tests:

```
npm test                         # rules, document, season, extras, scoring and seeds, coach, story, music, the drawn plans
npm run bots:season              # the bot table: phase 1's season and seeds, the first season, the winters
npm run model-check              # 480 seasons with and without each extra (a few minutes)
npm run winters -- --count 80    # solve winters and write the list (seeds already solved are kept)
npm run e2e:season               # bots play whole seasons through the page (needs Playwright)
npm run e2e:build                # the same through the built folder, in Chrome (add --browser webkit for Safari's engine)
npm run e2e:jam                  # the built folder as the jam's reviewer meets it
npm run e2e:android              # the built folder in Chrome on a phone over adb, by real taps
npm run perf                     # load and frame times of the built folder at 1920x1080
node tools/audio-check.mjs       # every sound and the music rendered and measured (needs Playwright)
```

- `test/rules.test.js` checks each rule sentence, the thaw and race day among them, and compares 250 random dawns with the checked model.
- `test/season.test.js` plays phase 1's season (the checked model's season 18: the planner $101k, the deep dive's Dawn 8 board) and the first season with every kind of player: the planner banks $105k of the best $110k and takes gold, the players that look at today only bank $68k, and the careless lose the lodge at Dawn 9. Every slide of every one of those seasons is checked against its drawn plan, and a season is saved and loaded at every step.
- `test/extras.test.js` covers seeded seasons, race day and the thaw as a season plays them, and the whole-season search against a walk of every line.
- `test/score.test.js` covers the medals, the dawn's best, the dawn furthest from the best, practice dawns, typed seeds, and replays the solved best line of the first season and of every winter in the list.
- `test/coach.test.js` follows the coach tap by tap, by touch, mouse and keys, checks the goals, and that each idea of a season is said on its dawn.
- `test/story.test.js` checks that the notebook has a page for every dawn, that no line is long, that the notes shrink when the forest goes, who speaks each evening, the two endings, and that the title and names are spelled out in `src/names.js` only.
- `test/music.test.js` checks the music's notes: the key, the motif, sparse dawns, the same notes for the same seed.
- `test/avalanche-plan.test.js` walks every way Dawn 3 can be played and checks the drawn plan against the rules.
- `test/quality.test.js` checks the quality ladder and its governor: no step at sixty or a hundred and twenty frames a second, a single stall ignored, how soon a slow machine is met, nothing that can be seen while a slide is watched, a thirty-frame cap told from a struggling machine.
- `test/model-check.js` is the bot check an extra has to pass before it is in the game.
- `test/e2e/season.mjs` plays whole seasons through the real page: the first season and two winters, each by taps at 390x844 and by mouse and by keyboard at 1280x720, then the solver's best line (gold, a perfect season), the today-only player (bronze) and players who lose the lodge (no medal). After every charge, Noon and night the page's season, every slide's size in every cell and what is drawn are compared with `src/season.js` run alongside. It covers the title screen, the notebook's page at each dawn and the evening's lines in each night (shown, and skipped), skiers on exactly the runs that opened, the pause menu and its settings (the clock stands, both levels move and are kept), How to play and Credits, both endings, a seed typed in on the title screen and from the pause menu, the marks of race day, the dump and the thaw, a teaching dawn played again, reloads in mid-season, the title screen and Continue in mid-season, mute, restart, Play again, Another winter, the practice replay, the layout at 360x640, 430x932, 1920x1080 and 3440x1440, a live resize in mid-slide, the console, the frame rate through the biggest noon slide and the time to the first frame. `--software` runs it on software GL, `--file` on the single-file build, `--only first,winters,grades,menus,layout,resize,fps` picks parts.
- `test/e2e/jam.mjs` meets the built folder as the jam's reviewer will: served with every other host unreachable and opened straight off the disk; saving outside a frame, inside a sandboxed frame where storage throws, and with storage that refuses writes; the teaching dawns by mouse only, keys only and both; clicks beside the canvas, the right button and the wheel; the jam's five window sizes and two smaller ones, and one page resized 63 times at every moment of a dawn; browser zoom from 80 to 150%; a hidden tab; sound only after the first input; every step of the quality ladder, and that long frames during the near miss at the lift only bring steps nobody can see; a player who presses only Enter, Space and the arrows. In Chrome and in WebKit.
- `test/e2e/android.mjs` drives Chrome on a phone over adb with the phone's own taps: first-tap sound, no zoom on a double tap or a pinch, no text selected by a long press, no reload on a pull down, the first dawns compared with the rules, Home and back, the phone turned on its side, a clean console; and records the screen.
- `test/helpers/quiet.js` keeps WebKit's test pages silent at the speaker (it has no mute switch); the sound still runs and is measured inside the page.

Choices made where the deep dive leaves a gap:

- **Dawn 3 is both a teaching dawn and the first kept mountain.** It can be played again from its result card; what is left when night falls carries into Dawn 4.
- **Every dawn pays into the bank**, so a season's nominal income is 12 days at $9k plus Black's second $4k on race day, $112k. A teaching dawn played again is banked once, as last played.
- **Medals are measured against the solver's best line, not the nominal $112k**, so a season whose best is $107k is not harder to medal in than one where a full bluebird season exists. Bronze from 50% is added to the deep dive's silver and gold. A bank equal to the best is marked "a perfect season".
- **Seeds are a list, not any number.** A season's best income has to be known for its medals to be fair, and the exact search takes from a second to minutes, so winters are solved ahead and listed; a draw the search could not finish, or that failed a check, is thrown away and the seed drawn again. A typed number outside the list wraps round into it.
- **The dawn "furthest from the solver's best" is ranked over two days** (the day's income plus the most the next dawn can then pay), as the deep dive ranks plans; a dawn that paid in full and doomed the next one is found that way.
- **The thaw comes only on the last morning** (a thaw in mid-season wipes the mountain clean and helped the today-only players more than the planner: see the results).
- **No Take back.** The deep dive says a fired charge cannot be recalled; the flat prototype allowed it. Here a charge stands, and the teaching dawns have Retry.
- **A charge that takes out the lift does not end the dawn**: the remaining charges still shape tomorrow. A charge into the lodge ends the season at once.
- **A mouse click fires at once** (the hover is the preview); a finger taps twice.
- **Play again plays the same season again from Dawn 1** (in the first season, teaching dawns included); **Another winter** goes to the first screen with a seed in the field.
- **The night can be hurried** with a tap or Enter. Noon cannot.
- The result card says when a lost lodge was already lost the day before (no plan of that morning could have saved it), as the flat prototype does.
- **The story never takes the controls.** The deep dive asks for a small story told through play; here every line is a strip or a caption that play goes on underneath, and the beginning is the first page of the notebook over Dawn 1, not a screen before it.
- **Characters are heard, not drawn.** Anselm is his handwriting on a notebook page, Ines and Tobi a name over a line, the forecast a radio with its light on. The only figure is the patroller in her red jacket by the patrol hut on the crest.
- **Seeded winters have one line of story** (on their first morning) and the evening's lines; the notebook's teaching pages belong to the first season.
- **The cold snap's dawn and the exploder's dawn**, which phase 2 dropped, have notebook pages about the wind and about two storms instead.
- **The sound settings are stored** beside the season (a second localStorage key), so a muted game stays muted.
- **The pause menu replaces the restart button** in the corner; R still asks to restart from the keyboard.
- **All art is code**: geometry, a few small canvas textures and CSS. No image files ship and no image model was used for the game.

