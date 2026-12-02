import * as THREE from 'three';
import {
  type DepthSharedUniforms,
  DEPTH_FADE_GLSL,
  makeDepthUniforms,
} from './kit/VfxShaders';
import type { VfxTextureAtlas } from './kit/ProceduralVfxTextures';

interface ParticleSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  life: number;
  size: number;
  rot: number;
  rotSpeed: number;
}

const _dummy = new THREE.Object3D();
const _col = new THREE.Color();

export class ParticlePool {
  public readonly capacity: number;
  private readonly slots: ParticleSlot[] = [];
  private readonly instanced: THREE.InstancedMesh;
  private readonly geo: THREE.BufferGeometry;
  private readonly mat: THREE.ShaderMaterial;
  private cursor = 0;
  private activeCount = 0;

  // Pooled melee punch arc mesh
  private readonly arcMesh: THREE.Mesh;
  private readonly arcGeo: THREE.RingGeometry;
  private readonly arcMat: THREE.MeshBasicMaterial;
  private arcTimer = 0;
  private arcDuration = 0.14;

  constructor(
    scene: THREE.Scene,
    capacity = 96,
    depthShared?: DepthSharedUniforms | null,
    atlas?: VfxTextureAtlas | null
  ) {
    this.capacity = capacity;
    this.geo = new THREE.OctahedronGeometry(0.18, 0);
    const du = makeDepthUniforms(depthShared);
    this.mat = new THREE.ShaderMaterial({
      uniforms: {
        ...du,
        tPuff: { value: atlas?.smokePuff ?? null },
        uHasPuff: { value: atlas ? 1.0 : 0.0 },
      },
      vertexShader: /* glsl */ `
        varying vec3 vColor;
        varying vec2 vUv;
        void main() {
          vUv = uv;
          #ifdef USE_INSTANCING_COLOR
            vColor = instanceColor;
          #else
            vColor = vec3(1.0);
          #endif
          vec4 worldPos = vec4(position, 1.0);
          #ifdef USE_INSTANCING
            worldPos = instanceMatrix * worldPos;
          #endif
          gl_Position = projectionMatrix * modelViewMatrix * worldPos;
        }
      `,
      fragmentShader: /* glsl */ `
        ${DEPTH_FADE_GLSL}
        uniform sampler2D tPuff;
        uniform float uHasPuff;
        varying vec3 vColor;
        varying vec2 vUv;
        void main() {
          float depthFade = smoothstep(0.0, 0.42, getSceneDepthDiff());
          float texAlpha = 1.0;
          if (uHasPuff > 0.5) {
            float n = texture2D(tPuff, vUv).r;
            texAlpha = mix(0.72, 1.0, n);
          }
          float alpha = depthFade * texAlpha;
          if (alpha < 0.02) discard;
          gl_FragColor = vec4(vColor, alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
    });
    this.instanced = new THREE.InstancedMesh(this.geo, this.mat, capacity);
    this.instanced.frustumCulled = false;

    for (let i = 0; i < capacity; i++) {
      this.slots.push({
        active: false,
        x: 0,
        y: -100,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        age: 0,
        life: 0.3,
        size: 1,
        rot: 0,
        rotSpeed: 0,
      });
      _dummy.position.set(0, -100, 0);
      _dummy.scale.setScalar(0);
      _dummy.updateMatrix();
      this.instanced.setMatrixAt(i, _dummy.matrix);
      _col.setHex(0xfff3d1);
      this.instanced.setColorAt(i, _col);
    }
    this.instanced.instanceMatrix.needsUpdate = true;
    if (this.instanced.instanceColor) this.instanced.instanceColor.needsUpdate = true;
    scene.add(this.instanced);

    // Pooled melee swipe crescent
    this.arcGeo = new THREE.RingGeometry(0.65, 1.35, 12, 1, -Math.PI * 0.38, Math.PI * 0.76);
    this.arcGeo.rotateX(-Math.PI / 2);
    this.arcMat = new THREE.MeshBasicMaterial({
      color: 0xfff3d1,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    this.arcMesh = new THREE.Mesh(this.arcGeo, this.arcMat);
    this.arcMesh.visible = false;
    this.arcMesh.raycast = () => {};
    scene.add(this.arcMesh);
  }

  public getActiveCount(): number {
    return this.activeCount;
  }

  public getMesh(): THREE.InstancedMesh {
    return this.instanced;
  }

  public spawnBurst(
    x: number,
    y: number,
    z: number,
    dirAngle: number,
    count: number,
    colorHex: number,
    speed = 4.2,
    size = 1.0
  ): void {
    _col.setHex(colorHex);
    for (let i = 0; i < count; i++) {
      const slot = this.slots[this.cursor];
      this.cursor = (this.cursor + 1) % this.capacity;

      const spread = (Math.random() - 0.5) * 1.4;
      const a = dirAngle + spread;
      const sp = speed * (0.55 + Math.random() * 0.7);

      slot.active = true;
      slot.x = x + Math.cos(a) * 0.25;
      slot.y = y + Math.random() * 0.25;
      slot.z = z + Math.sin(a) * 0.25;
      slot.vx = Math.cos(a) * sp;
      slot.vy = 1.4 + Math.random() * 2.2;
      slot.vz = Math.sin(a) * sp;
      slot.age = 0;
      slot.life = 0.22 + Math.random() * 0.2;
      slot.size = size * (0.7 + Math.random() * 0.65);
      slot.rot = Math.random() * Math.PI * 2;
      slot.rotSpeed = (Math.random() - 0.5) * 10;

      const slotIdx = (this.cursor - 1 + this.capacity) % this.capacity;
      this.instanced.setColorAt(slotIdx, _col);
    }
    if (this.instanced.instanceColor) this.instanced.instanceColor.needsUpdate = true;
  }

  public spawnPunchArc(x: number, z: number, angle: number, isFinisher: boolean): void {
    this.arcDuration = isFinisher ? 0.2 : 0.12;
    this.arcTimer = this.arcDuration;
    this.arcMesh.visible = true;
    this.arcMesh.position.set(x + Math.cos(angle) * 0.45, 0.85, z + Math.sin(angle) * 0.45);
    // RingGeometry faces +X at angle 0; rotate Y so it points along facingAngle
    this.arcMesh.rotation.set(0, -angle, 0);
    const scale = isFinisher ? 1.45 : 1.0;
    this.arcMesh.scale.set(scale, 1, scale);
    this.arcMat.color.setHex(isFinisher ? 0xffb84d : 0xfff3d1);
    this.arcMat.opacity = 0.9;
  }

  public update(dt: number): void {
    let active = 0;
    for (let i = 0; i < this.capacity; i++) {
      const s = this.slots[i];
      if (!s.active) continue;

      s.age += dt;
      if (s.age >= s.life) {
        s.active = false;
        _dummy.position.set(0, -100, 0);
        _dummy.scale.setScalar(0);
        _dummy.updateMatrix();
        this.instanced.setMatrixAt(i, _dummy.matrix);
        continue;
      }

      active++;
      s.vy -= 9.8 * dt;
      s.x += s.vx * dt;
      s.y = Math.max(0.08, s.y + s.vy * dt);
      s.z += s.vz * dt;
      s.vx *= Math.exp(-5 * dt);
      s.vz *= Math.exp(-5 * dt);
      s.rot += s.rotSpeed * dt;

      const t = s.age / s.life;
      const scale = s.size * (1 - t * t);
      _dummy.position.set(s.x, s.y, s.z);
      _dummy.rotation.set(s.rot, s.rot * 0.6, 0);
      _dummy.scale.setScalar(scale);
      _dummy.updateMatrix();
      this.instanced.setMatrixAt(i, _dummy.matrix);
    }
    this.activeCount = active;
    this.instanced.instanceMatrix.needsUpdate = true;

    if (this.arcTimer > 0) {
      this.arcTimer -= dt;
      if (this.arcTimer <= 0) {
        this.arcMesh.visible = false;
      } else {
        const p = 1 - this.arcTimer / this.arcDuration;
        this.arcMat.opacity = (1 - p) * 0.88;
        const grow = 1 + p * 0.25;
        this.arcMesh.scale.x *= 1 + dt * 1.4;
        this.arcMesh.scale.z = this.arcMesh.scale.x * grow * 0.85;
      }
    }
  }

  public dispose(): void {
    this.geo.dispose();
    this.mat.dispose();
    this.arcGeo.dispose();
    this.arcMat.dispose();
  }
}
