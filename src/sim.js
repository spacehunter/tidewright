// Tidewright rules engine. Pure data in, pure data out: no DOM, no three.js.
//
// The tide is an integer level 0..maxTide set by the moon. Every one-level
// change of the tide is a "step". A rising step (flood) carries each floating
// boat toward the harbour until something stops it; a falling step (ebb)
// carries it back out to sea the same way. A boat floats when the water over its cell is at least its
// draft; a boat that does not float is aground and stays put. A boat can only
// enter a cell where it would float, where its mast clears any arch, and that
// no other boat occupies. If the water rises under an arch until a boat's mast
// no longer clears it, the mast snaps and the level is lost.
//
// Moves are counted in tides: every time the tide changes direction (and the
// first time it moves) a new tide begins. The storm arrives after `budget`
// tides.

export function initialState(level) {
  return {
    tide: level.startTide ?? 0,
    dir: 0,
    moves: 0,
    boats: level.boats.map((b) => ({ x: b.x, moored: b.x >= level.harbour, wrecked: false })),
    status: 'play',
    reason: null,
  };
}

export function cloneState(s) {
  return { ...s, boats: s.boats.map((b) => ({ ...b })) };
}

export function depthAt(level, x, water) {
  return water - level.bed[x];
}

export function floatsAt(level, boatDef, x, water) {
  if (x >= level.harbour) return true;
  return depthAt(level, x, water) >= boatDef.draft;
}

export function ceilingAt(level, x) {
  const c = level.arches?.[x];
  return c === undefined ? Infinity : c;
}

export function clearsAt(level, boatDef, x, water) {
  return water + boatDef.mast <= ceilingAt(level, x);
}

function occupied(state, x, self, level) {
  if (x >= level.harbour) return false;
  return state.boats.some((b, i) => i !== self && !b.moored && b.x === x);
}

// Apply one tide step (d = +1 or -1). Returns { state, events }.
// Never mutates the input state.
export function step(level, prev, d) {
  const events = [];
  if (prev.status !== 'play') return { state: prev, events };
  const tide = prev.tide + d;
  if (tide < 0 || tide > level.maxTide) return { state: prev, events };

  const s = cloneState(prev);
  if (d !== s.dir) {
    if (s.moves >= level.budget) {
      s.status = 'lost';
      s.reason = 'storm';
      events.push({ type: 'storm' });
      return { state: s, events };
    }
    s.moves += 1;
    s.dir = d;
    events.push({ type: 'turn', moves: s.moves });
  }
  s.tide = tide;

  // Lead boats move first so a queue travels together.
  const order = s.boats.map((_, i) => i).sort((a, b) => (s.boats[b].x - s.boats[a].x) * d);
  for (const i of order) {
    const b = s.boats[i];
    if (b.moored) continue;
    const def = level.boats[i];
    if (!floatsAt(level, def, b.x, tide)) continue;
    // The current carries the boat until something stops it.
    let moved = false;
    for (;;) {
      const dest = b.x + d;
      if (dest < 0) break;
      if (!floatsAt(level, def, dest, tide)) break;
      if (!clearsAt(level, def, dest, tide)) break;
      if (occupied(s, dest, i, level)) break;
      b.x = dest;
      moved = true;
      if (dest >= level.harbour) {
        b.moored = true;
        events.push({ type: 'moor', boat: i });
        break;
      }
    }
    if (moved) events.push({ type: 'drift', boat: i, x: b.x });
  }

  if (d > 0) {
    s.boats.forEach((b, i) => {
      if (!b.moored && !clearsAt(level, level.boats[i], b.x, tide)) {
        b.wrecked = true;
        s.status = 'lost';
        s.reason = 'mast';
        events.push({ type: 'wreck', boat: i });
      }
    });
  }

  if (s.status === 'play' && s.boats.every((b) => b.moored)) {
    s.status = 'won';
    events.push({ type: 'won' });
  }
  return { state: s, events };
}

// Shells: 3 at or under par, 2 within two tides of par, otherwise 1.
export function shellsFor(level, moves) {
  if (moves <= level.par) return 3;
  if (moves <= level.par + 2) return 2;
  return 1;
}
