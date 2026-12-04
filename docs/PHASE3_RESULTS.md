# Powder Keg phase 3: results

Phase 3 of the [build plan](PLAN.md): the look, sound and story pass. The rules, the boards, the seeds and the scoring are untouched (`src/rules.js`, `src/content.js`, `src/generator.js`, `src/winters.js`, `src/score.js`, `src/season.js` and `src/solver.js` have no changes in this phase), and the noon slide's staging is the same sequence with the same timings as before, in a richer scene.

## In short

| | Phase 2 | Phase 3 |
| --- | --- | --- |
| Unit tests | 73 pass | 86 pass (the same 73, 6 for the story and the names, 7 for the music) |
| Seasons played through the page by bots | 15 | 15, plus the title and menus by each input, all with the story, people and endings checked |
| Frame rate through the biggest slide, Spark GPU | 60 fps at six sizes | 60 fps at six sizes, no frame over 33 ms |
| The same on software GL (a stand-in for a weak GPU) | 30 fps phone, 22 fps desktop | 26 fps phone, 20 fps desktop |
| First frame | 0.25 to 0.5 s | 0.35 to 0.9 s |
| What the page loads | 1,003 kB (274 kB gzipped), 21 files | 1,211 kB (381 kB gzipped), 31 files |
| The single-file build | 1,037 kB (272 kB gzipped) | 1,271 kB (381 kB gzipped) |
| Console errors and WebGL warnings | 0 | 0 |

The extra 208 kB is 62 kB of fonts (two weights of Barlow Condensed and one of Caveat, as Latin subsets) and 145 kB of the game's own code, unminified: the music and the new sounds, the sky, the resort and its people, the story and the menus. Nothing else was added: no images, no audio files.

## What was built

1. **The mountain as a place.** A cirque with ribs of rock and gullies of snow, far ranges, a protection forest twice as dense that leaves stumps, a chalet for a lodge with lit windows, smoke and a pool of light, lattice lift towers, corduroy pistes with marker poles, a patrol hut on the crest with the patroller beside it, huts down the valley, a snowcat that grooms the pistes at night. When the resort opens, skiers come down the runs that opened and ride the chairs; none on a run that did not open. The three snow states have three surfaces (bare slope; rippled slab; thick slab broken into plates with a crack), so they read without colour.
2. **Sky, light and weather.** The edge of the sunlight comes down the cirque from first light to noon and leaves at dusk; night is moonlit. Tonight's storm stands on the rim it will cross, nearer with each charge, and spindrift streams off the crest before a windy night. Snow falls across the whole picture at night, heaviest for the dump. The thaw has haze and wet, cracked amber. Race day has gates, a finish arch, bunting, a crowd and racers.
3. **Snow.** A charge throws a fan of snow and leaves a scorched crater until the night; slides throw spray where they enter the apron and where they stop; debris is a greyer, lumpier mass than the slope it lies on. The mass, the powder cloud and the staging of noon are phase 1's and 2's, unchanged in timing.
4. **The story**, in single lines that never take the controls: a page of Anselm's notebook at each dawn of the first season, Ines on the takings and the radio's forecast as night falls, Tobi when the lift is hurt, and two endings. Names and the working title are in `src/names.js`.
5. **Title screen, first minute, menus.** The title looks up at the cirque from the valley; Start sweeps the camera down onto Dawn 1 in a second and a half, with the first page of the notebook and the coach's mark already up. Pause and settings (sound and music levels, mute, story notes, restart, a winter by its seed, title screen), How to play (the three snow states, the rules in three sentences, the keys), Credits. The season summary lands a medal, stamps the twelve days and signs the last page.
6. **One interface.** Trail-sign lettering for titles, numbers and buttons, the system face for sentences, one panel style. Checked at 360x640 to 3440x1440.
7. **Sound and music**, all synthesised: music for the title, dawn, the held breath, silence for the slide, the release, the loss, the night and both endings; new beds (snowfall, skiers, drips, the race crowd's cowbells) and one-shots (interface, page, pencil, radio, gust, snow loading, medal, stamps, the coach's chime). Separate levels, mute, a pause that ducks.
8. **Licences**: [LICENSES.md](LICENSES.md), and the same in the game's credits.

## Unit tests

`npm test`: 86 pass. Rules 20, the document's worked dawns 7, the flat prototype's run 9, seasons 14, seeded seasons 5, scoring and seeds 7, the coach 8, the drawn plans 3 (all as in phase 2), the story and names 6, the music 7.

## Through the page

`npm run e2e:season` on the Spark (NVIDIA GB10, hardware GL), headless Chromium, the clock at 8x. After every charge, Noon and night the page's saved season equals the season module's, every slide's size in every cell equals the rules', and what is drawn (slabs, cracks, debris, trees, lift, lodge, closed runs, race gates, the thaw, and now the people) is what the rules hold.

| Season, player, input, window | Result | Dawn by dawn |
| --- | --- | --- |
| the first season: planner, by touch at 390x844 | $105k of the best $110k: gold; lodge stands | 9 9 9 9 9 9 7 6 9 13 9 7 |
| the first season: planner, by mouse at 1280x720 | $105k of $110k: gold; lodge stands | 9 9 9 9 9 9 7 6 9 13 9 7 |
| the first season: planner, by keys at 1280x720 | $105k of $110k: gold; lodge stands | 9 9 9 9 9 9 7 6 9 13 9 7 |
| seed 2: planner, by touch, by mouse, by keys | $107k of $112k: gold; lodge stands | 9 9 9 9 9 9 9 13 9 6 7 9 |
| seed 13: planner, by touch, by mouse, by keys | $106k of $110k: gold; lodge stands | 9 9 9 9 9 9 9 5 7 13 9 9 |
| the first season: the solver's best line, by mouse | $110k of $110k: gold, perfect; lodge stands | 9 9 9 9 9 9 7 9 9 13 9 9 |
| seed 13: the solver's best line, by touch | $110k of $110k: gold, perfect; lodge stands | 9 9 9 9 9 9 9 7 9 13 9 9 |
| the first season: preview-follower, by touch | $68k of $110k: bronze; lodge stands | 9 9 9 9 9 5 0 0 0 13 5 0 |
| the first season: fires nothing, by keys | $29k of $110k: no medal; lodge lost at Dawn 9 | 9 9 0 0 6 5 0 0 L |
| the first season: habit (always undercut the lowest), by mouse | $48k of $110k: no medal; lodge lost at Dawn 9 | 9 9 9 6 6 9 0 0 L |
| seed 2: fires nothing, by touch | $25k of $112k: no medal; lodge lost at Dawn 10 | 9 2 6 6 2 0 0 0 0 L |

The results are the same, dawn for dawn, as phase 2's table: nothing in the look, sound or story changes what a line of play banks.

New in this phase, checked along the way (one example of each):

- the title screen shows the title from `src/names.js`; the first page of the notebook is up at Dawn 1 ("Mara. The Keg is yours now. Never the top first. Ask me how I know.") and goes with the first charge, a tap off the slope, or Escape; nothing else changes
- every dawn's page is the story module's line for that dawn; after the planner gives up the upper forest the page reads "Half of the Bannwald." and the notes that follow are a few words
- every line of the evening is said in the night's banner under its speaker's name (Ines, Tobi when the lift is down, the radio with the forecast); a tap or Enter in the night skips them and hurries the dawn
- skiers come down every run that opened and ride the lift; nobody is ever on a run that did not open, on the lift when it is down, or out before Noon
- the storm is drawn over the rim on the nights it loads the mountain
- pause and settings by touch, mouse and keys: the clock stands; the music and sound levels move, are heard at that level and are kept; story notes switch off and on; How to play and Credits open and come back; Resume
- Restart season from the pause menu asks first; a winter by its seed from the pause menu asks first, and Keep playing changes nothing; Title screen from the pause menu, then Continue: the same season
- both endings: the lodge stands, the last page is blank and is signed "Mara", with Ines's last word for that medal; the lodge is lost, "The notebook stops at Dawn 9."
- credits from the title screen, the pause menu and the summary name the game, three.js and its licence, both fonts and theirs, and say the sound is synthesised
- all that phase 2 checked: a seed typed in, a teaching dawn played again, mute (−27 dBFS playing, −180 muted), reloads in mid-season and on a result card, the practice replay, Another winter, Play again, Start again

**Layout** at 360x640, 430x932, 1920x1080 and 3440x1440 (and at 390x844 and 1280x720 in the seasons above): the title screen, its credits, How to play and Settings, Dawn 1 with the notebook's page, the pause menu, a result, the night, Dawn 8 with both views, race day, the thaw and its Noon view, the last result, the summary with its medal and signed page, the summary of a winter, the first screen after it. Everything shown is inside the window, no card is cut off, nothing scrolls or zooms, every button, field and slider is at least 44 px, no start cell is under the notebook's page, and every start cell takes a tap. Start cells: 54.7 x 57 px at 360x640, 68.3 x 71.3 at 430x932, 103.3 x 108.2 at 1920x1080, 137.8 x 144.3 at 3440x1440 (a little smaller than phase 2's on the wide layouts, where the patrol hut on the crest is now kept in the picture).

**Live resize in mid-slide** at 1280x720: resized to 900x600, 640x900, 1600x700, 400x800 and back while 12 cells came down into the lift; the picture follows the window and the slide ends as the rules say.

**The single-file build** (`dist/powder-keg-avalanche.html`, 1.27 MB, fonts inside): the whole first season by taps at 390x844 and the title and menus by all three inputs from the file on disk; and the whole first season by taps from its sandboxed play link, where nothing can be stored (the first screen says so). No console errors or warnings, and the page asked for nothing but itself.

## Frame rate

Through the biggest slide of the season (the thaw brings down all 16 cells left by the planner who fires nothing on the last dawn, through the forest and into the lodge), at real speed.

| Window | Spark GPU: average | 1% low | Worst frame | Frames over 33 ms | Drawn at | First frame | Software GL: average (phase 2) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| phone-390x844 | 60 fps | 59.5 fps | 16.8 ms | 0 | 2x | 872 ms | 26 fps (30) |
| small-phone-360x640 | 60 fps | 59.5 fps | 16.8 ms | 0 | 2x | 507 ms | 32 fps |
| large-phone-430x932 | 60 fps | 59.5 fps | 16.8 ms | 0 | 2x | 370 ms | 23 fps |
| desktop-1280x720 | 60 fps | 59.5 fps | 16.8 ms | 0 | 1x | 612 ms | 20 fps (22) |
| desktop-1920x1080 | 60 fps | 59.5 fps | 16.8 ms | 0 | 1x | 336 ms | 10 fps |
| ultrawide-3440x1440 | 60 fps | 59.5 fps | 16.8 ms | 0 | 1x | 369 ms | 5 fps |

GL: ANGLE (NVIDIA Corporation, NVIDIA GB10/PCIe, OpenGL 4.5.0) for the Spark's GPU; ANGLE (SwiftShader) for software GL, which draws every pixel on the CPU and is far slower than any real GPU at the large sizes. Phase 2 was measured on software GL at two sizes only (in brackets). The first frame is the time from the page's start to the first picture a player can act on; it varies from run to run by a few hundred milliseconds (0.36 to 0.77 s for the phone size over three runs).

On software GL the page turns itself down as it goes (fewer pixels, then shadows redrawn every sixth frame, then less powder, then half the scenery's trees), so the figures compare what a weak device ends up with: phase 3 costs about a tenth more than phase 2 there. Getting to that took three changes after the first measurement (18 fps on the phone size): scenery trees with a quarter of the triangles that cast no shadow, the light's edge worked out per corner and not per pixel, and shadows throttled before the powder is thinned. What it buys is everything in "What was built".

## Sound

`node tools/audio-check.mjs` renders every sound and every part of the music offline and measures it; all checks pass.

| | Level (RMS, default settings) |
| --- | --- |
| Music: dawn | −37 to −36 dBFS, sounding in a fifth of the time at the start of a season |
| Music: held breath | −40 dBFS, one tone, no movement after 2.5 s |
| Music: silence | nothing (−160 dB against the same passage with music) |
| Music: release, a full day | −32 dBFS, its first phrase −29 |
| Music: title, night, kept, lost | −29, −44, −27, −37 dBFS |
| A charge's thump, the crack, the tower hit | peaks −2 to −4 dBFS: clearly on top |
| The slide's rumble at three cells | −17 dBFS |
| Interface taps | peaks −27 dBFS, 30 to 90 ms |
| A whole performance (title to the medal) | peak −2.6 dBFS, no clipping; −2.1 with both levels at 1 |

Mute silences everything; music at 0 removes exactly the music; sound at 0 leaves exactly the music; pause drops the beds and the music by 9.5 dB and brings them back; nothing sounds before the first input (the first half second of a render is digital silence). The recorded videos carry the page's own sound, rendered from the log of what it played: mean −25 dBFS, peak −2 dBFS over the three and a half minutes.

After the runs every server and browser the tests and tools started was closed, and nothing was left playing sound.

## Licences

Three third-party things ship: three.js r184 (MIT), Barlow Condensed and Caveat (SIL OFL 1.1), each with its licence file in `vendor/`. Everything else is made by the game's own code. No image files, no audio files, no generated images. The deep dive's FLUX.2 concept pictures are not in the repository. Full list: [LICENSES.md](LICENSES.md).

## The three weakest things still on screen

1. **Noon on the open slope is plain.** Under the high sun the bare cells are flat white facets with a faint grid; the mountain has less form at noon than at dawn or dusk.
2. **The forecast is hard to see coming on a phone.** The storm's cloud stands on the rim, which on a portrait phone is the strip under the dawn's text; there the flakes on the cells and the spindrift carry it. On a wide window it reads well.
3. **People are small and simple.** Skiers, the crowd and the patroller are a dozen boxes each, about 12 px tall on a phone: they read as life, not as characters.

## What I could not judge

- How it sounds to a person: the levels are measured, the music was never heard by anyone. Whether the dawn's music stays pleasant over twenty minutes is a listening question.
- How it runs on an ordinary laptop's integrated GPU or a real phone: measured here on the Spark's GPU and on software GL only (phase 4).
- Whether the story's lines land. They are short and in the right places; whether Anselm, Ines and Tobi feel like people from one line each is for a reader.
- Whether the three snow surfaces are enough for a colour-blind player in practice: they differ in texture, thickness and motion, but no colour-blind person has looked.
- Whether "Powder Keg" and the placeholder names should stay.
