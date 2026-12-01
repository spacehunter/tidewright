# Tidewright — Design (one page)

OpenGame Game Jam #1, Puzzle & casual track. Desktop browser, mouse + keyboard. Story: see `STORYBOARD.md`.

## What the judges score (opengame.io/jam#scoring: five criteria, equal weight)
| Criterion | Our answer | How we check it |
|-----------|-----------|-----------------|
| Creativity & originality | You never touch a boat: you move the moon, and the sea does the rest. Flood carries boats in, ebb pulls them out, terrain becomes a ratchet. | Each chapter adds one twist to the tide, not a new genre. |
| Depth | 24 solver-checked levels; conflicting boats (deep keel vs tall mast), locks, currents, two moons; 3-shell par per level as a reason to replay. | `tools/solve.mjs` par and budget on every level; no level ships with a trivial or wiggle solution. |
| Fun | Playable in the first second (boots straight into level 1), one drag solves it, instant undo, short levels, a visible storm clock. | Timed first-minute playtests; time to first boat home under 15 s. |
| Performance | Static files, ~2 MB of vendored three.js, no loading screen, 60 fps target. MSAA off on software renderers, resolution drops if fps < 45. | Playtest measures time to first frame at the jam's 5 window sizes and fps over 10 s at 1920x1080. Budget: < 10 MB total, playable < 2 s. |
| Visual fidelity | Painted dusk/night diorama, moonlight on moving water, storm wall, lantern glow; every layer swappable for ComfyUI paintings in one style. | Same-camera before/after shots per art pass, judged blind; keep only what wins. |

## Core rules
- **Moon → tide.** The moon rides a fixed arc across the sky with one notch per tide level (0 to 6). Its
  height *is* the tide: low on the left horizon is low water, high on the right is high water. The sea follows
  the moon smoothly while you drag; on release the moon settles on the nearest notch.
- **Boats drift; the player only moves the moon.** Every one-level rise (flood) carries each floating boat
  toward the harbour until something stops it; every one-level fall (ebb) carries it back out to sea the same
  way. A boat floats when the water over its cell is at least its *draft*; otherwise it is aground and stays
  put. It cannot enter a cell that is too shallow, an arch it cannot clear (*tide + mast > arch*), or a cell
  another boat holds. Boats that reach the harbour are moored for good.
- **Why drifting, not dragging boats.** One input keeps the whole puzzle in the tide: every boat answers to
  the same water, so the puzzle is about *order* (who must cross the bar while the water is high, who must
  slip under the arch while it is low) instead of steering. The flood/ebb push turns the terrain into a
  ratchet: a sandbar that blocks a boat on the way in also holds it when the water falls. Playtests of a
  one-cell-per-step variant (solver-checked) gave opaque wiggle solutions; "drift until stopped" gives short,
  readable ones.
- **Hazard.** If the water rises while a boat is stuck under an arch, its mast snaps: level lost.

## Win, lose, score
- **Win:** every boat moored. **Lose:** a mast snaps, or the storm arrives.
- **Moves = tides.** Every time the tide changes direction (and the first time it moves) a new tide begins.
  Mouse and keyboard cost the same. The storm front (pips in the HUD, a dark wall sweeping in from the sea)
  arrives after the level's tide budget.
- **Shells:** 3 at par (the solver's minimum), 2 within par + 2, 1 otherwise. Undo (Z) and restart (R) are free.
- Every level is checked by `tools/solve.mjs` (fewest tides, solvable within budget) before it ships.

## Chapters (4 × 6 = 24 levels)
1. **Moonrise** — reefs, sandbars as ratchets, arches, then two and three boats (skiff, tall sloop, deep barge)
   whose needs conflict.
2. **Locks (Gatewater)** — click a gate to shut it: the basin behind keeps its water level while the sea
   moves; open it to let the levels meet. One gate, then gates in series, then boats waiting in a lock.
3. **Currents (the Race)** — stream cells push floating boats one cell their way after each step; aground
   boats ignore them. Use low water to "park" a boat out of a current.
4. **Twin Moons (the Eye)** — a second, smaller moon with its own arc; tide = sum of both. Two drags, one sea:
   fine-grained levels and boats that need an exact height.

## Art direction
Side-on painted diorama under an orthographic camera: layered sky, stars and moon; distant hills; the sea as
a translucent cross-section so the seabed, keels and reefs read through it; rock arches, quay and lighthouse
in front. Dusk-to-night palette (indigo sky, mauve horizon, teal water), the moon's cool light as a broken
path on the water, amber lantern light as the only warm accent. Readability first: draft and mast heights
are drawn to scale against the tide gauge, so a player can read every rule from the picture. Painted layers
come from local ComfyUI (style in `art/STYLE.md`) and replace the greybox layer by layer.

## Audio plan
The organisers say sound matters most and procedural sound often sounds thin, so the sea, wood and bells are
real recordings (CC0, credited in `LICENSES.md`) or generated sound effects, with light WebAudio processing on
top: a sea bed that swells louder at high tide, a glassy chime per tide notch pitched with the tide, wood creak
when boats drift, a harbour bell on mooring, thunder that grows as the storm closes, a short musical phrase on
win and a quiet night-time score per chapter. Opus files, small, streamed after the first frame. Mute toggle
(M); audio starts only after the first input. (The jam's ElevenLabs sponsor track could cover the sound
effects and voice lines; that needs Joe's account and is his call.)

## Milestones
| | Dates | Deliverable |
|-|-------|-------------|
| M1 | Nov 30 – Dec 1 | Design + storyboard, scaffold, playable core loop, 3 greybox levels, solver, playtest script |
| M2 | Dec 2 – Dec 4 | Chapter 1 complete (6 levels, multi-boat), storyboard approved, first painted layers in game |
| M3 | Dec 5 – Dec 7 | Locks and currents (chapters 2–3, 12 levels), story panels between chapters |
| M4 | Dec 8 – Dec 10 | Twin moons (chapter 4), audio, juice, full playtest pass and tuning |
| M5 | Dec 11 – Dec 12 | Polish, perf on low-end GPUs, credits/licences, `opengame check`, private preview played, **upload Dec 12** (buffer to the Dec 18 close) |
