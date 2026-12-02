import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import type { BiomeDefinition } from '../../data/biomes';
import {
  type DepthSharedUniforms,
  makeDepthUniforms,
} from '../vfx/kit/VfxShaders';
import {
  createImpactPostPass,
  resetImpactPostUniforms,
} from '../vfx/kit/ImpactPostPass';

export const VFX_BLOOM_LAYER = 1;
const BLOOM_STORAGE_KEY = 'barrowblade.vfx.bloom';

export interface BloomSettings {
  enabled: boolean;
  threshold: number;
  strength: number;
  radius: number;
}

export const DEFAULT_BLOOM_SETTINGS: BloomSettings = {
  enabled: true,
  threshold: 1.05,
  strength: 0.35,
  radius: 0.28,
};

export function loadBloomSettings(): BloomSettings {
  try {
    const raw = window.localStorage.getItem(BLOOM_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_BLOOM_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<BloomSettings>;
    return {
      enabled: typeof parsed.enabled === 'boolean' ? parsed.enabled : DEFAULT_BLOOM_SETTINGS.enabled,
      threshold:
        typeof parsed.threshold === 'number' && Number.isFinite(parsed.threshold)
          ? Math.max(0.5, Math.min(3.0, parsed.threshold))
          : DEFAULT_BLOOM_SETTINGS.threshold,
      strength:
        typeof parsed.strength === 'number' && Number.isFinite(parsed.strength)
          ? Math.max(0, Math.min(2.0, parsed.strength))
          : DEFAULT_BLOOM_SETTINGS.strength,
      radius:
        typeof parsed.radius === 'number' && Number.isFinite(parsed.radius)
          ? Math.max(0, Math.min(1.0, parsed.radius))
          : DEFAULT_BLOOM_SETTINGS.radius,
    };
  } catch {
    return { ...DEFAULT_BLOOM_SETTINGS };
  }
}

export function saveBloomSettings(settings: BloomSettings): void {
  try {
    window.localStorage.setItem(BLOOM_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage errors
  }
}

const BloomCompositeShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    tBloom: { value: null as THREE.Texture | null },
    uBloomEnabled: { value: 1.0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform sampler2D tBloom;
    uniform float uBloomEnabled;
    varying vec2 vUv;
    void main() {
      vec4 base = texture2D(tDiffuse, vUv);
      if (uBloomEnabled > 0.5) {
        vec3 bloom = texture2D(tBloom, vUv).rgb;
        base.rgb += bloom;
      }
      gl_FragColor = base;
    }
  `,
};

export interface PerfOptions {
  msaaEnabled: boolean;
  bloomHalfRes: boolean;
  depthPrepassEnabled: boolean;
  outlineEnabled: boolean;
  halfFloatEnabled: boolean;
}

export interface VfxRenderPipeline {
  readonly depthShared: DepthSharedUniforms;
  readonly bloomSupported: boolean;
  readonly depthSupported: boolean;
  readonly rendererString: string;
  readonly bloomSettings: BloomSettings;
  readonly perfOptions: PerfOptions;
  readonly impactPass: ShaderPass | null;
  depthSoftEnabled: boolean;
  registerDepthHiddenObject: (obj: THREE.Object3D) => void;
  unregisterDepthHiddenObject: (obj: THREE.Object3D) => void;
  applyBloomSettings: (next: Partial<BloomSettings>) => void;
  applyPerfOptions: (next: Partial<PerfOptions>) => void;
  render: (
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    hasActiveDepthVfx?: boolean
  ) => void;
  resize: (width: number, height: number) => void;
  dispose: () => void;
}

export interface SceneLightingRig {
  keyLight: THREE.DirectionalLight;
  hemiLight: THREE.HemisphereLight;
  envTexture: THREE.Texture;
}

export function createConfiguredRenderer(
  container: HTMLElement,
  isSoftwareGl: boolean
): THREE.WebGLRenderer {
  const renderer = new THREE.WebGLRenderer({
    antialias: !isSoftwareGl,
    powerPreference: 'high-performance',
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
  renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
  renderer.shadowMap.enabled = !isSoftwareGl;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  container.appendChild(renderer.domElement);
  return renderer;
}

export function setupSceneLighting(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  biome: BiomeDefinition,
  isSoftwareGl: boolean
): SceneLightingRig {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTexture = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTexture;
  scene.environmentIntensity = 0.22; // Keep toon bands crisp while metallic buckles gleam
  pmrem.dispose();

  const p = biome.palette;
  scene.background = new THREE.Color(p.fogColor);
  scene.fog = new THREE.Fog(p.fogColor, 20, 48);

  const hemiLight = new THREE.HemisphereLight(p.hemiSkyColor, p.hemiGroundColor, p.hemiIntensity);
  hemiLight.position.set(0, 24, 0);
  scene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight(p.keyLightColor, p.keyLightIntensity);
  keyLight.position.set(11, 20, 9);
  keyLight.castShadow = !isSoftwareGl;
  keyLight.shadow.mapSize.width = 1024;
  keyLight.shadow.mapSize.height = 1024;
  keyLight.shadow.camera.near = 2;
  keyLight.shadow.camera.far = 48;
  const d = 15;
  keyLight.shadow.camera.left = -d;
  keyLight.shadow.camera.right = d;
  keyLight.shadow.camera.top = d;
  keyLight.shadow.camera.bottom = -d;
  keyLight.shadow.bias = -0.0005;
  keyLight.shadow.normalBias = 0.02;
  scene.add(keyLight);
  scene.add(keyLight.target);

  return { keyLight, hemiLight, envTexture };
}

export function createVfxRenderPipeline(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera,
  isSoftwareGl: boolean
): VfxRenderPipeline {
  const depthShared = makeDepthUniforms();
  const bloomSettings = loadBloomSettings();
  const depthHiddenObjects = new Set<THREE.Object3D>();
  const savedVisibility: boolean[] = [];
  const hiddenArray: THREE.Object3D[] = [];
  const prevClearColor = new THREE.Color();

  const size = renderer.getSize(new THREE.Vector2());
  const dpr = renderer.getPixelRatio();
  const renderW = Math.max(1, Math.floor(size.x * dpr));
  const renderH = Math.max(1, Math.floor(size.y * dpr));
  depthShared.uResolution.value.set(renderW, renderH);
  depthShared.uCameraNear.value = camera.near;
  depthShared.uCameraFar.value = camera.far;

  const gl = renderer.getContext();
  const debugExt = gl.getExtension('WEBGL_debug_renderer_info');
  const rendererString = String(
    (debugExt ? gl.getParameter(debugExt.UNMASKED_RENDERER_WEBGL) : null) ||
      gl.getParameter(gl.RENDERER) ||
      'Unknown WebGL'
  );
  const isWebGL2 = renderer.capabilities.isWebGL2;
  const hasHalfFloat =
    !isSoftwareGl &&
    isWebGL2 &&
    Boolean(gl.getExtension('EXT_color_buffer_half_float') || gl.getExtension('EXT_color_buffer_float'));

  const perfOptions: PerfOptions = {
    msaaEnabled: !isSoftwareGl,
    bloomHalfRes: true,
    depthPrepassEnabled: true,
    outlineEnabled: true,
    halfFloatEnabled: hasHalfFloat,
  };

  let depthTarget: THREE.WebGLRenderTarget | null = null;
  let depthSupported = false;
  if (!isSoftwareGl && isWebGL2) {
    try {
      const dt = new THREE.DepthTexture(renderW, renderH, THREE.UnsignedIntType);
      dt.minFilter = THREE.NearestFilter;
      dt.magFilter = THREE.NearestFilter;
      depthTarget = new THREE.WebGLRenderTarget(renderW, renderH, {
        minFilter: THREE.NearestFilter,
        magFilter: THREE.NearestFilter,
        format: THREE.RGBAFormat,
        depthBuffer: true,
        depthTexture: dt,
      });
      depthSupported = true;
    } catch {
      depthTarget?.dispose();
      depthTarget = null;
      depthSupported = false;
    }
  }

  let mainComposer: EffectComposer | null = null;
  let bloomComposer: EffectComposer | null = null;
  let unrealBloomPass: UnrealBloomPass | null = null;
  let bloomCompositePass: ShaderPass | null = null;
  let impactPass: ShaderPass | null = null;
  let mainTarget: THREE.WebGLRenderTarget | null = null;
  let bloomTarget: THREE.WebGLRenderTarget | null = null;
  let bloomSupported = false;

  if (hasHalfFloat) {
    try {
      const samples = 4;
      mainTarget = new THREE.WebGLRenderTarget(renderW, renderH, {
        type: THREE.HalfFloatType,
        samples,
      });
      mainComposer = new EffectComposer(renderer, mainTarget);
      mainComposer.setPixelRatio(dpr);
      mainComposer.setSize(size.x, size.y);

      const mainRenderPass = new RenderPass(scene, camera);
      mainComposer.addPass(mainRenderPass);

      const bloomScale = perfOptions.bloomHalfRes ? 0.5 : 1.0;
      const bw = Math.max(1, Math.floor(size.x * bloomScale));
      const bh = Math.max(1, Math.floor(size.y * bloomScale));
      bloomTarget = new THREE.WebGLRenderTarget(
        Math.max(1, Math.floor(renderW * bloomScale)),
        Math.max(1, Math.floor(renderH * bloomScale)),
        {
          type: THREE.HalfFloatType,
          samples: 0,
        }
      );
      bloomComposer = new EffectComposer(renderer, bloomTarget);
      bloomComposer.renderToScreen = false;
      bloomComposer.setPixelRatio(dpr);
      bloomComposer.setSize(bw, bh);

      const bloomRenderPass = new RenderPass(scene, camera);
      bloomRenderPass.clearColor = new THREE.Color(0x000000);
      bloomRenderPass.clearAlpha = 0;
      unrealBloomPass = new UnrealBloomPass(
        new THREE.Vector2(bw, bh),
        bloomSettings.strength,
        bloomSettings.radius,
        bloomSettings.threshold
      );
      bloomComposer.addPass(bloomRenderPass);
      bloomComposer.addPass(unrealBloomPass);

      bloomCompositePass = new ShaderPass(BloomCompositeShader);
      mainComposer.addPass(bloomCompositePass);
      mainComposer.addPass(new OutputPass());

      impactPass = createImpactPostPass(size.x / Math.max(1, size.y));
      resetImpactPostUniforms(impactPass);
      mainComposer.addPass(impactPass);

      bloomSupported = true;
    } catch {
      mainComposer?.dispose();
      bloomComposer?.dispose();
      mainTarget?.dispose();
      bloomTarget?.dispose();
      mainComposer = null;
      bloomComposer = null;
      unrealBloomPass = null;
      bloomCompositePass = null;
      impactPass = null;
      bloomSupported = false;
    }
  }

  const pipeline: VfxRenderPipeline = {
    depthShared,
    bloomSupported,
    depthSupported,
    rendererString,
    bloomSettings,
    perfOptions,
    impactPass,
    depthSoftEnabled: depthSupported,

    registerDepthHiddenObject(obj: THREE.Object3D) {
      depthHiddenObjects.add(obj);
    },

    unregisterDepthHiddenObject(obj: THREE.Object3D) {
      depthHiddenObjects.delete(obj);
    },

    applyBloomSettings(next: Partial<BloomSettings>) {
      if (typeof next.enabled === 'boolean') bloomSettings.enabled = next.enabled;
      if (typeof next.threshold === 'number' && Number.isFinite(next.threshold)) {
        bloomSettings.threshold = Math.max(0.5, Math.min(3.0, next.threshold));
      }
      if (typeof next.strength === 'number' && Number.isFinite(next.strength)) {
        bloomSettings.strength = Math.max(0, Math.min(2.0, next.strength));
      }
      if (typeof next.radius === 'number' && Number.isFinite(next.radius)) {
        bloomSettings.radius = Math.max(0, Math.min(1.0, next.radius));
      }
      if (unrealBloomPass) {
        unrealBloomPass.threshold = bloomSettings.threshold;
        unrealBloomPass.strength = bloomSettings.strength;
        unrealBloomPass.radius = bloomSettings.radius;
      }
      saveBloomSettings(bloomSettings);
    },

    applyPerfOptions(next: Partial<PerfOptions>) {
      let needResize = false;
      if (typeof next.msaaEnabled === 'boolean' && next.msaaEnabled !== perfOptions.msaaEnabled) {
        perfOptions.msaaEnabled = next.msaaEnabled;
        if (mainTarget && mainComposer) {
          mainTarget.samples = perfOptions.msaaEnabled ? 4 : 0;
          mainComposer.reset(mainTarget);
        }
      }
      if (typeof next.bloomHalfRes === 'boolean' && next.bloomHalfRes !== perfOptions.bloomHalfRes) {
        perfOptions.bloomHalfRes = next.bloomHalfRes;
        needResize = true;
      }
      if (typeof next.depthPrepassEnabled === 'boolean') {
        perfOptions.depthPrepassEnabled = next.depthPrepassEnabled;
      }
      if (typeof next.outlineEnabled === 'boolean') {
        perfOptions.outlineEnabled = next.outlineEnabled;
      }
      if (typeof next.halfFloatEnabled === 'boolean') {
        perfOptions.halfFloatEnabled = next.halfFloatEnabled;
      }
      if (needResize) {
        const curSize = renderer.getSize(new THREE.Vector2());
        pipeline.resize(curSize.x, curSize.y);
      }
    },

    render(
      targetScene: THREE.Scene,
      targetCamera: THREE.PerspectiveCamera,
      hasActiveDepthVfx = true
    ) {
      const curDpr = renderer.getPixelRatio();
      const curW = Math.max(1, Math.floor((renderer.domElement.clientWidth || size.x) * curDpr));
      const curH = Math.max(1, Math.floor((renderer.domElement.clientHeight || size.y) * curDpr));
      depthShared.uResolution.value.set(curW, curH);
      depthShared.uCameraNear.value = targetCamera.near;
      depthShared.uCameraFar.value = targetCamera.far;

      // 1. Opaque depth pre-pass (skip when no depth-sampling VFX active or disabled)
      if (
        depthSupported &&
        pipeline.depthSoftEnabled &&
        perfOptions.depthPrepassEnabled &&
        hasActiveDepthVfx &&
        depthTarget
      ) {
        hiddenArray.length = 0;
        savedVisibility.length = 0;
        depthHiddenObjects.forEach((obj) => {
          hiddenArray.push(obj);
          savedVisibility.push(obj.visible);
          obj.visible = false;
        });

        targetCamera.layers.set(0);
        const prevTarget = renderer.getRenderTarget();
        renderer.setRenderTarget(depthTarget);
        renderer.clear();
        renderer.render(targetScene, targetCamera);
        renderer.setRenderTarget(prevTarget);

        for (let i = 0; i < hiddenArray.length; i++) {
          hiddenArray[i].visible = savedVisibility[i];
        }
        depthShared.tDepth.value = depthTarget.depthTexture;
        depthShared.uHasDepth.value = 1.0;
      } else {
        depthShared.tDepth.value = null;
        depthShared.uHasDepth.value = 0.0;
      }

      // 2. Selective HDR bloom + main composer (or clean direct fallback)
      if (bloomSupported && perfOptions.halfFloatEnabled && mainComposer) {
        if (bloomSettings.enabled && bloomComposer && bloomCompositePass) {
          const prevBg = targetScene.background;
          const prevFog = targetScene.fog;
          renderer.getClearColor(prevClearColor);
          const prevClearAlpha = renderer.getClearAlpha();

          targetScene.background = null;
          targetScene.fog = null;
          targetCamera.layers.set(VFX_BLOOM_LAYER);
          renderer.setClearColor(0x000000, 0);
          bloomComposer.render();

          targetScene.background = prevBg;
          targetScene.fog = prevFog;
          renderer.setClearColor(prevClearColor, prevClearAlpha);
          bloomCompositePass.uniforms.tBloom.value = bloomComposer.renderTarget2.texture;
          bloomCompositePass.uniforms.uBloomEnabled.value = 1.0;
        } else if (bloomCompositePass) {
          bloomCompositePass.uniforms.uBloomEnabled.value = 0.0;
        }

        targetCamera.layers.enableAll();
        mainComposer.render();
      } else {
        targetCamera.layers.enableAll();
        renderer.render(targetScene, targetCamera);
      }
    },

    resize(width: number, height: number) {
      const w = Math.max(1, width);
      const h = Math.max(1, height);
      const pixelRatio = renderer.getPixelRatio();
      const pw = Math.max(1, Math.floor(w * pixelRatio));
      const ph = Math.max(1, Math.floor(h * pixelRatio));

      if (depthTarget) {
        depthTarget.setSize(pw, ph);
      }
      if (mainComposer) {
        mainComposer.setPixelRatio(pixelRatio);
        mainComposer.setSize(w, h);
      }
      if (bloomComposer) {
        const bloomScale = perfOptions.bloomHalfRes ? 0.5 : 1.0;
        const bw = Math.max(1, Math.floor(w * bloomScale));
        const bh = Math.max(1, Math.floor(h * bloomScale));
        bloomComposer.setPixelRatio(pixelRatio);
        bloomComposer.setSize(bw, bh);
        if (unrealBloomPass) {
          unrealBloomPass.setSize(bw, bh);
        }
      }
      if (impactPass) {
        impactPass.uniforms.uAspect.value = w / h;
      }
      depthShared.uResolution.value.set(pw, ph);
    },

    dispose() {
      depthTarget?.dispose();
      mainComposer?.dispose();
      bloomComposer?.dispose();
      mainTarget?.dispose();
      bloomTarget?.dispose();
      unrealBloomPass?.dispose();
    },
  };

  return pipeline;
}
