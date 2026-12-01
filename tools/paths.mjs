// Recorded cursor paths. Each is a list of keys {t seconds, x, y in 0..1 of the window, down};
// the cursor eases from key to key. Positions come from the world as laid out for this window,
// so the same path works at any window shape.

const ease = (t) => t * t * (3 - 2 * t);

export function sample(keys, t) {
  if (t <= keys[0].t) return keys[0];
  for (let i = 1; i < keys.length; i++) {
    if (t <= keys[i].t) {
      const a = keys[i - 1], b = keys[i];
      const u = (t - a.t) / Math.max(1e-6, b.t - a.t), e = b.linear ? u : ease(u);
      return { x: a.x + (b.x - a.x) * e, y: a.y + (b.y - a.y) * e, down: a.down };
    }
  }
  return keys[keys.length - 1];
}

// a small builder: at(seconds from the previous key, world x, world y, button down from here on)
function path(w) {
  const keys = []; let t = 0;
  const api = {
    at(dt, x, y, down, linear = false) { t += dt; keys.push({ t, x: x / w.width, y: y / w.height, down, linear }); return api; },
    keys,
  };
  return api;
}
const lipOf = (p, off) => [p.x + p.nx * (p.r + off), p.y + p.ny * (p.r + off)];

export const PATHS = {
  // press and hold in open water, then let go: the heap and the slosh
  hold(w) {
    const { x, y } = w.start;
    return path(w).at(0, x - 0.2, y + 0.1, false).at(0.8, x, y, false).at(0.2, x, y, true).at(2.4, x, y, false).at(3.0, x, y, false).keys;
  },
  // carry the heap slowly, then fast, then let go in mid-stride
  carry(w) {
    const { x, y } = w.start;
    return path(w).at(0, x - 0.25, y - 0.2, false).at(0.3, x - 0.25, y - 0.2, true)
      .at(1.0, x - 0.25, y - 0.2, true).at(2.2, x + 0.25, y + 0.25, true).at(0.5, x + 0.25, y + 0.25, true)
      .at(0.7, x - 0.2, y + 0.2, true).at(0.6, x + 0.2, y - 0.25, false).at(2.5, x + 0.25, y - 0.3, false).keys;
  },
  // the ten seconds of scene 2: hold, drag the mound to the rock, watch it pour in, let go
  fill(w) {
    const p = w.hollows[0], [lx, ly] = lipOf(p, 0.05), { x, y } = w.start;
    return path(w).at(0, x - 0.1, y - 0.1, false).at(0.9, x, y, false).at(0.2, x, y, true).at(1.2, x, y, true)
      .at(2.2, lx, ly, true).at(2.6, lx, ly, true).at(1.4, x + 0.1, y, true).at(0.3, x + 0.1, y, false).at(3.4, x + 0.1, y - 0.05, false).keys;
  },
  // a run-up across open water, released before the rock: the wave goes on alone
  fling(w) {
    const p = w.hollows[0], [lx, ly] = lipOf(p, 0.22), { x, y } = w.start;
    const sx = Math.max(0.12, lx - 0.85), sy = ly - (ly - 0.5) * 0.4;
    return path(w).at(0, sx, sy, false).at(0.3, sx, sy, true).at(0.9, sx, sy, true)
      .at(0.85, lx, ly, false, true).at(0.5, lx - 0.1, ly - 0.2, false).at(3.0, x, y, false).keys;
  },
  // what a hand does when it is not being careful: fast scribbles with the button held
  scribble(w) {
    const { x, y } = w.start, api = path(w).at(0, x, y, false).at(0.3, x, y, true);
    let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 16; i++) api.at(0.22 + 0.2 * rnd(), x + (rnd() - 0.5) * 0.9, y + (rnd() - 0.5) * 0.8, true);
    return api.at(0.2, x, y, false).at(3.0, x, y, false).keys;
  },
  // everything, for the film: heap, carry it over the lip, the pool fills; then rock it and fling it
  tour(w) {
    const p = w.hollows[0], [lx, ly] = lipOf(p, 0.05), { x, y } = w.start;
    const hi = w.hollows[2], hl = Math.hypot(hi.nx, hi.ny);
    const ex = hi.x + hi.nx / hl * 0.46, ey = hi.y + hi.ny / hl * 0.46;   // where the throw is let go
    const sx = Math.max(0.12, ex + hi.nx / hl * 0.8), sy = ey + hi.ny / hl * 0.8; // where its run-up starts
    return path(w)
      .at(0, x - 0.3, y + 0.3, false).at(1.2, x, y, false)              // the reflection glides in
      .at(0.3, x, y, true).at(1.6, x, y, true)                          // hold: the heap
      .at(1.5, x - 0.2, y - 0.2, true).at(1.3, x + 0.1, y - 0.1, true)  // carry it
      .at(2.0, lx, ly, true).at(2.6, lx, ly, true)                      // over the lip: the pool fills
      .at(1.4, x, y + 0.05, true).at(0.2, x, y + 0.05, false)           // move off and let go: it keeps its water
      .at(2.4, x - 0.1, y, false)
      .at(0.3, x - 0.1, y, true).at(0.9, x - 0.1, y, true)
      .at(0.6, x + 0.2, y + 0.05, true).at(0.6, x - 0.15, y + 0.1, true).at(0.6, x + 0.2, y + 0.12, true) // rock it
      .at(0.3, x + 0.15, y + 0.1, false).at(1.8, sx, sy, false)         // let go: the slosh
      .at(0.3, sx, sy, true).at(0.9, sx, sy, true)
      .at(0.8, ex, ey, false, true)                                     // a run-up, let go before the rock: the throw
      .at(4.2, ex - 0.25, ey + 0.1, false).keys;
  },
};
