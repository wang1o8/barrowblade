import * as THREE from 'three';

let cachedThreeStepGradient: THREE.DataTexture | null = null;
let cachedStoneGrain: THREE.CanvasTexture | null = null;
let cachedContactShadowTex: THREE.CanvasTexture | null = null;

export function getThreeStepToonGradient(): THREE.DataTexture {
  if (cachedThreeStepGradient) return cachedThreeStepGradient;
  // 3-step toon ramp: shadow (82), mid (178), light (255)
  const bands = new Uint8Array([82, 178, 255]);
  const tex = new THREE.DataTexture(bands, 3, 1, THREE.RedFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  cachedThreeStepGradient = tex;
  return tex;
}

export function getLowContrastStoneTexture(maxAnisotropy = 4): THREE.CanvasTexture {
  if (cachedStoneGrain) return cachedStoneGrain;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#f3f3f3';
  ctx.fillRect(0, 0, size, size);

  // Subtle hand-painted streaks & dither dots at low contrast (per ART_BIBLE.md)
  let seed = 1337;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (let i = 0; i < 220; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const w = 3 + rand() * 10;
    const h = 1.5 + rand() * 2.5;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.08)' : 'rgba(20,25,22,0.06)';
    ctx.fillRect(x, y, w, h);
  }

  for (let i = 0; i < 160; i++) {
    const x = Math.floor(rand() * (size / 2)) * 2;
    const y = Math.floor(rand() * (size / 2)) * 2;
    ctx.fillStyle = 'rgba(20,25,22,0.045)';
    ctx.fillRect(x, y, 2, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = Math.min(4, maxAnisotropy);
  tex.needsUpdate = true;
  cachedStoneGrain = tex;
  return tex;
}

export function getContactShadowTexture(): THREE.CanvasTexture {
  if (cachedContactShadowTex) return cachedContactShadowTex;
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
  grad.addColorStop(0, 'rgba(16, 22, 18, 0.72)');
  grad.addColorStop(0.55, 'rgba(16, 22, 18, 0.35)');
  grad.addColorStop(1, 'rgba(16, 22, 18, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  cachedContactShadowTex = tex;
  return tex;
}

/** Converts indexed BufferGeometry into crisp flat-shaded faceted geometry */
export function makeFlatShaded(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  g.computeVertexNormals();
  return g;
}

export interface ToonMaterialOptions {
  color: string | number;
  shadowTint: string | number;
  emissive?: string | number;
  emissiveIntensity?: number;
  isActor?: boolean;
  rimColor?: string | number;
  rimStrength?: number;
  map?: THREE.Texture | null;
}

export function createToonMaterial(opts: ToonMaterialOptions): THREE.MeshToonMaterial {
  const mat = new THREE.MeshToonMaterial({
    color: new THREE.Color(opts.color),
    gradientMap: getThreeStepToonGradient(),
    emissive: opts.emissive ? new THREE.Color(opts.emissive) : new THREE.Color(0x000000),
    emissiveIntensity: opts.emissiveIntensity ?? 0,
    map: opts.map ?? null,
  });

  const shadowCol = new THREE.Color(opts.shadowTint);
  const rimCol = new THREE.Color(opts.rimColor ?? '#FFF3D1');
  const isActor = opts.isActor ?? false;
  const rimStrength = opts.rimStrength ?? 0.34;

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uShadowTint = { value: shadowCol };
    shader.uniforms.uRimColor = { value: rimCol };
    shader.uniforms.uRimStrength = { value: isActor ? rimStrength : 0.0 };

    shader.fragmentShader =
      `
      uniform vec3 uShadowTint;
      uniform vec3 uRimColor;
      uniform float uRimStrength;
      ` + shader.fragmentShader;

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `
      // Tint dark toon shadow bands toward biome shadowTint instead of neutral gray
      float luma = dot(outgoingLight, vec3(0.299, 0.587, 0.114));
      float shadowMask = 1.0 - smoothstep(0.08, 0.42, luma);
      outgoingLight = mix(outgoingLight, max(outgoingLight, uShadowTint * 0.72), shadowMask * 0.55);

      // Subtle cel rim light on characters/enemies only
      if (uRimStrength > 0.001) {
        vec3 viewDir = normalize(vViewPosition);
        float ndv = clamp(dot(normalize(normal), viewDir), 0.0, 1.0);
        float rim = smoothstep(0.62, 0.74, 1.0 - ndv);
        outgoingLight += uRimColor * rim * uRimStrength;
      }
      #include <opaque_fragment>
      `
    );
  };

  mat.customProgramCacheKey = () =>
    `toon-${shadowCol.getHexString()}-${isActor ? 'actor' : 'env'}`;

  return mat;
}
