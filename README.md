# Tidewright

Drag the moon, move the sea, bring every boat home before the storm. A puzzle game for OpenGame Game Jam #1.

- Play: serve the folder with any static server, e.g. `npx serve -l 5180 .`, and open http://localhost:5180/
  (ES modules don't load from `file://`).
- Controls: drag the moon (or anywhere) left/right, or `←`/`→` (`A`/`D`) one notch; `Z` undo, `R` restart,
  `Esc` levels.
- Check levels: `node tools/solve.mjs` (fewest tides per level, must equal par).
- Playtest: `PLAYWRIGHT=<path to playwright> node tools/playtest.mjs http://localhost:5180/ <outDir>`.

Code: `src/sim.js` rules, `src/scene.js` three.js diorama, `src/main.js` game shell, `data/levels.js` levels.
Docs: `docs/DESIGN.md`, `docs/STORYBOARD.md`, `docs/LICENSES.md`.
