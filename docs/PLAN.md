# Powder Keg: build plan

Powder Keg is the entry for OpenGame Game Jam #1 (entries close Dec 18, 2026; the upload happens around Dec 12 to 13 to leave time for the jam's automated review). The design is [the deep dive](powder_keg_deep_dive.html): it is the agreed storyboard and rulebook.

The build has five phases. Each ends in a pull request.

- [x] **1. The whole season playable in the avalanche look.** Every dawn in 3D: preview and fire three charges, the forecast, the Noon view and the Tomorrow view, Noon, the slide, the result, the night and its storm, the next dawn with the mountain carried over. The three teaching dawns with their coaching, then the connected dawns to Dawn 12, the lodge loss, the season summary, Play again. Saved in localStorage. First-class on a desktop (hover, click, keyboard, a wide layout) and on a phone in portrait. The slide reads as a mass of snow and the powder cloud has form.
- [x] **2. Depth and content.** The season extras from the deep dive, each model-checked before it went in: race day, the dump and the thaw passed and are in the game; the cold snap and the exploder did not and are dropped ([results](PHASE2_RESULTS.md)). A first season with an arc, one idea to a dawn. Every season solved from end to end, so its best income is known and the medals are measured against it. 80 winters by seed, the seed of the day, and the replay of the dawn furthest from the solver's best.
- [x] **3. Look, sound and story pass.** The mountain and resort as a place (the light as the clock, the forest, the lodge, skiers on the runs that opened, damage that stays), weather seen coming, snow in the air, the story in single lines (the notebook, the evening, two endings), a title screen, pause and settings, a medal with some ceremony, music and more sound, credits and [licences](LICENSES.md) ([results](PHASE3_RESULTS.md)).
- [ ] **4. Performance and jam compliance.** Load time, smoothness on an ordinary laptop, all window sizes, keyboard play, the build folder with `index.html` at its root.
- [ ] **5. Private preview upload (needs Joe), the jam's automated review, fixes, final publish.**

## What is left for later

- No person has played the extras yet: the bots show that race day, the dump and the thaw add decisions and are fair, not that they are fun.
- Inside one dawn, following the best-looking preview is still as good as solving it on every dawn but the thaw. The depth is in the carry-over.
- The game lives in `avalanche/`; the root `index.html` is still the flat prototype. The jam needs the game's `index.html` at the root of the upload: phase 4 makes that build folder, and can minify it (the page is not minified yet).
- Frame rate and sound are measured on the Spark only; an ordinary laptop and a real phone are phase 4. The page turns its own cost down when frames run long (fewer pixels, then less powder, then shadows redrawn less often), but that has only been exercised on software GL.
- Nobody has listened to the music on a phone speaker; its levels are measured, not heard.
- The names, the title and the credit line are placeholders in `src/names.js`.
