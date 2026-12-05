# Powder Keg: build plan

Powder Keg is the entry for OpenGame Game Jam #1 (entries close Dec 18, 2026; the upload happens around Dec 12 to 13 to leave time for the jam's automated review). The design is [the deep dive](powder_keg_deep_dive.html): it is the agreed storyboard and rulebook.

The build has five phases. Each ends in a pull request.

- [x] **1. The whole season playable in the avalanche look.** Every dawn in 3D: preview and fire three charges, the forecast, the Noon view and the Tomorrow view, Noon, the slide, the result, the night and its storm, the next dawn with the mountain carried over. The three teaching dawns with their coaching, then the connected dawns to Dawn 12, the lodge loss, the season summary, Play again. Saved in localStorage. First-class on a desktop (hover, click, keyboard, a wide layout) and on a phone in portrait. The slide reads as a mass of snow and the powder cloud has form.
- [ ] **2. Depth and content.** The season extras from the deep dive, model-checked first (cold snap, thaw, the dump, the exploder, race day); boards verified by solver; the difficulty curve; medals, seeds and other reasons to replay.
- [ ] **3. Look, sound and story pass.** Mountain, resort and weather art; the characters and story beats; title and menus; music; credits and licences.
- [ ] **4. Performance and jam compliance.** Load time, smoothness on an ordinary laptop, all window sizes, keyboard play, the build folder with `index.html` at its root.
- [ ] **5. Private preview upload (needs Joe), the jam's automated review, fixes, final publish.**

## What phase 1 left for later

- The season is the checked model's season 18 with every day a sun day. Cold snaps and thaws are in the rules module and the checked model but not in the season yet; the exploder and race day are not model-checked. All of these are phase 2.
- No medals, seeds or "furthest from the solver" replay on the summary: phase 2.
- No story text beyond the coaching, no characters, title screen or music: phase 3.
- The game lives in `avalanche/`; the root `index.html` is still the flat prototype. The jam needs the game's `index.html` at the root of the upload: phase 4 makes that build folder.
