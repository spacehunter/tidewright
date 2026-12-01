# Tidewright — Design (one page)

OpenGame Game Jam #1, Puzzle & casual track. Desktop browser, mouse + keyboard. Story: see `STORYBOARD.md`.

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
WebAudio only, generated in the browser, no files to license: a soft sea bed (filtered noise, swells
louder with high tide), a glassy chime per tide notch pitched with the tide, wood creak when boats drift,
a harbour bell on mooring, rising thunder as the storm closes in, a short phrase on win. Mute toggle (M);
audio starts only after the first click.

## Milestones
| | Dates | Deliverable |
|-|-------|-------------|
| M1 | Nov 30 – Dec 1 | Design + storyboard, scaffold, playable core loop, 3 greybox levels, solver, playtest script |
| M2 | Dec 2 – Dec 4 | Chapter 1 complete (6 levels, multi-boat), storyboard approved, first painted layers in game |
| M3 | Dec 5 – Dec 7 | Locks and currents (chapters 2–3, 12 levels), story panels between chapters |
| M4 | Dec 8 – Dec 10 | Twin moons (chapter 4), audio, juice, full playtest pass and tuning |
| M5 | Dec 11 – Dec 12 | Polish, perf on low-end GPUs, credits/licences, **upload Dec 12** (buffer to the Dec 18 close) |
