import * as THREE from 'three';
import { VFX_BLOOM_LAYER } from '../../../systems/render/rendererSetup';
import type { VfxTextureAtlas } from '../../../systems/vfx/kit/ProceduralVfxTextures';
import { createArcRibbonGeometry } from '../../../systems/vfx/kit/VfxGeometry';
import { clamp01, easeOutCubic, easeOutExpo, lerp } from '../../../systems/vfx/kit/VfxTimeline';

const _dummy = new THREE.Object3D();

// 4. Bare Hands Combo Rigs (jab snap lines, cross crescent ribbon, uppercut chevron stack)
export interface FistComboRig {
  inUse: boolean;
  root: THREE.Group;
  jabLines: THREE.InstancedMesh;
  jabMat: THREE.MeshBasicMaterial;
  crossRibbon: THREE.Mesh;
  crossMat: THREE.ShaderMaterial;
  uppercutChevrons: THREE.InstancedMesh;
  uppercutMat: THREE.ShaderMaterial;
  uppercutChips: THREE.InstancedMesh;
  uppercutChipMat: THREE.MeshBasicMaterial;
  core: THREE.Mesh;
  coreMat: THREE.MeshBasicMaterial;
}

const JAB_LINE_COUNT = 4;
const UPPERCUT_CHEVRON_COUNT = 3;
const UPPERCUT_CHIP_COUNT = 6;

function createChevronGeometry(): THREE.BufferGeometry {
  // Chunky 3D upward chevron (^) prism
  const shape = new THREE.Shape();
  shape.moveTo(-0.48, -0.14);
  shape.lineTo(0, 0.34);
  shape.lineTo(0.48, -0.14);
  shape.lineTo(0.32, -0.26);
  shape.lineTo(0, 0.08);
  shape.lineTo(-0.32, -0.26);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.14,
    bevelEnabled: false,
  });
  geo.translate(0, 0, -0.07);
  return geo;
}

export function createFistComboRig(
  scene: THREE.Scene,
  atlas: VfxTextureAtlas | null
): FistComboRig {
  const root = new THREE.Group();
  root.visible = false;

  // Jab snap lines
  const lineGeo = new THREE.ConeGeometry(0.06, 0.58, 4);
  lineGeo.rotateZ(-Math.PI * 0.5);
  const jabMat = new THREE.MeshBasicMaterial({
    color: 0xfff3d1,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
  });
  const jabLines = new THREE.InstancedMesh(lineGeo, jabMat, JAB_LINE_COUNT);
  jabLines.frustumCulled = false;
  jabLines.raycast = () => {};
  root.add(jabLines);

  // Hook cross curved crescent ribbon
  const crossGeo = createArcRibbonGeometry({
    radiusStart: 1.1,
    radiusEnd: 1.35,
    width: 0.65,
    arcAngle: Math.PI * 0.9,
    segsU: 24,
    segsV: 2,
    bankAngle: 0.32,
  });
  const crossMat = new THREE.ShaderMaterial({
    uniforms: {
      tNoise: { value: atlas?.noise ?? null },
      uHasNoise: { value: atlas ? 1.0 : 0.0 },
      uProgress: { value: 0.0 },
      uAlpha: { value: 1.0 },
      uColorOuter: { value: new THREE.Color('#2F7CF6') },
      uColorInner: { value: new THREE.Color('#FFF3D1') },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D tNoise;
      uniform float uHasNoise;
      uniform float uProgress;
      uniform float uAlpha;
      uniform vec3 uColorOuter;
      uniform vec3 uColorInner;
      varying vec2 vUv;
      void main() {
        float n = uHasNoise > 0.5 ? texture2D(tNoise, vec2(vUv.x * 2.0 - uProgress * 0.5, vUv.y)).g : 0.7;
        float sweep = smoothstep(0.0, 0.25, vUv.x) * (1.0 - smoothstep(0.75, 1.0, vUv.x));
        float erode = smoothstep(uProgress * 0.9 - 0.15, uProgress * 0.9 + 0.15, n * 0.7 + sweep * 0.5);
        vec3 col = mix(uColorOuter, uColorInner, vUv.y);
        float a = clamp(sweep * erode * uAlpha, 0.0, 1.0);
        if (a < 0.02) discard;
        gl_FragColor = vec4(col, a);
      }
    `,
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
  });
  const crossRibbon = new THREE.Mesh(crossGeo, crossMat);
  crossRibbon.position.y = 0.95;
  crossRibbon.raycast = () => {};
  root.add(crossRibbon);

  // Crag Uppercut: 3 chunky rising chevrons (^) + narrow-V rock chips (no spiral)
  const chevronGeo = createChevronGeometry();
  const uppercutMat = new THREE.ShaderMaterial({
    uniforms: {
      tNoise: { value: atlas?.noise ?? null },
      uHasNoise: { value: atlas ? 1.0 : 0.0 },
      uProgress: { value: 0.0 },
      uAlpha: { value: 1.0 },
      uColorA: { value: new THREE.Color('#FF9B4A') },
      uColorB: { value: new THREE.Color('#FFF9EB') },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec4 worldPos = vec4(position, 1.0);
        #ifdef USE_INSTANCING
          worldPos = instanceMatrix * worldPos;
        #endif
        gl_Position = projectionMatrix * modelViewMatrix * worldPos;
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
        float n = uHasNoise > 0.5 ? texture2D(tNoise, vec2(vUv.x * 1.5, vUv.y * 1.5 - uProgress * 0.6)).r : 0.72;
        float erode = smoothstep(0.18, 0.72, n);
        vec3 col = mix(uColorA, uColorB, smoothstep(0.2, 0.85, n));
        float a = clamp(erode * uAlpha, 0.0, 1.0);
        if (a < 0.02) discard;
        gl_FragColor = vec4(col, a);
      }
    `,
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
  });
  const uppercutChevrons = new THREE.InstancedMesh(
    chevronGeo,
    uppercutMat,
    UPPERCUT_CHEVRON_COUNT
  );
  uppercutChevrons.frustumCulled = false;
  uppercutChevrons.raycast = () => {};
  root.add(uppercutChevrons);

  const chipGeo = new THREE.DodecahedronGeometry(0.14, 0);
  const uppercutChipMat = new THREE.MeshBasicMaterial({
    color: 0xc8a97e,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
  });
  const uppercutChips = new THREE.InstancedMesh(chipGeo, uppercutChipMat, UPPERCUT_CHIP_COUNT);
  uppercutChips.frustumCulled = false;
  uppercutChips.raycast = () => {};
  root.add(uppercutChips);

  const coreGeo = new THREE.OctahedronGeometry(0.26, 0);
  const coreMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(1.9, 1.75, 1.15),
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
  });
  const core = new THREE.Mesh(coreGeo, coreMat);
  core.position.set(0.65, 0.95, 0);
  core.layers.set(VFX_BLOOM_LAYER);
  core.raycast = () => {};
  root.add(core);

  scene.add(root);
  return {
    inUse: false,
    root,
    jabLines,
    jabMat,
    crossRibbon,
    crossMat,
    uppercutChevrons,
    uppercutMat,
    uppercutChips,
    uppercutChipMat,
    core,
    coreMat,
  };
}

export function updateFistComboRig(
  rig: FistComboRig,
  effectId: string,
  beatIdx: number,
  localT: number,
  globalT: number,
  baseScale: number
): void {
  rig.jabLines.visible = effectId === 'fist_jab';
  rig.crossRibbon.visible = effectId === 'fist_cross';
  rig.uppercutChevrons.visible = effectId === 'fist_uppercut' && beatIdx >= 2;
  rig.uppercutChips.visible = effectId === 'fist_uppercut' && beatIdx >= 3;

  if (effectId === 'fist_jab') {
    const push = beatIdx <= 2 ? lerp(0.2, 0.55, localT) : lerp(0.55, 1.35, easeOutExpo(localT));
    const fade = beatIdx === 4 ? 1.0 - easeOutCubic(localT) : 1.0;
    rig.jabMat.opacity = fade * 0.95;
    rig.core.position.set(push, 0.95, 0);
    rig.core.scale.setScalar((beatIdx === 2 ? 1.1 : 0.75 * fade) * baseScale);
    rig.coreMat.opacity = fade;
    for (let i = 0; i < JAB_LINE_COUNT; i++) {
      const spread = (i - 1.5) * 0.16;
      _dummy.position.set(push + 0.15, 0.95 + (i % 2 === 0 ? 0.1 : -0.1), spread);
      _dummy.rotation.set(0, spread * 0.5, 0);
      _dummy.scale.set(lerp(0.5, 1.25, push) * baseScale, 0.8 * fade, 0.8 * fade);
      _dummy.updateMatrix();
      rig.jabLines.setMatrixAt(i, _dummy.matrix);
    }
    rig.jabLines.instanceMatrix.needsUpdate = true;
  } else if (effectId === 'fist_cross') {
    const fade = beatIdx === 4 ? 1.0 - easeOutCubic(localT) : 1.0;
    rig.crossMat.uniforms.uProgress.value = globalT;
    rig.crossMat.uniforms.uAlpha.value = fade;
    rig.crossRibbon.rotation.y = lerp(-0.6, 0.8, easeOutCubic(globalT));
    rig.crossRibbon.scale.setScalar(lerp(0.65, 1.15, globalT) * baseScale);
    rig.core.position.set(0.9, 0.95, 0);
    rig.core.scale.setScalar((beatIdx === 2 ? 1.2 : 0.85 * fade) * baseScale);
    rig.coreMat.opacity = fade;
  } else {
    // fist_uppercut: UPWARD CHEVRON STACK (no spiral)
    const fade = beatIdx === 4 ? 1.0 - easeOutCubic(localT) : 1.0;
    rig.uppercutMat.uniforms.uProgress.value = globalT;
    rig.uppercutMat.uniforms.uAlpha.value = fade * 0.95;

    const riseT = beatIdx <= 2 ? 0.05 : beatIdx === 3 ? localT * 0.7 : 0.7 + localT * 0.3;
    rig.core.position.set(0.65, lerp(0.55, 1.55, riseT), 0);
    rig.core.scale.setScalar((beatIdx === 2 ? 1.45 : 1.0 * fade) * baseScale);
    rig.core.rotation.z = globalT * 4.0;
    rig.coreMat.opacity = fade;

    if (beatIdx >= 2) {
      for (let i = 0; i < UPPERCUT_CHEVRON_COUNT; i++) {
        const stagger = i * 0.14;
        const ct = clamp01(riseT - stagger);
        const y = lerp(0.45, 2.55, easeOutCubic(ct)) + i * 0.28;
        const x = lerp(0.55, 0.95, ct);
        const sc = (1.0 - ct * 0.35) * fade * baseScale;
        _dummy.position.set(x, y, 0);
        _dummy.rotation.set(0, Math.PI * 0.5, 0);
        _dummy.scale.setScalar(Math.max(0.01, sc));
        _dummy.updateMatrix();
        rig.uppercutChevrons.setMatrixAt(i, _dummy.matrix);
      }
      rig.uppercutChevrons.instanceMatrix.needsUpdate = true;
    }

    if (beatIdx >= 3) {
      rig.uppercutChipMat.opacity = fade * 0.95;
      const t = beatIdx === 3 ? localT * 0.65 : 0.65 + localT * 0.35;
      for (let i = 0; i < UPPERCUT_CHIP_COUNT; i++) {
        // Narrow V fan upward
        const side = (i - (UPPERCUT_CHIP_COUNT - 1) * 0.5) * 0.22;
        const x = 0.65 + t * 0.75;
        const y = 0.6 + easeOutExpo(t) * (1.8 + (i % 2) * 0.35) - (beatIdx === 4 ? localT * 0.5 : 0);
        const z = side * (0.4 + t * 1.1);
        _dummy.position.set(x, Math.max(0.1, y), z);
        _dummy.rotation.set(t * 4.0 + i, side, 0);
        _dummy.scale.setScalar(Math.max(0.01, baseScale * fade * 0.9));
        _dummy.updateMatrix();
        rig.uppercutChips.setMatrixAt(i, _dummy.matrix);
      }
      rig.uppercutChips.instanceMatrix.needsUpdate = true;
    }
  }
}
