// How everything on the mountain is lit and seen through the air.
// One look for every material: the haze that distant things fade into (thicker low in
// the valley, brighter towards the sun), a soft shoulder for the brightest snow so that
// noon is not one flat white, the edge of the sunlight that comes down the mountain, and
// the surface of the snow itself: wind drifts, grain, glints, groomed pistes, the lines
// between the cells. The patterns live in two small textures drawn once by the graphics
// card when the page starts; nothing is loaded.

import * as THREE from 'three';

// ---- shared values every material reads -------------------------------------------------
// the edge of the sunlight (see world.js: setTimeOfDay)
export const SUN = {
  line: { value: -100 },
  soft: { value: 2.5 },
  tilt: { value: 0 },
  shade: { value: 0 },
};
export const AIR = {
  fog: { value: new THREE.Color(0xffffff) }, // the haze's colour
  fogSun: { value: new THREE.Color(0xffffff) }, // and towards the sun
  sunDir: { value: new THREE.Vector3(0, 1, 0) },
  haze: { value: new THREE.Vector4(0.004, 0.09, 0, 0.9) }, // density, falloff with height, the height it is thickest at, the most it may hide
  far: { value: 0.00004 }, // and how fast the far distance sinks into it
  time: { value: 0 },
  detail: { value: null }, // the snow's relief: slope across, slope along, height, a grain of glitter
  noise: { value: null }, // cloud: soft noise, billows, fine noise, very soft noise
  tracks: { value: null }, // what skis and the snowcat have drawn on the pistes today
  glint: { value: 1 }, // how much the snow glitters (none under cloud or at night)
  runs: { value: [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()] }, // each piste: column, top row, bottom row, 0
  runTint: { value: [new THREE.Color(), new THREE.Color(), new THREE.Color()] },
  wet: { value: 0 }, // the thaw: the whole mountain is a little wet
};

// ---- the haze: replaces three.js's fog in every material ----------------------------------
THREE.ShaderChunk.fog_pars_vertex = /* glsl */`
#ifdef USE_FOG
  #ifdef PK_LEAN
    uniform vec4 pkHaze;
    uniform float pkFar;
    varying float vPkHaze;
  #else
    varying float vFogDepth;
    varying vec3 vPkW;
  #endif
#endif`;
THREE.ShaderChunk.fog_vertex = /* glsl */`
#ifdef USE_FOG
  #ifdef PK_LEAN
    // (a machine that draws on its processor works the haze out at each corner, not in each pixel,
    // and carries nothing else down to the pixels for it)
    float pkDist = length( mvPosition.xyz );
    vPkHaze = ( 1.0 - exp( - ( pkHaze.x * pkDist * smoothstep( 14.0, 80.0, pkDist ) + pkFar * pkDist * pkDist ) ) ) * pkHaze.w;
  #else
    vFogDepth = - mvPosition.z;
    vPkW = cameraPosition + mvPosition.xyz * mat3( viewMatrix );
  #endif
#endif`;
THREE.ShaderChunk.fog_pars_fragment = /* glsl */`
#ifdef USE_FOG
  uniform vec3 fogColor;
  uniform float fogNear;
  uniform float fogFar;
  uniform vec3 pkFog;
  #ifdef PK_LEAN
    varying float vPkHaze;
  #else
  varying float vFogDepth;
  varying vec3 vPkW;
  uniform vec3 pkFogSun;
  uniform vec3 pkSunDir;
  uniform vec4 pkHaze;
  uniform float pkFar;
  // how much of the air lies between the eye and a point, and its colour
  vec4 pkAir( vec3 world ) {
    vec3 ray = world - cameraPosition;
    float dist = length( ray );
    vec3 rd = ray / max( dist, 1e-4 );
    float k = rd.y * pkHaze.y;
    float along = abs( k ) > 1e-4 ? ( 1.0 - exp( - dist * k ) ) / k : dist;
    along = min( along, dist * 2.5 ); // (a long look down into a valley still leaves the far side of it to be seen)
    float amount = pkHaze.x * exp( - ( cameraPosition.y - pkHaze.z ) * pkHaze.y ) * along * smoothstep( 14.0, 80.0, dist ) + pkFar * dist * dist;
    float f = ( 1.0 - exp( - amount ) ) * pkHaze.w;
    float toSun = pow( max( dot( rd, pkSunDir ), 0.0 ), 5.0 );
    return vec4( mix( pkFog, pkFogSun, toSun ), f );
  }
  #endif
#endif`;
THREE.ShaderChunk.fog_fragment = '';
THREE.ShaderChunk.pk_fog = /* glsl */`
#ifdef USE_FOG
  #ifdef PK_LEAN
    gl_FragColor.rgb = mix( gl_FragColor.rgb, pkFog, vPkHaze );
  #else
  {
    vec4 pkA = pkAir( vPkW );
    #ifdef PK_RANGE
      // a far range fades by its place in the line of ranges, and more in thick weather
      pkA.a = min( 1.0 - ( 1.0 - vRangeHaze ) * exp( - pkFar * 4000.0 ), 0.97 );
    #endif
    gl_FragColor.rgb = mix( gl_FragColor.rgb, pkA.rgb, pkA.a );
  }
  #endif
#endif`;

// ---- the brightest snow rolls off softly instead of clipping --------------------------------
// Colours under the shoulder are left as they were mixed, so amber stays amber and red red.
THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace(
  'vec3 CustomToneMapping( vec3 color ) { return color; }',
  /* glsl */`vec3 CustomToneMapping( vec3 color ) {
    color = max( color * toneMappingExposure, vec3( 0.0 ) );
    const float START = 0.56;
    float peak = max( color.r, max( color.g, color.b ) );
    if ( peak > START ) {
      float d = 1.0 - START;
      float newPeak = 1.0 - d * d / ( peak + d - START );
      color *= newPeak / peak;
      float g = 1.0 - 1.0 / ( 0.22 * ( peak - newPeak ) + 1.0 );
      color = mix( color, vec3( newPeak ), g );
    }
    // a little more contrast in the middle, a little more colour
    vec3 s = color * color * ( 3.0 - 2.0 * color );
    color = mix( color, s, 0.22 );
    float l = dot( color, vec3( 0.2126, 0.7152, 0.0722 ) );
    return saturate( mix( vec3( l ), color, 1.06 ) );
  }`,
);

// A machine that draws on its processor pays for every sum in every pixel: it is given the same
// picture with the fine work left out (PK_LEAN: one look at the relief instead of five, no
// glints, no sheen, the haze without its height). Set once, before any material is built.
let LEAN = false;
export const lean = () => LEAN;

function share(shader) {
  const u = shader.uniforms;
  u.pkFog = AIR.fog;
  u.pkFogSun = AIR.fogSun;
  u.pkSunDir = AIR.sunDir;
  u.pkHaze = AIR.haze;
  u.pkFar = AIR.far;
  // the haze is mixed in before the picture is fitted to the screen, in every material
  shader.fragmentShader = shader.fragmentShader.replace('#include <tonemapping_fragment>', '#include <pk_fog>\n#include <tonemapping_fragment>');
  if (LEAN) {
    shader.fragmentShader = shader.fragmentShader.includes('#include <common>') ? shader.fragmentShader.replace('#include <common>', '#define PK_LEAN\n#include <common>') : `#define PK_LEAN\n${shader.fragmentShader}`;
    shader.vertexShader = `#define PK_LEAN\n${shader.vertexShader}`;
  }
}
// every built-in material takes part without being asked
THREE.Material.prototype.onBeforeCompile = function onBeforeCompile(shader) { share(shader); };

// ---- snow ------------------------------------------------------------------------------------
const SNOW_PARS_VERTEX = /* glsl */`
  varying float vSunEdge;
  uniform float uSunTilt;
  #ifdef PK_BOARD
    attribute vec2 board;
    varying vec2 vBoard;
  #endif
  #ifdef PK_TERRAIN
    attribute vec3 look; // rock, hollows, how much it belongs to the board
    #ifdef PK_LEAN
      varying vec4 vLean; // its colour and the shade in its hollows, worked out here
    #else
      varying vec3 vLook;
    #endif
  #endif
  #ifdef PK_MASS
    attribute float flow;
    varying float vFlow;
  #endif
  #ifdef PK_RANGE
    attribute float haze; // how far into the haze this point of a far range stands
    varying float vRangeHaze;
  #endif`;
const SNOW_VERTEX = /* glsl */`
  {
    vec4 sunP = vec4( transformed, 1.0 );
    #ifdef USE_INSTANCING
      sunP = instanceMatrix * sunP;
    #endif
    sunP = modelMatrix * sunP;
    vSunEdge = sunP.y - uSunTilt * sunP.x + 0.7 * sin( sunP.x * 0.37 + 1.7 ) + 0.35 * sin( sunP.x * 0.93 + sunP.z * 0.4 );
  }
  #ifdef PK_BOARD
    vBoard = board;
  #endif
  #ifdef PK_TERRAIN
    #ifdef PK_LEAN
    {
      float rock = smoothstep( 0.44, 0.56, look.x + 0.1 );
      vec3 snow = vec3( 0.955, 0.964, 0.975 );
      snow = mix( snow, snow * vec3( 0.86, 0.92, 1.0 ), look.z * 0.6 );
      vLean = vec4( mix( snow, vec3( 0.486, 0.434, 0.465 ), rock ), mix( 0.7 + 0.3 * look.y, 0.886, rock ) );
    }
    #else
      vLook = look;
    #endif
  #endif
  #ifdef PK_MASS
    vFlow = flow;
  #endif
  #ifdef PK_RANGE
    vRangeHaze = haze;
  #endif`;
const SNOW_PARS_FRAGMENT = /* glsl */`
  varying float vSunEdge;
  uniform float uSunLine;
  uniform float uSunSoft;
  uniform float uSunShade;
  vec3 pkExtra = vec3( 0.0 );
  float pkSnow = 0.0; // how much of this point is snow (glints, the sky on its rim)
  float pkGloss = 0.0;
  float pkCavity = 1.0;
  #ifdef PK_BOARD
    varying vec2 vBoard;
    uniform sampler2D pkDetail;
    uniform float pkTime;
    uniform float pkGlint;
    uniform float pkWet;
    // tilt a normal by a slope given across and along the board
    vec3 pkTilt( vec3 n, vec2 uv, vec2 slope ) {
      vec3 dpx = dFdx( vViewPosition );
      vec3 dpy = dFdy( vViewPosition );
      vec2 dux = dFdx( uv );
      vec2 duy = dFdy( uv );
      vec3 perpY = cross( dpy, n );
      vec3 perpX = cross( n, dpx );
      vec3 T = perpY * dux.x + perpX * duy.x;
      vec3 B = perpY * dux.y + perpX * duy.y;
      float inv = inversesqrt( max( max( dot( T, T ), dot( B, B ) ), 1e-12 ) );
      return normalize( n + ( T * slope.x + B * slope.y ) * inv );
    }
  #endif
  #ifdef PK_TERRAIN
    #ifdef PK_LEAN
      varying vec4 vLean;
    #else
      varying vec3 vLook;
    #endif
    uniform sampler2D pkTracks;
    uniform vec4 pkRuns[ 3 ];
    uniform vec3 pkRunTint[ 3 ];
  #endif
  #ifdef PK_SLAB
    uniform vec4 pkSlab; // how broken (0 a smooth slab, 1 plates), wet, the glow in its cracks, lit by a preview
    vec3 pkCells( vec2 p ) {
      // the two nearest of a scatter of points: distance to the first, to the edge between them, and which
      vec2 ip = floor( p );
      float d1 = 9.0; float d2 = 9.0; float id = 0.0;
      for ( int j = -1; j <= 1; j ++ ) for ( int i = -1; i <= 1; i ++ ) {
        vec2 g = ip + vec2( float( i ), float( j ) );
        vec2 h = fract( sin( vec2( dot( g, vec2( 127.1, 311.7 ) ), dot( g, vec2( 269.5, 183.3 ) ) ) ) * 43758.5453 );
        float d = length( g + 0.15 + 0.7 * h - p );
        if ( d < d1 ) { d2 = d1; d1 = d; id = h.x; } else if ( d < d2 ) d2 = d;
      }
      return vec3( d1, d2 - d1, id );
    }
  #endif
  #ifdef PK_MASS
    varying float vFlow;
    uniform float pkFlowTime;
  #endif
  #ifdef PK_RANGE
    varying float vRangeHaze;
  #endif`;

// the surface, worked out where three.js has just read the normal
const SNOW_SURFACE = /* glsl */`
  #if defined( PK_LEAN ) && defined( PK_TERRAIN )
  {
    // The mountain is most of the picture. On a machine that draws on its processor its snow,
    // rock and hollows are worked out at each corner (SNOW_VERTEX), and a pixel adds only what
    // must be sharp: the pistes and the lines between the cells, and those only on the board.
    vec3 leanCol = vLean.rgb;
    pkCavity = vLean.a;
    pkSnow = 1.0;
    if ( vBoard.x > -0.02 && vBoard.x < 5.02 && vBoard.y > -0.02 && vBoard.y < 9.7 ) {
      float groomed = 0.0;
      vec3 edgeTint = vec3( 0.0 );
      float edge = 0.0;
      for ( int r = 0; r < 3; r ++ ) {
        float x = vBoard.x - pkRuns[ r ].x;
        float along = step( pkRuns[ r ].y, vBoard.y ) * clamp( ( pkRuns[ r ].z - vBoard.y ) * 2.0, 0.0, 1.0 );
        groomed = max( groomed, step( 0.11, x ) * step( x, 0.89 ) * along );
        float e = step( abs( abs( x - 0.5 ) - 0.415 ), 0.03 ) * along;
        edgeTint += pkRunTint[ r ] * e;
        edge = max( edge, e );
      }
      leanCol = mix( leanCol, vec3( 0.95, 0.97, 1.0 ), groomed );
      if ( vBoard.y < 7.02 ) {
        vec2 near = step( abs( fract( vBoard + 0.5 ) - 0.5 ), 0.008 + fwidth( vBoard ) * 0.6 );
        leanCol = mix( leanCol, vec3( 0.42, 0.53, 0.78 ), max( near.x, near.y ) * ( vBoard.y < 4.0 ? 0.34 : 0.5 ) * ( 1.0 - groomed * 0.5 ) );
      }
      leanCol = mix( leanCol, edgeTint, min( 1.0, edge ) * 0.9 );
    }
    diffuseColor.rgb = leanCol;
  }
  #elif defined( PK_BOARD )
  {
    vec4 pkA = texture2D( pkDetail, vBoard * 0.37 );
    #ifdef PK_LEAN
      vec4 pkB = pkA;
      vec4 pkC = pkA;
    #else
      vec4 pkB = texture2D( pkDetail, vBoard * 1.9 + 0.37 );
      vec4 pkC = texture2D( pkDetail, vBoard * 0.083 + 0.11 );
    #endif
    vec2 slope = ( pkA.rg - 0.5 ) * 1.9 + ( pkB.rg - 0.5 ) * 0.55;
    vec3 snowCol = mix( vec3( 0.86, 0.91, 1.0 ), vec3( 1.0, 0.995, 0.98 ), 0.35 + 0.65 * pkA.b ) * ( 0.94 + 0.08 * pkC.b );
    pkSnow = 1.0;
    pkCavity = 0.88 + 0.12 * smoothstep( 0.1, 0.6, pkA.b );
    #ifdef PK_TERRAIN
      // rock where it is too steep for snow to lie, with snow on its ledges
      float rock = smoothstep( 0.44, 0.56, vLook.x + ( pkA.b - 0.5 ) * 0.5 + ( pkC.b - 0.5 ) * 0.35 );
      vec3 worldP = vPkW;
      float strata = 0.5 + 0.5 * sin( worldP.y * 2.3 + pkC.b * 7.0 + worldP.x * 0.21 );
      vec3 rockCol = mix( vec3( 0.36, 0.33, 0.4 ), vec3( 0.56, 0.5, 0.52 ), strata );
      rockCol = mix( rockCol, vec3( 0.5, 0.4, 0.34 ), 0.35 * pkA.b * ( 1.0 - strata ) );
      vec2 ruv = vec2( worldP.x * 0.8 + worldP.z * 0.6, worldP.y + worldP.z * 0.3 );
      vec3 flatN = normalize( cross( dFdx( vViewPosition ), dFdy( vViewPosition ) ) );
      vec4 rA = texture2D( pkDetail, ruv * vec2( 0.11, 0.05 ) );
      vec4 rB = texture2D( pkDetail, ruv.yx * vec2( 0.2, 0.43 ) + 0.3 );
      vec3 rockN = pkTilt( normalize( mix( normal, flatN, 0.75 ) ), ruv, ( rB.rg - 0.5 ) * 3.2 + ( rA.rg - 0.5 ) * 2.4 );
      float ledge = smoothstep( 0.6, 0.84, inverseTransformDirection( rockN, viewMatrix ).y + ( rB.b - 0.5 ) * 0.4 );
      rock *= 1.0 - 0.85 * ledge;
      rockCol *= 0.6 + 0.45 * rB.b + 0.25 * rA.b;
      // the pistes: groomed flat, corduroy down the fall line, a line of the run's colour along each side
      float groomed = 0.0;
      float carved = 0.0;
      vec3 edgeTint = vec3( 0.0 );
      float edge = 0.0;
      for ( int r = 0; r < 3; r ++ ) {
        float x = vBoard.x - pkRuns[ r ].x;
        float fw = max( fwidth( vBoard.x ), 1e-4 );
        float along = smoothstep( pkRuns[ r ].y - 0.03, pkRuns[ r ].y + 0.05, vBoard.y ) * ( 1.0 - smoothstep( pkRuns[ r ].z - 0.5, pkRuns[ r ].z, vBoard.y ) );
        float inside = smoothstep( 0.09, 0.13, x ) * ( 1.0 - smoothstep( 0.87, 0.91, x ) ) * along;
        groomed = max( groomed, inside );
        carved = max( carved, inside * pkRuns[ r ].w );
        float lw = 0.022 + fw * 0.8;
        float e = ( 1.0 - smoothstep( lw * 0.5, lw, abs( x - 0.085 ) ) ) + ( 1.0 - smoothstep( lw * 0.5, lw, abs( x - 0.915 ) ) );
        e *= along;
        edgeTint += pkRunTint[ r ] * e;
        edge = max( edge, e );
      }
      float cordFreq = 300.0;
      float cordFade = 1.0 - smoothstep( 0.18, 0.5, fwidth( vBoard.x ) * cordFreq * 0.16 );
      float cord = sin( vBoard.x * cordFreq );
      slope = mix( slope, vec2( cos( vBoard.x * cordFreq ) * 0.8 * cordFade, 0.0 ) + ( pkB.rg - 0.5 ) * 0.2, groomed );
      snowCol = mix( snowCol, vec3( 0.95, 0.97, 1.0 ) * ( 0.97 + 0.03 * cord * cordFade ), groomed );
      // what skis have carved today, and where the snowcat went
      vec2 tuv = vec2( vBoard.x / 5.0, ( vBoard.y - 3.6 ) / 6.4 );
      if ( tuv.y > 0.0 && tuv.y < 1.0 && tuv.x > 0.0 && tuv.x < 1.0 ) {
        vec4 tr = texture2D( pkTracks, tuv );
        float cut = tr.r * carved;
        snowCol *= 1.0 - 0.2 * cut;
        pkCavity *= 1.0 - 0.4 * cut;
      }
      // the lines between the cells: faint, like a patroller's map laid on the snow
      float onBoard = step( -0.02, vBoard.x ) * step( vBoard.x, 5.02 ) * step( -0.02, vBoard.y ) * step( vBoard.y, 7.02 );
      if ( onBoard > 0.01 ) {
        vec2 cell = abs( fract( vBoard + 0.5 ) - 0.5 );
        vec2 fwb = max( fwidth( vBoard ), vec2( 1e-4 ) );
        vec2 wide = 0.012 + fwb * 0.75;
        float line = max( 1.0 - smoothstep( wide.x * 0.4, wide.x, cell.x ), 1.0 - smoothstep( wide.y * 0.4, wide.y, cell.y ) );
        float start = 1.0 - smoothstep( 3.98, 4.02, vBoard.y );
        snowCol = mix( snowCol, vec3( 0.42, 0.53, 0.78 ), line * onBoard * mix( 0.5, 0.34, start ) * ( 1.0 - groomed * 0.5 ) );
      }
      snowCol = mix( snowCol, edgeTint, min( 1.0, edge ) * 0.9 );
      // hollows hold a little shade, and the snow in the gullies is bluer
      pkCavity *= 0.7 + 0.3 * vLook.y;
      snowCol = mix( snowCol, snowCol * vec3( 0.86, 0.92, 1.0 ), vLook.z * 0.6 );
      diffuseColor.rgb = mix( snowCol, rockCol, rock );
      normal = normalize( mix( pkTilt( normal, vBoard, slope ), rockN, rock ) );
      pkSnow = 1.0 - rock;
      pkCavity = mix( pkCavity, 0.7 + 0.3 * rB.b, rock );
      pkGloss = pkWet * 0.5 * pkSnow;
    #endif
    #ifdef PK_SLAB
      // a slab of wind-packed snow in its colour: smooth and rippled while it is only loaded,
      // broken into plates when it is primed, wet and streaked in a thaw
      vec3 tint = diffuseColor.rgb;
      float broken = pkSlab.x;
      float wet = pkSlab.y;
      float ph = vBoard.y * 6.0 + 0.4 * sin( vBoard.x * 2.9 + 1.3 ) + ( pkA.b - 0.5 ) * 1.1;
      float rip = sin( ph * 6.2832 );
      float ripFade = 1.0 - smoothstep( 0.1, 0.32, fwidth( vBoard.y ) * 6.0 );
      vec2 ripSlope = vec2( 0.0, cos( ph * 6.2832 ) * 1.5 * ripFade );
      float crest = smoothstep( 0.2, 1.0, rip ) * ripFade;
      vec3 cl = pkCells( vBoard * 3.6 + 7.3 );
      float cw = 0.035 + fwidth( vBoard.x ) * 3.6;
      float crack = 1.0 - smoothstep( cw * 0.35, cw, cl.y );
      vec2 plateTilt = ( vec2( fract( cl.z * 7.13 ), fract( cl.z * 3.71 ) ) - 0.5 ) * 2.2;
      float plateTone = 0.86 + 0.2 * fract( cl.z * 5.3 );
      #ifdef PK_LEAN
        float streak = pkA.b;
      #else
        float streak = texture2D( pkDetail, vec2( vBoard.x * 2.3, vBoard.y * 0.22 ) ).b;
      #endif
      float run = smoothstep( 0.52, 0.72, streak ) * wet;
      slope = slope * mix( 0.6, 0.35, broken ) + mix( ripSlope * ( 1.0 - 0.6 * wet ), plateTilt, broken );
      vec2 inCell = fract( vBoard );
      // its colour is in its middle: towards its edge it is drifted over with plain snow, unevenly,
      // so that a slab is a patch of the slope and not a mat laid on it
      float rim = min( min( inCell.x, 1.0 - inCell.x ), min( inCell.y, 1.0 - inCell.y ) ) + ( pkA.b - 0.5 ) * 0.14 + ( pkB.b - 0.5 ) * 0.07;
      float lip = 1.0 - smoothstep( 0.03, 0.2, rim );
      float frost = mix( 0.03 + 0.13 * crest, 0.02 + 0.07 * pkB.b, broken ) + 0.8 * lip;
      frost = mix( frost, 0.06, wet );
      vec3 body = tint * mix( 1.0, plateTone, broken ) * ( 1.0 - 0.3 * run );
      vec3 col = mix( body, vec3( 1.0, 0.985, 0.96 ), frost );
      float brokenCrack = crack * max( broken, wet * 0.85 );
      col = mix( col, tint * vec3( 0.16, 0.07, 0.07 ), brokenCrack * 0.92 );
      diffuseColor.rgb = col;
      totalEmissiveRadiance *= 1.0 + brokenCrack * 2.4 * pkSlab.z;
      normal = pkTilt( normal, vBoard, slope );
      pkCavity = ( 0.82 + 0.18 * pkA.b ) * ( 1.0 - 0.3 * brokenCrack );
      pkGloss = wet * 0.9;
      pkSnow = 1.0 - 0.3 * wet;
    #endif
    #ifdef PK_MASS
      // snow that has slid: lumps and furrows, running while it moves and frozen where it stops
      vec2 muv = vBoard * 1.35;
      vec2 run = vec2( 0.0, - pkFlowTime );
      float moving = smoothstep( 0.0, 0.5, vFlow );
      #ifdef PK_LEAN
        vec4 m = texture2D( pkDetail, muv + run * step( 0.25, vFlow ) );
      #else
        vec4 mA = texture2D( pkDetail, muv + run );
        vec4 mS = texture2D( pkDetail, muv * 1.3 + 0.5 );
        vec4 m = mix( mS, mA, moving );
      #endif
      vec3 cl = vec3( 0.0 );
      float lump = m.b;
      slope = ( m.rg - 0.5 ) * mix( 5.5, 3.5, moving ) + ( pkB.rg - 0.5 ) * 2.2;
      vec3 debris = mix( vec3( 0.7, 0.77, 0.9 ), vec3( 0.97, 0.98, 1.0 ), smoothstep( 0.15, 0.75, lump ) );
      diffuseColor.rgb = mix( debris, vec3( 0.98, 0.99, 1.0 ), moving * 0.5 ) * diffuseColor.rgb;
      normal = pkTilt( normal, vBoard, slope );
      pkCavity = 0.62 + 0.38 * smoothstep( 0.1, 0.6, lump );
    #endif
    #if !defined( PK_TERRAIN ) && !defined( PK_SLAB ) && !defined( PK_MASS )
      diffuseColor.rgb *= snowCol;
      normal = pkTilt( normal, vBoard, slope );
    #endif
  }
  #endif`;

// after the lights: the sun's edge, shade in the hollows, glints, the sky on the rim
const SNOW_LIGHT = /* glsl */`
  {
    #ifdef PK_RANGE
      // a far range stands in the sun whatever shade the cirque is in, and is lit as one broad face
      float pkSunHere = 1.0;
      #if NUM_DIR_LIGHTS > 0
        reflectedLight.directDiffuse = diffuseColor.rgb * RECIPROCAL_PI * directionalLights[ 0 ].color * 0.62;
      #endif
    #else
      float pkSunHere = mix( uSunShade, 1.0, smoothstep( uSunLine - uSunSoft, uSunLine + uSunSoft, vSunEdge ) );
      reflectedLight.directDiffuse *= pkSunHere;
    #endif
    #ifdef PK_BOARD
      #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
        // below the edge of the sunlight, things still shade the snow from the bright part of the sky
        if ( pkSunHere < 0.97 && receiveShadow ) {
          DirectionalLightShadow pkDs = directionalLightShadows[ 0 ];
          float pkSh = getShadow( directionalShadowMap[ 0 ], pkDs.shadowMapSize, pkDs.shadowIntensity, pkDs.shadowBias, pkDs.shadowRadius * 1.5, vDirectionalShadowCoord[ 0 ] );
          reflectedLight.indirectDiffuse *= mix( 1.0, 0.36 + 0.64 * pkSh, 1.0 - pkSunHere );
        }
      #endif
      reflectedLight.indirectDiffuse *= pkCavity;
      reflectedLight.directDiffuse *= 0.5 + 0.5 * pkCavity;
      #if NUM_DIR_LIGHTS > 0 && !defined( PK_LEAN )
        vec3 pkL = directionalLights[ 0 ].direction;
        vec3 pkSunCol = directionalLights[ 0 ].color;
        float pkLit = dot( reflectedLight.directDiffuse, vec3( 0.34 ) ) / max( dot( diffuseColor.rgb, vec3( 0.34 ) ), 0.08 );
        // glints: grains that happen to face the sun, a few of them, turning as the eye moves
        // (laid on a grid that is always about two pixels of the screen, however near the eye is)
        float pkStep = exp2( floor( log2( max( fwidth( vBoard.x ) + fwidth( vBoard.y ), 1e-5 ) * 1.6 ) ) );
        vec2 pkCell = vBoard / pkStep;
        vec2 pkId = floor( pkCell );
        float pkRnd = fract( sin( dot( pkId, vec2( 127.1, 311.7 ) ) + pkStep * 91.7 ) * 43758.5453 );
        float pkTw = fract( pkRnd * 37.0 + dot( geometryViewDir.xy, vec2( 9.0, 7.0 ) ) + pkTime * 0.11 );
        float pkSpark = step( 0.982, pkRnd ) * smoothstep( 0.5, 0.15, length( fract( pkCell ) - 0.5 ) ) * smoothstep( 0.55, 1.0, abs( pkTw * 2.0 - 1.0 ) );
        vec3 pkH = normalize( pkL + geometryViewDir );
        float pkNH = max( dot( normal, pkH ), 0.0 );
        pkExtra += pkSunCol * pkSpark * smoothstep( 0.25, 0.7, pkLit ) * pkSnow * pkGlint * ( 0.9 + 3.0 * pow( pkNH, 6.0 ) );
        // a soft sheen where the sun grazes packed or wet snow
        pkExtra += pkSunCol * pkLit * ( pkSnow * 0.05 * pow( pkNH, 14.0 ) + pkGloss * 0.9 * pow( pkNH, 70.0 ) );
      #endif
      #if NUM_HEMI_LIGHTS > 0 && !defined( PK_LEAN )
        float pkRim = pow( 1.0 - saturate( dot( normal, geometryViewDir ) ), 4.0 );
        pkExtra += hemisphereLights[ 0 ].skyColor * pkRim * 0.07 * pkSnow;
      #endif
    #endif
  }`;

const KINDS = {
  prop: [],
  figure: [],
  snow: ['PK_BOARD'],
  terrain: ['PK_BOARD', 'PK_TERRAIN'],
  slab: ['PK_BOARD', 'PK_SLAB'],
  mass: ['PK_BOARD', 'PK_MASS'],
  range: ['PK_RANGE'],
};
function patch(kind, extra) {
  const defines = KINDS[kind].map((d) => `#define ${d}\n`).join('');
  return (shader) => {
    share(shader);
    const u = shader.uniforms;
    u.uSunLine = SUN.line;
    u.uSunSoft = SUN.soft;
    u.uSunTilt = SUN.tilt;
    u.uSunShade = SUN.shade;
    if (KINDS[kind].includes('PK_BOARD')) {
      u.pkDetail = AIR.detail;
      u.pkTime = AIR.time;
      u.pkGlint = AIR.glint;
      u.pkWet = AIR.wet;
    }
    if (kind === 'terrain') { u.pkTracks = AIR.tracks; u.pkRuns = AIR.runs; u.pkRunTint = AIR.runTint; }
    if (extra) Object.assign(u, extra);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `${defines}#include <common>\n${SNOW_PARS_VERTEX}`)
      .replace('#include <project_vertex>', `#include <project_vertex>\n${SNOW_VERTEX}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `${defines}#include <common>`)
      .replace('void main() {', `${SNOW_PARS_FRAGMENT}\nvoid main() {`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${SNOW_SURFACE}`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n${SNOW_LIGHT}`)
      .replace('#include <opaque_fragment>', 'outgoingLight += pkExtra;\n#include <opaque_fragment>');
    // a figure's colours: its white parts take the instance's colour (a jacket), the rest keep their own
    if (kind === 'figure') {
      shader.vertexShader = shader.vertexShader.replace('#include <color_vertex>', /* glsl */`#include <color_vertex>
        #if defined( USE_INSTANCING_COLOR ) && defined( USE_COLOR )
          vColor.rgb = mix( color.rgb, color.rgb * instanceColor.rgb, step( 2.9, color.r + color.g + color.b ) );
        #endif`);
    }
  };
}
// A lit material that takes part in all of it. `kind`: 'prop' for things that stand on the
// mountain, 'figure' for instanced people whose white parts take the instance's colour, 'snow' for plain snow (needs a `board` attribute: its place on the board),
// 'terrain', 'slab' and 'mass' for the mountain, the snow slabs and the slide, 'range' for the far ranges (needs a `haze` attribute).
export function lambert(options, kind = 'prop', extra = null) {
  const material = new THREE.MeshLambertMaterial(options);
  material.onBeforeCompile = patch(kind, extra);
  material.customProgramCacheKey = () => `pk-${kind}`;
  return material;
}
export const sunlit = (material) => { material.onBeforeCompile = patch('prop'); material.customProgramCacheKey = () => 'pk-prop'; return material; };

// ---- the two pattern textures, drawn once by the graphics card --------------------------------
const NOISE_GLSL = /* glsl */`
  precision highp float;
  varying vec2 vUv;
  float hash( vec2 p, vec2 per ) { p = mod( p, per ); return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453123 ); }
  vec2 hash2( vec2 p, vec2 per ) { p = mod( p, per ); return fract( sin( vec2( dot( p, vec2( 127.1, 311.7 ) ), dot( p, vec2( 269.5, 183.3 ) ) ) ) * 43758.5453123 ); }
  float vnoise( vec2 x, vec2 per ) {
    vec2 i = floor( x ); vec2 f = fract( x );
    vec2 u = f * f * f * ( f * ( f * 6.0 - 15.0 ) + 10.0 );
    return mix( mix( hash( i, per ), hash( i + vec2( 1.0, 0.0 ), per ), u.x ), mix( hash( i + vec2( 0.0, 1.0 ), per ), hash( i + vec2( 1.0, 1.0 ), per ), u.x ), u.y );
  }
  float fbm( vec2 uv, float f ) {
    float a = 0.5; float s = 0.0;
    for ( int k = 0; k < 5; k ++ ) { s += a * vnoise( uv * f, vec2( f ) ); f *= 2.0; a *= 0.5; }
    return s / 0.96875;
  }
  float worley( vec2 uv, float f ) {
    vec2 x = uv * f; vec2 i = floor( x ); float d = 9.0;
    for ( int b = -1; b <= 1; b ++ ) for ( int a = -1; a <= 1; a ++ ) {
      vec2 g = i + vec2( float( a ), float( b ) );
      d = min( d, length( g + hash2( g, vec2( f ) ) - x ) );
    }
    return clamp( d, 0.0, 1.0 );
  }`;
const DETAIL_FRAGMENT = /* glsl */`${NOISE_GLSL}
  float height( vec2 uv ) {
    vec2 w = vec2( fbm( uv, 3.0 ), fbm( uv + 0.37, 3.0 ) ) - 0.5;
    vec2 p = uv + w * 0.09;
    // drifts the wind has laid across the slope, and the grain on them
    float d1 = vnoise( p * vec2( 4.0, 9.0 ), vec2( 4.0, 9.0 ) );
    float d2 = vnoise( p * vec2( 9.0, 21.0 ) + 3.1, vec2( 9.0, 21.0 ) );
    float d3 = 1.0 - abs( 2.0 * vnoise( p * vec2( 14.0, 34.0 ) + 1.7, vec2( 14.0, 34.0 ) ) - 1.0 );
    return smoothstep( 0.1, 0.9, d1 ) * 0.52 + d2 * 0.22 + d3 * d3 * 0.1 + fbm( p, 32.0 ) * 0.16;
  }
  void main() {
    float e = 1.0 / 512.0;
    float h = height( vUv );
    float hx = height( vUv + vec2( e, 0.0 ) ) - height( vUv - vec2( e, 0.0 ) );
    float hy = height( vUv + vec2( 0.0, e ) ) - height( vUv - vec2( 0.0, e ) );
    gl_FragColor = vec4( clamp( vec2( hx, hy ) * 6.0 + 0.5, 0.0, 1.0 ), h, hash( floor( vUv * 512.0 ), vec2( 512.0 ) ) );
  }`;
const CLOUD_FRAGMENT = /* glsl */`${NOISE_GLSL}
  void main() {
    float soft = fbm( vUv, 4.0 );
    float billow = 1.0 - worley( vUv + ( fbm( vUv + 0.2, 6.0 ) - 0.5 ) * 0.08, 6.0 );
    billow = billow * 0.7 + ( 1.0 - worley( vUv, 13.0 ) ) * 0.3;
    gl_FragColor = vec4( soft, billow, fbm( vUv + 0.61, 12.0 ), fbm( vUv + 0.33, 2.0 ) );
  }`;

// Draws the pattern textures and puts them where the materials look. Called once, before
// anything is drawn; costs two small draws and no download.
export function initShade(renderer, { lean = false } = {}) {
  LEAN = lean;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const draw = (fragmentShader, size) => {
    const target = new THREE.WebGLRenderTarget(size, size, { depthBuffer: false, generateMipmaps: true, minFilter: lean ? THREE.LinearMipmapNearestFilter : THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping });
    target.texture.anisotropy = lean ? 1 : Math.min(4, renderer.capabilities.getMaxAnisotropy());
    const material = new THREE.ShaderMaterial({ vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }', fragmentShader, depthTest: false, depthWrite: false, toneMapped: false });
    const mesh = new THREE.Mesh(geo, material);
    mesh.frustumCulled = false;
    const before = renderer.getRenderTarget();
    renderer.setRenderTarget(target);
    renderer.render(mesh, camera);
    renderer.setRenderTarget(before);
    material.dispose();
    return target.texture;
  };
  AIR.detail.value = draw(DETAIL_FRAGMENT, 512);
  AIR.noise.value = draw(CLOUD_FRAGMENT, 256);
  geo.dispose();
}
