// The first rock pool: a sea, a shelf of black rock, and dry hollows in it.
//
// The world is laid out for whatever shape the window has. The short side of
// the window is always 1 world unit; the long side is `aspect` units. The sea
// lies at the near end of the long axis and the rock shelf at the far end
// (right in a wide window, top in a tall one), so the composition holds from
// a phone held upright to an ultrawide monitor.
//
// Heights are in "sea units": 0 is the still sea surface, the open sea is
// 1 deep, and the Moon can raise a heap a little under 1 high.

export const CELLS_ACROSS = 128; // grid cells along the short side

function hash2(ix, iy) {
  let n = (ix * 374761393 + iy * 668265263) | 0;
  n = (n ^ (n >>> 13)) * 1274126177;
  n = n ^ (n >>> 16);
  return (n >>> 0) / 4294967295;
}

function valueNoise(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy), b = hash2(ix + 1, iy);
  const c = hash2(ix, iy + 1), d = hash2(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fbm(x, y) {
  return 0.6 * valueNoise(x, y) + 0.3 * valueNoise(x * 2.1 + 7.3, y * 2.1 - 3.1) + 0.1 * valueNoise(x * 4.3 - 1.7, y * 4.3 + 9.2);
}

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// The hollows, placed relative to the coast (du = distance inland from it).
// `rim` is the height of the wall round the hollow; `lip` is the sill of the notch cut in
// it on the seaward side, where water gets in and where the pool, once full, stands level.
const HOLLOWS = [
  { name: 'first', du: 0.150, v: 0.655, r: 0.125, floor: -0.50, lip: 0.12, rim: 0.70, notchWidth: 0.036, channel: 0.075, fall: 0.14 },
  { name: 'small', du: 0.235, v: 0.310, r: 0.058, floor: 0.26, lip: 0.55, rim: 0.74, notchWidth: 0.045, channel: 0.20, fall: 0.16 },
  { name: 'high', du: 0.310, v: 0.440, r: 0.070, floor: 0.28, lip: 0.60, rim: 0.80, notchWidth: 0.045, channel: 0.29, fall: 0.42 },
];

// Loose rocks standing in the shallows in front of the shelf.
const STACKS = [
  { du: -0.085, v: 0.865, r: 0.034, top: 0.36 },
  { du: -0.060, v: 0.455, r: 0.026, top: 0.30 },
  { du: -0.120, v: 0.130, r: 0.040, top: 0.42 },
  { du: -0.150, v: 0.300, r: 0.018, top: 0.22 },
];

// Outside the hollows the rock must shed water: fill every accidental dip up to its spill
// level (a priority flood inward from the sea), leaving a slope so nothing stands.
function drainRock(bed, poolId, nx, ny) {
  const n = nx * ny, level = new Float32Array(n).fill(Infinity), done = new Uint8Array(n);
  const heap = []; // binary min-heap of [level, cell]
  const push = (l, k) => {
    let i = heap.length; heap.push([l, k]);
    while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; }
  };
  const pop = () => {
    const top = heap[0], last = heap.pop();
    if (heap.length) {
      heap[0] = last; let i = 0;
      for (;;) {
        const l = 2 * i + 1, r = l + 1; let m = i;
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
        if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m;
      }
    }
    return top;
  };
  for (let k = 0; k < n; k++) if (bed[k] < 0 && !poolId[k]) { level[k] = bed[k]; done[k] = 1; push(bed[k], k); }
  while (heap.length) {
    const [l, k] = pop();
    const i = k % nx, j = (k - i) / nx;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const ii = i + di, jj = j + dj;
      if (ii < 0 || jj < 0 || ii >= nx || jj >= ny) continue;
      const m = ii + jj * nx;
      if (done[m]) continue;
      done[m] = 1;
      const spill = Math.max(bed[m], l + 0.002);
      if (!poolId[m]) bed[m] = spill;
      level[m] = spill; push(spill, m);
    }
  }
}

export function makeWorld(aspect, cellsAcross = CELLS_ACROSS) {
  const landscape = aspect >= 1;
  const long = landscape ? aspect : 1 / aspect;
  const width = landscape ? long : 1;
  const height = landscape ? 1 : long;
  const dx = 1 / cellsAcross;
  const nx = Math.max(8, Math.ceil(width / dx - 1e-6));
  const ny = Math.max(8, Math.ceil(height / dx - 1e-6));

  // (u, v): u runs along the long axis toward the rock, v across the short one.
  const toUV = landscape ? (x, y) => [x, y] : (x, y) => [height - y, x];
  const fromUV = landscape ? (u, v) => [u, v] : (u, v) => [v, height - u];

  const shelf = Math.min(0.95, Math.max(0.6, 0.44 * long));
  const u0 = long - shelf;
  const coastU = (v) =>
    u0 + 0.30 * (0.5 - v) + 0.045 * Math.sin(v * 6.1 + 1.1) + 0.022 * Math.sin(v * 14.3 + 0.4);

  const hollows = HOLLOWS.map((p) => {
    const u = Math.min(long - p.r - 0.05, coastU(p.v) + p.du);
    const [x, y] = fromUV(u, p.v);
    // the notch faces the sea: straight down the u axis, leaning toward the middle
    const lean = (0.5 - p.v) * 0.5;
    const [tx, ty] = fromUV(u - 1, p.v + lean);
    const nl = Math.hypot(tx - x, ty - y);
    return { ...p, x, y, nxDir: (tx - x) / nl, nyDir: (ty - y) / nl };
  });
  const stacks = STACKS.map((s) => {
    const [x, y] = fromUV(coastU(s.v) + s.du, s.v);
    return { ...s, x, y };
  });

  const bed = new Float32Array(nx * ny);
  const poolId = new Uint8Array(nx * ny); // 1-based hollow index inside its bowl

  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const x = (i + 0.5) * dx, y = (j + 0.5) * dx;
      const [u, v] = toUV(x, y);
      const d = u - coastU(v) + 0.05 * (fbm(u * 7.0, v * 7.0) - 0.5);
      let b;
      if (d < 0) {
        // sea floor: a gentle skirt the tide can uncover, a shelf, then the deep
        const s = -d;
        if (s < 0.11) b = -1.35 * s;
        else if (s < 0.30) b = -0.1485 - (s - 0.11) * 2.1;
        else b = -0.5475 - (s - 0.30) * 1.15;
        b = Math.max(b, -1.0);
        b += 0.02 * (fbm(u * 11.0 + 3.0, v * 11.0) - 0.5) * smooth(0.02, 0.2, s);
      } else {
        // the shelf: a low lip at the water, rising inland
        const top = 0.43 + 0.9 * Math.min(d, 0.12) + 0.42 * smooth(0.12, 0.52, d) + 0.03 * (fbm(u * 9.0 + 11.0, v * 9.0 + 5.0) - 0.5);
        b = top * smooth(0.0, 0.035, d);
      }
      for (const s of stacks) {
        const lumpy = 0.72 + 0.56 * fbm(x * 38 + s.r * 400, y * 38);
        const t = Math.hypot(x - s.x, y - s.y) / (s.r * lumpy);
        if (t < 1.6) b = Math.max(b, -0.2 + (s.top + 0.2) * (1 - smooth(0.5, 1.6, t)));
      }
      for (let n = 0; n < hollows.length; n++) {
        const p = hollows[n];
        const ox = x - p.x, oy = y - p.y;
        const t = Math.hypot(ox, oy) / p.r;
        if (t > 1.7) continue;
        const rimTop = p.rim;
        // a raised rim all round, so the hollow holds water...
        if (t >= 1 && t < 1.45) b = Math.max(b, rimTop * (1 - smooth(1.0, 1.45, t)));
        if (t < 1) {
          // ...the bowl itself, flat-floored and steep-sided...
          const wall = smooth(0.55, 1.0, t);
          const bowl = p.floor + (rimTop - p.floor) * wall * wall;
          b = Math.min(Math.max(b, rimTop * 0.999), bowl);
          if (t < 0.97) poolId[i + j * nx] = n + 1;
        }
        // ...and a notch in the rim on the seaward side, where the water comes in,
        // with a channel running down from it toward the sea.
      }
      for (let n = 0; n < hollows.length; n++) {
        const p = hollows[n];
        const ox = x - p.x, oy = y - p.y;
        const along = ox * p.nxDir + oy * p.nyDir;
        const reach = p.r + p.channel;
        if (along < p.r * 0.72 || along > reach + 0.02) continue;
        const across = Math.abs(-ox * p.nyDir + oy * p.nxDir);
        const run = Math.max(0, along - p.r) / p.channel; // 0 at the rim, 1 at the channel's mouth
        const half = p.notchWidth * (0.5 + 0.5 * run);    // it opens out toward the sea
        const w = (1 - smooth(half, half * 2.0, across)) * (1 - smooth(reach - 0.01, reach + 0.02, along));
        if (w > 0) b += (Math.min(b, p.lip - p.fall * run) - b) * w;
      }
      bed[i + j * nx] = b;
    }
  }

  drainRock(bed, poolId, nx, ny);

  // What each hollow holds when level with its lip.
  for (let n = 0; n < hollows.length; n++) {
    let cap = 0;
    for (let k = 0; k < nx * ny; k++) if (poolId[k] === n + 1) cap += Math.max(0, hollows[n].lip - bed[k]);
    hollows[n].capacity = cap * dx * dx;
  }

  let seaCells = 0;
  for (let k = 0; k < nx * ny; k++) if (bed[k] < 0) seaCells++;

  const [mx, my] = fromUV(u0 * 0.52, 0.44);
  return {
    aspect, width, height, dx, nx, ny, bed, poolId, hollows, stacks,
    landscape, seaArea: seaCells * dx * dx, moonStart: { x: mx, y: my },
  };
}
