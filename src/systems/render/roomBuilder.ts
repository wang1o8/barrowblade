import * as THREE from 'three';
import '../../content';
import { getBiome } from '../../content/registry';
import { createSeededRng } from '../../core/math';
import { LOBBY_HERO_SLOTS } from '../../data/characters';
import type { BiomeDefinition } from '../../data/biomes';
import type { RoomTemplate } from '../../data/rooms';
import type { PendingEnemySpawn, PickupDropSimState } from '../../game/encounter';
import type {
  DestructibleSimState,
  HazardSimState,
  RoomWeaponPickupState,
} from '../../game/simulation';
import { attachCelOutline } from './outline';
import {
  createToonMaterial,
  getContactShadowTexture,
  getLowContrastStoneTexture,
  makeFlatShaded,
} from './toonMaterial';
import { buildProceduralWeaponMesh } from './weaponMeshes';

export interface BuiltRoom {
  group: THREE.Group;
  updateAmbient: (elapsedReal: number, dt?: number) => void;
  setGatesLocked: (locked: boolean) => void;
  syncWeaponPickups: (pickups: readonly RoomWeaponPickupState[], nearestId: string | null) => void;
  syncPendingSpawns: (spawns: readonly PendingEnemySpawn[], elapsedReal: number) => void;
  syncPickups: (pickups: readonly PickupDropSimState[], elapsedReal: number) => void;
  syncDestructibles: (destructibles: readonly DestructibleSimState[]) => void;
  syncHazards: (hazards: readonly HazardSimState[], elapsedReal: number) => void;
  syncLobbyHeroes: (activeCharacterId: string, unlockAll: boolean, elapsedReal: number) => void;
  setPreviewPedestalVisible: (visible: boolean, x?: number, z?: number) => void;
  dispose: () => void;
}

const _dummy = new THREE.Object3D();
const _color = new THREE.Color();

export function buildRoomScene(
  room: RoomTemplate,
  biome: BiomeDefinition,
  seed: number,
  maxAnisotropy: number
): BuiltRoom {
  const group = new THREE.Group();
  const p = biome.palette;
  const rng = createSeededRng(seed);
  const disposables: { dispose: () => void }[] = [];

  const stoneTex = getLowContrastStoneTexture(maxAnisotropy);
  const contactTex = getContactShadowTexture();

  const matFloor = createToonMaterial({
    color: p.floorPrimary,
    shadowTint: p.shadowTint,
    map: stoneTex,
  });
  const matFloorAlt = createToonMaterial({
    color: p.floorSecondary,
    shadowTint: p.shadowTint,
    map: stoneTex,
  });
  const matWall = createToonMaterial({
    color: p.wallStone,
    shadowTint: p.shadowTint,
    map: stoneTex,
  });
  const matTrim = createToonMaterial({
    color: p.trimWoodOrMetal,
    shadowTint: p.shadowTint,
  });
  const matMortar = createToonMaterial({
    color: p.earthOrMortar,
    shadowTint: p.shadowTint,
  });
  const matAccent = createToonMaterial({
    color: p.accent,
    shadowTint: p.shadowTint,
    emissive: p.accent,
    emissiveIntensity: 0.48,
  });
  const matShadowDisc = new THREE.MeshBasicMaterial({
    map: contactTex,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
  });

  disposables.push(matFloor, matFloorAlt, matWall, matTrim, matMortar, matAccent, matShadowDisc);

  // 1. Sub-floor earth base (prevents void gaps around doorway thresholds)
  const baseGeo = makeFlatShaded(
    new THREE.BoxGeometry(room.halfWidth * 2 + 5, 0.8, room.halfDepth * 2 + 5)
  );
  disposables.push(baseGeo);
  const baseMesh = new THREE.Mesh(baseGeo, matMortar);
  baseMesh.position.set(0, -0.44, 0);
  baseMesh.receiveShadow = true;
  group.add(baseMesh);

  // 2. Instanced beveled mossy dungeon floor tiles
  const cols = Math.floor((room.halfWidth * 2) / room.tileSize);
  const rows = Math.floor((room.halfDepth * 2) / room.tileSize);
  const tileCount = cols * rows;
  const tileGeo = makeFlatShaded(
    new THREE.BoxGeometry(room.tileSize - 0.03, 0.14, room.tileSize - 0.03)
  );
  disposables.push(tileGeo);

  const floorTiles = new THREE.InstancedMesh(tileGeo, matFloor, tileCount);
  floorTiles.receiveShadow = true;
  const colA = new THREE.Color(p.floorPrimary);
  const colB = new THREE.Color(p.floorSecondary);

  let idx = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const tx = -room.halfWidth + room.tileSize * 0.5 + c * room.tileSize;
      const tz = -room.halfDepth + room.tileSize * 0.5 + r * room.tileSize;
      const yJitter = (rng() - 0.5) * 0.025;
      _dummy.position.set(tx, -0.05 + yJitter, tz);
      _dummy.rotation.set(0, Math.floor(rng() * 4) * (Math.PI / 2), 0);
      _dummy.scale.set(1, 1, 1);
      _dummy.updateMatrix();
      floorTiles.setMatrixAt(idx, _dummy.matrix);

      const checker = (r + c) % 2 === 0;
      _color.copy(checker ? colA : colB);
      _color.offsetHSL(0, 0, (rng() - 0.5) * 0.03);
      floorTiles.setColorAt(idx, _color);
      idx++;
    }
  }
  floorTiles.instanceMatrix.needsUpdate = true;
  if (floorTiles.instanceColor) floorTiles.instanceColor.needsUpdate = true;
  floorTiles.computeBoundingSphere();
  group.add(floorTiles);

  // Helper to add a chunky outlined box wall/block
  const addWallSegment = (w: number, h: number, d: number, x: number, y: number, z: number) => {
    const geo = makeFlatShaded(new THREE.BoxGeometry(w, h, d));
    disposables.push(geo);
    const mesh = new THREE.Mesh(geo, matWall);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    attachCelOutline(mesh, p.wallStone, 1.8);
    group.add(mesh);

    // Mossy stone cap slab on top
    const capGeo = makeFlatShaded(new THREE.BoxGeometry(w + 0.16, 0.24, d + 0.16));
    disposables.push(capGeo);
    const cap = new THREE.Mesh(capGeo, matFloorAlt);
    cap.position.set(x, y + h * 0.5 + 0.1, z);
    cap.receiveShadow = true;
    group.add(cap);
  };

  // 3. Perimeter walls with solid doorway jambs & lintels on all 4 sides
  const wallH = 2.6;
  const wallT = 1.1;
  const doorNorth = room.doorways.find((d) => d.side === 'north');
  const doorSouth = room.doorways.find((d) => d.side === 'south');
  const doorEast = room.doorways.find((d) => d.side === 'east');
  const doorWest = room.doorways.find((d) => d.side === 'west');

  // North wall (split for north doorway if present)
  if (doorNorth) {
    const halfSpan = room.halfWidth - doorNorth.width * 0.5;
    addWallSegment(
      halfSpan + wallT,
      wallH,
      wallT,
      -(doorNorth.width * 0.5 + halfSpan * 0.5),
      wallH * 0.5,
      -room.halfDepth - wallT * 0.5
    );
    addWallSegment(
      halfSpan + wallT,
      wallH,
      wallT,
      doorNorth.width * 0.5 + halfSpan * 0.5,
      wallH * 0.5,
      -room.halfDepth - wallT * 0.5
    );
    // Arch lintel spanning doorway jambs
    addWallSegment(
      doorNorth.width + 0.8,
      0.85,
      wallT + 0.25,
      0,
      wallH + 0.35,
      -room.halfDepth - wallT * 0.5
    );
  } else {
    addWallSegment(room.halfWidth * 2 + wallT * 2, wallH, wallT, 0, wallH * 0.5, -room.halfDepth - wallT * 0.5);
  }

  // South low ruin curb (lower wall so camera pitch 52° never obscures the player!)
  if (doorSouth) {
    const halfSpanS = room.halfWidth - doorSouth.width * 0.5;
    addWallSegment(
      halfSpanS + wallT,
      0.85,
      wallT,
      -(doorSouth.width * 0.5 + halfSpanS * 0.5),
      0.42,
      room.halfDepth + wallT * 0.5
    );
    addWallSegment(
      halfSpanS + wallT,
      0.85,
      wallT,
      doorSouth.width * 0.5 + halfSpanS * 0.5,
      0.42,
      room.halfDepth + wallT * 0.5
    );
  } else {
    addWallSegment(
      room.halfWidth * 2 + wallT * 2,
      0.85,
      wallT,
      0,
      0.42,
      room.halfDepth + wallT * 0.5
    );
  }

  // West wall (split for west doorway if present)
  if (doorWest) {
    const halfSpanW = room.halfDepth - doorWest.width * 0.5;
    addWallSegment(
      wallT,
      wallH,
      halfSpanW + wallT,
      -room.halfWidth - wallT * 0.5,
      wallH * 0.5,
      -(doorWest.width * 0.5 + halfSpanW * 0.5)
    );
    addWallSegment(
      wallT,
      wallH,
      halfSpanW + wallT,
      -room.halfWidth - wallT * 0.5,
      wallH * 0.5,
      doorWest.width * 0.5 + halfSpanW * 0.5
    );
    addWallSegment(
      wallT + 0.25,
      0.85,
      doorWest.width + 0.8,
      -room.halfWidth - wallT * 0.5,
      wallH + 0.35,
      0
    );
  } else {
    addWallSegment(
      wallT,
      wallH,
      room.halfDepth * 2 + wallT * 2,
      -room.halfWidth - wallT * 0.5,
      wallH * 0.5,
      0
    );
  }

  // East wall (split for east doorway if present)
  if (doorEast) {
    const halfSpanZ = room.halfDepth - doorEast.width * 0.5;
    addWallSegment(
      wallT,
      wallH,
      halfSpanZ + wallT,
      room.halfWidth + wallT * 0.5,
      wallH * 0.5,
      -(doorEast.width * 0.5 + halfSpanZ * 0.5)
    );
    addWallSegment(
      wallT,
      wallH,
      halfSpanZ + wallT,
      room.halfWidth + wallT * 0.5,
      wallH * 0.5,
      doorEast.width * 0.5 + halfSpanZ * 0.5
    );
    addWallSegment(
      wallT + 0.25,
      0.85,
      doorEast.width + 0.8,
      room.halfWidth + wallT * 0.5,
      wallH + 0.35,
      0
    );
  } else {
    addWallSegment(wallT, wallH, room.halfDepth * 2 + wallT * 2, room.halfWidth + wallT * 0.5, wallH * 0.5, 0);
  }

  // 3b. Chunky cel-shaded doorway portcullis gates (slide closed when room locks)
  interface GateEntry {
    gateGroup: THREE.Group;
    closedY: number;
    openY: number;
    lockSigilMat: THREE.MeshBasicMaterial;
  }
  const gates: GateEntry[] = [];
  const matGateIron = createToonMaterial({
    color: '#525B6B',
    shadowTint: p.shadowTint,
  });
  disposables.push(matGateIron);

  const createPortcullisGate = (
    width: number,
    x: number,
    z: number,
    rotY: number,
    gateH = wallH
  ) => {
    const gateGroup = new THREE.Group();
    const openY = gateH + 0.2;
    gateGroup.position.set(x, room.isCombatRoom ? 0 : openY, z);
    gateGroup.rotation.y = rotY;
    gateGroup.visible = Boolean(room.isCombatRoom);

    const barCount = 5;
    const barGeo = makeFlatShaded(new THREE.BoxGeometry(0.24, gateH - 0.1, 0.24));
    const crossGeo = makeFlatShaded(new THREE.BoxGeometry(width - 0.2, 0.34, 0.32));
    const sigilGeo = makeFlatShaded(new THREE.OctahedronGeometry(0.28, 0));
    const lockSigilMat = new THREE.MeshBasicMaterial({ color: 0xff2e7e });
    disposables.push(barGeo, crossGeo, sigilGeo, lockSigilMat);

    for (let b = 0; b < barCount; b++) {
      const frac = b / (barCount - 1) - 0.5;
      const bar = new THREE.Mesh(barGeo, matGateIron);
      bar.position.set(frac * (width - 0.7), gateH * 0.5, 0);
      bar.castShadow = true;
      attachCelOutline(bar, '#525B6B', 2.0);
      gateGroup.add(bar);
    }

    const crossLow = new THREE.Mesh(crossGeo, matTrim);
    crossLow.position.set(0, Math.min(0.65, gateH * 0.45), 0);
    attachCelOutline(crossLow, p.trimWoodOrMetal, 2.0);
    const crossMid = new THREE.Mesh(crossGeo, matTrim);
    crossMid.position.set(0, Math.min(1.55, gateH * 0.8), 0);
    attachCelOutline(crossMid, p.trimWoodOrMetal, 2.0);
    const sigil = new THREE.Mesh(sigilGeo, lockSigilMat);
    sigil.position.set(0, Math.min(1.1, gateH * 0.6), 0.22);

    gateGroup.add(crossLow, crossMid, sigil);
    group.add(gateGroup);
    gates.push({
      gateGroup,
      closedY: 0,
      openY: gateH + 0.15,
      lockSigilMat,
    });
  };

  if (doorNorth) {
    createPortcullisGate(doorNorth.width, 0, -room.halfDepth - wallT * 0.5, 0);
  }
  if (doorSouth) {
    createPortcullisGate(doorSouth.width, 0, room.halfDepth + wallT * 0.5, 0, 1.0);
  }
  if (doorEast) {
    createPortcullisGate(doorEast.width, room.halfWidth + wallT * 0.5, 0, Math.PI / 2);
  }
  if (doorWest) {
    createPortcullisGate(doorWest.width, -room.halfWidth - wallT * 0.5, 0, Math.PI / 2);
  }

  // 3c. Doorway Room-Type Icon Sigils (readable floor threshold markers)
  const iconRingGeo = new THREE.RingGeometry(0.45, 0.65, 16);
  iconRingGeo.rotateX(-Math.PI / 2);
  const iconGemGeo = makeFlatShaded(new THREE.OctahedronGeometry(0.22, 0));
  disposables.push(iconRingGeo, iconGemGeo);

  const doorIconColors: Record<string, number> = {
    elite: 0xf4b43a,
    treasure: 0xffe066,
    shop: 0x4ce8ff,
    heal: 0x56ff8c,
    boss: 0xff7b4a,
    secret: 0x85bdfc,
    combat: 0xfff3d1,
    start: 0xb9d4b0,
  };

  for (const dw of room.doorways) {
    const colHex = doorIconColors[dw.targetRoomType ?? 'combat'] ?? 0xfff3d1;
    const iconMat = new THREE.MeshBasicMaterial({
      color: colHex,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: dw.isSecret ? 0.25 : 0.78,
    });
    disposables.push(iconMat);
    const ix = dw.side === 'east' ? room.halfWidth - 0.55 : dw.side === 'west' ? -room.halfWidth + 0.55 : 0;
    const iz = dw.side === 'south' ? room.halfDepth - 0.55 : dw.side === 'north' ? -room.halfDepth + 0.55 : 0;
    const ring = new THREE.Mesh(iconRingGeo, iconMat);
    ring.position.set(ix, 0.04, iz);
    const gem = new THREE.Mesh(iconGemGeo, iconMat);
    gem.position.set(ix, 0.55, iz);
    gem.name = 'shrineCrystal';
    group.add(ring, gem);
  }

  // 4. Composite props for every obstacle in room data
  const shadowCircleGeo = new THREE.CircleGeometry(1, 20);
  disposables.push(shadowCircleGeo);

  const addContactShadow = (x: number, z: number, radius: number) => {
    const disc = new THREE.Mesh(shadowCircleGeo, matShadowDisc);
    disc.rotation.x = -Math.PI / 2;
    disc.position.set(x, 0.02, z);
    disc.scale.setScalar(radius * 1.25);
    group.add(disc);
  };

  const destructibleMeshes = new Map<string, THREE.Group>();

  for (const obs of room.obstacles) {
    if (obs.kind === 'pillar') {
      const pillar = new THREE.Group();
      pillar.position.set(obs.x, 0, obs.z);
      if (obs.destructible) destructibleMeshes.set(obs.id, pillar);

      const plinthGeo = makeFlatShaded(new THREE.CylinderGeometry(obs.radius * 0.96, obs.radius * 1.05, 0.42, 8));
      const shaftGeo = makeFlatShaded(new THREE.CylinderGeometry(obs.radius * 0.72, obs.radius * 0.8, obs.height - 0.8, 8));
      const collarGeo = makeFlatShaded(new THREE.CylinderGeometry(obs.radius * 0.9, obs.radius * 0.86, 0.26, 8));
      const capGeo = makeFlatShaded(new THREE.CylinderGeometry(obs.radius * 0.92, obs.radius * 0.98, 0.35, 8));
      disposables.push(plinthGeo, shaftGeo, collarGeo, capGeo);

      const plinth = new THREE.Mesh(plinthGeo, matMortar);
      plinth.position.y = 0.21;
      plinth.castShadow = true;
      plinth.receiveShadow = true;
      attachCelOutline(plinth, p.earthOrMortar, 2.0);

      const shaft = new THREE.Mesh(shaftGeo, matWall);
      shaft.position.y = 0.42 + (obs.height - 0.8) * 0.5;
      shaft.castShadow = true;
      shaft.receiveShadow = true;
      attachCelOutline(shaft, p.wallStone, 2.0);

      const collar = new THREE.Mesh(collarGeo, matTrim);
      collar.position.y = obs.height - 0.55;
      attachCelOutline(collar, p.trimWoodOrMetal, 1.8);

      const cap = new THREE.Mesh(capGeo, matFloor);
      cap.position.y = obs.height - 0.18;
      cap.castShadow = true;
      attachCelOutline(cap, p.floorPrimary, 1.8);

      pillar.add(plinth, shaft, collar, cap);
      group.add(pillar);
      addContactShadow(obs.x, obs.z, obs.radius);
    } else if (obs.kind === 'shrine') {
      // Focal tall 7-part Mossy Shrine Altar landmark
      const shrine = new THREE.Group();
      shrine.position.set(obs.x, 0, obs.z);

      const daisGeo = makeFlatShaded(new THREE.CylinderGeometry(1.45, 1.65, 0.45, 8));
      const legGeo = makeFlatShaded(new THREE.BoxGeometry(0.55, 2.4, 0.65));
      const lintelGeo = makeFlatShaded(new THREE.BoxGeometry(2.5, 0.55, 0.82));
      const crestGeo = makeFlatShaded(new THREE.OctahedronGeometry(0.55, 0));
      const mossCapGeo = makeFlatShaded(new THREE.BoxGeometry(2.65, 0.24, 0.92));
      disposables.push(daisGeo, legGeo, lintelGeo, crestGeo, mossCapGeo);

      const dais = new THREE.Mesh(daisGeo, matMortar);
      dais.position.y = 0.225;
      dais.castShadow = true;
      dais.receiveShadow = true;
      attachCelOutline(dais, p.earthOrMortar, 2.2);

      const leftLeg = new THREE.Mesh(legGeo, matWall);
      leftLeg.position.set(-0.78, 1.65, 0);
      leftLeg.castShadow = true;
      attachCelOutline(leftLeg, p.wallStone, 2.2);

      const rightLeg = new THREE.Mesh(legGeo, matWall);
      rightLeg.position.set(0.78, 1.65, 0);
      rightLeg.castShadow = true;
      attachCelOutline(rightLeg, p.wallStone, 2.2);

      const lintel = new THREE.Mesh(lintelGeo, matWall);
      lintel.position.set(0, 3.05, 0);
      lintel.castShadow = true;
      attachCelOutline(lintel, p.wallStone, 2.2);

      const mossCap = new THREE.Mesh(mossCapGeo, matFloor);
      mossCap.position.set(0, 3.42, 0);
      attachCelOutline(mossCap, p.floorPrimary, 2.0);

      const runeCrystal = new THREE.Mesh(crestGeo, matAccent);
      runeCrystal.position.set(0, 1.95, 0);
      runeCrystal.name = 'shrineCrystal';
      attachCelOutline(runeCrystal, p.accent, 2.2);

      shrine.add(dais, leftLeg, rightLeg, lintel, mossCap, runeCrystal);
      group.add(shrine);
      addContactShadow(obs.x, obs.z, obs.radius * 1.15);
    } else if (obs.kind === 'crate_cluster') {
      const cluster = new THREE.Group();
      cluster.position.set(obs.x, 0, obs.z);
      if (obs.destructible) destructibleMeshes.set(obs.id, cluster);

      const crateGeo = makeFlatShaded(new THREE.BoxGeometry(0.92, 0.92, 0.92));
      const smallCrateGeo = makeFlatShaded(new THREE.BoxGeometry(0.68, 0.68, 0.68));
      const barrelGeo = makeFlatShaded(new THREE.CylinderGeometry(0.38, 0.42, 0.95, 8));
      disposables.push(crateGeo, smallCrateGeo, barrelGeo);

      const crateA = new THREE.Mesh(crateGeo, matTrim);
      crateA.position.set(-0.32, 0.46, 0.15);
      crateA.rotation.y = 0.25;
      crateA.castShadow = true;
      attachCelOutline(crateA, p.trimWoodOrMetal, 2.0);

      const crateB = new THREE.Mesh(smallCrateGeo, matMortar);
      crateB.position.set(-0.22, 1.26, 0.1);
      crateB.rotation.y = -0.35;
      crateB.castShadow = true;
      attachCelOutline(crateB, p.earthOrMortar, 1.8);

      const barrel = new THREE.Mesh(barrelGeo, matTrim);
      barrel.position.set(0.45, 0.475, -0.18);
      barrel.castShadow = true;
      attachCelOutline(barrel, p.trimWoodOrMetal, 2.0);

      cluster.add(crateA, crateB, barrel);
      group.add(cluster);
      addContactShadow(obs.x, obs.z, obs.radius);
    } else if (obs.kind === 'brazier') {
      const brazier = new THREE.Group();
      brazier.position.set(obs.x, 0, obs.z);

      const bowlBaseGeo = makeFlatShaded(new THREE.CylinderGeometry(0.42, 0.56, 0.72, 6));
      const rimGeo = makeFlatShaded(new THREE.CylinderGeometry(0.58, 0.44, 0.26, 6));
      const flameGeo = makeFlatShaded(new THREE.OctahedronGeometry(0.32, 0));
      disposables.push(bowlBaseGeo, rimGeo, flameGeo);

      const bowl = new THREE.Mesh(bowlBaseGeo, matWall);
      bowl.position.y = 0.36;
      bowl.castShadow = true;
      attachCelOutline(bowl, p.wallStone, 2.0);

      const rim = new THREE.Mesh(rimGeo, matMortar);
      rim.position.y = 0.82;
      attachCelOutline(rim, p.earthOrMortar, 2.0);

      const ember = new THREE.Mesh(flameGeo, matAccent);
      ember.position.y = 1.18;
      ember.scale.set(0.85, 1.35, 0.85);
      ember.name = 'brazierFlame';
      attachCelOutline(ember, p.accent, 1.8);

      brazier.add(bowl, rim, ember);
      group.add(brazier);
      addContactShadow(obs.x, obs.z, obs.radius);
    } else if (obs.kind === 'tombstone') {
      const tomb = new THREE.Group();
      tomb.position.set(obs.x, 0, obs.z);
      tomb.rotation.y = (rng() - 0.5) * 0.4;
      const slabGeo = makeFlatShaded(new THREE.BoxGeometry(1.15, 1.45, 0.38));
      const capGeo = makeFlatShaded(new THREE.CylinderGeometry(0.58, 0.58, 0.38, 6));
      capGeo.rotateX(Math.PI / 2);
      const baseGeo = makeFlatShaded(new THREE.BoxGeometry(1.38, 0.25, 0.65));
      disposables.push(slabGeo, capGeo, baseGeo);

      const baseMesh = new THREE.Mesh(baseGeo, matMortar);
      baseMesh.position.y = 0.125;
      attachCelOutline(baseMesh, p.earthOrMortar, 2.0);
      const slab = new THREE.Mesh(slabGeo, matWall);
      slab.position.y = 0.92;
      slab.castShadow = true;
      attachCelOutline(slab, p.wallStone, 2.0);
      const cap = new THREE.Mesh(capGeo, matWall);
      cap.position.y = 1.62;
      attachCelOutline(cap, p.wallStone, 2.0);

      tomb.add(baseMesh, slab, cap);
      group.add(tomb);
      addContactShadow(obs.x, obs.z, obs.radius);
    } else if (obs.kind === 'coffin') {
      const coffin = new THREE.Group();
      coffin.position.set(obs.x, 0, obs.z);
      coffin.rotation.y = (rng() - 0.5) * 0.5;
      if (obs.destructible) destructibleMeshes.set(obs.id, coffin);

      const bodyGeo = makeFlatShaded(new THREE.BoxGeometry(1.05, 0.65, 1.85));
      const lidGeo = makeFlatShaded(new THREE.BoxGeometry(1.14, 0.2, 1.94));
      const crossGeo = makeFlatShaded(new THREE.BoxGeometry(0.55, 0.08, 0.22));
      disposables.push(bodyGeo, lidGeo, crossGeo);

      const body = new THREE.Mesh(bodyGeo, matTrim);
      body.position.y = 0.325;
      body.castShadow = true;
      attachCelOutline(body, p.trimWoodOrMetal, 2.0);
      const lid = new THREE.Mesh(lidGeo, matWall);
      lid.position.set(0.06, 0.72, 0);
      lid.rotation.y = 0.08;
      attachCelOutline(lid, p.wallStone, 2.0);
      const crest = new THREE.Mesh(crossGeo, matAccent);
      crest.position.set(0.06, 0.84, -0.2);
      attachCelOutline(crest, p.accent, 1.6);

      coffin.add(body, lid, crest);
      group.add(coffin);
      addContactShadow(obs.x, obs.z, obs.radius);
    } else if (obs.kind === 'bone_pile') {
      const pile = new THREE.Group();
      pile.position.set(obs.x, 0, obs.z);
      if (obs.destructible) destructibleMeshes.set(obs.id, pile);

      const skullGeo = makeFlatShaded(new THREE.DodecahedronGeometry(0.28, 0));
      const boneGeo = makeFlatShaded(new THREE.CylinderGeometry(0.08, 0.08, 0.72, 5));
      disposables.push(skullGeo, boneGeo);

      const skull = new THREE.Mesh(skullGeo, matWall);
      skull.position.set(0, 0.28, 0);
      attachCelOutline(skull, p.wallStone, 1.8);
      for (let b = 0; b < 4; b++) {
        const bone = new THREE.Mesh(boneGeo, matWall);
        const ang = (b / 4) * Math.PI + 0.4;
        bone.position.set(Math.cos(ang) * 0.28, 0.14, Math.sin(ang) * 0.28);
        bone.rotation.set(Math.PI / 2 - 0.2, ang, 0.2);
        attachCelOutline(bone, p.wallStone, 1.6);
        pile.add(bone);
      }
      pile.add(skull);
      group.add(pile);
      addContactShadow(obs.x, obs.z, obs.radius * 0.85);
    } else if (obs.kind === 'candelabra') {
      const cand = new THREE.Group();
      cand.position.set(obs.x, 0, obs.z);

      const standGeo = makeFlatShaded(new THREE.CylinderGeometry(0.12, 0.34, 1.45, 6));
      const armGeo = makeFlatShaded(new THREE.BoxGeometry(0.92, 0.1, 0.1));
      const candleGeo = makeFlatShaded(new THREE.CylinderGeometry(0.08, 0.08, 0.28, 6));
      const flameGeo = makeFlatShaded(new THREE.OctahedronGeometry(0.14, 0));
      disposables.push(standGeo, armGeo, candleGeo, flameGeo);

      const stand = new THREE.Mesh(standGeo, matTrim);
      stand.position.y = 0.725;
      stand.castShadow = true;
      attachCelOutline(stand, p.trimWoodOrMetal, 2.0);
      const arm = new THREE.Mesh(armGeo, matTrim);
      arm.position.y = 1.42;
      attachCelOutline(arm, p.trimWoodOrMetal, 1.8);
      cand.add(stand, arm);

      for (const ox of [-0.38, 0, 0.38]) {
        const c = new THREE.Mesh(candleGeo, matWall);
        c.position.set(ox, 1.58, 0);
        attachCelOutline(c, p.wallStone, 1.5);
        const f = new THREE.Mesh(flameGeo, matAccent);
        f.position.set(ox, 1.82, 0);
        f.name = 'brazierFlame';
        attachCelOutline(f, p.accent, 1.4);
        cand.add(c, f);
      }
      const candleLight = new THREE.PointLight(0xffb347, 1.4, 7.5, 1.6);
      candleLight.position.set(0, 1.9, 0);
      cand.add(candleLight);
      group.add(cand);
      addContactShadow(obs.x, obs.z, obs.radius);
    } else if (obs.kind === 'cobweb') {
      const web = new THREE.Group();
      web.position.set(obs.x, 0, obs.z);
      const webGeo = makeFlatShaded(new THREE.ConeGeometry(0.7, 1.4, 4, 1, true));
      const webMat = new THREE.MeshBasicMaterial({
        color: 0xd9d4e3,
        wireframe: true,
        transparent: true,
        opacity: 0.55,
      });
      disposables.push(webGeo, webMat);
      const mesh = new THREE.Mesh(webGeo, webMat);
      mesh.position.y = 1.2;
      mesh.rotation.z = 0.4;
      web.add(mesh);
      group.add(web);
    } else if (obs.kind === 'grave_mound') {
      const mound = new THREE.Group();
      mound.position.set(obs.x, 0, obs.z);
      if (obs.destructible) destructibleMeshes.set(obs.id, mound);

      const dirtGeo = makeFlatShaded(new THREE.DodecahedronGeometry(0.85, 0));
      const stoneGeo = makeFlatShaded(new THREE.BoxGeometry(0.55, 0.85, 0.22));
      const skullGeo = makeFlatShaded(new THREE.DodecahedronGeometry(0.24, 0));
      disposables.push(dirtGeo, stoneGeo, skullGeo);

      const dirt = new THREE.Mesh(dirtGeo, matMortar);
      dirt.scale.set(1.1, 0.45, 1.1);
      dirt.position.y = 0.2;
      dirt.castShadow = true;
      attachCelOutline(dirt, p.earthOrMortar, 2.0);

      const stone = new THREE.Mesh(stoneGeo, matWall);
      stone.position.set(0, 0.65, -0.38);
      stone.rotation.x = -0.15;
      attachCelOutline(stone, p.wallStone, 1.8);

      const skull = new THREE.Mesh(skullGeo, matAccent);
      skull.position.set(0.15, 0.48, 0.15);
      attachCelOutline(skull, p.accent, 1.6);

      mound.add(dirt, stone, skull);
      group.add(mound);
      addContactShadow(obs.x, obs.z, obs.radius);
    } else if (obs.kind === 'basalt_column') {
      const col = new THREE.Group();
      col.position.set(obs.x, 0, obs.z);
      const hexGeo = makeFlatShaded(new THREE.CylinderGeometry(obs.radius * 0.72, obs.radius * 0.85, obs.height, 6));
      const sideGeo = makeFlatShaded(new THREE.CylinderGeometry(obs.radius * 0.42, obs.radius * 0.5, obs.height * 0.55, 6));
      disposables.push(hexGeo, sideGeo);
      const mainCol = new THREE.Mesh(hexGeo, matWall);
      mainCol.position.y = obs.height * 0.5;
      mainCol.castShadow = true;
      attachCelOutline(mainCol, p.wallStone, 2.2);
      const sideCol = new THREE.Mesh(sideGeo, matMortar);
      sideCol.position.set(obs.radius * 0.45, obs.height * 0.275, obs.radius * 0.3);
      sideCol.castShadow = true;
      attachCelOutline(sideCol, p.earthOrMortar, 2.0);
      col.add(mainCol, sideCol);
      group.add(col);
      addContactShadow(obs.x, obs.z, obs.radius);
    } else if (obs.kind === 'forge_anvil') {
      const anvil = new THREE.Group();
      anvil.position.set(obs.x, 0, obs.z);
      const baseGeo = makeFlatShaded(new THREE.BoxGeometry(1.15, 0.45, 0.75));
      const waistGeo = makeFlatShaded(new THREE.BoxGeometry(0.68, 0.4, 0.5));
      const topGeo = makeFlatShaded(new THREE.BoxGeometry(1.38, 0.34, 0.68));
      const hornGeo = makeFlatShaded(new THREE.ConeGeometry(0.24, 0.55, 5));
      hornGeo.rotateZ(-Math.PI / 2);
      disposables.push(baseGeo, waistGeo, topGeo, hornGeo);
      const b = new THREE.Mesh(baseGeo, matMortar);
      b.position.y = 0.225;
      attachCelOutline(b, p.earthOrMortar, 2.0);
      const w = new THREE.Mesh(waistGeo, matWall);
      w.position.y = 0.65;
      attachCelOutline(w, p.wallStone, 2.0);
      const t = new THREE.Mesh(topGeo, matTrim);
      t.position.y = 1.02;
      t.castShadow = true;
      attachCelOutline(t, p.trimWoodOrMetal, 2.0);
      const h = new THREE.Mesh(hornGeo, matTrim);
      h.position.set(0.85, 1.02, 0);
      attachCelOutline(h, p.trimWoodOrMetal, 1.8);
      anvil.add(b, w, t, h);
      group.add(anvil);
      addContactShadow(obs.x, obs.z, obs.radius);
    } else if (obs.kind === 'hanging_chain') {
      const chain = new THREE.Group();
      chain.position.set(obs.x, 0, obs.z);
      const linkGeo = makeFlatShaded(new THREE.BoxGeometry(0.18, 0.34, 0.12));
      disposables.push(linkGeo);
      for (let l = 0; l < 5; l++) {
        const link = new THREE.Mesh(linkGeo, matTrim);
        link.position.y = 1.1 + l * 0.38;
        link.rotation.y = l % 2 === 0 ? 0 : Math.PI / 2;
        attachCelOutline(link, p.trimWoodOrMetal, 1.6);
        chain.add(link);
      }
      group.add(chain);
    } else if (obs.kind === 'obsidian_shard') {
      const shard = new THREE.Group();
      shard.position.set(obs.x, 0, obs.z);
      const shardGeo = makeFlatShaded(new THREE.ConeGeometry(obs.radius * 0.68, obs.height, 5));
      disposables.push(shardGeo);
      const m = new THREE.Mesh(shardGeo, matMortar);
      m.position.y = obs.height * 0.5;
      m.rotation.z = 0.14;
      m.castShadow = true;
      attachCelOutline(m, '#2B1F2E', 2.2);
      shard.add(m);
      group.add(shard);
      addContactShadow(obs.x, obs.z, obs.radius * 0.9);
    } else if (obs.kind === 'slag_pile') {
      const slag = new THREE.Group();
      slag.position.set(obs.x, 0, obs.z);
      if (obs.destructible) destructibleMeshes.set(obs.id, slag);
      const rockGeo = makeFlatShaded(new THREE.DodecahedronGeometry(obs.radius * 0.72, 0));
      const emberGeo = makeFlatShaded(new THREE.OctahedronGeometry(0.24, 0));
      disposables.push(rockGeo, emberGeo);
      const r1 = new THREE.Mesh(rockGeo, matMortar);
      r1.scale.set(1.2, 0.65, 1.1);
      r1.position.y = 0.32;
      attachCelOutline(r1, p.earthOrMortar, 2.0);
      const e1 = new THREE.Mesh(emberGeo, matAccent);
      e1.position.set(0.18, 0.55, 0.1);
      attachCelOutline(e1, p.accent, 1.6);
      slag.add(r1, e1);
      group.add(slag);
      addContactShadow(obs.x, obs.z, obs.radius);
    }
  }

  // 4b. Split-level dais visual (for split_level_ledge layout)
  if (room.layoutId === 'split_level_ledge') {
    const daisGeo = makeFlatShaded(new THREE.BoxGeometry(8.2, 0.24, 5.2));
    disposables.push(daisGeo);
    const daisMesh = new THREE.Mesh(daisGeo, matFloorAlt);
    daisMesh.position.set(0, 0.08, -1.2);
    daisMesh.receiveShadow = true;
    attachCelOutline(daisMesh, p.floorSecondary, 1.8);
    group.add(daisMesh);
  }

  // 4c. Room Hazards (pit, bog_water, poison_spore, thorn_vines)
  interface HazardVisualEntry {
    id: string;
    kind: string;
    spikesGroup?: THREE.Group;
    telegraphRing?: THREE.Mesh;
    telegraphMat?: THREE.MeshBasicMaterial;
    poolMesh?: THREE.Mesh;
  }
  const hazardVisuals = new Map<string, HazardVisualEntry>();
  const discGeo = new THREE.CircleGeometry(1, 20);
  discGeo.rotateX(-Math.PI / 2);
  const ringEdgeGeo = new THREE.RingGeometry(0.88, 1.0, 24);
  ringEdgeGeo.rotateX(-Math.PI / 2);
  const spikeGeo = makeFlatShaded(new THREE.ConeGeometry(0.16, 0.72, 5));
  const matPit = new THREE.MeshBasicMaterial({ color: 0x111815 });
  const matBog = new THREE.MeshBasicMaterial({
    color: 0x2c5c5a,
    transparent: true,
    opacity: 0.78,
  });
  const matSpore = new THREE.MeshBasicMaterial({
    color: 0x6dd642,
    transparent: true,
    opacity: 0.52,
  });
  const matSporeEdge = new THREE.MeshBasicMaterial({
    color: 0x9eff5a,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.9,
  });
  const matThorn = createToonMaterial({
    color: '#6A4236',
    shadowTint: p.shadowTint,
  });
  // Cheap scrolling flow lava shader (constant flow direction, no swirl, off bloom layer)
  const lavaUniforms = {
    uTime: { value: 0 },
  };
  const matLavaFlow = new THREE.ShaderMaterial({
    uniforms: lavaUniforms,
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      varying vec2 vUv;
      void main() {
        vec2 flow = vec2(vUv.x * 3.0 - uTime * 0.42, vUv.y * 3.0 + sin(vUv.x * 6.0 + uTime * 1.4) * 0.12);
        float band = 0.5 + 0.5 * sin(flow.x * 5.0 + sin(flow.y * 4.0));
        vec3 baseLava = vec3(0.84, 0.25, 0.06);
        vec3 hotLava = vec3(0.98, 0.56, 0.12);
        vec3 col = mix(baseLava, hotLava, step(0.55, band) * 0.75 + band * 0.25);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  disposables.push(discGeo, ringEdgeGeo, spikeGeo, matPit, matBog, matSpore, matSporeEdge, matThorn, matLavaFlow);

  const addHazardVisual = (hz: { id: string; kind: string; x: number; z: number; radius: number }) => {
    if (hazardVisuals.has(hz.id)) return;
    if (hz.kind === 'pit') {
      const pit = new THREE.Mesh(discGeo, matPit);
      pit.position.set(hz.x, 0.03, hz.z);
      pit.scale.setScalar(hz.radius);
      const rim = new THREE.Mesh(ringEdgeGeo, matWall);
      rim.position.set(hz.x, 0.04, hz.z);
      rim.scale.setScalar(hz.radius * 1.05);
      group.add(pit, rim);
      hazardVisuals.set(hz.id, { id: hz.id, kind: hz.kind });
    } else if (hz.kind === 'bog_water') {
      const bog = new THREE.Mesh(discGeo, matBog);
      bog.position.set(hz.x, 0.03, hz.z);
      bog.scale.setScalar(hz.radius);
      const edge = new THREE.Mesh(ringEdgeGeo, matTrim);
      edge.position.set(hz.x, 0.035, hz.z);
      edge.scale.setScalar(hz.radius);
      group.add(bog, edge);
      hazardVisuals.set(hz.id, { id: hz.id, kind: hz.kind, poolMesh: bog });
    } else if (hz.kind === 'poison_spore') {
      const pool = new THREE.Mesh(discGeo, matSpore);
      pool.position.set(hz.x, 0.035, hz.z);
      pool.scale.setScalar(hz.radius);
      const edge = new THREE.Mesh(ringEdgeGeo, matSporeEdge);
      edge.position.set(hz.x, 0.045, hz.z);
      edge.scale.setScalar(hz.radius);
      group.add(pool, edge);
      hazardVisuals.set(hz.id, { id: hz.id, kind: hz.kind, poolMesh: pool });
    } else if (hz.kind === 'thorn_vines' || hz.kind === 'spike_floor') {
      const base = new THREE.Mesh(discGeo, matMortar);
      base.position.set(hz.x, 0.03, hz.z);
      base.scale.setScalar(hz.radius);
      const tMat = new THREE.MeshBasicMaterial({
        color: 0xff2e7e,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.0,
      });
      disposables.push(tMat);
      const tRing = new THREE.Mesh(ringEdgeGeo, tMat);
      tRing.position.set(hz.x, 0.05, hz.z);
      tRing.scale.setScalar(hz.radius);

      const spikesGroup = new THREE.Group();
      spikesGroup.position.set(hz.x, 0, hz.z);
      const spikeMat = hz.kind === 'spike_floor' ? matWall : matThorn;
      const spikeOut = hz.kind === 'spike_floor' ? p.wallStone : '#6A4236';
      for (let s = 0; s < 5; s++) {
        const ang = (s / 5) * Math.PI * 2;
        const rOff = s === 0 ? 0 : hz.radius * 0.48;
        const sp = new THREE.Mesh(spikeGeo, spikeMat);
        sp.position.set(Math.cos(ang) * rOff, 0.32, Math.sin(ang) * rOff);
        attachCelOutline(sp, spikeOut, 1.6);
        spikesGroup.add(sp);
      }
      spikesGroup.scale.set(1, 0.12, 1);
      group.add(base, tRing, spikesGroup);
      hazardVisuals.set(hz.id, {
        id: hz.id,
        kind: hz.kind,
        spikesGroup,
        telegraphRing: tRing,
        telegraphMat: tMat,
      });
    } else if (hz.kind === 'collapsing_tile') {
      const pit = new THREE.Mesh(discGeo, matPit);
      pit.position.set(hz.x, 0.025, hz.z);
      pit.scale.setScalar(hz.radius * 0.96);

      const slabGeo = makeFlatShaded(new THREE.CylinderGeometry(hz.radius, hz.radius, 0.14, 6));
      disposables.push(slabGeo);
      const slab = new THREE.Mesh(slabGeo, matWall);
      slab.position.set(hz.x, 0.06, hz.z);
      attachCelOutline(slab, p.wallStone, 1.8);

      const tMat = new THREE.MeshBasicMaterial({
        color: 0xff2e7e,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.0,
      });
      disposables.push(tMat);
      const tRing = new THREE.Mesh(ringEdgeGeo, tMat);
      tRing.position.set(hz.x, 0.14, hz.z);
      tRing.scale.setScalar(hz.radius);

      group.add(pit, slab, tRing);
      hazardVisuals.set(hz.id, {
        id: hz.id,
        kind: hz.kind,
        poolMesh: slab,
        telegraphRing: tRing,
        telegraphMat: tMat,
      });
    } else if (hz.kind === 'lava_pool') {
      const lavaDisc = new THREE.Mesh(discGeo, matLavaFlow);
      lavaDisc.position.set(hz.x, 0.032, hz.z);
      lavaDisc.scale.setScalar(hz.radius);
      const crust = new THREE.Mesh(ringEdgeGeo, matMortar);
      crust.position.set(hz.x, 0.04, hz.z);
      crust.scale.setScalar(hz.radius * 1.04);
      const lavaLight = new THREE.PointLight(0xff7a26, 1.35, 8.0, 1.6);
      lavaLight.position.set(hz.x, 1.2, hz.z);
      group.add(lavaDisc, crust, lavaLight);
      hazardVisuals.set(hz.id, { id: hz.id, kind: hz.kind, poolMesh: lavaDisc });
    } else if (hz.kind === 'geyser') {
      const vent = new THREE.Mesh(discGeo, matMortar);
      vent.position.set(hz.x, 0.03, hz.z);
      vent.scale.setScalar(hz.radius * 0.85);
      const tMat = new THREE.MeshBasicMaterial({
        color: 0xff2e7e,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.0,
      });
      disposables.push(tMat);
      const tRing = new THREE.Mesh(ringEdgeGeo, tMat);
      tRing.position.set(hz.x, 0.05, hz.z);
      tRing.scale.setScalar(hz.radius);
      const colGeo = makeFlatShaded(new THREE.CylinderGeometry(hz.radius * 0.45, hz.radius * 0.6, 3.2, 7));
      disposables.push(colGeo);
      const colMesh = new THREE.Mesh(colGeo, matAccent);
      colMesh.position.set(hz.x, 1.6, hz.z);
      colMesh.visible = false;
      const gGroup = new THREE.Group();
      gGroup.add(colMesh);
      group.add(vent, tRing, gGroup);
      hazardVisuals.set(hz.id, {
        id: hz.id,
        kind: hz.kind,
        spikesGroup: gGroup,
        telegraphRing: tRing,
        telegraphMat: tMat,
      });
    } else if (hz.kind === 'crumbling_bridge') {
      const bridgeGeo = makeFlatShaded(new THREE.BoxGeometry(hz.radius * 1.9, 0.16, hz.radius * 1.9));
      disposables.push(bridgeGeo);
      const slab = new THREE.Mesh(bridgeGeo, matTrim);
      slab.position.set(hz.x, 0.09, hz.z);
      attachCelOutline(slab, p.trimWoodOrMetal, 1.8);
      const tMat = new THREE.MeshBasicMaterial({
        color: 0xff2e7e,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.0,
      });
      disposables.push(tMat);
      const tRing = new THREE.Mesh(ringEdgeGeo, tMat);
      tRing.position.set(hz.x, 0.18, hz.z);
      tRing.scale.setScalar(hz.radius);
      group.add(slab, tRing);
      hazardVisuals.set(hz.id, {
        id: hz.id,
        kind: hz.kind,
        poolMesh: slab,
        telegraphRing: tRing,
        telegraphMat: tMat,
      });
    } else if (hz.kind === 'rolling_boulder') {
      const boulderGeo = makeFlatShaded(new THREE.DodecahedronGeometry(hz.radius * 0.85, 0));
      disposables.push(boulderGeo);
      const bMesh = new THREE.Mesh(boulderGeo, matWall);
      bMesh.position.set(hz.x, hz.radius * 0.85, hz.z);
      bMesh.castShadow = true;
      attachCelOutline(bMesh, p.wallStone, 2.2);
      const tMat = new THREE.MeshBasicMaterial({
        color: 0xff2e7e,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.0,
      });
      disposables.push(tMat);
      const tRing = new THREE.Mesh(ringEdgeGeo, tMat);
      tRing.position.set(hz.x, 0.05, hz.z);
      tRing.scale.setScalar(hz.radius * 1.15);
      group.add(bMesh, tRing);
      hazardVisuals.set(hz.id, {
        id: hz.id,
        kind: hz.kind,
        poolMesh: bMesh,
        telegraphRing: tRing,
        telegraphMat: tMat,
      });
    }
  };

  for (const hz of room.hazards ?? []) {
    addHazardVisual(hz);
  }

  // 5. Instanced wall-base accent clusters (mushrooms in forest, wax candles in crypt, obsidian/ember in volcano)
  const mushCount = 22;
  const accentStyle =
    getBiome(biome.id)?.wallAccentStyle ??
    (biome.id === 'crypt_catacombs'
      ? 'candle'
      : biome.id === 'volcano_forge'
      ? 'crystal'
      : 'mushroom');
  const isCryptBiome = accentStyle === 'candle';
  const isVolcanoBiome = accentStyle === 'crystal';
  const mushCapGeo = makeFlatShaded(
    isCryptBiome
      ? new THREE.OctahedronGeometry(0.11, 0)
      : isVolcanoBiome
      ? new THREE.OctahedronGeometry(0.16, 0)
      : new THREE.ConeGeometry(0.24, 0.2, 6)
  );
  const mushStemGeo = makeFlatShaded(
    isCryptBiome
      ? new THREE.CylinderGeometry(0.08, 0.1, 0.24, 6)
      : isVolcanoBiome
      ? new THREE.ConeGeometry(0.18, 0.34, 5)
      : new THREE.CylinderGeometry(0.07, 0.1, 0.18, 6)
  );
  disposables.push(mushCapGeo, mushStemGeo);
  const mushInst = new THREE.InstancedMesh(mushCapGeo, matAccent, mushCount);
  const mushStemInst = new THREE.InstancedMesh(mushStemGeo, matWall, mushCount);
  for (let i = 0; i < mushCount; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const x = side * (room.halfWidth - 0.55 - rng() * 0.85);
    const z = (rng() - 0.5) * (room.halfDepth * 1.75);
    const s = 0.7 + rng() * 0.55;
    const tiltX = (rng() - 0.5) * 0.18;
    const yaw = rng() * Math.PI * 2;
    const tiltZ = (rng() - 0.5) * 0.18;

    _dummy.position.set(x, 0.09 * s, z);
    _dummy.rotation.set(tiltX, yaw, tiltZ);
    _dummy.scale.setScalar(s);
    _dummy.updateMatrix();
    mushStemInst.setMatrixAt(i, _dummy.matrix);

    _dummy.position.set(x, 0.21 * s, z);
    _dummy.updateMatrix();
    mushInst.setMatrixAt(i, _dummy.matrix);
  }
  mushStemInst.instanceMatrix.needsUpdate = true;
  mushStemInst.computeBoundingSphere();
  mushInst.instanceMatrix.needsUpdate = true;
  mushInst.computeBoundingSphere();
  group.add(mushStemInst, mushInst);

  // 6. Ambient drifting forest spore motes (single InstancedMesh, zero per-frame alloc)
  const moteCount = 22;
  const moteGeo = new THREE.OctahedronGeometry(0.08, 0);
  const moteMat = new THREE.MeshBasicMaterial({ color: p.accent });
  disposables.push(moteGeo, moteMat);
  const motes = new THREE.InstancedMesh(moteGeo, moteMat, moteCount);
  motes.frustumCulled = false;

  const moteSeeds: { bx: number; by: number; bz: number; speed: number; phase: number }[] = [];
  for (let i = 0; i < moteCount; i++) {
    moteSeeds.push({
      bx: (rng() - 0.5) * room.halfWidth * 1.7,
      by: 0.7 + rng() * 2.4,
      bz: (rng() - 0.5) * room.halfDepth * 1.7,
      speed: 0.6 + rng() * 0.9,
      phase: rng() * Math.PI * 2,
    });
  }
  group.add(motes);

  // 7. Weapon Rack Pedestals (for weaponPickups in room)
  const pedestalBaseGeo = makeFlatShaded(new THREE.CylinderGeometry(0.55, 0.68, 0.42, 8));
  const pedestalRingGeo = new THREE.RingGeometry(0.66, 0.78, 24);
  pedestalRingGeo.rotateX(-Math.PI / 2);
  disposables.push(pedestalBaseGeo, pedestalRingGeo);

  interface RackVisual {
    id: string;
    weaponId: string;
    holder: THREE.Group;
    ring: THREE.Mesh;
    ringMat: THREE.MeshBasicMaterial;
    weaponGroup: THREE.Group;
    weaponAsset: { dispose: () => void };
  }
  const rackVisuals = new Map<string, RackVisual>();

  const buildRackWeaponVisual = (id: string, weaponId: string, x: number, z: number) => {
    const ped = new THREE.Group();
    ped.position.set(x, 0, z);

    const base = new THREE.Mesh(pedestalBaseGeo, matWall);
    base.position.y = 0.21;
    base.castShadow = true;
    base.receiveShadow = true;
    attachCelOutline(base, p.wallStone, 1.9);

    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xfff3d1,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    });
    disposables.push(ringMat);
    const ring = new THREE.Mesh(pedestalRingGeo, ringMat);
    ring.position.y = 0.04;

    const weaponAsset = buildProceduralWeaponMesh(weaponId, p.shadowTint);
    const weaponHolder = new THREE.Group();
    weaponHolder.position.y = 0.92;
    weaponHolder.rotation.z = -0.35;
    weaponHolder.add(weaponAsset.group);

    ped.add(base, ring, weaponHolder);
    group.add(ped);
    addContactShadow(x, z, 0.72);

    const rv: RackVisual = {
      id,
      weaponId,
      holder: ped,
      ring,
      ringMat,
      weaponGroup: weaponHolder,
      weaponAsset,
    };
    rackVisuals.set(id, rv);
  };

  for (const wp of room.weaponPickups ?? []) {
    buildRackWeaponVisual(wp.id, wp.weaponId, wp.x, wp.z);
  }

  // 8. Hero Preview Pedestal (used during Character Select turntable)
  const heroPedestalGroup = new THREE.Group();
  const heroPedGeo = makeFlatShaded(new THREE.CylinderGeometry(1.15, 1.35, 0.46, 10));
  const heroPedTrimGeo = makeFlatShaded(new THREE.CylinderGeometry(1.02, 1.15, 0.14, 10));
  disposables.push(heroPedGeo, heroPedTrimGeo);
  const heroPedMesh = new THREE.Mesh(heroPedGeo, matWall);
  heroPedMesh.position.y = 0.23;
  attachCelOutline(heroPedMesh, p.wallStone, 2.2);
  const heroPedTrim = new THREE.Mesh(heroPedTrimGeo, matAccent);
  heroPedTrim.position.y = 0.46;
  attachCelOutline(heroPedTrim, p.accent, 1.8);
  heroPedestalGroup.add(heroPedMesh, heroPedTrim);
  heroPedestalGroup.visible = false;
  group.add(heroPedestalGroup);

  // 8b. Exit Portal (for Dungeon 1/2 final rooms and Hub)
  let exitPortalGroup: THREE.Group | null = null;
  if (room.hasExitPortal) {
    exitPortalGroup = new THREE.Group();
    const portalZ =
      room.roomType === 'hub' || room.roomType === 'lobby' ? -room.halfDepth + 0.9 : 0;
    const portalX = 0;
    exitPortalGroup.position.set(portalX, 0, portalZ);

    const portalRingGeo = new THREE.RingGeometry(0.95, 1.35, 24);
    portalRingGeo.rotateX(-Math.PI / 2);
    const portalCoreGeo = makeFlatShaded(new THREE.OctahedronGeometry(0.55, 0));
    const portalMat = new THREE.MeshBasicMaterial({
      color: 0x3ce09b,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.88,
    });
    const portalCoreMat = createToonMaterial({
      color: '#3CE09B',
      shadowTint: p.shadowTint,
      emissive: '#3CE09B',
      emissiveIntensity: 0.65,
    });
    disposables.push(portalRingGeo, portalCoreGeo, portalMat, portalCoreMat);

    const ring = new THREE.Mesh(portalRingGeo, portalMat);
    ring.position.y = 0.06;
    const core = new THREE.Mesh(portalCoreGeo, portalCoreMat);
    core.position.y = 1.45;
    core.name = 'shrineCrystal';
    attachCelOutline(core, '#3CE09B', 2.0);
    exitPortalGroup.add(ring, core);
    exitPortalGroup.visible = !room.isCombatRoom && !room.isBossArena;
    group.add(exitPortalGroup);
  }

  // 8c. Boss Room Crown Archway (North end of Bramble Throne)
  if (room.isBossArena) {
    const bossArch = new THREE.Group();
    bossArch.position.set(0, 0, -room.halfDepth + 0.55);
    const postGeo = makeFlatShaded(new THREE.BoxGeometry(0.75, 3.4, 0.75));
    const lintelGeo = makeFlatShaded(new THREE.BoxGeometry(5.6, 0.65, 0.85));
    disposables.push(postGeo, lintelGeo);

    const leftPost = new THREE.Mesh(postGeo, matWall);
    leftPost.position.set(-2.3, 1.7, 0);
    attachCelOutline(leftPost, p.wallStone, 2.2);
    const rightPost = new THREE.Mesh(postGeo, matWall);
    rightPost.position.set(2.3, 1.7, 0);
    attachCelOutline(rightPost, p.wallStone, 2.2);
    const lintel = new THREE.Mesh(lintelGeo, matWall);
    lintel.position.set(0, 3.5, 0);
    attachCelOutline(lintel, p.wallStone, 2.2);

    bossArch.add(leftPost, rightPost, lintel);
    group.add(bossArch);
  }

  // 8d. Lobby Hub Rug & Hero NPCs (unlocked + locked "?" silhouettes)
  const lobbyHeroMeshes: {
    id: string;
    unlocked: boolean;
    group: THREE.Group;
    baseY: number;
  }[] = [];
  if (room.roomType === 'lobby') {
    const rugGeo = makeFlatShaded(new THREE.BoxGeometry(6.8, 0.06, 4.8));
    const rugMat = createToonMaterial({ color: '#A6463B', shadowTint: p.shadowTint });
    const rugTrimGeo = makeFlatShaded(new THREE.BoxGeometry(7.2, 0.04, 5.2));
    const rugTrimMat = createToonMaterial({ color: '#E0A43B', shadowTint: p.shadowTint });
    disposables.push(rugGeo, rugMat, rugTrimGeo, rugTrimMat);
    const rugTrim = new THREE.Mesh(rugTrimGeo, rugTrimMat);
    rugTrim.position.set(0, 0.025, 0);
    const rug = new THREE.Mesh(rugGeo, rugMat);
    rug.position.set(0, 0.045, 0);
    group.add(rugTrim, rug);

    const npcBodyGeo = makeFlatShaded(new THREE.CylinderGeometry(0.36, 0.44, 0.85, 8));
    const npcHeadGeo = makeFlatShaded(new THREE.DodecahedronGeometry(0.4, 0));
    disposables.push(npcBodyGeo, npcHeadGeo);

    for (const slot of LOBBY_HERO_SLOTS) {
      const hg = new THREE.Group();
      hg.position.set(slot.x, 0, slot.z);
      const npcMat = createToonMaterial({
        color: slot.unlocked ? slot.accentHex : '#26201D',
        shadowTint: p.shadowTint,
        isActor: slot.unlocked,
      });
      const headMat = createToonMaterial({
        color: slot.unlocked ? '#F5C49E' : '#26201D',
        shadowTint: p.shadowTint,
        isActor: slot.unlocked,
      });
      disposables.push(npcMat, headMat);

      const body = new THREE.Mesh(npcBodyGeo, npcMat);
      body.position.y = 0.55;
      body.castShadow = true;
      attachCelOutline(body, slot.unlocked ? slot.accentHex : '#14100D', 2.0);

      const head = new THREE.Mesh(npcHeadGeo, headMat);
      head.position.y = 1.25;
      head.castShadow = true;
      attachCelOutline(head, slot.unlocked ? '#F5C49E' : '#14100D', 2.0);

      hg.add(body, head);
      group.add(hg);
      addContactShadow(slot.x, slot.z, 0.55);
      lobbyHeroMeshes.push({ id: slot.id, unlocked: slot.unlocked, group: hg, baseY: 0 });
    }
  }

  // 9. Pooled Spawn Poof Telegraph Rings (12 slots)
  const poofGeo = new THREE.RingGeometry(0.55, 0.82, 20);
  poofGeo.rotateX(-Math.PI / 2);
  const poofGemGeo = makeFlatShaded(new THREE.OctahedronGeometry(0.24, 0));
  disposables.push(poofGeo, poofGemGeo);

  const poofPool: { group: THREE.Group; ring: THREE.Mesh; gem: THREE.Mesh; mat: THREE.MeshBasicMaterial }[] = [];
  for (let i = 0; i < 12; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: 0xff2e7e,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    disposables.push(mat);
    const pg = new THREE.Group();
    const ring = new THREE.Mesh(poofGeo, mat);
    ring.position.y = 0.05;
    const gem = new THREE.Mesh(poofGemGeo, mat);
    gem.position.y = 0.55;
    pg.add(ring, gem);
    pg.visible = false;
    group.add(pg);
    poofPool.push({ group: pg, ring, gem, mat });
  }

  // 10. Pooled Arena Reward Pickup Meshes (16 slots: coin / energy_orb / heal_orb)
  const coinGeo = makeFlatShaded(new THREE.CylinderGeometry(0.26, 0.26, 0.1, 8));
  coinGeo.rotateX(Math.PI / 2);
  const orbGeo = makeFlatShaded(new THREE.OctahedronGeometry(0.26, 0));
  const matCoin = createToonMaterial({
    color: '#FFE066',
    shadowTint: p.shadowTint,
    emissive: '#F4B43A',
    emissiveIntensity: 0.35,
  });
  const matEnergyOrb = createToonMaterial({
    color: '#4CE8FF',
    shadowTint: p.shadowTint,
    emissive: '#4CE8FF',
    emissiveIntensity: 0.45,
  });
  const matHealOrb = createToonMaterial({
    color: '#6DFF9C',
    shadowTint: p.shadowTint,
    emissive: '#56FF8C',
    emissiveIntensity: 0.4,
  });
  disposables.push(coinGeo, orbGeo, matCoin, matEnergyOrb, matHealOrb);

  const pickupPool: THREE.Mesh[] = [];
  for (let i = 0; i < 16; i++) {
    const mesh = new THREE.Mesh(orbGeo, matCoin);
    mesh.visible = false;
    mesh.castShadow = true;
    attachCelOutline(mesh, '#241B19', 1.8);
    group.add(mesh);
    pickupPool.push(mesh);
  }

  let gateTargetLocked = Boolean(room.isCombatRoom);
  let gateProgress = gateTargetLocked ? 1 : 0;

  const animatedNodes: THREE.Object3D[] = [];
  group.traverse((obj) => {
    if (obj.name === 'shrineCrystal' || obj.name === 'brazierFlame') {
      animatedNodes.push(obj);
    }
  });

  return {
    group,
    setGatesLocked(locked: boolean) {
      gateTargetLocked = locked;
      if (exitPortalGroup) {
        exitPortalGroup.visible = !locked;
      }
    },
    updateAmbient(elapsedReal: number, dt = 0.016) {
      lavaUniforms.uTime.value = elapsedReal;
      const target = gateTargetLocked ? 1 : 0;
      gateProgress += (target - gateProgress) * (1 - Math.exp(-10 * dt));
      for (const g of gates) {
        g.gateGroup.visible = gateProgress > 0.03;
        g.gateGroup.position.y = g.openY + (g.closedY - g.openY) * gateProgress;
        g.lockSigilMat.color.setHex(gateTargetLocked ? 0xff2e7e : 0x56ff8c);
      }

      for (let i = 0; i < animatedNodes.length; i++) {
        const node = animatedNodes[i];
        if (node.name === 'shrineCrystal') {
          node.position.y = 1.95 + Math.sin(elapsedReal * 2.2) * 0.14;
          node.rotation.y = elapsedReal * 0.85;
        } else {
          const pulse = 1 + Math.sin(elapsedReal * 6.5 + i * 1.7) * 0.12;
          node.scale.set(0.85 * pulse, 1.35 * (2 - pulse), 0.85 * pulse);
          node.rotation.y = elapsedReal * 1.4;
        }
      }

      let rIdx = 0;
      for (const rv of rackVisuals.values()) {
        if (!rv.weaponGroup.visible) continue;
        rv.weaponGroup.position.y = 0.92 + Math.sin(elapsedReal * 2.8 + rIdx) * 0.1;
        rv.weaponGroup.rotation.y = elapsedReal * 1.35 + rIdx;
        rIdx++;
      }

      for (let i = 0; i < moteCount; i++) {
        const m = moteSeeds[i];
        const t = elapsedReal * m.speed + m.phase;
        _dummy.position.set(
          m.bx + Math.sin(t) * 0.45,
          m.by + Math.sin(t * 1.3) * 0.3,
          m.bz + Math.cos(t * 0.8) * 0.45
        );
        _dummy.rotation.set(t, t * 0.7, 0);
        const s = 0.75 + 0.35 * Math.sin(t * 2.1);
        _dummy.scale.setScalar(s);
        _dummy.updateMatrix();
        motes.setMatrixAt(i, _dummy.matrix);
      }
      motes.instanceMatrix.needsUpdate = true;
    },
    syncWeaponPickups(pickups: readonly RoomWeaponPickupState[], nearestId: string | null) {
      const byId = new Map<string, RoomWeaponPickupState>();
      for (const pk of pickups) byId.set(pk.id, pk);

      for (const [id, rv] of rackVisuals.entries()) {
        const live = byId.get(id);
        if (!live) {
          rv.weaponGroup.visible = false;
          rv.ring.visible = false;
          continue;
        }
        rv.weaponGroup.visible = true;
        rv.ring.visible = true;
        if (live.weaponId !== rv.weaponId) {
          rv.weaponGroup.clear();
          rv.weaponAsset.dispose();
          const fresh = buildProceduralWeaponMesh(live.weaponId, p.shadowTint);
          rv.weaponGroup.add(fresh.group);
          rv.weaponAsset = fresh;
          rv.weaponId = live.weaponId;
        }
        const isNear = id === nearestId;
        rv.ringMat.color.setHex(isNear ? 0x56ff8c : 0xfff3d1);
        rv.ringMat.opacity = isNear ? 0.92 : 0.4;
        rv.ring.scale.setScalar(isNear ? 1.18 : 1.0);
      }
    },
    syncPendingSpawns(spawns: readonly PendingEnemySpawn[], elapsedReal: number) {
      for (let i = 0; i < poofPool.length; i++) {
        const slot = poofPool[i];
        if (i >= spawns.length) {
          slot.group.visible = false;
          continue;
        }
        const sp = spawns[i];
        const frac = 1 - Math.max(0, sp.delayRemainingSec / Math.max(0.05, sp.maxDelaySec));
        slot.group.visible = true;
        slot.group.position.set(sp.x, 0, sp.z);
        slot.ring.scale.setScalar(0.55 + frac * 0.75);
        slot.gem.position.y = 0.3 + Math.sin(frac * Math.PI) * 0.75;
        slot.gem.rotation.y = elapsedReal * 9;
        slot.mat.color.setHex(frac > 0.75 ? 0xffe66d : 0xff2e7e);
        slot.mat.opacity = 0.55 + frac * 0.4;
      }
    },
    syncPickups(pickups: readonly PickupDropSimState[], elapsedReal: number) {
      for (let i = 0; i < pickupPool.length; i++) {
        const mesh = pickupPool[i];
        if (i >= pickups.length) {
          mesh.visible = false;
          continue;
        }
        const pk = pickups[i];
        mesh.visible = true;
        const bob = Math.sin(elapsedReal * 5.2 + i) * 0.1;
        mesh.position.set(pk.x, 0.46 + bob, pk.z);
        mesh.rotation.y = elapsedReal * 3.4 + i;
        if (pk.kind === 'coin') {
          if (mesh.geometry !== coinGeo) mesh.geometry = coinGeo;
          mesh.material = matCoin;
        } else {
          if (mesh.geometry !== orbGeo) mesh.geometry = orbGeo;
          mesh.material = pk.kind === 'energy_orb' ? matEnergyOrb : matHealOrb;
        }
      }
    },
    syncDestructibles(destructibles: readonly DestructibleSimState[]) {
      for (const ds of destructibles) {
        const g = destructibleMeshes.get(ds.id);
        if (!g) continue;
        g.visible = !ds.broken;
        if (!ds.broken) {
          const s = ds.hitFlashTimer > 0 ? 1.08 : 1.0;
          g.scale.set(s, ds.hitFlashTimer > 0 ? 0.92 : 1.0, s);
        }
      }
    },
    syncHazards(hazards: readonly HazardSimState[], elapsedReal: number) {
      for (const h of hazards) {
        if (!hazardVisuals.has(h.id)) {
          addHazardVisual(h);
        }
        const hv = hazardVisuals.get(h.id);
        if (!hv) continue;
        if ((hv.kind === 'thorn_vines' || hv.kind === 'spike_floor') && hv.spikesGroup && hv.telegraphMat) {
          if (h.phase === 'active') {
            hv.spikesGroup.scale.set(1, 1.0, 1);
            hv.telegraphMat.opacity = 0.85;
          } else if (h.phase === 'telegraph') {
            hv.spikesGroup.scale.set(1, 0.25, 1);
            hv.telegraphMat.opacity = 0.45 + 0.45 * Math.sin(elapsedReal * 24);
          } else {
            hv.spikesGroup.scale.set(1, 0.1, 1);
            hv.telegraphMat.opacity = 0.0;
          }
        } else if (hv.kind === 'collapsing_tile' && hv.poolMesh && hv.telegraphMat) {
          if (h.phase === 'active') {
            hv.poolMesh.visible = false;
            hv.telegraphMat.opacity = 0.0;
          } else if (h.phase === 'telegraph') {
            hv.poolMesh.visible = true;
            hv.poolMesh.position.y = 0.03 + Math.sin(elapsedReal * 45) * 0.025;
            hv.telegraphMat.opacity = 0.55 + 0.4 * Math.sin(elapsedReal * 24);
          } else {
            hv.poolMesh.visible = true;
            hv.poolMesh.position.y = 0.06;
            hv.telegraphMat.opacity = 0.0;
          }
        } else if (hv.kind === 'crumbling_bridge' && hv.poolMesh && hv.telegraphMat) {
          if (h.phase === 'active') {
            hv.poolMesh.visible = false;
            hv.telegraphMat.opacity = 0.0;
          } else if (h.phase === 'telegraph') {
            hv.poolMesh.visible = true;
            hv.poolMesh.position.y = 0.06 + Math.sin(elapsedReal * 40) * 0.025;
            hv.telegraphMat.opacity = 0.6 + 0.35 * Math.sin(elapsedReal * 22);
          } else {
            hv.poolMesh.visible = true;
            hv.poolMesh.position.y = 0.09;
            hv.telegraphMat.opacity = 0.0;
          }
        } else if (hv.kind === 'geyser' && hv.spikesGroup && hv.telegraphMat) {
          if (h.phase === 'active') {
            hv.spikesGroup.children[0].visible = true;
            hv.telegraphMat.opacity = 0.85;
          } else if (h.phase === 'telegraph') {
            hv.spikesGroup.children[0].visible = false;
            hv.telegraphMat.opacity = 0.5 + 0.4 * Math.sin(elapsedReal * 22);
          } else {
            hv.spikesGroup.children[0].visible = false;
            hv.telegraphMat.opacity = 0.0;
          }
        } else if (hv.kind === 'rolling_boulder' && hv.poolMesh && hv.telegraphMat) {
          hv.poolMesh.position.set(h.x, h.radius * 0.85, h.z);
          hv.poolMesh.visible = h.phase === 'active';
          if (h.phase === 'active') {
            hv.poolMesh.rotation.z -= 0.14;
            hv.telegraphMat.opacity = 0.0;
          } else if (h.phase === 'telegraph') {
            hv.telegraphMat.opacity = 0.6 + 0.35 * Math.sin(elapsedReal * 20);
          } else {
            hv.telegraphMat.opacity = 0.0;
          }
        } else if (hv.kind === 'lava_pool') {
          // Animated via lavaUniforms.uTime
        } else if (hv.poolMesh) {
          const pulse = 1 + Math.sin(elapsedReal * 3.0) * 0.03;
          hv.poolMesh.scale.setScalar(h.radius * pulse);
        }
      }
    },
    syncLobbyHeroes(activeCharacterId: string, _unlockAll: boolean, elapsedReal: number) {
      for (let i = 0; i < lobbyHeroMeshes.length; i++) {
        const lh = lobbyHeroMeshes[i];
        lh.group.visible = lh.id !== activeCharacterId;
        if (lh.group.visible) {
          lh.group.position.y = Math.sin(elapsedReal * 2.4 + i) * 0.05;
        }
      }
    },
    setPreviewPedestalVisible(visible: boolean, x = 0, z = 4.5) {
      heroPedestalGroup.visible = visible;
      if (visible) heroPedestalGroup.position.set(x, 0, z);
    },
    dispose() {
      for (const rv of rackVisuals.values()) rv.weaponAsset.dispose();
      group.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          if (m.userData?.isOutline) {
            m.geometry?.dispose();
          }
        }
      });
      for (const d of disposables) d.dispose();
    },
  };
}
