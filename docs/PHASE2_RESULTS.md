# Powder Keg phase 2: results

Phase 2 of the [build plan](PLAN.md): the season extras of the [deep dive](powder_keg_deep_dive.html), each put through the bots before it went into the game; a first season with an arc; medals against a solved best; seeds; the replay of the dawn furthest from the best.

## In short

| Extra | Verdict | Why |
| --- | --- | --- |
| Race day | **in** | The planner's lead over both today-only players grows by $1.4k a season (169 seasons up, 1 down, of 480). |
| The dump | **in** | Lead grows by $1.3k over the today-solver and $1.1k over the preview-follower; three times as many lost lodges for players who do not read the forecast. |
| The thaw | **in** | It opens the gap inside one dawn: the preview-follower takes 87% of what a thaw dawn can pay, against 99% of any other dawn. Its lead over the today-solver does not move. |
| Cold snap | **dropped** | No measurable decision: lead over the today-solver −$0.1k (one day) and −$0.2k (two days), neither outside the noise; a late and a storm-paired form were no better. |
| Exploder | **dropped** | As a free shot its position does not matter (the best cell beats the median by $1.9k a season) and the planner's lead shrinks. Firing by itself at first light it is a liability with one dominant placement (the bottom row) and it lost the planner the lodge in 18 of 480 seasons, each sealed days earlier by where it was bolted. |

Planner against the players who look at today only, **before**: fixed season $101k against $65k; 60 seeded seasons 93% against 80% (lead 12.5 points).
**After**: first season $105k against $68k (best possible $110k); 80 winters 89% against 70% (lead 19.3 points), nobody loses the lodge without a choice that can be traced.

Inside one dawn (preview-follower against the solver on the same boards): 99% before; after, 87% on thaw dawns and 99% on all others. Over a whole season the preview-follower and the today-solver still bank the same (70% each): the thaw opens the gap on its dawn only, and nothing else I tried opened it across the season.

## The players

| Name here | What it does | Name in the code |
| --- | --- | --- |
| Planner | Solves the dawn and reads tonight's forecast (a full search of tomorrow on the best of today's results) | `planner2` |
| Greedy | Solves today for the most money and the tidiest mountain, ignores the forecast | `planner` |
| Preview-follower | Takes the best-looking preview, one shot at a time, until none looks better | `greedy` |
| Careless | Three charges wherever there is snow (a fixed sequence per season) | `random` |
| Fires nothing | Presses Noon | `idle` |

"Banked" is the share of the nominal income: $9k a day, and Black's second $4k on race day.

## The bot table, before and after

`npm run bots:season`

**The fixed season**

| | Before: phase 1's season ($108k) | After: the first season ($112k; best line $110k) |
| --- | --- | --- |
| Planner | $101k (94%), lodge stands | $105k (94%), lodge stands, gold |
| Greedy | $65k (60%), **lodge lost** at Dawn 9 | $68k (61%), lodge stands, bronze |
| Preview-follower | $65k (60%), lodge stands | $68k (61%), lodge stands, bronze |
| Careless | $35k (32%), **lodge lost** | $40k (36%), **lodge lost** at Dawn 9 |
| Fires nothing | $24k (22%), **lodge lost** at Dawn 8 | $29k (26%), **lodge lost** at Dawn 9 |

**Seeded seasons**

| | Before: 60 seasons of phase 1's generator | After: the 80 winters of the list |
| --- | --- | --- |
| Planner | 93% ($100.4k), lodge lost 0 of 60 | 89% ($100.0k), lodge lost 0 of 80 |
| Greedy | 80% ($86.9k), lost 1 of 60 | 70% ($78.3k), lost 3 of 80 |
| Preview-follower | 80% ($86.1k), lost 0 of 60 | 70% ($78.0k), lost 3 of 80 |
| Careless | 39% ($42.5k), lost 46 of 60 | 28% ($30.9k), lost 57 of 80 |
| Fires nothing | 27% ($29.5k), lost 45 of 60 | 23% ($25.3k), lost 76 of 80 |
| Planner's lead over Greedy | 12.5 points | 19.3 points |
| Planner's lead over the Preview-follower | 13.3 points | 19.6 points |

(The "before" column reproduces the deep dive's own table: its planner banked 92%, its two today-only players 77% and 76%, over its ten kept dawns.)

No single move dominates: over the 80 winters the planner's first charge fell on all 20 start cells, the commonest (B3) on 13% of dawns, and it fired nothing on 2%.

Every lost lodge traces to a choice. For each loss the check asks: was there a plan that morning that kept the lodge, and if not, was there one the morning before that left such a plan? Over the 80 winters: Greedy 3 losses and Preview-follower 3, all still preventable the dawn before; Careless 57 (36 the same dawn, 21 the dawn before); Fires nothing 76 (37 and 39). None earlier than the dawn before. Nothing in a season is drawn at play time: the storms, the dump, race day and the thaw are fixed when the season is made and are on the forecast before they happen.

## The model check: each extra with and without

`npm run model-check` (the kept extras, at this commit); the dropped ones were run at commit `e0a854c` with `node test/model-check.js --seeds 480 --only base,cold,cold2,thaw,dump,exploder,exploder-auto,race,kept` and `--place`.

Method: 480 seeded seasons with none of the extras, then the same 480 with one extra switched on, every player playing each. For each seed the planner's lead (its bank less the other player's) with the extra is set against its lead without. An extra passes if the lead grows clearly against at least one of the two today-only players and does not shrink against the other, no single move dominates, and every lost lodge is still preventable on the dawn it falls or the dawn before. "Clearly": at least $1k a season on average and more than three standard errors from zero. The cold snap's forms and the other borderline cases were looked at and tuned on the first 240 seeds, then run once on a fresh 240 to confirm. The table is all 480.

| Extra | Lead over Greedy, change per season | Lead over Preview-follower, change | Planner's own bank | Passes |
| --- | --- | --- | --- | --- |
| Cold snap, one day | −$0.13k ± 0.34 | +$0.87k ± 0.39 | −$0.4k | no |
| Cold snap, two days | −$0.18k ± 0.55 | +$1.58k ± 0.53 (203 seasons up, 185 down) | −$1.2k | no |
| Thaw on the last morning | +$0.07k ± 0.04 | **+$1.35k ± 0.11** (172 up, 19 down) | −$0.1k | yes, inside the dawn |
| The dump | +$0.91k ± 0.35 | **+$1.66k ± 0.36** | −$1.5k | yes |
| Exploder, a free shot on its cell | −$0.26k ± 0.36 | −$0.79k ± 0.30 | +$0.9k | no |
| Exploder, fires by itself at first light | +$4.64k ± 0.66 | +$3.03k ± 0.66 | **−$3.7k** | no |
| Race day | **+$1.55k ± 0.09** (187 up, 3 down) | **+$1.54k ± 0.09** | +$3.7k | yes |
| Dump, thaw and race day together | +$2.57k ± 0.37 | +$4.31k ± 0.38 | +$2.0k | |

Why the two were dropped:

- **Cold snap** ("nothing lets go at noon; red waits a day and the bands join up"). A cold day pays in full to anyone who fires nothing onto a run, and the today-solver tidies the red it can reach just as the planner does, so the forecast reader gains nothing: −$0.1k ± 0.3. Two cold days in a row looked promising on the first 240 seeds (+$2.1k over the preview-follower) and fell back on the second 240 (+$1.0k ± 0.7; −$0.7k over Greedy). Tried and no better on 240 seeds: the cold snap late in the season (−$0.4k), two late days (−$1.5k), and a cold day between a ridge storm and a two-front storm (−$0.2k). It would be weather to look at, not a decision.
- **The exploder** ("bolt it above one cell, and it fires that cell free every dawn"). Two readings were built and checked.
  - *A free shot*: firing on its cell costs no charge, once a dawn. Every player gains about $1k and the planner's lead shrinks. With the planner playing all 20 positions in 120 seasons, the average bank by position ran from $98.3k to $99.8k: the best cell beat the median by $1.9k a season, and no cell was best in more than 16% of seasons. Three charges are rarely the limit (the deep dive's planner held charges back on 28% of its dawns), so a fourth on a fixed cell decides nothing.
  - *Fires by itself at first light*. Position now matters a great deal and almost always the same way: the bottom row is best in 78% of seasons and leaves the bank where it was without an exploder ($98k); the ridge row costs $10k to $30k a season; 165 of 2,400 placements lose the lodge. The planner, choosing with two days of sight, did $3.7k worse than with no exploder at all and lost the lodge in 18 of 480 seasons, every one of them no longer preventable on the dawn it fell or the dawn before. That is a dominant move ("bottom row") and losses that trace to a choice made days earlier with nothing on the forecast to make it by.

Also tried and left out: a second thaw in mid-season. It wipes the mountain clean for everyone, and the planner's lead over Greedy fell by $2.2k ± 0.7 (120 seasons). The thaw stays on the last morning, as the deep dive has it.

The same check on the generator as it ships (`npm run model-check`, 480 seasons):

| | Lead over Greedy, change | Lead over Preview-follower, change |
| --- | --- | --- |
| The dump | +$1.30k ± 0.33 | +$1.07k ± 0.33 |
| Thaw | +$0.11k ± 0.03 | +$1.29k ± 0.11 |
| Race day | +$1.40k ± 0.09 | +$1.37k ± 0.09 |
| All three | +$2.80k ± 0.35 (294 seasons up, 136 down) | +$3.61k ± 0.34 (318 up, 116 down) |

With all three the lodge is lost by players who do not read the forecast four times as often (Greedy 13 of 480 against 3; Preview-follower 12 against 0), every time still preventable the dawn before.

## Inside one dawn

The deep dive's own check found that following the best-looking preview is nearly as good as solving the dawn (76% against 77% over its seasons). Measured directly: on every board the planner met, what would the preview-follower have taken from that same board, against the most the dawn can pay?

| | Boards | Preview-follower takes | Falls short on |
| --- | --- | --- | --- |
| Before: phase 1's generator, all dawns | 720 | 99% of what the dawn can pay | 2% of boards |
| After: the 80 winters, sun dawns | 800 | 99% | 4% |
| After: race day | 80 | 99% | 4% |
| After: **the thaw** | 80 | **87%** | **29%** |
| After: all dawns | 960 | 98% | 6% |

On an ordinary dawn any safe shot makes the mountain look better, so one preview at a time finds its way. In a thaw everything left comes down at noon, a lane needs two charges before the count changes, and the first of the two shows no gain in the preview: the player has to solve the dawn. That is the one place the gap opens. Over whole seasons the preview-follower and the today-solver still finish level (70% and 70% over the 80 winters; 80% and 80% before), so the depth of the game remains where the deep dive put it, in the carry-over, with the thaw as a last dawn that has to be counted and not followed. I found no extra and no small rule that opens the gap on ordinary dawns without changing what the deep dive's rules are.

## The first season

Storms on the nights after Dawn 3 to 11: west wind, ridge, low, east wind + Face, west wind + low, Face + ridge, west wind, the dump, ridge. Race day is Dawn 10 (on the notice board from Dawn 8, with a west wind loading the Horn on its eve), the dump lands before Dawn 11, the thaw is Dawn 12. The storms were picked from 400 candidate sequences with this shape, played by the bots: the planner keeps the lodge and takes the full $13k on race day; the today-only players bank far less; firing nothing loses the lodge in mid-season, not at the start; and the whole season can be searched to the end.

| Player | Dawn 1 to 12 | Bank | Medal |
| --- | --- | --- | --- |
| The solver's best line | | **$110k** of $112k | gold, a perfect season |
| Planner | 9 9 9 9 9 9 7 6 9 13 9 7 | $105k | gold (95% of the best) |
| Greedy, and the Preview-follower | 9 9 9 9 9 5 0 0 0 13 5 0 | $68k | bronze (62%) |
| Careless | 9 9 6 2 9 5 0 0 lodge | $40k | none |
| Fires nothing | 9 9 0 0 6 5 0 0 lodge | $29k | none |

The best is exact: `node tools/verify-winters.js --first` searches every line (23,926 boards) and proves no line banks $111k or more with the lodge standing. No full bluebird season exists in the first season: perfect play still gives $2k up.

## The winters (seeds)

`npm run winters -- --count 80`

A season is drawn from its seed, played by the planner and by the player who fires nothing, and then searched to the end with a bound (`bestSeason`). A draw is thrown away, and the seed drawn again, if the planner loses the lodge (0 draws), if firing nothing keeps the lodge and banks half of the best (0 draws), or if the search has not finished after 60,000 boards (176 of 256 draws; they are not harder to play, only longer to prove). All 80 seeds found a winter, after 2.2 extra draws on average.

- Best line: $112k (a full bluebird season exists) in 20 winters, $110k in 26, $109k in 14, $108k in 6, $107k in 8, $99k to $106k in 6.
- The planner banks 91% of the best on average: gold in 62 winters, silver in 16, bronze in 2. It never loses the lodge.
- `test/score.test.js` replays the best line of every winter through the season module: all twelve dawns, lodge standing, bank equal to the best on record; and runs the search again on four of them.

## Through the page

`npm run e2e:season` on the Spark (NVIDIA GB10, hardware GL), headless Chromium.

| Season, player, input, window | Result | Dawn by dawn |
| --- | --- | --- |
| the first season: planner, by touch at 390x844 | $105k of the best $110k: gold; lodge stands | 9 9 9 9 9 9 7 6 9 13 9 7 |
| the first season: planner, by mouse at 1280x720 | $105k of the best $110k: gold; lodge stands | 9 9 9 9 9 9 7 6 9 13 9 7 |
| the first season: planner, by keys at 1280x720 | $105k of the best $110k: gold; lodge stands | 9 9 9 9 9 9 7 6 9 13 9 7 |
| seed 2: planner, by touch at 390x844 | $107k of the best $112k: gold; lodge stands | 9 9 9 9 9 9 9 13 9 6 7 9 |
| seed 2: planner, by mouse at 1280x720 | $107k of the best $112k: gold; lodge stands | 9 9 9 9 9 9 9 13 9 6 7 9 |
| seed 2: planner, by keys at 1280x720 | $107k of the best $112k: gold; lodge stands | 9 9 9 9 9 9 9 13 9 6 7 9 |
| seed 13: planner, by touch at 390x844 | $106k of the best $110k: gold; lodge stands | 9 9 9 9 9 9 9 5 7 13 9 9 |
| seed 13: planner, by mouse at 1280x720 | $106k of the best $110k: gold; lodge stands | 9 9 9 9 9 9 9 5 7 13 9 9 |
| seed 13: planner, by keys at 1280x720 | $106k of the best $110k: gold; lodge stands | 9 9 9 9 9 9 9 5 7 13 9 9 |
| the first season: the solver's best line, by mouse at 1280x720 | $110k of the best $110k: gold, perfect; lodge stands | 9 9 9 9 9 9 7 9 9 13 9 9 |
| seed 13: the solver's best line, by touch at 390x844 | $110k of the best $110k: gold, perfect; lodge stands | 9 9 9 9 9 9 9 7 9 13 9 9 |
| the first season: preview-follower, by touch at 390x844 | $68k of the best $110k: bronze; lodge stands | 9 9 9 9 9 5 0 0 0 13 5 0 |
| the first season: fires nothing, by keys at 1280x720 | $29k of the best $110k: no medal; lodge lost at Dawn 9 | 9 9 0 0 6 5 0 0 L |
| the first season: habit (always undercut the lowest), by mouse at 1280x720 | $48k of the best $110k: no medal; lodge lost at Dawn 9 | 9 9 9 6 6 9 0 0 L |
| seed 2: fires nothing, by touch at 390x844 | $25k of the best $112k: no medal; lodge lost at Dawn 10 | 9 2 6 6 2 0 0 0 0 L |

15 seasons played from the first screen to the summary. After every charge, Noon and night the page's saved season equals the season module's, every slide's size in every cell equals the rules', and what is drawn (slabs, cracks, debris, trees, lift, lodge, closed runs, race gates, the thaw) is what the rules hold. Console errors and warnings in all of them: 0.

Covered along the way (one example of each):

- seed 2 typed on the first screen by touch: Dawn 1 of that winter, the seed in the title, no coaching
- Dawn 1: top first buries Blue, the coach says Retry, Retry gives the dawn back
- Dawn 2: Noon untouched takes the lift out, Retry on the result card gives the dawn back
- mute: -27.4 dBFS playing, -180 dBFS muted, -27.8 dBFS back on
- restart asks first; Keep playing changes nothing
- reload after the first charge of Dawn 6: Continue brings back the same season and mountain
- reload on Dawn 10's result card: Continue shows the same result
- Replay Dawn 6: the dawn again for practice ($5k in the season, $5k this time), Retry works, nothing banked or saved, back to the summary
- Another winter: the first screen again with seed 17 in the field; Play starts that winter at Dawn 1
- Play again starts the first season again at Dawn 1; Start again does too

Layout at 360x640, 430x932, 1920x1080 and 3440x1440 (and at 390x844 and 1280x720 in the seasons above): the first screen with the seed field, Dawn 1, a result, the night, Dawn 8 with both views, race day, the thaw and its Noon view, the last result, the summary with its medal, the summary of a winter with its replay line, and the first screen after Another winter. Everything shown is inside the window, no card is cut off, nothing scrolls or zooms, every button and the seed field are at least 44 px, the day's tag is clear of the corner buttons, and every start cell takes a tap. Start cells: 54.7 x 57 px at 360x640, 68.3 x 71.3 at 430x932, 116 x 119.8 at 1920x1080, 154.6 x 159.7 at 3440x1440.

Live resize in mid-slide at 1280x720: resized to 900x600, 640x900, 1600x700, 400x800 and back while 12 cells came down into the lift; the picture follows the window and the slide ends as the rules say.

Frame rate through the biggest slide of the season (the last dawn of the planner with no charge fired: the thaw brings down all 16 cells, through the forest and into the lodge), at real speed:

| Window | Average | 1% low | Worst frame | Frames over 33 ms | Drawn at | First frame |
| --- | --- | --- | --- | --- | --- | --- |
| phone-390x844 | 60 fps | 59.5 fps | 16.8 ms | 0 of 1022 | 2x | 517 ms |
| small-phone-360x640 | 60 fps | 59.5 fps | 16.8 ms | 0 of 1023 | 2x | 493 ms |
| large-phone-430x932 | 60 fps | 59.5 fps | 16.8 ms | 0 of 1022 | 2x | 248 ms |
| desktop-1280x720 | 60 fps | 59.5 fps | 16.8 ms | 0 of 1020 | 1x | 463 ms |
| desktop-1920x1080 | 60 fps | 59.5 fps | 16.8 ms | 0 of 1022 | 1x | 262 ms |
| ultrawide-3440x1440 | 60 fps | 59.5 fps | 16.8 ms | 0 of 1021 | 1x | 294 ms |

GL: ANGLE (NVIDIA Corporation, NVIDIA GB10/PCIe, OpenGL 4.5.0).

The single-file build (`dist/powder-keg-avalanche.html`, 1 MB) played the same way: the whole first season by taps at 390x844 from the file on disk, and again from its sandboxed play link, where nothing can be stored (the first screen says so, and the season is kept in memory). Sound running after the first tap (−27 dBFS playing, silent when muted), no console errors or warnings, and the page asked for nothing but itself.

After the runs every server and browser the tests started was closed, and nothing was left playing sound.

## Unit tests

`npm test`: 73 tests pass (57 before this phase): rules 20 (the thaw and race day among them, and 250 random dawns against the checked model), the document's worked dawns 7, the flat prototype's run 9, seasons 14, seeded seasons and the whole-season search 5, scoring and the seed list 7 (the best line of the first season and of all 80 winters is replayed), the coach 8, the drawn plans 3. The flat prototype's own page test (`node test/e2e/play.mjs`) still passes at its four sizes.

## What I could not judge

- Whether race day, the dump and the thaw are fun for a person: the bots show they add decisions and are fair, not that they feel good. No person has played phase 2.
- Whether the coaching lines are enough for a first-time player to understand the dump and the thaw on their dawns.
- Sound on a real phone speaker and frame rate on an ordinary laptop: measured here on the Spark's GPU only (phase 4).
- The bots' "careless" player is one fixed kind of carelessness; people are careless in other ways.
