import * as THREE from 'three';
import { damp, lerp } from '../core/math';
import type { BiomeDefinition } from '../data/biomes';
import { ENEMIES } from '../data/enemies';
import type { EnemySimState } from '../game/encounter';
import { attachCelOutline } from '../systems/render/outline';
import {
  createToonMaterial,
  getContactShadowTexture,
  makeFlatShaded,
} from '../systems/render/toonMaterial';

export interface EnemyVisualRig {
  id: string;
  archetypeId: string;
  root: THREE.Group;
  bodyPivot: THREE.Group;
  update: (
    sim: EnemySimState,
    alpha: number,
    realDt: number,
    elapsedReal: number,
    opts: {
      showHurtbox: boolean;
      showTelegraphsAlways: boolean;
      showAiDebug: boolean;
      hasToken: boolean;
      parryWindowMs: number;
      playerX: number;
      playerZ: number;
    }
  ) => void;
  dispose: () => void;
}

const WARNING_BORDER_HEX = 0xff2e7e;
const WARNING_FILL_HEX = 0xff3b6b;
const PARRY_FLASH_HEX = 0xffe66d;

export function createEnemyVisualRig(
  sim: EnemySimState,
  biome: BiomeDefinition
): EnemyVisualRig {
  const shadowTint = biome.palette.shadowTint;
  const def = ENEMIES[sim.archetypeId];
  const outlinePx = sim.isElite ? 2.6 : 2.1;

  const disposables: { dispose: () => void }[] = [];
  const flashableMaterials: THREE.MeshToonMaterial[] = [];

  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const makeMat = (color: string | number, rim = 0.34, emissive?: string, emissiveIntensity = 0) => {
    const m = createToonMaterial({
      color,
      shadowTint,
      isActor: true,
      rimStrength: rim,
      emissive,
      emissiveIntensity,
    });
    disposables.push(m);
    flashableMaterials.push(m);
    return m;
  };

  const matBody = makeMat(sim.bodyColor, 0.38);
  const matTrim = makeMat(sim.trimColor, 0.28);
  const matAccent = makeMat(sim.accentColor, 0.42, sim.accentColor, 0.28);
  const matDarkWood = makeMat('#4F392A', 0.2);
  const matInk = new THREE.MeshBasicMaterial({ color: '#211815' });
  const matShadowDisc = new THREE.MeshBasicMaterial({
    map: getContactShadowTexture(),
    transparent: true,
    opacity: 0.46,
    depthWrite: false,
  });
  disposables.push(matInk, matShadowDisc);

  const shadowGeo = new THREE.CircleGeometry(sim.radius * 1.28, 20);
  disposables.push(shadowGeo);
  const shadow = new THREE.Mesh(shadowGeo, matShadowDisc);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.02;
  root.add(shadow);

  let armLeftPivot: THREE.Group | null = null;
  let armRightPivot: THREE.Group | null = null;
  let shieldMesh: THREE.Mesh | null = null;
  let fuseFlameMesh: THREE.Mesh | null = null;
  let staffOrbMesh: THREE.Mesh | null = null;
  let legLeft: THREE.Mesh | null = null;
  let legRight: THREE.Mesh | null = null;

  const addOutlined = (
    parent: THREE.Object3D,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    outlineColor: string | number,
    px: number,
    x: number,
    y: number,
    z: number
  ): THREE.Mesh => {
    disposables.push(geo);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    attachCelOutline(mesh, outlineColor, px);
    parent.add(mesh);
    return mesh;
  };

  const shapeId = def.variantOf ?? sim.archetypeId;
  if (shapeId === 'moss_rusher') {
    // Hunched wolf-goblin: hunched torso, big head + pointed ears, toothy snout, clawed arms, stubby legs
    legLeft = addOutlined(
      bodyPivot,
      makeFlatShaded(new THREE.BoxGeometry(0.22, 0.34, 0.24)),
      matDarkWood,
      '#4F392A',
      outlinePx,
      -0.2,
      0.17,
      0
    );
    legRight = addOutlined(
      bodyPivot,
      makeFlatShaded(new THREE.BoxGeometry(0.22, 0.34, 0.24)),
      matDarkWood,
      '#4F392A',
      outlinePx,
      0.2,
      0.17,
      0
    );

    const torso = addOutlined(
      bodyPivot,
      makeFlatShaded(new THREE.DodecahedronGeometry(0.42, 0)),
      matBody,
      sim.bodyColor,
      outlinePx,
      0,
      0.62,
      -0.05
    );
    torso.scale.set(1.0, 0.92, 1.15);
    torso.rotation.x = 0.26;

    const headGroup = new THREE.Group();
    headGroup.position.set(0, 1.05, 0.14);
    bodyPivot.add(headGroup);

    addOutlined(
      headGroup,
      makeFlatShaded(new THREE.DodecahedronGeometry(0.38, 0)),
      matBody,
      sim.bodyColor,
      outlinePx,
      0,
      0,
      0
    );
    addOutlined(
      headGroup,
      makeFlatShaded(new THREE.BoxGeometry(0.32, 0.2, 0.28)),
      matTrim,
      sim.trimColor,
      outlinePx,
      0,
      -0.08,
      0.26
    );
    const earGeo = makeFlatShaded(new THREE.ConeGeometry(0.13, 0.38, 4));
    const earGeoR = earGeo.clone();
    const earL = addOutlined(headGroup, earGeo, matBody, sim.bodyColor, outlinePx, -0.24, 0.32, -0.05);
    earL.rotation.z = 0.38;
    const earR = addOutlined(headGroup, earGeoR, matBody, sim.bodyColor, outlinePx, 0.24, 0.32, -0.05);
    earR.rotation.z = -0.38;

    const eyeGeo = makeFlatShaded(new THREE.BoxGeometry(0.09, 0.08, 0.06));
    disposables.push(eyeGeo);
    const eyeL = new THREE.Mesh(eyeGeo, matAccent);
    eyeL.position.set(-0.14, 0.08, 0.34);
    const eyeR = new THREE.Mesh(eyeGeo, matAccent);
    eyeR.position.set(0.14, 0.08, 0.34);
    headGroup.add(eyeL, eyeR);

    armLeftPivot = new THREE.Group();
    armLeftPivot.position.set(-0.44, 0.72, 0.08);
    addOutlined(
      armLeftPivot,
      makeFlatShaded(new THREE.BoxGeometry(0.18, 0.44, 0.2)),
      matTrim,
      sim.trimColor,
      outlinePx,
      0,
      -0.16,
      0.16
    );
    armRightPivot = new THREE.Group();
    armRightPivot.position.set(0.44, 0.72, 0.08);
    addOutlined(
      armRightPivot,
      makeFlatShaded(new THREE.BoxGeometry(0.18, 0.44, 0.2)),
      matTrim,
      sim.trimColor,
      outlinePx,
      0,
      -0.16,
      0.16
    );
    bodyPivot.add(armLeftPivot, armRightPivot);
  } else if (shapeId === 'spore_kiter') {
    // Bulbous mushroom-cap ranged kiter
    legLeft = addOutlined(
      bodyPivot,
      makeFlatShaded(new THREE.CylinderGeometry(0.1, 0.13, 0.28, 6)),
      matTrim,
      sim.trimColor,
      outlinePx,
      -0.16,
      0.14,
      0
    );
    legRight = addOutlined(
      bodyPivot,
      makeFlatShaded(new THREE.CylinderGeometry(0.1, 0.13, 0.28, 6)),
      matTrim,
      sim.trimColor,
      outlinePx,
      0.16,
      0.14,
      0
    );
    addOutlined(
      bodyPivot,
      makeFlatShaded(new THREE.CylinderGeometry(0.32, 0.38, 0.72, 8)),
      matTrim,
      sim.trimColor,
      outlinePx,
      0,
      0.56,
      0
    );
    const cap = addOutlined(
      bodyPivot,
      makeFlatShaded(new THREE.ConeGeometry(0.76, 0.56, 9)),
      matBody,
      sim.bodyColor,
      outlinePx,
      0,
      1.16,
      0
    );
    cap.scale.set(1.08, 0.9, 1.08);

    // Bright cap spots
    const spotGeo = makeFlatShaded(new THREE.OctahedronGeometry(0.12, 0));
    disposables.push(spotGeo);
    const spotOffsets: [number, number, number][] = [
      [-0.32, 1.22, 0.24],
      [0.34, 1.2, 0.18],
      [0, 1.28, -0.34],
    ];
    for (const [sx, sy, sz] of spotOffsets) {
      const sp = new THREE.Mesh(spotGeo, matAccent);
      sp.position.set(sx, sy, sz);
      bodyPivot.add(sp);
    }

    const eyeGeo = makeFlatShaded(new THREE.BoxGeometry(0.09, 0.11, 0.06));
    disposables.push(eyeGeo);
    const eyeL = new THREE.Mesh(eyeGeo, matInk);
    eyeL.position.set(-0.13, 0.78, 0.34);
    const eyeR = new THREE.Mesh(eyeGeo, matInk);
    eyeR.position.set(0.13, 0.78, 0.34);
    bodyPivot.add(eyeL, eyeR);

    armRightPivot = new THREE.Group();
    armRightPivot.position.set(0.42, 0.68, 0.15);
    addOutlined(
      armRightPivot,
      makeFlatShaded(new THREE.OctahedronGeometry(0.22, 0)),
      matAccent,
      sim.accentColor,
      outlinePx,
      0,
      0,
      0.24
    );
    bodyPivot.add(armRightPivot);
  } else if (shapeId === 'bramble_charger') {
    // Broad horned tusked boar
    legLeft = addOutlined(
      bodyPivot,
      makeFlatShaded(new THREE.BoxGeometry(0.24, 0.34, 0.26)),
      matDarkWood,
      '#4F392A',
      outlinePx,
      -0.34,
      0.17,
      0.22
    );
    legRight = addOutlined(
      bodyPivot,
      makeFlatShaded(new THREE.BoxGeometry(0.24, 0.34, 0.26)),
      matDarkWood,
      '#4F392A',
      outlinePx,
      0.34,
      0.17,
      0.22
    );
    addOutlined(
      bodyPivot,
      makeFlatShaded(new THREE.BoxGeometry(0.24, 0.34, 0.26)),
      matDarkWood,
      '#4F392A',
      outlinePx,
      -0.34,
      0.17,
      -0.28
    );
    addOutlined(
      bodyPivot,
      makeFlatShaded(new THREE.BoxGeometry(0.24, 0.34, 0.26)),
      matDarkWood,
      '#4F392A',
      outlinePx,
      0.34,
      0.17,
      -0.28
    );

    const torso = addOutlined(
      bodyPivot,
      makeFlatShaded(new THREE.DodecahedronGeometry(0.58, 0)),
      matBody,
      sim.bodyColor,
      outlinePx + 0.2,
      0,
      0.68,
      -0.05
    );
    torso.scale.set(1.08, 0.88, 1.28);

    const head = addOutlined(
      bodyPivot,
      makeFlatShaded(new THREE.BoxGeometry(0.68, 0.56, 0.6)),
      matBody,
      sim.bodyColor,
      outlinePx + 0.2,
      0,
      0.86,
      0.42
    );
    void head;

    // Curved massive tusks / horns
    const hornL = addOutlined(
      bodyPivot,
      makeFlatShaded(new THREE.ConeGeometry(0.13, 0.56, 5)),
      matTrim,
      sim.trimColor,
      outlinePx,
      -0.38,
      0.82,
      0.72
    );
    hornL.rotation.set(Math.PI * 0.38, 0, 0.35);

    const hornR = addOutlined(
      bodyPivot,
      makeFlatShaded(new THREE.ConeGeometry(0.13, 0.56, 5)),
      matTrim,
      sim.trimColor,
      outlinePx,
      0.38,
      0.82,
      0.72
    );
    hornR.rotation.set(Math.PI * 0.38, 0, -0.35);

    const eyeGeo = makeFlatShaded(new THREE.BoxGeometry(0.11, 0.09, 0.06));
    disposables.push(eyeGeo);
    const eyeL = new THREE.Mesh(eyeGeo, matAccent);
    eyeL.position.set(-0.2, 0.94, 0.72);
    const eyeR = new THREE.Mesh(eyeGeo, matAccent);
    eyeR.position.set(0.2, 0.94, 0.72);
    bodyPivot.add(eyeL, eyeR);
  } else if (shapeId === 'bark_shieldbearer') {
    // Oakheart Bulwark: elite armored knight + giant front tower shield + heavy axe
    legLeft = addOutlined(
      bodyPivot,
      makeFlatShaded(new THREE.BoxGeometry(0.26, 0.38, 0.28)),
      matDarkWood,
      '#4F392A',
      outlinePx,
      -0.22,
      0.19,
      0
    );
    legRight = addOutlined(
      bodyPivot,
      makeFlatShaded(new THREE.BoxGeometry(0.26, 0.38, 0.28)),
      matDarkWood,
      '#4F392A',
      outlinePx,
      0.22,
      0.19,
      0
    );

    addOutlined(
      bodyPivot,
      makeFlatShaded(new THREE.CylinderGeometry(0.46, 0.5, 0.78, 8)),
      matBody,
      sim.bodyColor,
      outlinePx,
      0,
      0.72,
      0
    );
    addOutlined(
      bodyPivot,
      makeFlatShaded(new THREE.CylinderGeometry(0.38, 0.42, 0.52, 8)),
      matBody,
      sim.bodyColor,
      outlinePx,
      0,
      1.36,
      0
    );
    addOutlined(
      bodyPivot,
      makeFlatShaded(new THREE.BoxGeometry(0.16, 0.28, 0.46)),
      matTrim,
      sim.trimColor,
      outlinePx,
      0,
      1.68,
      -0.02
    );

    const visorGeo = makeFlatShaded(new THREE.BoxGeometry(0.44, 0.1, 0.08));
    disposables.push(visorGeo);
    const visor = new THREE.Mesh(visorGeo, matAccent);
    visor.position.set(0, 1.36, 0.38);
    bodyPivot.add(visor);

    // Oversized front tower shield (+Z local facing)
    shieldMesh = addOutlined(
      bodyPivot,
      makeFlatShaded(new THREE.BoxGeometry(1.06, 1.28, 0.2)),
      matTrim,
      sim.trimColor,
      outlinePx + 0.2,
      0,
      0.8,
      0.56
    );
    const boss = addOutlined(
      shieldMesh,
      makeFlatShaded(new THREE.OctahedronGeometry(0.22, 0)),
      matAccent,
      sim.accentColor,
      outlinePx,
      0,
      0,
      0.13
    );
    void boss;

    armRightPivot = new THREE.Group();
    armRightPivot.position.set(0.56, 0.96, 0.08);
    addOutlined(
      armRightPivot,
      makeFlatShaded(new THREE.BoxGeometry(0.2, 0.2, 0.78)),
      matDarkWood,
      '#4F392A',
      outlinePx,
      0,
      0,
      0.34
    );
    addOutlined(
      armRightPivot,
      makeFlatShaded(new THREE.BoxGeometry(0.32, 0.34, 0.34)),
      matBody,
      sim.bodyColor,
      outlinePx,
      0,
      0.04,
      0.74
    );
    bodyPivot.add(armRightPivot);
  } else if (shapeId === 'puffball_bomber') {
    // Spiked fuse-sphere exploder
    legLeft = addOutlined(
      bodyPivot,
      makeFlatShaded(new THREE.BoxGeometry(0.18, 0.3, 0.2)),
      matDarkWood,
      '#4F392A',
      outlinePx,
      -0.18,
      0.15,
      0
    );
    legRight = addOutlined(
      bodyPivot,
      makeFlatShaded(new THREE.BoxGeometry(0.18, 0.3, 0.2)),
      matDarkWood,
      '#4F392A',
      outlinePx,
      0.18,
      0.15,
      0
    );

    addOutlined(
      bodyPivot,
      makeFlatShaded(new THREE.IcosahedronGeometry(0.54, 0)),
      matBody,
      sim.bodyColor,
      outlinePx,
      0,
      0.76,
      0
    );

    // 4 equator warning spikes
    for (let s = 0; s < 4; s++) {
      const a = (s / 4) * Math.PI * 2 + Math.PI / 4;
      const spike = addOutlined(
        bodyPivot,
        makeFlatShaded(new THREE.ConeGeometry(0.11, 0.3, 4)),
        matTrim,
        sim.trimColor,
        outlinePx,
        Math.cos(a) * 0.56,
        0.76,
        Math.sin(a) * 0.56
      );
      spike.rotation.set(0, -a, -Math.PI / 2);
    }

    const eyeGeo = makeFlatShaded(new THREE.BoxGeometry(0.12, 0.14, 0.08));
    disposables.push(eyeGeo);
    const eyeL = new THREE.Mesh(eyeGeo, matInk);
    eyeL.position.set(-0.16, 0.84, 0.48);
    const eyeR = new THREE.Mesh(eyeGeo, matInk);
    eyeR.position.set(0.16, 0.84, 0.48);
    bodyPivot.add(eyeL, eyeR);

    // Fuse stem + glowing bobbing spark
    addOutlined(
      bodyPivot,
      makeFlatShaded(new THREE.CylinderGeometry(0.07, 0.09, 0.34, 6)),
      matDarkWood,
      '#4F392A',
      outlinePx,
      0,
      1.38,
      0
    );
    fuseFlameMesh = addOutlined(
      bodyPivot,
      makeFlatShaded(new THREE.OctahedronGeometry(0.2, 0)),
      matAccent,
      sim.accentColor,
      outlinePx,
      0,
      1.66,
      0
    );
  } else if (shapeId === 'root_shaman') {
    // Lichen Shaman: elite robed mystic with branching antlers and orb staff
    addOutlined(
      bodyPivot,
      makeFlatShaded(new THREE.ConeGeometry(0.56, 1.02, 8)),
      matBody,
      sim.bodyColor,
      outlinePx,
      0,
      0.52,
      0
    );
    addOutlined(
      bodyPivot,
      makeFlatShaded(new THREE.BoxGeometry(0.62, 0.58, 0.54)),
      matTrim,
      sim.trimColor,
      outlinePx,
      0,
      1.26,
      0.04
    );

    // Branching antlers
    const antL = addOutlined(
      bodyPivot,
      makeFlatShaded(new THREE.ConeGeometry(0.1, 0.62, 5)),
      matDarkWood,
      '#4F392A',
      outlinePx,
      -0.36,
      1.72,
      0
    );
    antL.rotation.z = 0.48;
    const antR = addOutlined(
      bodyPivot,
      makeFlatShaded(new THREE.ConeGeometry(0.1, 0.62, 5)),
      matDarkWood,
      '#4F392A',
      outlinePx,
      0.36,
      1.72,
      0
    );
    antR.rotation.z = -0.48;

    const eyeGeo = makeFlatShaded(new THREE.BoxGeometry(0.11, 0.1, 0.08));
    disposables.push(eyeGeo);
    const eyeL = new THREE.Mesh(eyeGeo, matAccent);
    eyeL.position.set(-0.14, 1.28, 0.3);
    const eyeR = new THREE.Mesh(eyeGeo, matAccent);
    eyeR.position.set(0.14, 1.28, 0.3);
    bodyPivot.add(eyeL, eyeR);

    armRightPivot = new THREE.Group();
    armRightPivot.position.set(0.56, 0.92, 0.15);
    addOutlined(
      armRightPivot,
      makeFlatShaded(new THREE.CylinderGeometry(0.06, 0.08, 1.55, 6)),
      matDarkWood,
      '#4F392A',
      outlinePx,
      0,
      0.12,
      0.18
    );
    staffOrbMesh = addOutlined(
      armRightPivot,
      makeFlatShaded(new THREE.OctahedronGeometry(0.24, 0)),
      matAccent,
      sim.accentColor,
      outlinePx,
      0,
      0.98,
      0.18
    );
    bodyPivot.add(armRightPivot);
  } else if (shapeId === 'wraith') {
    // Floating tattered wraith with glowing cyan core
    const robe = addOutlined(
      bodyPivot,
      makeFlatShaded(new THREE.ConeGeometry(0.48, 1.15, 7)),
      matBody,
      sim.bodyColor,
      outlinePx,
      0,
      0.78,
      0
    );
    robe.scale.set(1.0, 1.0, 0.85);
    const hood = addOutlined(
      bodyPivot,
      makeFlatShaded(new THREE.DodecahedronGeometry(0.32, 0)),
      matTrim,
      sim.trimColor,
      outlinePx,
      0,
      1.34,
      0.06
    );
    hood.scale.set(1.0, 1.1, 1.15);
    const eyeGeo = makeFlatShaded(new THREE.BoxGeometry(0.09, 0.08, 0.06));
    disposables.push(eyeGeo);
    const eyeL = new THREE.Mesh(eyeGeo, matAccent);
    eyeL.position.set(-0.11, 1.35, 0.34);
    const eyeR = new THREE.Mesh(eyeGeo, matAccent);
    eyeR.position.set(0.11, 1.35, 0.34);
    bodyPivot.add(eyeL, eyeR);

    armLeftPivot = new THREE.Group();
    armLeftPivot.position.set(-0.42, 0.98, 0.06);
    addOutlined(
      armLeftPivot,
      makeFlatShaded(new THREE.ConeGeometry(0.14, 0.62, 5)),
      matAccent,
      sim.accentColor,
      outlinePx,
      0,
      -0.2,
      0.24
    ).rotation.x = Math.PI * 0.42;
    armRightPivot = new THREE.Group();
    armRightPivot.position.set(0.42, 0.98, 0.06);
    addOutlined(
      armRightPivot,
      makeFlatShaded(new THREE.ConeGeometry(0.14, 0.62, 5)),
      matAccent,
      sim.accentColor,
      outlinePx,
      0,
      -0.2,
      0.24
    ).rotation.x = Math.PI * 0.42;
    bodyPivot.add(armLeftPivot, armRightPivot);
  } else if (shapeId === 'coffin_brute') {
    // Massive chunky stone-coffin juggernaut with armor plates
    legLeft = addOutlined(
      bodyPivot,
      makeFlatShaded(new THREE.BoxGeometry(0.28, 0.42, 0.32)),
      matTrim,
      sim.trimColor,
      outlinePx,
      -0.28,
      0.21,
      0
    );
    legRight = addOutlined(
      bodyPivot,
      makeFlatShaded(new THREE.BoxGeometry(0.28, 0.42, 0.32)),
      matTrim,
      sim.trimColor,
      outlinePx,
      0.28,
      0.21,
      0
    );
    addOutlined(
      bodyPivot,
      makeFlatShaded(new THREE.BoxGeometry(1.06, 1.25, 0.78)),
      matBody,
      sim.bodyColor,
      outlinePx,
      0,
      1.02,
      0
    );
    // Shoulder armor plates
    addOutlined(
      bodyPivot,
      makeFlatShaded(new THREE.BoxGeometry(0.44, 0.36, 0.68)),
      matTrim,
      sim.trimColor,
      outlinePx,
      -0.66,
      1.42,
      0
    );
    addOutlined(
      bodyPivot,
      makeFlatShaded(new THREE.BoxGeometry(0.44, 0.36, 0.68)),
      matTrim,
      sim.trimColor,
      outlinePx,
      0.66,
      1.42,
      0
    );
    // Glowing coffin slit
    const slitGeo = makeFlatShaded(new THREE.BoxGeometry(0.42, 0.12, 0.08));
    disposables.push(slitGeo);
    const slit = new THREE.Mesh(slitGeo, matAccent);
    slit.position.set(0, 1.32, 0.4);
    bodyPivot.add(slit);

    armLeftPivot = new THREE.Group();
    armLeftPivot.position.set(-0.72, 1.18, 0.12);
    addOutlined(
      armLeftPivot,
      makeFlatShaded(new THREE.BoxGeometry(0.28, 0.74, 0.32)),
      matBody,
      sim.bodyColor,
      outlinePx,
      0,
      -0.28,
      0.16
    );
    armRightPivot = new THREE.Group();
    armRightPivot.position.set(0.72, 1.18, 0.12);
    addOutlined(
      armRightPivot,
      makeFlatShaded(new THREE.BoxGeometry(0.28, 0.74, 0.32)),
      matBody,
      sim.bodyColor,
      outlinePx,
      0,
      -0.28,
      0.16
    );
    bodyPivot.add(armLeftPivot, armRightPivot);
  } else if (shapeId === 'necromancer') {
    // Horned skull necromancer with glowing soul staff
    addOutlined(
      bodyPivot,
      makeFlatShaded(new THREE.ConeGeometry(0.5, 1.18, 7)),
      matBody,
      sim.bodyColor,
      outlinePx,
      0,
      0.59,
      0
    );
    addOutlined(
      bodyPivot,
      makeFlatShaded(new THREE.DodecahedronGeometry(0.3, 0)),
      matTrim,
      sim.trimColor,
      outlinePx,
      0,
      1.3,
      0.04
    );
    // Curved horns
    const hornGeo = makeFlatShaded(new THREE.ConeGeometry(0.09, 0.42, 5));
    const hL = addOutlined(bodyPivot, hornGeo, matTrim, sim.trimColor, outlinePx, -0.26, 1.54, 0);
    hL.rotation.z = 0.45;
    const hR = addOutlined(bodyPivot, hornGeo.clone(), matTrim, sim.trimColor, outlinePx, 0.26, 1.54, 0);
    hR.rotation.z = -0.45;

    armRightPivot = new THREE.Group();
    armRightPivot.position.set(0.46, 0.92, 0.12);
    addOutlined(
      armRightPivot,
      makeFlatShaded(new THREE.CylinderGeometry(0.06, 0.07, 1.55, 6)),
      matTrim,
      sim.trimColor,
      outlinePx,
      0,
      0.1,
      0.16
    );
    staffOrbMesh = addOutlined(
      armRightPivot,
      makeFlatShaded(new THREE.OctahedronGeometry(0.2, 0)),
      matAccent,
      sim.accentColor,
      outlinePx,
      0,
      0.95,
      0.16
    );
    bodyPivot.add(armRightPivot);
  } else {
    // thorn_sprite (compact spiky acorn imp minion)
    legLeft = addOutlined(
      bodyPivot,
      makeFlatShaded(new THREE.BoxGeometry(0.14, 0.22, 0.16)),
      matDarkWood,
      '#4F392A',
      outlinePx,
      -0.12,
      0.11,
      0
    );
    legRight = addOutlined(
      bodyPivot,
      makeFlatShaded(new THREE.BoxGeometry(0.14, 0.22, 0.16)),
      matDarkWood,
      '#4F392A',
      outlinePx,
      0.12,
      0.11,
      0
    );
    addOutlined(
      bodyPivot,
      makeFlatShaded(new THREE.DodecahedronGeometry(0.32, 0)),
      matBody,
      sim.bodyColor,
      outlinePx,
      0,
      0.48,
      0
    );
    addOutlined(
      bodyPivot,
      makeFlatShaded(new THREE.ConeGeometry(0.38, 0.38, 6)),
      matTrim,
      sim.trimColor,
      outlinePx,
      0,
      0.86,
      0
    );
    const eyeGeo = makeFlatShaded(new THREE.BoxGeometry(0.08, 0.08, 0.06));
    disposables.push(eyeGeo);
    const eyeL = new THREE.Mesh(eyeGeo, matAccent);
    eyeL.position.set(-0.11, 0.52, 0.28);
    const eyeR = new THREE.Mesh(eyeGeo, matAccent);
    eyeR.position.set(0.11, 0.52, 0.28);
    bodyPivot.add(eyeL, eyeR);
  }

  // Accessory / Elite Crown or Helmet add-on
  const accessoryKind = sim.isElite && !def.accessory ? 'crown' : def.accessory;
  if (accessoryKind === 'crown') {
    const crownGeo = makeFlatShaded(new THREE.CylinderGeometry(0.3, 0.24, 0.22, 6, 1, true));
    addOutlined(bodyPivot, crownGeo, matAccent, sim.accentColor, outlinePx, 0, 1.62, 0);
  } else if (accessoryKind === 'helmet') {
    const helmGeo = makeFlatShaded(new THREE.CylinderGeometry(0.34, 0.38, 0.26, 6));
    addOutlined(bodyPivot, helmGeo, matTrim, sim.trimColor, outlinePx, 0, 1.48, 0);
  } else if (accessoryKind === 'skull') {
    const crestGeo = makeFlatShaded(new THREE.BoxGeometry(0.18, 0.16, 0.26));
    addOutlined(bodyPivot, crestGeo, matBody, sim.bodyColor, outlinePx, 0, 1.46, 0.05);
  }

  // --- RESERVED WARNING COLOR GROUND TELEGRAPHS (circle / line / cone) ---
  const telegraphPivot = new THREE.Group();
  telegraphPivot.position.y = 0.04;
  telegraphPivot.visible = false;
  root.add(telegraphPivot);

  const teleBorderMat = new THREE.MeshBasicMaterial({
    color: WARNING_BORDER_HEX,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
  });
  const teleFillMat = new THREE.MeshBasicMaterial({
    color: WARNING_FILL_HEX,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.26,
    depthWrite: false,
  });
  disposables.push(teleBorderMat, teleFillMat);

  const firstAtk = def.attackList[0];
  let teleBorderMesh: THREE.Mesh;
  let teleFillMesh: THREE.Mesh;

  if (firstAtk.telegraphShape === 'line') {
    const halfW = Math.max(0.28, firstAtk.widthOrAngle);
    const len = Math.max(1.5, firstAtk.range);
    const borderGeo = new THREE.PlaneGeometry(halfW * 2, len);
    borderGeo.rotateX(-Math.PI / 2);
    borderGeo.translate(0, 0, len * 0.5);

    const fillGeo = new THREE.PlaneGeometry(halfW * 1.76, len);
    fillGeo.rotateX(-Math.PI / 2);
    fillGeo.translate(0, 0, len * 0.5);

    disposables.push(borderGeo, fillGeo);
    teleBorderMesh = new THREE.Mesh(borderGeo, teleBorderMat);
    teleBorderMesh.position.y = 0.005;
    teleFillMesh = new THREE.Mesh(fillGeo, teleFillMat);
    teleFillMesh.position.y = 0.01;
  } else if (firstAtk.telegraphShape === 'cone') {
    const fullRad = (firstAtk.widthOrAngle * Math.PI) / 180;
    const halfRad = fullRad * 0.5;
    const r = Math.max(1.2, firstAtk.range);
    const borderGeo = new THREE.RingGeometry(
      r - 0.14,
      r,
      20,
      1,
      -Math.PI / 2 - halfRad,
      fullRad
    );
    borderGeo.rotateX(-Math.PI / 2);

    const fillGeo = new THREE.CircleGeometry(r, 20, -Math.PI / 2 - halfRad, fullRad);
    fillGeo.rotateX(-Math.PI / 2);

    disposables.push(borderGeo, fillGeo);
    teleBorderMesh = new THREE.Mesh(borderGeo, teleBorderMat);
    teleBorderMesh.position.y = 0.005;
    teleFillMesh = new THREE.Mesh(fillGeo, teleFillMat);
    teleFillMesh.position.y = 0.01;
  } else {
    const r = Math.max(1.0, firstAtk.range);
    const borderGeo = new THREE.RingGeometry(r - 0.15, r, 32);
    borderGeo.rotateX(-Math.PI / 2);
    const fillGeo = new THREE.CircleGeometry(r, 32);
    fillGeo.rotateX(-Math.PI / 2);
    disposables.push(borderGeo, fillGeo);
    teleBorderMesh = new THREE.Mesh(borderGeo, teleBorderMat);
    teleBorderMesh.position.y = 0.005;
    teleFillMesh = new THREE.Mesh(fillGeo, teleFillMat);
    teleFillMesh.position.y = 0.01;
  }
  teleBorderMesh.raycast = () => {};
  teleFillMesh.raycast = () => {};
  telegraphPivot.add(teleFillMesh, teleBorderMesh);

  // Orbiting dizzy stars when parried / staggered
  const staggerStars = new THREE.Group();
  staggerStars.position.y = 1.95;
  staggerStars.visible = false;
  const starGeo = makeFlatShaded(new THREE.OctahedronGeometry(0.11, 0));
  const starMat = new THREE.MeshBasicMaterial({ color: 0xffe66d });
  disposables.push(starGeo, starMat);
  for (let i = 0; i < 3; i++) {
    const star = new THREE.Mesh(starGeo, starMat);
    const a = (i / 3) * Math.PI * 2;
    star.position.set(Math.cos(a) * 0.45, 0, Math.sin(a) * 0.45);
    staggerStars.add(star);
  }
  root.add(staggerStars);

  // F3 Debug hurtbox, token holder ring, & AI target line
  const hurtGeo = new THREE.RingGeometry(sim.radius - 0.05, sim.radius + 0.04, 24);
  hurtGeo.rotateX(-Math.PI / 2);
  const hurtMat = new THREE.MeshBasicMaterial({
    color: 0xff9a3c,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
  });
  const tokenGeo = new THREE.RingGeometry(sim.radius + 0.12, sim.radius + 0.24, 24);
  tokenGeo.rotateX(-Math.PI / 2);
  const tokenMat = new THREE.MeshBasicMaterial({
    color: 0xffe66d,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
  });
  const lineGeo = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(0, 0.35, 0),
    new THREE.Vector3(0, 0.35, 1),
  ]);
  const lineMat = new THREE.LineBasicMaterial({ color: 0x4ce8ff });
  disposables.push(hurtGeo, hurtMat, tokenGeo, tokenMat, lineGeo, lineMat);

  const hurtboxRing = new THREE.Mesh(hurtGeo, hurtMat);
  hurtboxRing.position.y = 0.05;
  hurtboxRing.visible = false;

  const tokenRing = new THREE.Mesh(tokenGeo, tokenMat);
  tokenRing.position.y = 0.06;
  tokenRing.visible = false;

  const targetLine = new THREE.Line(lineGeo, lineMat);
  targetLine.visible = false;
  targetLine.frustumCulled = false;

  root.add(hurtboxRing, tokenRing, targetLine);

  let squashX = 1;
  let squashY = 1;
  let squashZ = 1;
  let tiltX = 0;

  return {
    id: sim.id,
    archetypeId: sim.archetypeId,
    root,
    bodyPivot,
    update(s, alpha, realDt, elapsedReal, opts) {
      const rx = lerp(s.prevX, s.x, alpha);
      const rz = lerp(s.prevZ, s.z, alpha);
      root.position.set(rx, 0, rz);

      const isDead = s.aiState === 'dead';
      hurtboxRing.visible = !isDead && (opts.showHurtbox || opts.showAiDebug);
      tokenRing.visible = !isDead && opts.showAiDebug && opts.hasToken;
      targetLine.visible = !isDead && opts.showAiDebug;

      if (targetLine.visible) {
        const posAttr = lineGeo.attributes.position as THREE.BufferAttribute;
        posAttr.setXYZ(1, opts.playerX - rx, 0.35, opts.playerZ - rz);
        posAttr.needsUpdate = true;
        lineMat.color.setHex(
          s.aiState === 'windup' || s.aiState === 'attack' ? WARNING_BORDER_HEX : 0x4ce8ff
        );
      }

      // Hit flash & shield pulse overrides
      const isFlashing = s.hitFlashTimer > 0;
      const isShieldFlashing = s.shieldFlashTimer > 0;
      for (let i = 0; i < flashableMaterials.length; i++) {
        const m = flashableMaterials[i];
        if (isFlashing) {
          m.emissive.setHex(0xffffff);
          m.emissiveIntensity = 0.9;
        } else if (m === matAccent) {
          m.emissive.set(s.accentColor);
          m.emissiveIntensity = s.aiState === 'windup' ? 0.85 : 0.28;
        } else if (shapeId === 'wraith') {
    // Floating tattered wraith with glowing cyan core
    const robe = addOutlined(
      bodyPivot,
      makeFlatShaded(new THREE.ConeGeometry(0.48, 1.15, 7)),
      matBody,
      sim.bodyColor,
      outlinePx,
      0,
      0.78,
      0
    );
    robe.scale.set(1.0, 1.0, 0.85);
    const hood = addOutlined(
      bodyPivot,
      makeFlatShaded(new THREE.DodecahedronGeometry(0.32, 0)),
      matTrim,
      sim.trimColor,
      outlinePx,
      0,
      1.34,
      0.06
    );
    hood.scale.set(1.0, 1.1, 1.15);
    const eyeGeo = makeFlatShaded(new THREE.BoxGeometry(0.09, 0.08, 0.06));
    disposables.push(eyeGeo);
    const eyeL = new THREE.Mesh(eyeGeo, matAccent);
    eyeL.position.set(-0.11, 1.35, 0.34);
    const eyeR = new THREE.Mesh(eyeGeo, matAccent);
    eyeR.position.set(0.11, 1.35, 0.34);
    bodyPivot.add(eyeL, eyeR);

    armLeftPivot = new THREE.Group();
    armLeftPivot.position.set(-0.42, 0.98, 0.06);
    addOutlined(
      armLeftPivot,
      makeFlatShaded(new THREE.ConeGeometry(0.14, 0.62, 5)),
      matAccent,
      sim.accentColor,
      outlinePx,
      0,
      -0.2,
      0.24
    ).rotation.x = Math.PI * 0.42;
    armRightPivot = new THREE.Group();
    armRightPivot.position.set(0.42, 0.98, 0.06);
    addOutlined(
      armRightPivot,
      makeFlatShaded(new THREE.ConeGeometry(0.14, 0.62, 5)),
      matAccent,
      sim.accentColor,
      outlinePx,
      0,
      -0.2,
      0.24
    ).rotation.x = Math.PI * 0.42;
    bodyPivot.add(armLeftPivot, armRightPivot);
  } else if (shapeId === 'coffin_brute') {
    // Massive chunky stone-coffin juggernaut with armor plates
    legLeft = addOutlined(
      bodyPivot,
      makeFlatShaded(new THREE.BoxGeometry(0.28, 0.42, 0.32)),
      matTrim,
      sim.trimColor,
      outlinePx,
      -0.28,
      0.21,
      0
    );
    legRight = addOutlined(
      bodyPivot,
      makeFlatShaded(new THREE.BoxGeometry(0.28, 0.42, 0.32)),
      matTrim,
      sim.trimColor,
      outlinePx,
      0.28,
      0.21,
      0
    );
    addOutlined(
      bodyPivot,
      makeFlatShaded(new THREE.BoxGeometry(1.06, 1.25, 0.78)),
      matBody,
      sim.bodyColor,
      outlinePx,
      0,
      1.02,
      0
    );
    // Shoulder armor plates
    addOutlined(
      bodyPivot,
      makeFlatShaded(new THREE.BoxGeometry(0.44, 0.36, 0.68)),
      matTrim,
      sim.trimColor,
      outlinePx,
      -0.66,
      1.42,
      0
    );
    addOutlined(
      bodyPivot,
      makeFlatShaded(new THREE.BoxGeometry(0.44, 0.36, 0.68)),
      matTrim,
      sim.trimColor,
      outlinePx,
      0.66,
      1.42,
      0
    );
    // Glowing coffin slit
    const slitGeo = makeFlatShaded(new THREE.BoxGeometry(0.42, 0.12, 0.08));
    disposables.push(slitGeo);
    const slit = new THREE.Mesh(slitGeo, matAccent);
    slit.position.set(0, 1.32, 0.4);
    bodyPivot.add(slit);

    armLeftPivot = new THREE.Group();
    armLeftPivot.position.set(-0.72, 1.18, 0.12);
    addOutlined(
      armLeftPivot,
      makeFlatShaded(new THREE.BoxGeometry(0.28, 0.74, 0.32)),
      matBody,
      sim.bodyColor,
      outlinePx,
      0,
      -0.28,
      0.16
    );
    armRightPivot = new THREE.Group();
    armRightPivot.position.set(0.72, 1.18, 0.12);
    addOutlined(
      armRightPivot,
      makeFlatShaded(new THREE.BoxGeometry(0.28, 0.74, 0.32)),
      matBody,
      sim.bodyColor,
      outlinePx,
      0,
      -0.28,
      0.16
    );
    bodyPivot.add(armLeftPivot, armRightPivot);
  } else if (shapeId === 'necromancer') {
    // Horned skull necromancer with glowing soul staff
    addOutlined(
      bodyPivot,
      makeFlatShaded(new THREE.ConeGeometry(0.5, 1.18, 7)),
      matBody,
      sim.bodyColor,
      outlinePx,
      0,
      0.59,
      0
    );
    addOutlined(
      bodyPivot,
      makeFlatShaded(new THREE.DodecahedronGeometry(0.3, 0)),
      matTrim,
      sim.trimColor,
      outlinePx,
      0,
      1.3,
      0.04
    );
    // Curved horns
    const hornGeo = makeFlatShaded(new THREE.ConeGeometry(0.09, 0.42, 5));
    const hL = addOutlined(bodyPivot, hornGeo, matTrim, sim.trimColor, outlinePx, -0.26, 1.54, 0);
    hL.rotation.z = 0.45;
    const hR = addOutlined(bodyPivot, hornGeo.clone(), matTrim, sim.trimColor, outlinePx, 0.26, 1.54, 0);
    hR.rotation.z = -0.45;

    armRightPivot = new THREE.Group();
    armRightPivot.position.set(0.46, 0.92, 0.12);
    addOutlined(
      armRightPivot,
      makeFlatShaded(new THREE.CylinderGeometry(0.06, 0.07, 1.55, 6)),
      matTrim,
      sim.trimColor,
      outlinePx,
      0,
      0.1,
      0.16
    );
    staffOrbMesh = addOutlined(
      armRightPivot,
      makeFlatShaded(new THREE.OctahedronGeometry(0.2, 0)),
      matAccent,
      sim.accentColor,
      outlinePx,
      0,
      0.95,
      0.16
    );
    bodyPivot.add(armRightPivot);
  } else {
          m.emissive.setHex(0x000000);
          m.emissiveIntensity = 0;
        }
      }

      if (shieldMesh) {
        shieldMesh.scale.setScalar(isShieldFlashing ? 1.18 : 1.0);
      }

      if (s.hitstopTimer > 0) {
        return;
      }

      if (isDead) {
        bodyPivot.rotation.x = damp(bodyPivot.rotation.x, Math.PI * 0.48, 16, realDt);
        bodyPivot.scale.setScalar(Math.max(0.15, Math.min(1, s.aiTimer * 2.5)));
        telegraphPivot.visible = false;
        staggerStars.visible = false;
        return;
      }

      bodyPivot.rotation.y = Math.PI / 2 - s.facingAngle;

      // Squash/stretch + windup anticipation swell
      let targetSx = 1 + s.squashPulse * 0.3;
      let targetSy = 1 - s.squashPulse * 0.25;
      let targetSz = 1 + s.squashPulse * 0.24;

      if (s.aiState === 'windup') {
        const p = 1 - Math.max(0, s.aiTimer / Math.max(0.01, s.telegraphDuration));
        const swell = s.archetypeId === 'puffball_bomber' ? 0.38 * Math.abs(Math.sin(elapsedReal * 22)) : 0.16 * p;
        targetSx += swell;
        targetSy -= swell * 0.55;
        targetSz += swell;
      }

      squashX = damp(squashX, targetSx, 20, realDt);
      squashY = damp(squashY, targetSy, 20, realDt);
      squashZ = damp(squashZ, targetSz, 20, realDt);
      bodyPivot.scale.set(squashX, squashY, squashZ);

      const speed = Math.hypot(s.vx, s.vz);
      const targetTilt =
        s.aiState === 'stagger'
          ? Math.sin(elapsedReal * 18) * 0.22
          : s.aiState === 'attack'
          ? 0.22
          : Math.min(0.24, speed * 0.032);
      tiltX = damp(tiltX, targetTilt, 16, realDt);
      bodyPivot.rotation.x = tiltX;

      // Walking bob on stubby legs
      if (legLeft && legRight) {
        const walkSwing = speed > 0.4 ? Math.sin(elapsedReal * 13) * 0.45 : 0;
        legLeft.rotation.x = walkSwing;
        legRight.rotation.x = -walkSwing;
      }

      // Windup arm & staff animation
      if (armRightPivot) {
        if (s.aiState === 'windup') {
          const p = 1 - Math.max(0, s.aiTimer / Math.max(0.01, s.telegraphDuration));
          armRightPivot.rotation.x = -0.6 - p * 1.1;
          if (armLeftPivot) armLeftPivot.rotation.x = -0.5 - p * 0.9;
        } else if (s.aiState === 'attack') {
          armRightPivot.rotation.x = 0.85;
          if (armLeftPivot) armLeftPivot.rotation.x = 0.75;
        } else if (shapeId === 'wraith') {
    // Floating tattered wraith with glowing cyan core
    const robe = addOutlined(
      bodyPivot,
      makeFlatShaded(new THREE.ConeGeometry(0.48, 1.15, 7)),
      matBody,
      sim.bodyColor,
      outlinePx,
      0,
      0.78,
      0
    );
    robe.scale.set(1.0, 1.0, 0.85);
    const hood = addOutlined(
      bodyPivot,
      makeFlatShaded(new THREE.DodecahedronGeometry(0.32, 0)),
      matTrim,
      sim.trimColor,
      outlinePx,
      0,
      1.34,
      0.06
    );
    hood.scale.set(1.0, 1.1, 1.15);
    const eyeGeo = makeFlatShaded(new THREE.BoxGeometry(0.09, 0.08, 0.06));
    disposables.push(eyeGeo);
    const eyeL = new THREE.Mesh(eyeGeo, matAccent);
    eyeL.position.set(-0.11, 1.35, 0.34);
    const eyeR = new THREE.Mesh(eyeGeo, matAccent);
    eyeR.position.set(0.11, 1.35, 0.34);
    bodyPivot.add(eyeL, eyeR);

    armLeftPivot = new THREE.Group();
    armLeftPivot.position.set(-0.42, 0.98, 0.06);
    addOutlined(
      armLeftPivot,
      makeFlatShaded(new THREE.ConeGeometry(0.14, 0.62, 5)),
      matAccent,
      sim.accentColor,
      outlinePx,
      0,
      -0.2,
      0.24
    ).rotation.x = Math.PI * 0.42;
    armRightPivot = new THREE.Group();
    armRightPivot.position.set(0.42, 0.98, 0.06);
    addOutlined(
      armRightPivot,
      makeFlatShaded(new THREE.ConeGeometry(0.14, 0.62, 5)),
      matAccent,
      sim.accentColor,
      outlinePx,
      0,
      -0.2,
      0.24
    ).rotation.x = Math.PI * 0.42;
    bodyPivot.add(armLeftPivot, armRightPivot);
  } else if (shapeId === 'coffin_brute') {
    // Massive chunky stone-coffin juggernaut with armor plates
    legLeft = addOutlined(
      bodyPivot,
      makeFlatShaded(new THREE.BoxGeometry(0.28, 0.42, 0.32)),
      matTrim,
      sim.trimColor,
      outlinePx,
      -0.28,
      0.21,
      0
    );
    legRight = addOutlined(
      bodyPivot,
      makeFlatShaded(new THREE.BoxGeometry(0.28, 0.42, 0.32)),
      matTrim,
      sim.trimColor,
      outlinePx,
      0.28,
      0.21,
      0
    );
    addOutlined(
      bodyPivot,
      makeFlatShaded(new THREE.BoxGeometry(1.06, 1.25, 0.78)),
      matBody,
      sim.bodyColor,
      outlinePx,
      0,
      1.02,
      0
    );
    // Shoulder armor plates
    addOutlined(
      bodyPivot,
      makeFlatShaded(new THREE.BoxGeometry(0.44, 0.36, 0.68)),
      matTrim,
      sim.trimColor,
      outlinePx,
      -0.66,
      1.42,
      0
    );
    addOutlined(
      bodyPivot,
      makeFlatShaded(new THREE.BoxGeometry(0.44, 0.36, 0.68)),
      matTrim,
      sim.trimColor,
      outlinePx,
      0.66,
      1.42,
      0
    );
    // Glowing coffin slit
    const slitGeo = makeFlatShaded(new THREE.BoxGeometry(0.42, 0.12, 0.08));
    disposables.push(slitGeo);
    const slit = new THREE.Mesh(slitGeo, matAccent);
    slit.position.set(0, 1.32, 0.4);
    bodyPivot.add(slit);

    armLeftPivot = new THREE.Group();
    armLeftPivot.position.set(-0.72, 1.18, 0.12);
    addOutlined(
      armLeftPivot,
      makeFlatShaded(new THREE.BoxGeometry(0.28, 0.74, 0.32)),
      matBody,
      sim.bodyColor,
      outlinePx,
      0,
      -0.28,
      0.16
    );
    armRightPivot = new THREE.Group();
    armRightPivot.position.set(0.72, 1.18, 0.12);
    addOutlined(
      armRightPivot,
      makeFlatShaded(new THREE.BoxGeometry(0.28, 0.74, 0.32)),
      matBody,
      sim.bodyColor,
      outlinePx,
      0,
      -0.28,
      0.16
    );
    bodyPivot.add(armLeftPivot, armRightPivot);
  } else if (shapeId === 'necromancer') {
    // Horned skull necromancer with glowing soul staff
    addOutlined(
      bodyPivot,
      makeFlatShaded(new THREE.ConeGeometry(0.5, 1.18, 7)),
      matBody,
      sim.bodyColor,
      outlinePx,
      0,
      0.59,
      0
    );
    addOutlined(
      bodyPivot,
      makeFlatShaded(new THREE.DodecahedronGeometry(0.3, 0)),
      matTrim,
      sim.trimColor,
      outlinePx,
      0,
      1.3,
      0.04
    );
    // Curved horns
    const hornGeo = makeFlatShaded(new THREE.ConeGeometry(0.09, 0.42, 5));
    const hL = addOutlined(bodyPivot, hornGeo, matTrim, sim.trimColor, outlinePx, -0.26, 1.54, 0);
    hL.rotation.z = 0.45;
    const hR = addOutlined(bodyPivot, hornGeo.clone(), matTrim, sim.trimColor, outlinePx, 0.26, 1.54, 0);
    hR.rotation.z = -0.45;

    armRightPivot = new THREE.Group();
    armRightPivot.position.set(0.46, 0.92, 0.12);
    addOutlined(
      armRightPivot,
      makeFlatShaded(new THREE.CylinderGeometry(0.06, 0.07, 1.55, 6)),
      matTrim,
      sim.trimColor,
      outlinePx,
      0,
      0.1,
      0.16
    );
    staffOrbMesh = addOutlined(
      armRightPivot,
      makeFlatShaded(new THREE.OctahedronGeometry(0.2, 0)),
      matAccent,
      sim.accentColor,
      outlinePx,
      0,
      0.95,
      0.16
    );
    bodyPivot.add(armRightPivot);
  } else {
          armRightPivot.rotation.x = damp(armRightPivot.rotation.x, 0.1, 12, realDt);
          if (armLeftPivot) armLeftPivot.rotation.x = damp(armLeftPivot.rotation.x, 0.1, 12, realDt);
        }
      }

      if (fuseFlameMesh) {
        const pulse = 0.85 + Math.sin(elapsedReal * (s.aiState === 'windup' ? 28 : 10)) * 0.35;
        fuseFlameMesh.scale.setScalar(pulse);
        fuseFlameMesh.rotation.y = elapsedReal * 7;
      }
      if (staffOrbMesh) {
        staffOrbMesh.rotation.y = elapsedReal * 3.5;
        staffOrbMesh.position.y = 0.98 + Math.sin(elapsedReal * 4) * 0.06;
      }

      staggerStars.visible = s.aiState === 'stagger';
      if (staggerStars.visible) {
        staggerStars.rotation.y = elapsedReal * 6.5;
      }

      // Telegraphs are rendered via unified instanced TelegraphPass (max 3 draw calls total)
      telegraphPivot.visible = false;
    },
    dispose() {
      // Traverse entire rig to catch outline child geometries & ShaderMaterials
      root.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh || (obj as THREE.Line).isLine) {
          const m = obj as THREE.Mesh;
          m.geometry?.dispose();
          if (Array.isArray(m.material)) {
            for (const mat of m.material) mat.dispose();
          } else if (shapeId === 'wraith') {
    // Floating tattered wraith with glowing cyan core
    const robe = addOutlined(
      bodyPivot,
      makeFlatShaded(new THREE.ConeGeometry(0.48, 1.15, 7)),
      matBody,
      sim.bodyColor,
      outlinePx,
      0,
      0.78,
      0
    );
    robe.scale.set(1.0, 1.0, 0.85);
    const hood = addOutlined(
      bodyPivot,
      makeFlatShaded(new THREE.DodecahedronGeometry(0.32, 0)),
      matTrim,
      sim.trimColor,
      outlinePx,
      0,
      1.34,
      0.06
    );
    hood.scale.set(1.0, 1.1, 1.15);
    const eyeGeo = makeFlatShaded(new THREE.BoxGeometry(0.09, 0.08, 0.06));
    disposables.push(eyeGeo);
    const eyeL = new THREE.Mesh(eyeGeo, matAccent);
    eyeL.position.set(-0.11, 1.35, 0.34);
    const eyeR = new THREE.Mesh(eyeGeo, matAccent);
    eyeR.position.set(0.11, 1.35, 0.34);
    bodyPivot.add(eyeL, eyeR);

    armLeftPivot = new THREE.Group();
    armLeftPivot.position.set(-0.42, 0.98, 0.06);
    addOutlined(
      armLeftPivot,
      makeFlatShaded(new THREE.ConeGeometry(0.14, 0.62, 5)),
      matAccent,
      sim.accentColor,
      outlinePx,
      0,
      -0.2,
      0.24
    ).rotation.x = Math.PI * 0.42;
    armRightPivot = new THREE.Group();
    armRightPivot.position.set(0.42, 0.98, 0.06);
    addOutlined(
      armRightPivot,
      makeFlatShaded(new THREE.ConeGeometry(0.14, 0.62, 5)),
      matAccent,
      sim.accentColor,
      outlinePx,
      0,
      -0.2,
      0.24
    ).rotation.x = Math.PI * 0.42;
    bodyPivot.add(armLeftPivot, armRightPivot);
  } else if (shapeId === 'coffin_brute') {
    // Massive chunky stone-coffin juggernaut with armor plates
    legLeft = addOutlined(
      bodyPivot,
      makeFlatShaded(new THREE.BoxGeometry(0.28, 0.42, 0.32)),
      matTrim,
      sim.trimColor,
      outlinePx,
      -0.28,
      0.21,
      0
    );
    legRight = addOutlined(
      bodyPivot,
      makeFlatShaded(new THREE.BoxGeometry(0.28, 0.42, 0.32)),
      matTrim,
      sim.trimColor,
      outlinePx,
      0.28,
      0.21,
      0
    );
    addOutlined(
      bodyPivot,
      makeFlatShaded(new THREE.BoxGeometry(1.06, 1.25, 0.78)),
      matBody,
      sim.bodyColor,
      outlinePx,
      0,
      1.02,
      0
    );
    // Shoulder armor plates
    addOutlined(
      bodyPivot,
      makeFlatShaded(new THREE.BoxGeometry(0.44, 0.36, 0.68)),
      matTrim,
      sim.trimColor,
      outlinePx,
      -0.66,
      1.42,
      0
    );
    addOutlined(
      bodyPivot,
      makeFlatShaded(new THREE.BoxGeometry(0.44, 0.36, 0.68)),
      matTrim,
      sim.trimColor,
      outlinePx,
      0.66,
      1.42,
      0
    );
    // Glowing coffin slit
    const slitGeo = makeFlatShaded(new THREE.BoxGeometry(0.42, 0.12, 0.08));
    disposables.push(slitGeo);
    const slit = new THREE.Mesh(slitGeo, matAccent);
    slit.position.set(0, 1.32, 0.4);
    bodyPivot.add(slit);

    armLeftPivot = new THREE.Group();
    armLeftPivot.position.set(-0.72, 1.18, 0.12);
    addOutlined(
      armLeftPivot,
      makeFlatShaded(new THREE.BoxGeometry(0.28, 0.74, 0.32)),
      matBody,
      sim.bodyColor,
      outlinePx,
      0,
      -0.28,
      0.16
    );
    armRightPivot = new THREE.Group();
    armRightPivot.position.set(0.72, 1.18, 0.12);
    addOutlined(
      armRightPivot,
      makeFlatShaded(new THREE.BoxGeometry(0.28, 0.74, 0.32)),
      matBody,
      sim.bodyColor,
      outlinePx,
      0,
      -0.28,
      0.16
    );
    bodyPivot.add(armLeftPivot, armRightPivot);
  } else if (shapeId === 'necromancer') {
    // Horned skull necromancer with glowing soul staff
    addOutlined(
      bodyPivot,
      makeFlatShaded(new THREE.ConeGeometry(0.5, 1.18, 7)),
      matBody,
      sim.bodyColor,
      outlinePx,
      0,
      0.59,
      0
    );
    addOutlined(
      bodyPivot,
      makeFlatShaded(new THREE.DodecahedronGeometry(0.3, 0)),
      matTrim,
      sim.trimColor,
      outlinePx,
      0,
      1.3,
      0.04
    );
    // Curved horns
    const hornGeo = makeFlatShaded(new THREE.ConeGeometry(0.09, 0.42, 5));
    const hL = addOutlined(bodyPivot, hornGeo, matTrim, sim.trimColor, outlinePx, -0.26, 1.54, 0);
    hL.rotation.z = 0.45;
    const hR = addOutlined(bodyPivot, hornGeo.clone(), matTrim, sim.trimColor, outlinePx, 0.26, 1.54, 0);
    hR.rotation.z = -0.45;

    armRightPivot = new THREE.Group();
    armRightPivot.position.set(0.46, 0.92, 0.12);
    addOutlined(
      armRightPivot,
      makeFlatShaded(new THREE.CylinderGeometry(0.06, 0.07, 1.55, 6)),
      matTrim,
      sim.trimColor,
      outlinePx,
      0,
      0.1,
      0.16
    );
    staffOrbMesh = addOutlined(
      armRightPivot,
      makeFlatShaded(new THREE.OctahedronGeometry(0.2, 0)),
      matAccent,
      sim.accentColor,
      outlinePx,
      0,
      0.95,
      0.16
    );
    bodyPivot.add(armRightPivot);
  } else {
            m.material?.dispose();
          }
        }
      });
      for (const d of disposables) d.dispose();
    },
  };
}
