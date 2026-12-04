# Powder Keg: build plan

Powder Keg is the entry for OpenGame Game Jam #1 (entries close Dec 18, 2026; the upload happens around Dec 12 to 13 to leave time for the jam's automated review). The design is [the deep dive](powder_keg_deep_dive.html): it is the agreed storyboard and rulebook.

The build has five phases. Each ends in a pull request.

- [x] **1. The whole season playable in the avalanche look.** Every dawn in 3D: preview and fire three charges, the forecast, the Noon view and the Tomorrow view, Noon, the slide, the result, the night and its storm, the next dawn with the mountain carried over. The three teaching dawns with their coaching, then the connected dawns to Dawn 12, the lodge loss, the season summary, Play again. Saved in localStorage. First-class on a desktop (hover, click, keyboard, a wide layout) and on a phone in portrait. The slide reads as a mass of snow and the powder cloud has form.
- [x] **2. Depth and content.** The season extras from the deep dive, each model-checked before it went in: race day, the dump and the thaw passed and are in the game; the cold snap and the exploder did not and are dropped ([results](PHASE2_RESULTS.md)). A first season with an arc, one idea to a dawn. Every season solved from end to end, so its best income is known and the medals are measured against it. 80 winters by seed, the seed of the day, and the replay of the dawn furthest from the solver's best.
- [x] **3. Look, sound and story pass.** The mountain and resort as a place (the light as the clock, the forest, the lodge, skiers on the runs that opened, damage that stays), weather seen coming, snow in the air, the story in single lines (the notebook, the evening, two endings), a title screen, pause and settings, a medal with some ceremony, music and more sound, credits and [licences](LICENSES.md) ([results](PHASE3_RESULTS.md)).
- [x] **4. Performance and jam compliance.** The build folder with `index.html` at its root (`npm run build`: four files, 884 kB, nothing fetched), measured on real hardware (the Mac in Chrome and WebKit, a Pixel in Chrome, a slowed-down laptop stand-in, software GL), quality that steps down by itself when frames run long, saving that works where storage is refused, the reviewer's path checked end to end (mouse, keys, every window size, zoom, a hidden tab, sound), and the jam's requirements line by line ([checklist](JAM-CHECKLIST.md), [results](PHASE4_RESULTS.md)).
- [ ] **5. Private preview upload (needs Joe), the jam's automated review, fixes, final publish.**

## What is left for later

- No person has played the extras yet: the bots show that race day, the dump and the thaw add decisions and are fair, not that they are fun.
- Inside one dawn, following the best-looking preview is still as good as solving it on every dawn but the thaw. The depth is in the carry-over.
- The game's source lives in `avalanche/`; the root `index.html` is still the flat prototype. What is uploaded is the built folder, `dist/jam/` (`npm run build`), not the repository.
- Frame rate is measured on an Apple-silicon Mac, a Pixel, and stand-ins for a weaker laptop (Chrome slowed four times at a 4K window, and software GL). No ordinary integrated-graphics Windows laptop has run it, and the jam's own test GPU is not named: the first review's frame-rate line is the real answer.
- No iPad or iPhone has run the game: the test iPad could not be reached in phase 4. The iOS Safari sound handling (first tap, back from the background, the ring switch) is written to the documented behaviour and is unproven on a device.
- The jam's SDK is not used. Without its `og.ready()` call the jam estimates time to playable from when the picture stops changing; if the first review warns on that, calling it after the first frame is the fix.
- Nobody has listened to the music on a phone speaker; its levels are measured, not heard.
- The names, the title and the credit line are placeholders in `src/names.js`.
