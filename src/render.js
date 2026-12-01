import * as THREE from 'three';
import { VERT, LAND_FRAG, WATER_FRAG } from './shaders.js';

// float32 -> float16 bits, table driven (half floats filter linearly on every WebGL2 device)
const toHalf = (() => {
  const base = new Uint16Array(512), shift = new Uint8Array(512);
  for (let i = 0; i < 256; i++) {
    const e = i - 127;
    if (e < -27) { base[i] = 0; base[i | 256] = 0x8000; shift[i] = shift[i | 256] = 24; }
    else if (e < -14) { base[i] = 0x0400 >> (-e - 14); base[i | 256] = (0x0400 >> (-e - 14)) | 0x8000; shift[i] = shift[i | 256] = -e - 1; }
    else if (e <= 15) { base[i] = (e + 15) << 10; base[i | 256] = ((e + 15) << 10) | 0x8000; shift[i] = shift[i | 256] = 13; }
    else if (e < 128) { base[i] = 0x7c00; base[i | 256] = 0xfc00; shift[i] = shift[i | 256] = 24; }
    else { base[i] = 0x7c00; base[i | 256] = 0xfc00; shift[i] = shift[i | 256] = 13; }
  }
  return { base, shift };
})();

const MAX_PIXELS = 2560 * 1440; // beyond this the picture is drawn a little under native size

export class ChartRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance', stencil: false, depth: false });
    this.renderer.autoClear = false;
    this.scale = 1; // adaptive resolution, lowered only if frames run long
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.pools = [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()];
    const shared = {
      uWorld: { value: new THREE.Vector2(1, 1) },
      uCover: { value: new THREE.Vector2(1, 1) },
      uGrid: { value: new THREE.Vector2(1, 1) },
      uPool: { value: this.pools },
    };
    this.landMat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3, vertexShader: VERT, fragmentShader: LAND_FRAG, depthTest: false, depthWrite: false,
      uniforms: { ...shared, uBed: { value: null } },
    });
    this.waterMat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3, vertexShader: VERT, fragmentShader: WATER_FRAG, depthTest: false, depthWrite: false,
      uniforms: {
        ...shared,
        uState: { value: null }, uLand: { value: null }, uBed: { value: null },
        uRes: { value: new THREE.Vector2(1, 1) }, uTime: { value: 0 },
        uMoon: { value: new THREE.Vector4(0, 0, 0, 0.034) }, uMoonAim: { value: new THREE.Vector2() },
        uHint: { value: 1 }, uBand: { value: 0.1 },
      },
    });
    this.landMesh = new THREE.Mesh(geo, this.landMat);
    this.waterMesh = new THREE.Mesh(geo, this.waterMat);
    this.landMesh.frustumCulled = this.waterMesh.frustumCulled = false;
    this.landScene = new THREE.Scene().add(this.landMesh);
    this.waterScene = new THREE.Scene().add(this.waterMesh);
    this.landTarget = null;
    this.landDirty = true;
  }

  get gl() { return this.renderer.getContext(); }

  // A new world (the window changed shape): new grid textures.
  setWorld(world) {
    this.world = world;
    const { nx, ny, dx } = world;
    this.bedTex?.dispose(); this.stateTex?.dispose();
    const bed = new Uint16Array(nx * ny);
    this.f32 = new Float32Array(1); this.u32 = new Uint32Array(this.f32.buffer);
    for (let k = 0; k < nx * ny; k++) bed[k] = this.half(world.bed[k]);
    this.bedTex = new THREE.DataTexture(bed, nx, ny, THREE.RedFormat, THREE.HalfFloatType);
    this.stateData = new Uint16Array(nx * ny * 4);
    this.stateTex = new THREE.DataTexture(this.stateData, nx, ny, THREE.RGBAFormat, THREE.HalfFloatType);
    for (const t of [this.bedTex, this.stateTex]) {
      t.minFilter = t.magFilter = THREE.LinearFilter;
      t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
      t.generateMipmaps = false; t.needsUpdate = true;
    }
    const u = this.waterMat.uniforms;
    u.uWorld.value.set(world.width, world.height);
    u.uCover.value.set(nx * dx, ny * dx);
    u.uGrid.value.set(nx, ny);
    u.uState.value = this.stateTex;
    this.landMat.uniforms.uBed.value = this.bedTex;
    u.uBed.value = this.bedTex;
    world.hollows.forEach((p, i) => this.pools[i].set(p.x, p.y, p.r, 0));
    this.landDirty = true;
  }

  half(x) {
    this.f32[0] = x;
    const b = this.u32[0], e = (b >> 23) & 0x1ff;
    return toHalf.base[e] + ((b & 0x007fffff) >> toHalf.shift[e]);
  }

  // The window changed size: new drawing buffer, and the land must be repainted.
  resize(cssW, cssH, dpr) {
    this.cssW = cssW; this.cssH = cssH; this.dpr = dpr;
    let ratio = Math.min(dpr, 2) * this.scale;
    const px = cssW * cssH * ratio * ratio;
    if (px > MAX_PIXELS) ratio *= Math.sqrt(MAX_PIXELS / px);
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(cssW, cssH, false);
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    this.waterMat.uniforms.uRes.value.copy(size);
    this.landTarget?.dispose();
    this.landTarget = new THREE.WebGLRenderTarget(size.x, size.y, { depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    this.waterMat.uniforms.uLand.value = this.landTarget.texture;
    this.landDirty = true;
  }

  // Frames running long: draw at a lower resolution (never below 60%).
  easeOff() {
    if (this.scale <= 0.6) return false;
    this.scale = Math.max(0.6, this.scale * 0.85);
    this.resize(this.cssW, this.cssH, this.dpr);
    return true;
  }

  draw(sea, view) {
    const { renderer } = this;
    if (this.landDirty) {
      renderer.setRenderTarget(this.landTarget);
      renderer.render(this.landScene, this.camera);
      renderer.setRenderTarget(null);
      this.landDirty = false;
    }
    // pack the sea for the shader
    const { eta, h, foam, wet, n } = sea, out = this.stateData;
    const f32 = this.f32, u32 = this.u32, base = toHalf.base, shift = toHalf.shift;
    for (let k = 0, o = 0; k < n; k++, o += 4) {
      let b, e;
      f32[0] = eta[k]; b = u32[0]; e = (b >> 23) & 0x1ff; out[o] = base[e] + ((b & 0x007fffff) >> shift[e]);
      f32[0] = h[k]; b = u32[0]; e = (b >> 23) & 0x1ff; out[o + 1] = base[e] + ((b & 0x007fffff) >> shift[e]);
      f32[0] = foam[k]; b = u32[0]; e = (b >> 23) & 0x1ff; out[o + 2] = base[e] + ((b & 0x007fffff) >> shift[e]);
      f32[0] = wet[k]; b = u32[0]; e = (b >> 23) & 0x1ff; out[o + 3] = base[e] + ((b & 0x007fffff) >> shift[e]);
    }
    this.stateTex.needsUpdate = true;
    const u = this.waterMat.uniforms;
    u.uTime.value = view.time;
    u.uMoon.value.set(view.moonX, view.moonY, view.pull, view.moonRadius);
    u.uMoonAim.value.set(sea.moon.x, sea.moon.y);
    u.uHint.value = view.hint;
    u.uBand.value = view.band;
    for (let i = 0; i < this.pools.length; i++) this.pools[i].w = view.life[i] || 0;
    renderer.render(this.waterScene, this.camera);
  }
}
