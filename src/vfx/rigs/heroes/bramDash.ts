import * as THREE from 'three';
import type { VfxTextureAtlas } from '../../../systems/vfx/kit/ProceduralVfxTextures';
import { easeOutCubic, easeOutExpo, lerp } from '../../../systems/vfx/kit/VfxTimeline';

const _dummy = new THREE.Object3D();

// 1. Bram Shield Bash / Guarded Shove — TWIN SKID TRAILS (pool of 3, max 3 draw calls)
export interface BramDashRig {
  inUse: boolean;
  root: THREE.Group;
  skidTrails: THREE.InstancedMesh;
  skidMat: THREE.ShaderMaterial;
  sideChips: THREE.InstancedMesh;
  chipMat: THREE.MeshBasicMaterial;
  speedLines: THREE.InstancedMesh;
  speedMat: THREE.ShaderMaterial;
}

const BRAM_CHIP_COUNT = 8;
const BRAM_SPEED_COUNT = 4;

export function createBramDashRig(
  scene: THREE.Scene,
  atlas: VfxTextureAtlas | null = null
): BramDashRig {
  const root = new THREE.Group();
  root.visible = false;

  // Two parallel ground-hugging dust skid ribbons with erosion edges
  const skidGeo = new THREE.PlaneGeometry(2.6, 0.34, 8, 1);
  skidGeo.rotateX(-Math.PI * 0.5);
  skidGeo.translate(-1.05, 0.04, 0);
  const skidMat = new THREE.ShaderMaterial({
    uniforms: {
      tNoise: { value: atlas?.noise ?? null },
      uHasNoise: { value: atlas ? 1.0 : 0.0 },
      uProgress: { value: 0.0 },
      uAlpha: { value: 1.0 },
      uColorA: { value: new THREE.Color('#9E8B70') },
      uColorB: { value: new THREE.Color('#FFF3D1') },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec4 wp = vec4(position, 1.0);
        #ifdef USE_INSTANCING
          wp = instanceMatrix * wp;
        #endif
        gl_Position = projectionMatrix * modelViewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D tNoise;
      uniform float uHasNoise;
      uniform float uProgress;
      uniform float uAlpha;
      uniform vec3 uColorA;
      uniform vec3 uColorB;
      varying vec2 vUv;
      void main() {
        float n = uHasNoise > 0.5 ? texture2D(tNoise, vec2(vUv.x * 2.5 - uProgress * 0.8, vUv.y * 1.5)).r : 0.72;
        float edge = 1.0 - smoothstep(0.25, 1.0, abs(vUv.y - 0.5) * 2.0);
        float lenFade = smoothstep(0.0, 0.2, vUv.x) * (1.0 - smoothstep(0.75, 1.0, vUv.x));
        float erode = smoothstep(uProgress * 0.75 - 0.15, uProgress * 0.75 + 0.15, n * 0.75 + lenFade * 0.45);
        vec3 col = mix(uColorA, uColorB, lenFade * 0.6);
        float a = clamp(edge * lenFade * erode * uAlpha, 0.0, 1.0);
        if (a < 0.02) discard;
        gl_FragColor = vec4(col, a);
      }
    `,
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
  });
  const skidTrails = new THREE.InstancedMesh(skidGeo, skidMat, 2);
  skidTrails.frustumCulled = false;
  skidTrails.raycast = () => {};
  root.add(skidTrails);

  // Side spray of dust/rock chips thrown outward to both sides
  const chipGeo = new THREE.DodecahedronGeometry(0.13, 0);
  const chipMat = new THREE.MeshBasicMaterial({
    color: 0xc8a97e,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
  });
  const sideChips = new THREE.InstancedMesh(chipGeo, chipMat, BRAM_CHIP_COUNT);
  sideChips.frustumCulled = false;
  sideChips.raycast = () => {};
  root.add(sideChips);

  // 4 thin white speed lines along body (gradient alpha)
  const speedGeo = new THREE.PlaneGeometry(1.5, 0.06);
  speedGeo.rotateX(-Math.PI * 0.5);
  const speedMat = new THREE.ShaderMaterial({
    uniforms: {
      uAlpha: { value: 1.0 },
      uColor: { value: new THREE.Color('#FFF9EB') },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec4 wp = vec4(position, 1.0);
        #ifdef USE_INSTANCING
          wp = instanceMatrix * wp;
        #endif
        gl_Position = projectionMatrix * modelViewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uAlpha;
      uniform vec3 uColor;
      varying vec2 vUv;
      void main() {
        float grad = smoothstep(0.0, 0.3, vUv.x) * (1.0 - smoothstep(0.7, 1.0, vUv.x));
        float edge = 1.0 - smoothstep(0.3, 1.0, abs(vUv.y - 0.5) * 2.0);
        float a = clamp(grad * edge * uAlpha, 0.0, 1.0);
        if (a < 0.02) discard;
        gl_FragColor = vec4(uColor, a);
      }
    `,
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
  });
  const speedLines = new THREE.InstancedMesh(speedGeo, speedMat, BRAM_SPEED_COUNT);
  speedLines.frustumCulled = false;
  speedLines.raycast = () => {};
  root.add(speedLines);

  scene.add(root);
  return {
    inUse: false,
    root,
    skidTrails,
    skidMat,
    sideChips,
    chipMat,
    speedLines,
    speedMat,
  };
}

export function updateBramDashRig(
  rig: BramDashRig,
  isBackstep: boolean,
  beatIdx: number,
  localT: number,
  baseScale: number
): void {
  const fade = beatIdx === 4 ? 1.0 - easeOutCubic(localT) : 1.0;
  const lenScale = (isBackstep ? 0.55 : 1.0) * baseScale;
  const skidGrow = beatIdx <= 2 ? lerp(0.3, 0.7, localT) : lerp(0.7, 1.15, easeOutExpo(localT));

  rig.skidMat.uniforms.uProgress.value = beatIdx === 4 ? localT : 0.15;
  rig.skidMat.uniforms.uAlpha.value = fade * 0.92;
  rig.speedMat.uniforms.uAlpha.value = fade * (isBackstep ? 0.65 : 0.9);
  rig.chipMat.opacity = fade * 0.9;

  for (let i = 0; i < 2; i++) {
    const zSide = i === 0 ? -0.34 : 0.34;
    _dummy.position.set(0, 0.03, zSide);
    _dummy.rotation.set(0, 0, 0);
    _dummy.scale.set(skidGrow * lenScale, baseScale, baseScale);
    _dummy.updateMatrix();
    rig.skidTrails.setMatrixAt(i, _dummy.matrix);
  }
  rig.skidTrails.instanceMatrix.needsUpdate = true;

  const t = beatIdx <= 2 ? localT * 0.25 : beatIdx === 3 ? 0.25 + localT * 0.55 : 0.8 + localT * 0.2;
  for (let i = 0; i < BRAM_CHIP_COUNT; i++) {
    const sideSign = i % 2 === 0 ? -1 : 1;
    const xOff = -0.25 - Math.floor(i / 2) * 0.35;
    const zOut = sideSign * lerp(0.35, isBackstep ? 0.95 : 1.45, easeOutCubic(t));
    const y = Math.max(0.06, 0.12 + Math.sin(t * Math.PI) * 0.45);
    _dummy.position.set(xOff * lenScale, y, zOut * baseScale);
    _dummy.rotation.set(t * 4.0 + i, sideSign, 0);
    _dummy.scale.setScalar(Math.max(0.01, fade * baseScale));
    _dummy.updateMatrix();
    rig.sideChips.setMatrixAt(i, _dummy.matrix);
  }
  rig.sideChips.instanceMatrix.needsUpdate = true;

  for (let i = 0; i < BRAM_SPEED_COUNT; i++) {
    const zOff = (i - 1.5) * 0.28;
    const yOff = 0.65 + (i % 2) * 0.38;
    _dummy.position.set(lerp(0.2, 0.8, skidGrow) * lenScale, yOff, zOff);
    _dummy.rotation.set(0, 0, 0);
    _dummy.scale.set(lenScale, baseScale, fade * baseScale);
    _dummy.updateMatrix();
    rig.speedLines.setMatrixAt(i, _dummy.matrix);
  }
  rig.speedLines.instanceMatrix.needsUpdate = true;
}
