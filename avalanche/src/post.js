// The last step of every frame on a machine with a graphics card: the mountain is drawn
// into a picture that can hold light brighter than the screen can show (sun on snow, a lit
// window, the flash of a charge), the brightest of it is spread into a soft glow, and the
// whole is fitted to the screen with the same curve the materials use by themselves where
// this step is left out (shade.js), so both paths give the same colours.

import * as THREE from 'three';
import { AIR } from './shade.js';

const VERT = /* glsl */`varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }`;
const BRIGHT = /* glsl */`
  precision highp float;
  varying vec2 vUv;
  uniform sampler2D map;
  uniform sampler2D powder;
  uniform vec2 texel;
  uniform float knee;
  vec3 take( vec2 uv ) {
    // (the powder lies over the scene here too: what it hides must not glow through it)
    vec4 pw = texture2D( powder, uv );
    vec3 c = min( texture2D( map, uv ).rgb * ( 1.0 - pw.a ) + pw.rgb, vec3( 12.0 ) );
    float peak = max( c.r, max( c.g, c.b ) );
    // only what is brighter than white snow in the sun glows, and a single bright pixel cannot flare
    return c * max( 0.0, peak - knee ) / max( peak, 1e-4 ) / ( 1.0 + peak * 0.25 );
  }
  void main() {
    vec3 c = take( vUv + texel * vec2( -1.0, -1.0 ) ) + take( vUv + texel * vec2( 1.0, -1.0 ) ) + take( vUv + texel * vec2( -1.0, 1.0 ) ) + take( vUv + texel * vec2( 1.0, 1.0 ) );
    gl_FragColor = vec4( c * 0.25, 1.0 );
  }`;
const DOWN = /* glsl */`
  precision highp float;
  varying vec2 vUv;
  uniform sampler2D map;
  uniform vec2 texel;
  void main() {
    vec3 c = texture2D( map, vUv ).rgb * 4.0;
    c += texture2D( map, vUv + texel * vec2( -1.0, -1.0 ) ).rgb + texture2D( map, vUv + texel * vec2( 1.0, -1.0 ) ).rgb;
    c += texture2D( map, vUv + texel * vec2( -1.0, 1.0 ) ).rgb + texture2D( map, vUv + texel * vec2( 1.0, 1.0 ) ).rgb;
    gl_FragColor = vec4( c * 0.125, 1.0 );
  }`;
const UP = /* glsl */`
  precision highp float;
  varying vec2 vUv;
  uniform sampler2D map; // the smaller picture, spread
  uniform sampler2D add; // the picture of this size
  uniform vec2 texel;
  void main() {
    vec3 c = texture2D( map, vUv + texel * vec2( -2.0, 0.0 ) ).rgb + texture2D( map, vUv + texel * vec2( 2.0, 0.0 ) ).rgb + texture2D( map, vUv + texel * vec2( 0.0, -2.0 ) ).rgb + texture2D( map, vUv + texel * vec2( 0.0, 2.0 ) ).rgb;
    c += 2.0 * ( texture2D( map, vUv + texel * vec2( -1.0, -1.0 ) ).rgb + texture2D( map, vUv + texel * vec2( 1.0, -1.0 ) ).rgb + texture2D( map, vUv + texel * vec2( -1.0, 1.0 ) ).rgb + texture2D( map, vUv + texel * vec2( 1.0, 1.0 ) ).rgb );
    gl_FragColor = vec4( c / 12.0 + texture2D( add, vUv ).rgb, 1.0 );
  }`;
const FINAL = /* glsl */`
  precision highp float;
  varying vec2 vUv;
  uniform sampler2D map;
  uniform sampler2D powder; // the powder cloud, drawn by itself (its colour already weighed by its cover)
  uniform sampler2D glow;
  uniform float strength;
  uniform float aspect;
  uniform float white; // inside the powder: 0 clear, 1 nothing but cloud
  uniform sampler2D noise;
  uniform float time;
  uniform vec3 cloudLit;
  uniform vec3 cloudShade;
  uniform vec2 sunSide; // where the sun is across the picture
  float billows( vec2 p ) {
    float a = texture2D( noise, p * 0.3 + vec2( time * 0.05, - time * 0.11 ) ).g;
    float b = texture2D( noise, p * 0.74 + a * 0.08 + vec2( - time * 0.09, - time * 0.2 ) ).g;
    float c = texture2D( noise, p * 1.9 + vec2( time * 0.07, - time * 0.34 ) ).b;
    return a * 0.5 + b * 0.34 + c * 0.16;
  }
  void main() {
    vec3 c = texture2D( map, vUv ).rgb;
    vec4 pw = texture2D( powder, vUv );
    c = c * ( 1.0 - pw.a ) + pw.rgb;
    c += texture2D( glow, vUv ).rgb * strength;
    // the corners fall off a little, like a lens
    vec2 d = ( vUv - 0.5 ) * vec2( min( aspect, 1.6 ), 1.0 );
    c *= 1.0 - 0.3 * smoothstep( 0.25, 1.05, dot( d, d ) * 1.6 );
    if ( white > 0.002 ) {
      // the powder closing over the lens: billows rushing past, lit from the sun's side and blue
      // in their own shade, so that even at the cut the picture is a cloud and not a white sheet
      vec2 p = ( vUv - 0.5 ) * vec2( aspect, 1.0 );
      float dens = billows( p );
      float towards = billows( p + sunSide * 0.07 );
      float light = clamp( 0.56 + ( dens - towards ) * 4.2 + dot( p, sunSide ) * 0.34, 0.0, 1.0 );
      vec3 cloud = mix( cloudShade, cloudLit, light ) * ( 0.8 + 0.3 * smoothstep( 0.25, 0.7, dens ) );
      float cover = smoothstep( 0.0, 1.0, white * 1.6 - 0.6 * ( 1.0 - smoothstep( 0.2, 0.75, dens ) ) );
      c = mix( c, cloud, cover );
    }
    gl_FragColor = vec4( c, 1.0 );
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    // a grain finer than one step of the screen's colour, so the sky has no bands
    gl_FragColor.rgb += ( fract( sin( dot( gl_FragCoord.xy, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ) - 0.5 ) / 255.0;
  }`;

const LEVELS = 4;

// Can this machine draw the frame this way? Asked of a throwaway context before the page's own
// is made (main.js): a canvas whose scene is smoothed here should not be smoothed again itself.
export function postWorks() {
  try {
    const gl = document.createElement('canvas').getContext('webgl2', { antialias: false, depth: false, stencil: false, failIfMajorPerformanceCaveat: true });
    if (!gl) return false;
    let ok = Boolean(gl.getExtension('EXT_color_buffer_float'));
    if (ok) {
      const rb = gl.createRenderbuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, gl.createFramebuffer());
      gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, 4, gl.R11F_G11F_B10F, 4, 4);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, rb);
      ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    }
    const lose = gl.getExtension('WEBGL_lose_context');
    if (lose) lose.loseContext();
    return ok;
  } catch (err) {
    return false;
  }
}
// null where the graphics card cannot draw into a picture of that kind
export function createPost(renderer) {
  if (!renderer.extensions.has('EXT_color_buffer_float')) return null;
  const kind = { type: THREE.UnsignedInt101111Type, format: THREE.RGBFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false };
  const target = new THREE.WebGLRenderTarget(4, 4, { ...kind, samples: 4, depthBuffer: true });
  // (the scene's depth is kept as a picture too: the powder, drawn afterwards by itself, is hidden by what stands in front of it)
  target.depthTexture = new THREE.DepthTexture(4, 4);
  target.depthTexture.minFilter = target.depthTexture.magFilter = THREE.NearestFilter;
  const gl = renderer.getContext();
  {
    const before = renderer.getRenderTarget();
    renderer.setRenderTarget(target);
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    renderer.setRenderTarget(before);
    if (!ok) { target.dispose(); return null; }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const pass = (fragmentShader, uniforms, toneMapped = false) => {
    const material = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped, fog: false });
    const mesh = new THREE.Mesh(geo, material);
    mesh.frustumCulled = false;
    return { mesh, u: material.uniforms };
  };
  const bright = pass(BRIGHT, { map: { value: target.texture }, powder: { value: null }, texel: { value: new THREE.Vector2() }, knee: { value: 0.92 } });
  const down = pass(DOWN, { map: { value: null }, texel: { value: new THREE.Vector2() } });
  const up = pass(UP, { map: { value: null }, add: { value: null }, texel: { value: new THREE.Vector2() } });
  const final = pass(FINAL, { map: { value: target.texture }, powder: { value: null }, glow: { value: null }, strength: { value: 0.6 }, aspect: { value: 1 }, white: { value: 0 }, noise: AIR.noise, time: AIR.time, cloudLit: { value: new THREE.Color(1, 1, 1) }, cloudShade: { value: new THREE.Color(0.5, 0.6, 0.8) }, sunSide: { value: new THREE.Vector2(0.6, 0.6) } }, true);
  const downs = [];
  const ups = [];
  for (let k = 0; k < LEVELS; k++) { downs.push(new THREE.WebGLRenderTarget(2, 2, { ...kind, depthBuffer: false })); ups.push(new THREE.WebGLRenderTarget(2, 2, { ...kind, depthBuffer: false })); }
  const black = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
  black.needsUpdate = true;
  const none = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1);
  none.needsUpdate = true;
  // The powder cloud is the dearest thing in the game to fill: hundreds of soft billows over one
  // another, each pixel of each reading the pattern several times. It is drawn into a picture of
  // its own and laid over the scene, and on a very large screen that picture is smaller than the
  // screen (down to half its width), which a soft cloud does not show and a 4K laptop needs.
  const cloudKind = { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false, depthBuffer: false };
  const powder = new THREE.WebGLRenderTarget(2, 2, cloudKind);
  const POWDER_LAYER = 1;
  const POWDER_PIXELS = 2.4e6; // as many as a 1080p screen has, and a little over
  let cloud = null; // the powder's mesh (slidefx.js)
  let lit = false;
  const clearWas = new THREE.Color();
  const draw = (p, to) => { renderer.setRenderTarget(to); renderer.render(p.mesh, camera); };

  const post = { target, glow: 1, strength: 0.6 };
  // inside the powder (main.js: setWhite), in the light of the hour
  post.setWhite = (a) => { final.u.white.value = a; };
  post.setCloud = (lit, shade, sunView) => {
    final.u.cloudLit.value.copy(lit);
    final.u.cloudShade.value.copy(shade);
    final.u.sunSide.value.set(sunView.x, sunView.y);
    if (final.u.sunSide.value.lengthSq() < 0.04) final.u.sunSide.value.set(0.3, 0.3);
    final.u.sunSide.value.normalize();
  };
  // the powder's mesh: from now on the scene is drawn without it and it is drawn by itself
  post.setPowder = (mesh) => { cloud = mesh; mesh.layers.set(POWDER_LAYER); };
  post.setSize = (w, h, ratio = 1) => {
    w = Math.max(2, Math.round(w)); h = Math.max(2, Math.round(h));
    if (target.width === w && target.height === h) return;
    target.setSize(w, h);
    // (on a phone's dense screen the powder is drawn one pixel to each of the page's, not to each of the glass's)
    const small = Math.min(1, Math.max(0.5, Math.min(Math.sqrt(POWDER_PIXELS / (w * h)), 1 / ratio)));
    powder.setSize(Math.max(2, Math.round(w * small)), Math.max(2, Math.round(h * small)));
    for (let k = 0; k < LEVELS; k++) {
      const lw = Math.max(2, Math.round(w / (2 << k)));
      const lh = Math.max(2, Math.round(h / (2 << k)));
      downs[k].setSize(lw, lh);
      ups[k].setSize(lw, lh);
    }
    final.u.aspect.value = w / h;
  };
  // `glow` 0 leaves the glow out (a step far down the quality ladder)
  post.render = (scene, sceneCamera) => {
    renderer.setRenderTarget(target);
    renderer.render(scene, sceneCamera);
    const auto = renderer.shadowMap.autoUpdate;
    const need = renderer.shadowMap.needsUpdate;
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = false;
    if (cloud && cloud.geometry.instanceCount > 0) {
      // (the lights are in the powder's picture too, though nothing in it is lit by them: a draw
      // with other lights than the one before makes three.js look every material's program up again)
      if (!lit) { lit = true; scene.traverse((o) => { if (o.isLight) o.layers.enable(POWDER_LAYER); }); }
      const u = cloud.material.uniforms;
      u.sceneDepth.value = target.depthTexture;
      u.layer.value.set(1 / powder.width, 1 / powder.height, sceneCamera.near, sceneCamera.far);
      u.layered.value = 1;
      const alpha = renderer.getClearAlpha();
      renderer.getClearColor(clearWas);
      renderer.setClearColor(0x000000, 0);
      sceneCamera.layers.set(POWDER_LAYER);
      renderer.setRenderTarget(powder);
      renderer.render(scene, sceneCamera);
      sceneCamera.layers.set(0);
      renderer.setClearColor(clearWas, alpha);
      final.u.powder.value = bright.u.powder.value = powder.texture;
    } else {
      final.u.powder.value = bright.u.powder.value = none;
    }
    if (post.glow > 0) {
      bright.u.texel.value.set(0.5 / downs[0].width, 0.5 / downs[0].height);
      draw(bright, downs[0]);
      for (let k = 1; k < LEVELS; k++) {
        down.u.map.value = downs[k - 1].texture;
        down.u.texel.value.set(1 / downs[k - 1].width, 1 / downs[k - 1].height);
        draw(down, downs[k]);
      }
      let from = downs[LEVELS - 1];
      for (let k = LEVELS - 2; k >= 0; k--) {
        up.u.map.value = from.texture;
        up.u.add.value = downs[k].texture;
        up.u.texel.value.set(1 / from.width, 1 / from.height);
        draw(up, ups[k]);
        from = ups[k];
      }
      final.u.glow.value = ups[0].texture;
      final.u.strength.value = post.strength * post.glow;
    } else {
      final.u.glow.value = black;
      final.u.strength.value = 0;
    }
    draw(final, null);
    renderer.shadowMap.autoUpdate = auto;
    renderer.shadowMap.needsUpdate = need;
  };
  return post;
}
