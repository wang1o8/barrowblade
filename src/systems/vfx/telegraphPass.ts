import * as THREE from 'three';

export const RESERVED_TELEGRAPH_COLOR = 0xff2e7e;

const MAX_TELEGRAPHS_PER_SHAPE = 24;
const MAX_PARRY_CUES = 8;

const _dummy = new THREE.Object3D();

export interface ParryCueLogEntry {
  attackerId: string;
  timeSec: number;
  remainingMs: number;
}

function createTelegraphShaderMaterial(shapeMode: 0 | 1 | 2): THREE.ShaderMaterial {
  // shapeMode: 0 = circle, 1 = line, 2 = cone
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(RESERVED_TELEGRAPH_COLOR) },
    },
    vertexShader: /* glsl */ `
      attribute vec4 aParams;
      varying vec2 vUv;
      varying vec4 vParams;
      void main() {
        vUv = uv;
        vParams = aParams;
        vec4 wp = vec4(position, 1.0);
        #ifdef USE_INSTANCING
          wp = instanceMatrix * wp;
        #endif
        gl_Position = projectionMatrix * modelViewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      varying vec2 vUv;
      varying vec4 vParams;
      void main() {
        float progress = clamp(vParams.x, 0.0, 1.0);
        float remMs = vParams.y;
        float coneHalf = vParams.z * 0.5;
        float elapsed = vParams.w;

        float mask = 0.0;
        float border = 0.0;
        float fill = 0.0;
        float stripeCoord = 0.0;

        if (${shapeMode} == 0) {
          // Circle: vUv in [0..1] -> [-1..1]
          vec2 p = vUv * 2.0 - 1.0;
          float r = length(p);
          if (r > 1.0) discard;
          mask = 1.0;
          border = smoothstep(0.84, 0.94, r);
          fill = 1.0 - smoothstep(max(0.01, progress - 0.04), max(0.02, progress), r);
          float ang = atan(p.y, p.x);
          stripeCoord = ang * 6.0 + elapsed * 3.5;
        } else if (${shapeMode} == 1) {
          // Line: vUv.x along length [0..1], vUv.y across width [0..1]
          float edgeY = abs(vUv.y - 0.5) * 2.0;
          mask = 1.0;
          border = max(smoothstep(0.8, 0.95, edgeY), smoothstep(0.92, 0.99, vUv.x));
          fill = 1.0 - smoothstep(max(0.01, progress - 0.05), max(0.02, progress), vUv.x);
          // Chevron stripes pointing along +X
          stripeCoord = (vUv.x * 10.0 - edgeY * 2.5) - elapsed * 4.5;
        } else {
          // Cone: origin at center (0.5, 0.5), pointing along +X
          vec2 p = vUv * 2.0 - 1.0;
          float r = length(p);
          if (r > 1.0 || r < 0.02) discard;
          float ang = abs(atan(p.y, p.x));
          if (ang > coneHalf) discard;
          mask = 1.0;
          float angEdge = smoothstep(max(0.01, coneHalf - 0.1), max(0.02, coneHalf), ang);
          float radEdge = smoothstep(0.86, 0.96, r);
          border = max(angEdge, radEdge);
          fill = 1.0 - smoothstep(max(0.01, progress - 0.05), max(0.02, progress), r);
          stripeCoord = r * 12.0 - elapsed * 4.0;
        }

        // Hazard chevron/stripe pattern on border + thin dark underlay outline for bright biomes
        float stripe = 0.65 + 0.35 * step(0.0, sin(stripeCoord));
        float urgent = remMs <= 150.0 ? (0.85 + 0.25 * sin(elapsed * 38.0)) : 1.0;

        float darkRim = smoothstep(0.76, 0.85, border) * (1.0 - smoothstep(0.92, 1.0, border));
        float alpha = clamp((fill * 0.28 + border * 0.78 * stripe + darkRim * 0.65) * mask * urgent, 0.0, 0.95);
        if (alpha < 0.02) discard;
        vec3 baseCol = uColor * (remMs <= 150.0 ? 1.18 : 1.0);
        vec3 col = mix(vec3(0.10, 0.07, 0.09), baseCol, smoothstep(0.15, 0.65, border * stripe + fill * 0.8));
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side: THREE.DoubleSide,
  });
}

function createStarburstGeometry(): THREE.BufferGeometry {
  // 4-point crisp starburst glint (two crossed elongated diamonds, no ring)
  const positions: number[] = [];
  const addBlade = (rx: number, ry: number, rz: number) => {
    // Simple 4-sided diamond prism
    const pts = [
      [0, ry, 0],
      [rx, 0, 0],
      [0, 0, rz],
      [-rx, 0, 0],
      [0, 0, -rz],
      [0, -ry, 0],
    ];
    const tris = [
      [0, 1, 2],
      [0, 2, 3],
      [0, 3, 4],
      [0, 4, 1],
      [5, 2, 1],
      [5, 3, 2],
      [5, 4, 3],
      [5, 1, 4],
    ];
    for (const [a, b, c] of tris) {
      positions.push(
        pts[a][0], pts[a][1], pts[a][2],
        pts[b][0], pts[b][1], pts[b][2],
        pts[c][0], pts[c][1], pts[c][2]
      );
    }
  };
  addBlade(0.07, 0.52, 0.07);
  addBlade(0.52, 0.07, 0.07);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  return geo;
}

export class TelegraphPass {
  public readonly circleMesh: THREE.InstancedMesh;
  public readonly lineMesh: THREE.InstancedMesh;
  public readonly coneMesh: THREE.InstancedMesh;
  public readonly parryCueMesh: THREE.InstancedMesh;

  private readonly circleParams: Float32Array;
  private readonly lineParams: Float32Array;
  private readonly coneParams: Float32Array;
  private readonly circleAttr: THREE.InstancedBufferAttribute;
  private readonly lineAttr: THREE.InstancedBufferAttribute;
  private readonly coneAttr: THREE.InstancedBufferAttribute;

  private readonly circleMat: THREE.ShaderMaterial;
  private readonly lineMat: THREE.ShaderMaterial;
  private readonly coneMat: THREE.ShaderMaterial;
  private readonly parryCueMat: THREE.MeshBasicMaterial;

  private circleCount = 0;
  private lineCount = 0;
  private coneCount = 0;
  private parryCueCount = 0;
  private elapsedSec = 0;

  private readonly parryCueLog: ParryCueLogEntry[] = [];
  private readonly lastCueTimeByAttacker = new Map<string, number>();

  constructor(scene: THREE.Scene) {
    const unitPlane = new THREE.PlaneGeometry(2, 2);
    unitPlane.rotateX(-Math.PI * 0.5);

    const linePlane = new THREE.PlaneGeometry(1, 1);
    linePlane.rotateX(-Math.PI * 0.5);
    linePlane.translate(0.5, 0, 0);

    this.circleParams = new Float32Array(MAX_TELEGRAPHS_PER_SHAPE * 4);
    this.lineParams = new Float32Array(MAX_TELEGRAPHS_PER_SHAPE * 4);
    this.coneParams = new Float32Array(MAX_TELEGRAPHS_PER_SHAPE * 4);

    this.circleAttr = new THREE.InstancedBufferAttribute(this.circleParams, 4);
    this.lineAttr = new THREE.InstancedBufferAttribute(this.lineParams, 4);
    this.coneAttr = new THREE.InstancedBufferAttribute(this.coneParams, 4);

    const circleGeo = unitPlane.clone();
    circleGeo.setAttribute('aParams', this.circleAttr);
    const lineGeo = linePlane.clone();
    lineGeo.setAttribute('aParams', this.lineAttr);
    const coneGeo = unitPlane.clone();
    coneGeo.setAttribute('aParams', this.coneAttr);
    unitPlane.dispose();
    linePlane.dispose();

    this.circleMat = createTelegraphShaderMaterial(0);
    this.lineMat = createTelegraphShaderMaterial(1);
    this.coneMat = createTelegraphShaderMaterial(2);

    this.circleMesh = new THREE.InstancedMesh(
      circleGeo,
      this.circleMat,
      MAX_TELEGRAPHS_PER_SHAPE
    );
    this.lineMesh = new THREE.InstancedMesh(
      lineGeo,
      this.lineMat,
      MAX_TELEGRAPHS_PER_SHAPE
    );
    this.coneMesh = new THREE.InstancedMesh(
      coneGeo,
      this.coneMat,
      MAX_TELEGRAPHS_PER_SHAPE
    );

    for (const m of [this.circleMesh, this.lineMesh, this.coneMesh]) {
      m.frustumCulled = false;
      m.renderOrder = 25;
      m.raycast = () => {};
      m.count = 0;
      scene.add(m);
    }

    const starGeo = createStarburstGeometry();
    this.parryCueMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.98,
      depthWrite: false,
    });
    this.parryCueMesh = new THREE.InstancedMesh(
      starGeo,
      this.parryCueMat,
      MAX_PARRY_CUES
    );
    this.parryCueMesh.frustumCulled = false;
    this.parryCueMesh.renderOrder = 26;
    this.parryCueMesh.raycast = () => {};
    this.parryCueMesh.count = 0;
    scene.add(this.parryCueMesh);
  }

  public beginFrame(elapsedSec: number): void {
    this.elapsedSec = elapsedSec;
    this.circleCount = 0;
    this.lineCount = 0;
    this.coneCount = 0;
    this.parryCueCount = 0;
  }

  public pushCircle(
    x: number,
    z: number,
    radius: number,
    progress: number,
    remainingMs: number
  ): void {
    if (this.circleCount >= MAX_TELEGRAPHS_PER_SHAPE) return;
    const idx = this.circleCount++;
    _dummy.position.set(x, 0.055, z);
    _dummy.rotation.set(0, 0, 0);
    _dummy.scale.set(radius, 1, radius);
    _dummy.updateMatrix();
    this.circleMesh.setMatrixAt(idx, _dummy.matrix);
    const base = idx * 4;
    this.circleParams[base] = progress;
    this.circleParams[base + 1] = remainingMs;
    this.circleParams[base + 2] = 0;
    this.circleParams[base + 3] = this.elapsedSec;
  }

  public pushLine(
    x: number,
    z: number,
    angle: number,
    length: number,
    width: number,
    progress: number,
    remainingMs: number
  ): void {
    if (this.lineCount >= MAX_TELEGRAPHS_PER_SHAPE) return;
    const idx = this.lineCount++;
    _dummy.position.set(x, 0.055, z);
    _dummy.rotation.set(0, -angle, 0);
    _dummy.scale.set(length, 1, width);
    _dummy.updateMatrix();
    this.lineMesh.setMatrixAt(idx, _dummy.matrix);
    const base = idx * 4;
    this.lineParams[base] = progress;
    this.lineParams[base + 1] = remainingMs;
    this.lineParams[base + 2] = 0;
    this.lineParams[base + 3] = this.elapsedSec;
  }

  public pushCone(
    x: number,
    z: number,
    angle: number,
    radius: number,
    coneAngleRad: number,
    progress: number,
    remainingMs: number
  ): void {
    if (this.coneCount >= MAX_TELEGRAPHS_PER_SHAPE) return;
    const idx = this.coneCount++;
    _dummy.position.set(x, 0.055, z);
    _dummy.rotation.set(0, -angle, 0);
    _dummy.scale.set(radius, 1, radius);
    _dummy.updateMatrix();
    this.coneMesh.setMatrixAt(idx, _dummy.matrix);
    const base = idx * 4;
    this.coneParams[base] = progress;
    this.coneParams[base + 1] = remainingMs;
    this.coneParams[base + 2] = coneAngleRad;
    this.coneParams[base + 3] = this.elapsedSec;
  }

  public pushParryCue(
    attackerId: string,
    x: number,
    y: number,
    z: number,
    remainingMs: number,
    simTimeSec: number
  ): void {
    if (this.parryCueCount >= MAX_PARRY_CUES) return;
    const idx = this.parryCueCount++;
    const pulse = 0.85 + Math.sin(this.elapsedSec * 45) * 0.25;
    _dummy.position.set(x, y, z);
    _dummy.rotation.set(0, this.elapsedSec * 4, this.elapsedSec * 2.5);
    _dummy.scale.setScalar(pulse);
    _dummy.updateMatrix();
    this.parryCueMesh.setMatrixAt(idx, _dummy.matrix);

    const lastTime = this.lastCueTimeByAttacker.get(attackerId) ?? -999;
    if (simTimeSec - lastTime > 0.35) {
      this.lastCueTimeByAttacker.set(attackerId, simTimeSec);
      if (this.parryCueLog.length >= 12) this.parryCueLog.shift();
      this.parryCueLog.push({
        attackerId,
        timeSec: Number(simTimeSec.toFixed(2)),
        remainingMs: Math.round(remainingMs),
      });
    }
  }

  public commit(): void {
    this.circleMesh.count = this.circleCount;
    this.circleMesh.visible = this.circleCount > 0;
    if (this.circleCount > 0) {
      this.circleMesh.instanceMatrix.needsUpdate = true;
      this.circleAttr.needsUpdate = true;
    }

    this.lineMesh.count = this.lineCount;
    this.lineMesh.visible = this.lineCount > 0;
    if (this.lineCount > 0) {
      this.lineMesh.instanceMatrix.needsUpdate = true;
      this.lineAttr.needsUpdate = true;
    }

    this.coneMesh.count = this.coneCount;
    this.coneMesh.visible = this.coneCount > 0;
    if (this.coneCount > 0) {
      this.coneMesh.instanceMatrix.needsUpdate = true;
      this.coneAttr.needsUpdate = true;
    }

    this.parryCueMesh.count = this.parryCueCount;
    this.parryCueMesh.visible = this.parryCueCount > 0;
    if (this.parryCueCount > 0) {
      this.parryCueMesh.instanceMatrix.needsUpdate = true;
    }
  }

  public getActiveTelegraphCount(): number {
    return this.circleCount + this.lineCount + this.coneCount;
  }

  public getTelegraphDrawCalls(): number {
    return (
      (this.circleCount > 0 ? 1 : 0) +
      (this.lineCount > 0 ? 1 : 0) +
      (this.coneCount > 0 ? 1 : 0)
    );
  }

  public getParryCueDrawCalls(): number {
    return this.parryCueCount > 0 ? 1 : 0;
  }

  public getParryCueLog(): ParryCueLogEntry[] {
    return this.parryCueLog;
  }

  public dispose(): void {
    this.circleMesh.geometry.dispose();
    this.lineMesh.geometry.dispose();
    this.coneMesh.geometry.dispose();
    this.circleMat.dispose();
    this.lineMat.dispose();
    this.coneMat.dispose();
    this.parryCueMesh.geometry.dispose();
    this.parryCueMat.dispose();
  }
}
