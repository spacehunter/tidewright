// The living sea chart: two full-screen shaders.
//
// LAND is painted once per window size into a texture (basalt cobbles, the
// hollows, the sea floor the tide can uncover). WATER runs every frame over
// it: flat bands of gouache colour with thin ink lines between them, foam in
// bone white, and the Moon's reflection in gold leaf.

export const VERT = /* glsl */ `
in vec3 position;
out vec2 vUv;
void main() {
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

const COMMON = /* glsl */ `
precision highp float;
precision highp sampler2D;

const vec3 INK    = vec3(0.043, 0.078, 0.188); // #0B1430
const vec3 DEEP   = vec3(0.071, 0.157, 0.353); // #12285A
const vec3 TEAL   = vec3(0.122, 0.478, 0.549); // #1F7A8C
const vec3 SHAL   = vec3(0.498, 0.820, 0.780); // #7FD1C7
const vec3 PAPER  = vec3(0.949, 0.922, 0.867); // #F2EBDD
const vec3 BASALT = vec3(0.086, 0.086, 0.102); // #16161A
const vec3 EMBER  = vec3(0.784, 0.271, 0.169); // #C8452B
const vec3 POOL   = vec3(0.482, 0.769, 0.498); // #7BC47F
const vec3 GOLD   = vec3(0.886, 0.702, 0.235); // #E2B33C

uniform vec2 uWorld;   // world size shown in the window (short side is 1)
uniform vec2 uCover;   // world size the grid covers (a hair larger)
uniform vec2 uGrid;    // grid cells
uniform vec4 uPool[3]; // x, y, radius, life (0 dry rock .. 1 alive)

float hash21(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
vec2 hash22(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1, 0)), u.x),
             mix(hash21(i + vec2(0, 1)), hash21(i + vec2(1, 1)), u.x), u.y);
}
float fbm(vec2 p) {
  return 0.55 * vnoise(p) + 0.30 * vnoise(p * 2.03 + 17.1) + 0.15 * vnoise(p * 4.01 - 5.3);
}

// x: distance to the nearest stone's centre, y: distance to its edge, z: a number per stone
vec3 stones(vec2 p) {
  vec2 n = floor(p), f = fract(p);
  float d1 = 8.0, d2 = 8.0, id = 0.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 g = vec2(float(i), float(j));
    vec2 o = hash22(n + g);
    float d = length(g + o - f);
    if (d < d1) { d2 = d1; d1 = d; id = hash21(n + g + 3.7); } else if (d < d2) d2 = d;
  }
  return vec3(d1, d2 - d1, id);
}

// Smooth (cubic B-spline) lookup from a linearly filtered texture: 4 taps.
vec4 smoothTex(sampler2D tex, vec2 uv) {
  vec2 p = uv * uGrid - 0.5;
  vec2 f = fract(p), ip = p - f;
  vec2 f2 = f * f, f3 = f2 * f;
  vec2 w0 = (1.0 - 3.0 * f + 3.0 * f2 - f3) / 6.0;
  vec2 w1 = (4.0 - 6.0 * f2 + 3.0 * f3) / 6.0;
  vec2 w3 = f3 / 6.0;
  vec2 w2 = 1.0 - w0 - w1 - w3;
  vec2 g0 = w0 + w1, g1 = w2 + w3;
  vec2 t0 = (ip - 0.5 + w1 / g0) / uGrid;
  vec2 t1 = (ip + 1.5 + w3 / g1) / uGrid;
  return g0.y * (g0.x * texture(tex, t0) + g1.x * texture(tex, vec2(t1.x, t0.y)))
       + g1.y * (g0.x * texture(tex, vec2(t0.x, t1.y)) + g1.x * texture(tex, t1));
}
`;

export const LAND_FRAG = COMMON + /* glsl */ `
uniform sampler2D uBed;
in vec2 vUv;
out vec4 fragColor;

void main() {
  vec2 p = vec2(vUv.x, 1.0 - vUv.y) * uWorld;
  vec2 g = p / uCover;
  vec2 tx = 1.0 / uGrid;
  float b = smoothTex(uBed, g).r;
  vec2 grad = vec2(texture(uBed, g + vec2(tx.x, 0)).r - texture(uBed, g - vec2(tx.x, 0)).r,
                   texture(uBed, g + vec2(0, tx.y)).r - texture(uBed, g - vec2(0, tx.y)).r) * 0.5 * uGrid.y / uCover.y;
  vec2 L = normalize(vec2(-0.6, -0.8)); // light from the upper left
  float shade = clamp(dot(-grad, L) * 0.22, -1.0, 1.0);

  // which hollow, if any
  float inBowl = 0.0, rim = 0.0, edge = 0.0;
  for (int i = 0; i < 3; i++) {
    float t = length(p - uPool[i].xy) / uPool[i].z;
    inBowl = max(inBowl, 1.0 - smoothstep(0.90, 1.0, t));
    rim = max(rim, smoothstep(0.9, 1.02, t) * (1.0 - smoothstep(1.2, 1.5, t)));
    edge = max(edge, 1.0 - smoothstep(0.0, 0.035, abs(t - 1.0)));
  }

  float land = smoothstep(-0.012, 0.03, b);
  float high = smoothstep(0.25, 0.95, b);

  // stones: pebbles at the water, blocks inland, a ring of cobbles round each hollow
  vec2 warp = vec2(fbm(p * 5.0), fbm(p * 5.0 + 9.0)) * 0.03;
  float blocky = smoothstep(0.42, 0.50, high * 0.9 + 0.35 * fbm(p * 3.1 + 2.0) - 0.25 * rim);
  vec3 stA = stones((p + warp) * 62.0);
  vec3 stB = stones((p + warp) * 31.0 + 7.0);
  vec3 st = mix(stA, stB, step(0.5, blocky));
  vec3 st2 = stones((p - warp) * 140.0 + 4.0);
  float gap = smoothstep(0.0, 0.11, st.y);
  float dome = 1.0 - st.x * st.x;
  float tone = 0.36 + 1.15 * st.z * st.z * st.z + 0.22 * high + 1.3 * step(0.955, st.z) + 0.55 * rim * st.z;
  vec3 rock = BASALT * vec3(0.96, 0.98, 1.08) * tone * (0.5 + 0.8 * dome);
  rock = mix(rock, vec3(0.16, 0.165, 0.20), 0.16 * st2.z * st2.z * smoothstep(0.02, 0.1, st2.y)); // small chips on top
  rock *= mix(0.12, 1.0, gap);
  rock *= 1.0 + 0.95 * shade;
  rock += vec3(0.06, 0.065, 0.085) * max(0.0, shade) * dome * gap; // a dry highlight toward the light
  // the bowl of a hollow: smoother, darker, bluish silt
  vec3 silt = mix(vec3(0.020, 0.036, 0.085), vec3(0.050, 0.078, 0.150), 0.5 + 0.5 * shade) * (0.8 + 0.4 * st2.z);
  rock = mix(rock, silt, inBowl * 0.92);
  rock = mix(rock, PAPER * 0.55, edge * 0.30); // the brink of a hollow catches the light

  // the sea floor the tide can lay bare: dark wet shingle with flecks of ember and shell
  vec3 pb = stones(p * 105.0 + 2.0);
  vec3 floorCol = mix(vec3(0.050, 0.064, 0.098), vec3(0.098, 0.112, 0.150), pb.z) * mix(0.45, 1.0, smoothstep(0.0, 0.12, pb.y));
  floorCol = mix(floorCol, EMBER * 0.85, step(0.93, pb.z) * smoothstep(0.05, 0.12, pb.y) * 0.9);
  floorCol = mix(floorCol, PAPER * 0.7, step(pb.z, 0.035) * smoothstep(0.05, 0.12, pb.y) * 0.8);
  floorCol *= mix(0.55, 1.0, smoothstep(-0.5, -0.02, b));

  vec3 col = mix(floorCol, rock, land);

  // chart contours on the land, so the low places in the rim can be read
  float cv = b / 0.1;
  float cd = abs(fract(cv + 0.5) - 0.5) / max(fwidth(cv), 1e-4);
  float contour = (1.0 - smoothstep(0.4, 1.3, cd)) * land * (1.0 - smoothstep(0.5, 1.2, fwidth(cv)));
  col = mix(col, PAPER, contour * 0.085);
  // the charted shoreline: where the still sea meets the rock
  float sd = abs(b) / max(fwidth(b), 1e-5);
  col = mix(col, PAPER, (1.0 - smoothstep(0.5, 1.6, sd)) * 0.30);

  // gold leaf: a few flecks on the high rock
  vec2 fp = p * 150.0;
  float fl = hash21(floor(fp));
  float fleck = step(0.9935 - 0.004 * high, fl) * (1.0 - smoothstep(0.15, 0.48, length(fract(fp) - 0.5)));
  col = mix(col, GOLD * (0.8 + 0.5 * hash21(floor(fp) + 1.0)), fleck * land * (1.0 - inBowl) * 0.9);

  // alpha carries a number per stone, used later for the green that spreads round a living pool
  fragColor = vec4(col, st.z);
}`;

export const WATER_FRAG = COMMON + /* glsl */ `
uniform sampler2D uState; // r: surface height, g: depth, b: foam, a: wetness
uniform sampler2D uLand;
uniform sampler2D uBed;
uniform vec2 uRes;
uniform float uTime;
uniform vec4 uMoon;       // x, y, pull (0..1), radius
uniform vec2 uMoonAim;    // where the pull itself is centred (it trails the reflection)
uniform float uHint;      // the wordless invitation to press, before the first hold
uniform float uBand;      // height of one chart band
in vec2 vUv;
out vec4 fragColor;

vec3 seaRamp(float k) {
  // k counts bands up from the still sea: ink below, then deep, teal, shallows, paper
  if (k < 0.0) return mix(DEEP, INK, clamp(-k / 2.5, 0.0, 1.0));
  float t = clamp(k / 8.0, 0.0, 1.0);
  vec3 c = mix(DEEP, TEAL, smoothstep(0.0, 0.36, t));
  c = mix(c, SHAL, smoothstep(0.30, 0.68, t));
  c = mix(c, PAPER, smoothstep(0.62, 1.0, t));
  return c;
}

void main() {
  vec2 p = vec2(vUv.x, 1.0 - vUv.y) * uWorld;
  vec2 g = p / uCover;
  vec2 tx = 1.0 / uGrid;
  vec4 s = smoothTex(uState, g);
  float eta = s.r, depth = s.g, foam = texture(uState, g).b, wet = s.a;
  vec2 grad = vec2(texture(uState, g + vec2(tx.x, 0)).r - texture(uState, g - vec2(tx.x, 0)).r,
                   texture(uState, g + vec2(0, tx.y)).r - texture(uState, g - vec2(0, tx.y)).r) * 0.5 * uGrid.y / uCover.y;
  vec4 landTex = texture(uLand, vUv);
  vec3 land = landTex.rgb;

  // hollows
  float inPool = 0.0, life = 0.0, nearLife = 0.0;
  for (int i = 0; i < 3; i++) {
    float t = length(p - uPool[i].xy) / uPool[i].z;
    float m = 1.0 - smoothstep(0.98, 1.10, t);
    float grown = smoothstep(t * 0.72 - 0.05, t * 0.72 + 0.12, uPool[i].w * 1.25); // green spreads from the middle
    inPool = max(inPool, m);
    life = max(life, m * grown);
    nearLife = max(nearLife, (1.0 - smoothstep(1.0, 1.75, t)) * smoothstep(0.55, 1.0, uPool[i].w) * (1.0 - m));
  }

  // --- the chart bands -----------------------------------------------------
  float grain = fbm(p * 46.0) - 0.5;           // brush
  float tooth = hash21(floor(gl_FragCoord.xy)) - 0.5; // paper
  float shallow = 1.0 - smoothstep(0.0, 0.26, depth);
  // bands count up from the still sea; below it there are none, only a slow darkening, so the
  // whole sea does not flip colour the moment a heap is raised
  // Band edges sit at heights 0.03, 0.08, 0.14, 0.22, 0.32, 0.44, 0.57, 0.72 (times uBand / 0.1):
  // close together low down, so a ripple a few hundredths high still draws a ring, and wide
  // apart high up, so the heap is not all lines.
  float eh = max(eta, 0.0) * 0.1 / uBand;
  float v = (sqrt(0.000458 + 0.03428 * eh) - 0.0214) / 0.01714 + 1.9 * shallow * shallow * (1.0 - inPool);
  v = mix(v, depth / (uBand * 0.62), inPool);
  v += grain * 0.03 * smoothstep(0.0, 1.0, v);
  float k = floor(v);
  float fw = max(fwidth(v), 1e-5);
  float edge = (0.5 - abs(fract(v) - 0.5)) / fw; // pixels to the nearest band edge
  float ink = (1.0 - smoothstep(0.35, 1.25, edge)) * (1.0 - smoothstep(0.45, 1.1, fw)) * smoothstep(0.45, 0.6, v);

  vec3 sea = seaRamp(k) * (1.0 + 0.045 * (mod(k, 2.0) - 0.5));
  sea = mix(sea, INK, clamp(-eta / 0.3, 0.0, 0.55) * (1.0 - shallow)); // a sea that has given water sits darker
  // a hollow's water: dark and still until it is alive, then green
  vec3 dead = mix(vec3(0.060, 0.150, 0.270), vec3(0.150, 0.420, 0.500), clamp(1.0 - k / 6.0, 0.0, 1.0) * 0.8);
  vec3 alive = mix(vec3(0.090, 0.330, 0.250), POOL, clamp(1.0 - k / 6.5, 0.0, 1.0));
  alive = mix(alive, vec3(0.80, 0.93, 0.66), smoothstep(0.75, 1.0, 1.0 - k / 6.5) * 0.6);
  vec3 pool = mix(dead, alive, life) * (1.0 + 0.05 * (mod(k, 2.0) - 0.5));
  vec3 water = mix(sea, pool, inPool);

  // the slight tilt: light from the upper left gives the mound a lit side and a shaded one
  vec2 L = normalize(vec2(-0.6, -0.8));
  float lit = clamp(dot(-grad, L) * 0.30, -1.0, 1.0);
  water *= 1.0 + 0.30 * lit;
  water += PAPER * 0.07 * smoothstep(0.35, 1.0, lit);
  water *= 1.0 + 0.05 * grain + 0.035 * tooth;
  water = mix(water, INK * 0.75, ink * 0.62);

  // --- land, wet and dry ---------------------------------------------------
  float stone = landTex.a;
  vec3 ground = land * mix(1.0, 0.56, wet) + vec3(0.004, 0.012, 0.03) * wet;
  // life creeps onto the stones round a living pool, and across its floor
  vec3 moss = mix(vec3(0.16, 0.36, 0.20), POOL, stone);
  ground = mix(ground, moss * (0.45 + 0.8 * dot(land, vec3(2.2))), nearLife * step(0.42, stone) * 0.8);
  ground = mix(ground, ground * vec3(0.7, 1.5, 0.9) + vec3(0.0, 0.03, 0.01), life * 0.8);

  // water over ground: a film leaves the ground showing, a hand's depth hides it
  float cover = smoothstep(0.010, 0.034, depth);
  float onRock = smoothstep(0.03, 0.12, texture(uBed, g).r) * (1.0 - inPool);
  float body = mix(0.60, 1.0, smoothstep(0.03, 0.13, depth));
  body = mix(body, 0.30 + 0.62 * smoothstep(0.03, 0.34, depth), onRock); // a sheet of water over rock is a glaze, not a wall
  vec3 col = mix(ground, water, cover * body);

  // --- foam: bone-white lace, thin where there is little, closing up where there is a lot
  vec2 drift = vec2(vnoise(p * 9.0 + uTime * 0.13), vnoise(p * 9.0 - uTime * 0.11)) * 0.012;
  vec3 cell = stones((p + drift) * 74.0);
  float lace = cell.y;                                  // 0 on the strands of the net
  float fo = foam * (0.62 + 0.62 * vnoise(p * 17.0 + 3.0)) + 0.10 * (cell.z - 0.5) * step(0.03, foam);
  float foamMask = (1.0 - smoothstep(fo * 0.95 - 0.07, fo * 0.95, lace)) * smoothstep(0.02, 0.10, fo) * smoothstep(0.004, 0.02, depth);
  // the water's edge always carries a thin broken line of it
  float lip = cover * (1.0 - smoothstep(0.034, 0.050, depth)) * (1.0 - inPool * 0.6);
  foamMask = max(foamMask, lip * (1.0 - smoothstep(0.10, 0.34, lace)) * 0.9);
  col = mix(col, PAPER * (0.90 + 0.10 * cell.z), clamp(foamMask, 0.0, 1.0) * 0.94);

  // --- the Moon's reflection ------------------------------------------------
  vec2 md = p - uMoon.xy;
  float R = uMoon.w;
  float wob = cover * (0.6 + 0.4 * uMoon.z);
  md += clamp(grad, -2.0, 2.0) * 0.0022 * wob + (vec2(vnoise(p * 60.0 + uTime * 0.9), vnoise(p * 60.0 - uTime * 0.8)) - 0.5) * 0.0016 * wob;
  float r = length(md);
  float px = uWorld.y / uRes.y;
  float disc = 1.0 - smoothstep(R - px, R + px, r);
  vec2 mq = md / R;
  float mare = smoothstep(0.42, 0.62, fbm(mq * 2.3 + 11.0)) * 0.55 + smoothstep(0.5, 0.7, vnoise(mq * 6.0 + 3.0)) * 0.2;
  vec3 moonCol = mix(vec3(0.985, 0.905, 0.640), GOLD, 0.35 + 0.4 * dot(mq, vec2(0.5, 0.6)));
  moonCol = mix(moonCol, GOLD * vec3(0.72, 0.64, 0.5), mare);
  moonCol *= 1.0 - 0.35 * smoothstep(0.75, 1.0, r / R) * (1.0 - uMoon.z * 0.5);
  float pull = uMoon.z;
  float glow = exp(-r * r / (2.0 * (R * 2.4) * (R * 2.4)));
  col += GOLD * glow * (0.16 + 0.26 * pull);
  // glitter on the water round it
  vec2 gp = p * 170.0;
  float spark = step(0.965, hash21(floor(gp))) * (0.5 + 0.5 * sin(uTime * (3.0 + 5.0 * hash21(floor(gp) + 2.0)) + 40.0 * hash21(floor(gp) + 5.0)));
  spark *= 1.0 - smoothstep(0.1, 0.45, length(fract(gp) - 0.5));
  col += GOLD * spark * cover * exp(-r * r / (2.0 * (R * 3.6) * (R * 3.6))) * (0.5 + 0.9 * pull);
  float ringR = R * (1.75 + 0.35 * sin(uTime * 2.2));
  float ring = (1.0 - smoothstep(0.0, px * 2.2, abs(r - ringR))) * uHint * (0.55 + 0.25 * sin(uTime * 2.2));
  col = mix(col, GOLD, ring);
  col = mix(col, INK, (1.0 - smoothstep(0.0, px * 2.0, abs(r - R - px))) * 0.5 * (1.0 - disc));
  col = mix(col, moonCol * (0.86 + 0.2 * pull), disc);

  // paper: a soft darkening toward the edges of the sheet
  vec2 q = vUv - 0.5;
  col *= 1.0 - 0.32 * smoothstep(0.35, 0.95, length(q * vec2(1.0, 0.9)) * 1.25);
  fragColor = vec4(pow(clamp(col, 0.0, 1.0), vec3(1.0)), 1.0);
}`;
