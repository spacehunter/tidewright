// The sea: a shallow-water height field on a small grid, stepped on the CPU.
//
// Three honest rules, as the storyboard asks:
//   1. It heaps toward you. The Moon is a potential well; the sea runs downhill
//      in (surface height - pull), so the still shape under a held Moon is a
//      mound and nothing is pushed or scripted. The pull holds the sea only:
//      water that has spilled onto the rock runs by its own weight, which is
//      why a hollow keeps what it catches when the Moon moves on.
//   2. There is only so much of it. Water only moves between neighbouring
//      cells, so every drop in the heap has left somewhere else.
//   3. It remembers its own motion. Flow between cells has inertia, so the
//      sea overshoots, sloshes, and a heap let go in mid-stride runs on.
//
// No DOM or three.js in here: the same code runs in Node for tuning.

export const DEFAULTS = {
  gravity: 1.15,      // with the open sea 1 deep, waves cross about 1.07 units a second
  pullHeight: 0.80,   // how high a held Moon heaps the sea
  pullRadius: 0.135,  // sigma of the heap
  skirtHeight: 0.10,  // a second, broad and low swell around the heap...
  skirtRadius: 0.30,  // ...which is what draws the far shore down
  pullAttack: 0.16,   // seconds for the pull to come on
  pullRelease: 0.10,  // and to let go
  gripSpeed: 1.5,     // a Moon moving this fast holds the sea only half as hard: it cannot be whipped
  moonLag: 0.07,     // seconds the pull trails the cursor (smooths mouse jitter)
  drag: 0.40,         // per-second loss of flow in open water
  shoalDrag: 0.10,    // extra loss in shallow water (divided by the depth)
  rockDrag: 1.6,      // extra loss for water on the rock and in the hollows: it runs heavy,
  rockChurn: 60,      // and the faster it runs there the more it loses, so a spill pours, not flashes
  churn: 1.5,         // loss that grows with speed: violent water tires quickly, gentle water does not
  bedFriction: 0.012, // extra loss where water is thin and fast
  thickness: 0.0009,  // spreading of the surface: kills short ripples, leaves long waves alone
  maxDepth: 2.3,      // used with `courant` to choose a stable time step:
  courant: 0.5,       // 0.55 still holds under wild scribbling, 0.65 does not
  foamLife: 1.25,      // seconds foam lasts
  wakeFoam: 0.45,      // how much foam a fast-carried heap leaves behind it
  spillSpeed: 0.38, spillFoam: 4.0, // water running over rock faster than this foams
  surfFoam: 2.5,      // the same at the sea's edge
  breakSlope: 10, breakFoam: 0.4,  // a free wave steeper than this breaks
  wetLife: 7.0,       // seconds rock stays dark after the water leaves
};

const EPS = 1e-4;

export class Sea {
  constructor(world, params = {}) {
    this.p = { ...DEFAULTS, ...params };
    this.world = world;
    const { nx, ny, dx } = world;
    const n = nx * ny;
    this.nx = nx; this.ny = ny; this.dx = dx; this.n = n;
    this.b = world.bed;
    this.h = new Float32Array(n);    // water depth
    this.qx = new Float32Array(n);   // flow across the face to the right of each cell
    this.qy = new Float32Array(n);   // flow across the face below each cell
    this.phi = new Float32Array(n);  // the Moon's pull, in height units
    this.wx = new Float32Array(n);   // how much of the pull each face feels: 1 in the sea, 0 on the rock
    this.wy = new Float32Array(n);
    this.fx = new Float32Array(n);   // what actually crosses each face this step: the flow plus a
    this.fy = new Float32Array(n);   // little spreading, which smooths away ripples a cell or two long
    this.scale = new Float32Array(n);
    this.foam = new Float32Array(n);
    this.foam2 = new Float32Array(n);
    this.wet = new Float32Array(n);
    this.eta = new Float32Array(n);  // surface height, spread a little into dry cells for drawing
    this.gx1 = new Float32Array(nx); this.gy1 = new Float32Array(ny);
    this.gx2 = new Float32Array(nx); this.gy2 = new Float32Array(ny);
    const cmax = Math.sqrt(this.p.gravity * this.p.maxDepth);
    this.dt = this.p.courant * dx / cmax;
    const seaness = (bed) => { const t = Math.min(1, Math.max(0, (bed + 0.03) / 0.07)); return 1 - t * t * (3 - 2 * t); };
    for (let j = 0, k = 0; j < ny; j++) for (let i = 0; i < nx; i++, k++) {
      const w = seaness(this.b[k]);
      this.wx[k] = i < nx - 1 ? Math.min(w, seaness(this.b[k + 1])) : 0;
      this.wy[k] = j < ny - 1 ? Math.min(w, seaness(this.b[k + nx])) : 0;
    }
    // loss per step on each face that does not depend on the flow
    this.dx0 = new Float32Array(n); this.dy0 = new Float32Array(n);
    this.cx = new Float32Array(n); this.cy = new Float32Array(n); // and the part that grows with speed
    for (let k = 0; k < n; k++) {
      this.dx0[k] = (this.p.drag + this.p.rockDrag * (1 - this.wx[k])) * this.dt;
      this.dy0[k] = (this.p.drag + this.p.rockDrag * (1 - this.wy[k])) * this.dt;
      this.cx[k] = (this.p.churn + this.p.rockChurn * (1 - this.wx[k])) * this.dt;
      this.cy[k] = (this.p.churn + this.p.rockChurn * (1 - this.wy[k])) * this.dt;
    }
    this.acc = 0;
    this.time = 0;
    this.moon = { x: world.moonStart.x, y: world.moonStart.y, pull: 0, grip: 1, vx: 0, vy: 0 };
    this.poolVolume = new Float32Array(world.hollows.length);
    this.poolFill = new Float32Array(world.hollows.length);
    this.poolInflow = new Float32Array(world.hollows.length);
    this.stats = { energy: 0, surge: 0, rockVolume: 0, heapHeight: 0, seaLevel: 0, volume: 0 };
    this.reset();
  }

  reset(poolFill) {
    const { b, h, n } = this;
    const ids = this.world.poolId;
    for (let k = 0; k < n; k++) h[k] = b[k] < 0 && !ids[k] ? -b[k] : 0; // the hollows start dry
    if (poolFill) {
      // carry filled hollows over (used when the window changes shape)
      const { hollows, poolId } = this.world;
      for (let k = 0; k < n; k++) {
        const id = poolId[k];
        if (!id) continue;
        const level = hollows[id - 1].floor + (hollows[id - 1].lip - hollows[id - 1].floor) * Math.min(1, poolFill[id - 1] || 0);
        if ((poolFill[id - 1] || 0) > 0.01 && level > b[k]) h[k] = level - b[k];
      }
    }
    this.qx.fill(0); this.qy.fill(0); this.foam.fill(0); this.wet.fill(0);
    for (let k = 0; k < n; k++) this.wet[k] = h[k] > 0 ? 1 : 0;
    this.acc = 0;
    this.moon.pull = 0;
    this.measure(1 / 60);
    this.prepareDraw();
  }

  // Advance by `dtFrame` seconds toward a Moon at (tx, ty), pulling or not.
  step(dtFrame, tx, ty, pulling) {
    const p = this.p, m = this.moon;
    dtFrame = Math.min(dtFrame, 1 / 20);
    this.acc += dtFrame;
    let steps = Math.floor(this.acc / this.dt);
    if (steps > 24) { steps = 24; this.acc = 0; } else this.acc -= steps * this.dt;
    const dt = this.dt;
    const kLag = 1 - Math.exp(-dt / p.moonLag);
    const kOn = 1 - Math.exp(-dt / p.pullAttack), kOff = 1 - Math.exp(-dt / p.pullRelease);
    for (let s = 0; s < steps; s++) {
      const px = m.x, py = m.y;
      m.x += (tx - m.x) * kLag; m.y += (ty - m.y) * kLag;
      m.vx = (m.x - px) / dt; m.vy = (m.y - py) / dt;
      m.pull += pulling ? (1 - m.pull) * kOn : -m.pull * kOff;
      this.substep(dt);
    }
    this.time += steps * dt;
    this.advectFoam(dtFrame);
    this.measure(dtFrame);
    if (!Number.isFinite(this.stats.volume + this.stats.energy)) { this.reset(); return steps; } // never show a broken sea
    this.prepareDraw();
    return steps;
  }

  substep(dt) {
    const { nx, ny, dx, b, h, qx, qy, fx, fy, phi, scale, p, moon } = this;
    const { gx1, gy1, gx2, gy2, wx, wy, dx0, dy0, cx, cy } = this;

    // The pull: two Gaussians (heap and skirt), each separable in x and y.
    const v2 = (moon.vx * moon.vx + moon.vy * moon.vy) / (p.gripSpeed * p.gripSpeed);
    moon.grip += (1 / (1 + v2) - moon.grip) * (1 - Math.exp(-dt / 0.06));
    const a1 = p.pullHeight * moon.pull * moon.grip, a2 = p.skirtHeight * moon.pull * moon.grip;
    const active = moon.pull > 1e-4;
    if (active) {
      const i1 = 1 / (2 * p.pullRadius * p.pullRadius), i2 = 1 / (2 * p.skirtRadius * p.skirtRadius);
      for (let i = 0; i < nx; i++) {
        const d = (i + 0.5) * dx - moon.x, d2 = d * d;
        gx1[i] = Math.exp(-d2 * i1); gx2[i] = Math.exp(-d2 * i2);
      }
      for (let j = 0; j < ny; j++) {
        const d = (j + 0.5) * dx - moon.y, d2 = d * d;
        gy1[j] = a1 * Math.exp(-d2 * i1); gy2[j] = a2 * Math.exp(-d2 * i2);
      }
      for (let j = 0, k = 0; j < ny; j++) {
        const y1 = gy1[j], y2 = gy2[j];
        for (let i = 0; i < nx; i++, k++) phi[k] = gx1[i] * y1 + gx2[i] * y2;
      }
    } else if (this.phiDirty) {
      phi.fill(0);
    }
    this.phiDirty = active;

    const gdt = p.gravity * dt / dx;
    const kShoal = p.shoalDrag * dt, kBed = p.bedFriction * dt;
    const vmax = 0.45 * dx / dt, spread = p.thickness / dx;

    // Flow across each face speeds up down the slope of (surface - pull).
    for (let j = 0; j < ny; j++) {
      const row = j * nx;
      for (let i = 0; i < nx - 1; i++) {
        const k = row + i;
        const bl = b[k], br = b[k + 1], hl = h[k], hr = h[k + 1];
        const sl = bl + hl, sr = br + hr;
        const hf = (sl > sr ? sl : sr) - (bl > br ? bl : br);
        if (hf <= EPS) { qx[k] = 0; fx[k] = 0; continue; }
        const slope = sl - sr - wx[k] * (phi[k] - phi[k + 1]);
        let q = qx[k] + gdt * hf * slope;
        const aq = q < 0 ? -q : q;
        if (aq < 1e-9) { q = 0; }
        q /= 1 + dx0[k] + (kShoal + (cx[k] + kBed / hf) * aq) / hf;
        const qm = hf * vmax;
        if (q > qm) q = qm; else if (q < -qm) q = -qm;
        if ((q > 0 && hl <= 0) || (q < 0 && hr <= 0)) q = 0;
        qx[k] = q;
        q += spread * hf * slope;
        if ((q > 0 && hl <= 0) || (q < 0 && hr <= 0)) q = 0;
        fx[k] = q;
      }
      qx[row + nx - 1] = 0; fx[row + nx - 1] = 0;
    }
    for (let j = 0; j < ny - 1; j++) {
      const row = j * nx;
      for (let i = 0; i < nx; i++) {
        const k = row + i, kd = k + nx;
        const bl = b[k], br = b[kd], hl = h[k], hr = h[kd];
        const sl = bl + hl, sr = br + hr;
        const hf = (sl > sr ? sl : sr) - (bl > br ? bl : br);
        if (hf <= EPS) { qy[k] = 0; fy[k] = 0; continue; }
        const slope = sl - sr - wy[k] * (phi[k] - phi[kd]);
        let q = qy[k] + gdt * hf * slope;
        const aq = q < 0 ? -q : q;
        if (aq < 1e-9) { q = 0; }
        q /= 1 + dy0[k] + (kShoal + (cy[k] + kBed / hf) * aq) / hf;
        const qm = hf * vmax;
        if (q > qm) q = qm; else if (q < -qm) q = -qm;
        if ((q > 0 && hl <= 0) || (q < 0 && hr <= 0)) q = 0;
        qy[k] = q;
        q += spread * hf * slope;
        if ((q > 0 && hl <= 0) || (q < 0 && hr <= 0)) q = 0;
        fy[k] = q;
      }
    }
    for (let i = 0, k = (ny - 1) * nx; i < nx; i++, k++) { qy[k] = 0; fy[k] = 0; }

    // No cell may give more water than it has.
    const lim = dx / dt;
    for (let j = 0, k = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++, k++) {
        const hk = h[k];
        if (hk > 0.25) { scale[k] = 1; continue; }
        let out = 0;
        const r = fx[k], d = fy[k];
        if (r > 0) out += r;
        if (d > 0) out += d;
        if (i > 0) { const l = fx[k - 1]; if (l < 0) out -= l; }
        if (j > 0) { const u = fy[k - nx]; if (u < 0) out -= u; }
        scale[k] = out > hk * lim ? (hk * lim) / out : 1;
      }
    }
    for (let j = 0, k = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++, k++) {
        const r = fx[k], d = fy[k];
        let c = r > 0 ? scale[k] : r < 0 ? scale[k + 1] : 1;
        if (c < 1) { fx[k] = r * c; qx[k] *= c; }
        c = d > 0 ? scale[k] : d < 0 ? scale[k + nx] : 1;
        if (c < 1) { fy[k] = d * c; qy[k] *= c; }
      }
    }
    const dtdx = dt / dx;
    for (let j = 0, k = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++, k++) {
        let net = -fx[k] - fy[k];
        if (i > 0) net += fx[k - 1];
        if (j > 0) net += fy[k - nx];
        const v = h[k] + net * dtdx;
        h[k] = v > 0 ? v : 0;
      }
    }
  }

  // Foam is made where water runs fast and thin or breaks on rock; it rides the flow and fades.
  advectFoam(dt) {
    const { nx, ny, dx, h, b, qx, qy, foam, foam2, wet, p, phi, moon } = this;
    const mv = Math.min(1.3, Math.hypot(moon.vx, moon.vy));
    const wake = moon.pull > 0.05 ? p.wakeFoam * mv * mv * moon.pull : 0, invA = 1 / p.pullHeight;
    const fade = Math.exp(-dt / p.foamLife), dry = Math.exp(-dt / p.wetLife);
    const inv = 1 / dx;
    for (let j = 0, k = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++, k++) {
        const hk = h[k];
        if (hk <= 0.002) {
          const f0 = foam[k] * 0.86, w0 = wet[k] * dry;
          foam2[k] = f0 > 1e-3 ? f0 : 0; // vanishing values go to exactly zero: numbers that
          wet[k] = w0 > 1e-3 ? w0 : 0;   // small mean nothing and are slow on some CPUs
          continue;
        }
        wet[k] = 1;
        const ql = i > 0 ? qx[k - 1] : 0, qu = j > 0 ? qy[k - nx] : 0;
        const ux = 0.5 * (qx[k] + ql) / (hk + 0.02), uy = 0.5 * (qy[k] + qu) / (hk + 0.02);
        // look upstream
        let fx = i - ux * dt * inv, fy = j - uy * dt * inv;
        if (fx < 0) fx = 0; else if (fx > nx - 1.001) fx = nx - 1.001;
        if (fy < 0) fy = 0; else if (fy > ny - 1.001) fy = ny - 1.001;
        const i0 = fx | 0, j0 = fy | 0, ax = fx - i0, ay = fy - j0, k0 = i0 + j0 * nx;
        let f = (foam[k0] * (1 - ax) + foam[k0 + 1] * ax) * (1 - ay) + (foam[k0 + nx] * (1 - ax) + foam[k0 + nx + 1] * ax) * ay;
        f *= fade;
        const speed = Math.sqrt(ux * ux + uy * uy);
        const bk = b[k];
        let make = 0;
        if (bk > -0.03) {
          // on the rock: a spill, a run up the shelf, water falling into a hollow
          const film = Math.min(1, hk / 0.03);
          make = Math.max(0, speed - p.spillSpeed) * film * film * p.spillFoam;
        } else {
          // in the sea: surf, where fast water runs out of depth at the shore...
          if (hk < 0.07) { const film = Math.min(1, hk / 0.03); make = Math.max(0, speed - 0.55) * film * film * p.surfFoam; }
          // ...and breaking, where a free wave has grown too steep to hold its shape
          if (i > 0 && i < nx - 1 && j > 0 && j < ny - 1) {
            const gx = (b[k + 1] + h[k + 1] - phi[k + 1]) - (b[k - 1] + h[k - 1] - phi[k - 1]);
            const gy = (b[k + nx] + h[k + nx] - phi[k + nx]) - (b[k - nx] + h[k - nx] - phi[k - nx]);
            const steep = Math.sqrt(gx * gx + gy * gy) * 0.5 * inv;
            if (steep > p.breakSlope && h[k + 1] > 0.02 && h[k - 1] > 0.02 && h[k + nx] > 0.02 && h[k - nx] > 0.02) make += (steep - p.breakSlope) * p.breakFoam;
          }
          // the wake: a heap carried fast tears the surface under it
          if (wake > 0) { const c = phi[k] * invA; if (c > 0.2) make += wake * c * c; }
        }
        f += make * dt;
        foam2[k] = f > 1.05 ? 1.05 : f > 1e-3 ? f : 0;
      }
    }
    this.foam = foam2; this.foam2 = foam;
  }

  measure(dt) {
    const { n, nx, ny, dx, h, b, qx, qy, stats, world } = this;
    const { poolId, hollows } = world;
    const cell = dx * dx;
    const vol = this.poolVolume, prev = this._prevVol || (this._prevVol = new Float32Array(vol.length));
    prev.set(vol); vol.fill(0);
    let energy = 0, rock = 0, total = 0, seaSum = 0, seaN = 0, peak = 0;
    for (let k = 0; k < n; k++) {
      const hk = h[k];
      if (hk <= 0) continue;
      total += hk;
      const id = poolId[k];
      if (id) { vol[id - 1] += hk * cell; continue; }
      const bk = b[k];
      if (bk > 0.04) rock += hk;
      else if (bk < -0.5 && this.phi[k] < 0.03) { seaSum += bk + hk; seaN++; }
      const s = bk + hk;
      if (bk < 0 && s > peak) peak = s;
      const q2 = qx[k] * qx[k] + qy[k] * qy[k];
      energy += q2 / (hk + 0.05);
    }
    rock *= cell;
    const a = 1 - Math.exp(-dt / 0.08);
    stats.energy += (energy * cell - stats.energy) * a;
    const surge = Math.max(0, (rock - stats.rockVolume) / dt);
    stats.surge += (surge - stats.surge) * (1 - Math.exp(-dt / 0.05));
    stats.rockVolume = rock;
    stats.volume = total * cell;
    stats.heapHeight = peak;
    // the level of the far, deep sea: this is what "the shore draws down" means
    if (seaN) stats.seaLevel = seaSum / seaN;
    for (let i = 0; i < vol.length; i++) {
      this.poolFill[i] = hollows[i].capacity > 0 ? vol[i] / hollows[i].capacity : 0;
      const rate = (vol[i] - prev[i]) / dt / Math.max(1e-6, hollows[i].capacity);
      this.poolInflow[i] += (rate - this.poolInflow[i]) * (1 - Math.exp(-dt / 0.12));
    }
  }

  // The surface as the renderer wants it: where a cell is dry, borrow the
  // level of the wet cells beside it, so the drawn waterline has no kinks.
  prepareDraw() {
    const { nx, ny, n, h, b, eta } = this;
    const DRY = -1e9;
    const tmp = this._etaTmp || (this._etaTmp = new Float32Array(n));
    for (let k = 0; k < n; k++) eta[k] = h[k] > 0.003 ? b[k] + h[k] : DRY;
    for (let pass = 0; pass < 3; pass++) {
      tmp.set(eta);
      for (let j = 0, k = 0; j < ny; j++) {
        for (let i = 0; i < nx; i++, k++) {
          if (eta[k] !== DRY) continue;
          let s = 0, c = 0, v;
          if (i > 0 && (v = eta[k - 1]) !== DRY) { s += v; c++; }
          if (i < nx - 1 && (v = eta[k + 1]) !== DRY) { s += v; c++; }
          if (j > 0 && (v = eta[k - nx]) !== DRY) { s += v; c++; }
          if (j < ny - 1 && (v = eta[k + nx]) !== DRY) { s += v; c++; }
          if (c) tmp[k] = s / c;
        }
      }
      eta.set(tmp);
    }
    for (let k = 0; k < n; k++) if (eta[k] === DRY) eta[k] = b[k];
  }
}
