import '../content';
import {
  getBiome,
  getBoss,
  getHazard,
  getLevelSpecs,
  getRoom,
  listBiomes,
  listRooms,
  requireRoom,
} from '../content/registry';
import { createSeededRng, hashStringSeed } from '../core/math';
import type { BiomeId } from '../data/biomes';
import { getLevelSpec, type LevelScalingSpec } from '../data/levels';
import type {
  CircleObstacle,
  DoorSide,
  DoorwayDef,
  RoomTemplate,
  RoomType,
} from '../data/rooms';
import { isPointSafeInRoom } from './combat/dash';

export interface DungeonRoomNode {
  id: string;
  gx: number;
  gz: number;
  roomType: RoomType;
  isStart: boolean;
  isFinal: boolean;
  doors: Partial<Record<DoorSide, string>>;
  secretDoors: Partial<Record<DoorSide, boolean>>;
  visited: boolean;
  revealed: boolean;
  cleared: boolean;
  roomSeed: number;
  template: RoomTemplate;
  pickedUpWeaponIds: string[];
  brokenObstacleIds: string[];
  chestOpened: boolean;
  shopPurchasedIndices: number[];
  healUsed: boolean;
}

export interface DungeonGraph {
  dungeonIndex: 1 | 2 | 3;
  biomeId: BiomeId;
  rooms: Record<string, DungeonRoomNode>;
  roomOrder: string[];
  startRoomId: string;
  finalRoomId: string;
}

export interface RunState {
  seedStr: string;
  seedNum: number;
  levelIndex: number;
  biomeId: BiomeId;
  bossId: string;
  scaling: LevelScalingSpec;
  currentDungeonIndex: 1 | 2 | 3;
  inHub: boolean;
  dungeons: [DungeonGraph, DungeonGraph, DungeonGraph];
  hubNode: DungeonRoomNode;
  currentRoomId: string;
  bossGateOpenedByDebug: boolean;
}

const CARDINAL_DIRS: readonly { side: DoorSide; dx: number; dz: number }[] = [
  { side: 'north', dx: 0, dz: -1 },
  { side: 'east', dx: 1, dz: 0 },
  { side: 'south', dx: 0, dz: 1 },
  { side: 'west', dx: -1, dz: 0 },
];

export function getOppositeDoor(side: DoorSide): DoorSide {
  switch (side) {
    case 'north':
      return 'south';
    case 'south':
      return 'north';
    case 'east':
      return 'west';
    case 'west':
      return 'east';
  }
}

export function getDoorFacingAngle(entrySide: DoorSide): number {
  switch (entrySide) {
    case 'south':
      return -Math.PI / 2; // entered from south, face north
    case 'north':
      return Math.PI / 2; // entered from north, face south
    case 'west':
      return 0; // entered from west, face east
    case 'east':
      return Math.PI; // entered from east, face west
  }
}

export function getDoorSpawnPosition(
  room: RoomTemplate,
  entrySide: DoorSide
): { x: number; z: number; facingAngle: number } {
  const inset = 1.65;
  let x = 0;
  let z = 0;
  switch (entrySide) {
    case 'north':
      x = 0;
      z = -room.halfDepth + inset;
      break;
    case 'south':
      x = 0;
      z = room.halfDepth - inset;
      break;
    case 'west':
      x = -room.halfWidth + inset;
      z = 0;
      break;
    case 'east':
      x = room.halfWidth - inset;
      z = 0;
      break;
  }

  // Ensure spawn is never inside an obstacle or hazard
  if (!isPointSafeInRoom(x, z, 0.55, room)) {
    const stepX = entrySide === 'west' ? 0.6 : entrySide === 'east' ? -0.6 : 0;
    const stepZ = entrySide === 'north' ? 0.6 : entrySide === 'south' ? -0.6 : 0;
    for (let i = 1; i <= 5; i++) {
      const cx = x + stepX * i;
      const cz = z + stepZ * i;
      if (isPointSafeInRoom(cx, cz, 0.55, room)) {
        x = cx;
        z = cz;
        break;
      }
    }
  }

  return { x, z, facingAngle: getDoorFacingAngle(entrySide) };
}

const BASE_ROOM_TEMPLATE_IDS: Partial<Record<RoomType, string>> = {
  start: 'dungeon_start_moss',
  boss: 'dungeon_boss_antechamber',
  hub: 'dungeon_hub_sanctuary',
  treasure: 'dungeon_treasure_vault',
  shop: 'dungeon_shop_peddler',
  heal: 'dungeon_heal_spring',
  secret: 'dungeon_secret_alcove',
};

function getCombatTemplatesPool(): RoomTemplate[] {
  return listRooms().filter((r) => Boolean(r.isCombatRoom));
}

function materializeRoomTemplate(
  id: string,
  roomType: RoomType,
  isFinal: boolean,
  dungeonIndex: number,
  biomeId: BiomeId,
  doors: Partial<Record<DoorSide, string>>,
  secretDoors: Partial<Record<DoorSide, boolean>>,
  roomMap: Record<string, { roomType: RoomType }>,
  rng: () => number,
  waveCountOverride?: number
): RoomTemplate {
  const biomeDef = getBiome(biomeId);
  let base: RoomTemplate;
  const fixedTemplateId = BASE_ROOM_TEMPLATE_IDS[roomType];
  if (fixedTemplateId) {
    base = requireRoom(fixedTemplateId);
  } else {
    const pool = getCombatTemplatesPool();
    const packLayouts = biomeDef?.rooms;
    const filtered =
      packLayouts && packLayouts.length > 0
        ? pool.filter((t) => packLayouts.includes(t.id))
        : pool;
    const activePool = filtered.length > 0 ? filtered : pool;
    base = activePool[Math.floor(rng() * activePool.length)];
  }

  const doorways: DoorwayDef[] = [];
  const extraObstacles: CircleObstacle[] = [];
  const secretWallKind = biomeDef?.dungeonRules?.secretWallKind ?? 'crate_cluster';
  for (const dir of CARDINAL_DIRS) {
    const targetId = doors[dir.side];
    if (!targetId) continue;
    const isSec = Boolean(secretDoors[dir.side]);
    doorways.push({
      side: dir.side,
      width: 4.0,
      targetRoomType: roomMap[targetId]?.roomType,
      isSecret: isSec,
    });
    if (isSec) {
      // Place a destructible wall/crate cluster blocking the secret doorway
      const wx = dir.side === 'east' ? base.halfWidth - 0.85 : dir.side === 'west' ? -base.halfWidth + 0.85 : 0;
      const wz = dir.side === 'south' ? base.halfDepth - 0.85 : dir.side === 'north' ? -base.halfDepth + 0.85 : 0;
      extraObstacles.push({
        id: `secret_wall_${dir.side}`,
        kind: secretWallKind,
        x: wx,
        z: wz,
        radius: 1.05,
        height: 1.6,
        destructible: true,
        hp: 25,
      });
    }
  }

  let finalObstacles: CircleObstacle[] =
    extraObstacles.length > 0 ? [...base.obstacles, ...extraObstacles] : [...base.obstacles];
  let finalHazards = base.hazards ? [...base.hazards] : [];

  const rules = biomeDef?.dungeonRules;
  if (rules?.remapObstacle) {
    finalObstacles = finalObstacles.map((o, idx) => rules.remapObstacle!(o, idx, roomType));
  }
  if (rules?.extraObstacles) {
    finalObstacles.push(
      ...rules.extraObstacles({
        id,
        roomType,
        halfWidth: base.halfWidth,
        halfDepth: base.halfDepth,
      })
    );
  }
  if (rules?.remapHazard) {
    finalHazards = finalHazards.map((h, idx) => rules.remapHazard!(h, idx));
  }
  if (finalHazards.length === 0 && rules?.fallbackCombatHazards) {
    finalHazards.push(
      ...rules.fallbackCombatHazards({
        id,
        roomType,
        halfWidth: base.halfWidth,
        halfDepth: base.halfDepth,
      })
    );
  }

  const defaultWaves =
    roomType === 'combat' || roomType === 'elite' ? 1 + Math.floor(rng() * 3) : 0;
  const waveCount = waveCountOverride ?? defaultWaves;
  const isCombat = (roomType === 'combat' || roomType === 'elite' || roomType === 'start') && waveCount > 0;
  const bossTitle =
    biomeDef?.bossTitle ??
    (biomeDef ? getBoss(biomeDef.bossId)?.name : undefined) ??
    biomeDef?.name ??
    'Boss Chamber';
  const titleMap: Partial<Record<RoomType, string>> = {
    start: `D${dungeonIndex} · Entrance`,
    combat: isFinal ? `D${dungeonIndex} · Exit Chamber` : `D${dungeonIndex} · ${base.name}`,
    elite: `D${dungeonIndex} · Elite Trial`,
    boss: `D${dungeonIndex} · ${bossTitle}`,
    treasure: `D${dungeonIndex} · Vault`,
    shop: `D${dungeonIndex} · Peddler`,
    heal: `D${dungeonIndex} · Spring`,
    secret: `D${dungeonIndex} · Hidden Alcove`,
    hub: 'Wayfarer Sanctuary',
  };

  return {
    ...base,
    id,
    name: titleMap[roomType] ?? base.name,
    biomeId,
    roomType,
    isCombatRoom: isCombat,
    waveCount,
    hasExitPortal: (isFinal && dungeonIndex < 3) || roomType === 'hub' || roomType === 'boss',
    isBossArena: roomType === 'boss',
    obstacles: finalObstacles,
    hazards: finalHazards.length > 0 ? finalHazards : base.hazards,
    doorways,
  };
}

export function validateSafePathBetweenDoors(
  room: RoomTemplate,
  collapsedHazardIds?: ReadonlySet<string>
): boolean {
  if (room.doorways.length <= 1) return true;
  const step = Math.max(1.0, room.tileSize || 2.0);
  const cols = Math.max(3, Math.floor((room.halfWidth * 2) / step));
  const rows = Math.max(3, Math.floor((room.halfDepth * 2) / step));
  const toCell = (x: number, z: number): [number, number] => [
    Math.max(0, Math.min(cols - 1, Math.floor((x + room.halfWidth) / step))),
    Math.max(0, Math.min(rows - 1, Math.floor((z + room.halfDepth) / step))),
  ];
  const cellCenter = (cx: number, cz: number): [number, number] => [
    -room.halfWidth + (cx + 0.5) * step,
    -room.halfDepth + (cz + 0.5) * step,
  ];
  const isBlocked = (cx: number, cz: number): boolean => {
    const [wx, wz] = cellCenter(cx, cz);
    for (const o of room.obstacles) {
      if (o.destructible) continue;
      if (Math.hypot(wx - o.x, wz - o.z) < o.radius + 0.35) return true;
    }
    for (const h of room.hazards ?? []) {
      const hDef = getHazard(h.kind);
      const isPitLike =
        Boolean(hDef?.isPitLikeForPathing) ||
        (Boolean(hDef?.blocksPathWhenCollapsed) && Boolean(collapsedHazardIds?.has(h.id)));
      if (isPitLike && Math.hypot(wx - h.x, wz - h.z) < h.radius * 0.85) return true;
    }
    return false;
  };

  const doorCells = room.doorways.map((d) => {
    const dx = d.side === 'east' ? room.halfWidth - 1.0 : d.side === 'west' ? -room.halfWidth + 1.0 : 0;
    const dz = d.side === 'south' ? room.halfDepth - 1.0 : d.side === 'north' ? -room.halfDepth + 1.0 : 0;
    return toCell(dx, dz);
  });

  const [sx, sz] = doorCells[0];
  const visited = new Set<string>([`${sx},${sz}`]);
  const queue: [number, number][] = [[sx, sz]];
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  while (queue.length > 0) {
    const [cx, cz] = queue.shift()!;
    for (const [ox, oz] of dirs) {
      const nx = cx + ox;
      const nz = cz + oz;
      if (nx < 0 || nx >= cols || nz < 0 || nz >= rows) continue;
      const key = `${nx},${nz}`;
      if (visited.has(key) || isBlocked(nx, nz)) continue;
      visited.add(key);
      queue.push([nx, nz]);
    }
  }
  return doorCells.every(([cx, cz]) => visited.has(`${cx},${cz}`));
}

export function generateDungeonGraph(
  seedNum: number,
  biomeId: BiomeId,
  dungeonIndex: 1 | 2 | 3
): DungeonGraph {
  const dungeonSeed = (seedNum ^ Math.imul(dungeonIndex, 0x9e3779b9)) >>> 0;
  const rng = createSeededRng(dungeonSeed);
  const targetCount = 6 + Math.floor(rng() * 5); // 6..10 rooms

  interface ProtoNode {
    id: string;
    gx: number;
    gz: number;
    roomType: RoomType;
    isStart: boolean;
    isFinal: boolean;
    doors: Partial<Record<DoorSide, string>>;
    secretDoors: Partial<Record<DoorSide, boolean>>;
  }

  const coordKey = (gx: number, gz: number) => `${gx},${gz}`;
  const grid = new Map<string, ProtoNode>();
  const nodes: ProtoNode[] = [];

  const createNode = (gx: number, gz: number, isStart = false): ProtoNode => {
    const id = `d${dungeonIndex}_r${nodes.length}`;
    const node: ProtoNode = {
      id,
      gx,
      gz,
      roomType: isStart ? 'start' : 'combat',
      isStart,
      isFinal: false,
      doors: {},
      secretDoors: {},
    };
    grid.set(coordKey(gx, gz), node);
    nodes.push(node);
    return node;
  };

  const linkNodes = (a: ProtoNode, b: ProtoNode, sideAtoB: DoorSide) => {
    const opp = getOppositeDoor(sideAtoB);
    a.doors[sideAtoB] = b.id;
    b.doors[opp] = a.id;
  };

  // 1. Start at (0, 0)
  const startNode = createNode(0, 0, true);

  // 2. Build main spine of 4-5 rooms to place finalRoom at the far end
  const spineLength = Math.min(targetCount, 4 + (rng() > 0.5 ? 1 : 0));
  let current = startNode;
  for (let i = 1; i < spineLength; i++) {
    const candidates = CARDINAL_DIRS.filter((d) => !grid.has(coordKey(current.gx + d.dx, current.gz + d.dz)));
    if (candidates.length === 0) break;
    // Prefer moving away from (0,0) to avoid curling
    candidates.sort((a, b) => {
      const distA = Math.abs(current.gx + a.dx) + Math.abs(current.gz + a.dz);
      const distB = Math.abs(current.gx + b.dx) + Math.abs(current.gz + b.dz);
      return distB - distA;
    });
    const pickIdx = rng() < 0.75 ? 0 : Math.floor(rng() * candidates.length);
    const dir = candidates[pickIdx];
    const next = createNode(current.gx + dir.dx, current.gz + dir.dz);
    linkNodes(current, next, dir.side);
    current = next;
  }

  // Mark farthest node from start as final
  let finalNode = current;
  let bestDist = -1;
  for (const n of nodes) {
    if (n.isStart) continue;
    const d = Math.abs(n.gx) + Math.abs(n.gz);
    if (d > bestDist) {
      bestDist = d;
      finalNode = n;
    }
  }
  finalNode.isFinal = true;
  finalNode.roomType = dungeonIndex === 3 ? 'boss' : 'combat';

  // 3. Expand to targetCount by attaching rooms to non-final nodes (avoiding dead-end spam)
  let safety = 0;
  while (nodes.length < targetCount && safety < 80) {
    safety++;
    // Prefer nodes with 1-2 connections so we build branches/loops rather than a star
    const expandable = nodes.filter((n) => {
      if (n.isFinal) return false;
      const deg = Object.keys(n.doors).length;
      if (deg >= 3) return false;
      return CARDINAL_DIRS.some((d) => !grid.has(coordKey(n.gx + d.dx, n.gz + d.dz)));
    });
    if (expandable.length === 0) break;
    const parent = expandable[Math.floor(rng() * expandable.length)];
    const openDirs = CARDINAL_DIRS.filter(
      (d) => !grid.has(coordKey(parent.gx + d.dx, parent.gz + d.dz))
    );
    const dir = openDirs[Math.floor(rng() * openDirs.length)];
    const child = createNode(parent.gx + dir.dx, parent.gz + dir.dz);
    linkNodes(parent, child, dir.side);

    // Optional loop edge with an adjacent non-final room to reduce dead ends
    if (rng() < 0.35) {
      for (const adjDir of CARDINAL_DIRS) {
        const neighbor = grid.get(coordKey(child.gx + adjDir.dx, child.gz + adjDir.dz));
        if (neighbor && !neighbor.isFinal && neighbor.id !== parent.id && !child.doors[adjDir.side]) {
          linkNodes(child, neighbor, adjDir.side);
          break;
        }
      }
    }
  }

  // 4. Assign special room types (elite, treasure, shop, heal, secret)
  const midNodes = nodes.filter((n) => !n.isStart && !n.isFinal);
  // Shuffle midNodes deterministically
  for (let i = midNodes.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = midNodes[i];
    midNodes[i] = midNodes[j];
    midNodes[j] = tmp;
  }

  let cursor = 0;
  if ((dungeonIndex === 3 || dungeonIndex === 2) && cursor < midNodes.length) {
    midNodes[cursor++].roomType = 'elite';
  }
  if (cursor < midNodes.length) {
    midNodes[cursor++].roomType = 'treasure';
  }
  if (cursor < midNodes.length) {
    midNodes[cursor++].roomType = 'shop';
  }
  if (cursor < midNodes.length) {
    midNodes[cursor++].roomType = 'heal';
  }
  // Assign a leaf mid-node as secret if available
  const leafSecret = midNodes
    .slice(cursor)
    .find((n) => Object.keys(n.doors).length === 1);
  if (leafSecret) {
    leafSecret.roomType = 'secret';
    for (const [side, parentId] of Object.entries(leafSecret.doors) as [DoorSide, string][]) {
      const parent = nodes.find((x) => x.id === parentId);
      if (parent) {
        parent.secretDoors[getOppositeDoor(side)] = true;
      }
    }
  }

  // 5. Materialize RoomTemplates and DungeonRoomNodes
  const nodeLookup: Record<string, { roomType: RoomType }> = {};
  for (const n of nodes) nodeLookup[n.id] = { roomType: n.roomType };

  const rooms: Record<string, DungeonRoomNode> = {};
  const roomOrder: string[] = [];

  const avgWaveBonus = getBiome(biomeId)?.scaling?.avgWaveBonus ?? 0;
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    const roomSeed = (dungeonSeed ^ Math.imul(i + 1, 0x85ebca6b)) >>> 0;
    const roomRng = createSeededRng(roomSeed);
    const waveOverride = n.isStart
      ? roomRng() < 0.5
        ? 0
        : 1
      : n.roomType === 'combat' || n.roomType === 'elite'
      ? Math.min(4, Math.max(1, Math.round(1 + roomRng() * 2 + avgWaveBonus)))
      : 0;
    const template = materializeRoomTemplate(
      n.id,
      n.roomType,
      n.isFinal,
      dungeonIndex,
      biomeId,
      n.doors,
      n.secretDoors,
      nodeLookup,
      roomRng,
      waveOverride
    );
    const isSafeRoom =
      (n.isStart && waveOverride === 0) ||
      n.roomType === 'treasure' ||
      n.roomType === 'shop' ||
      n.roomType === 'heal' ||
      n.roomType === 'secret';
    rooms[n.id] = {
      id: n.id,
      gx: n.gx,
      gz: n.gz,
      roomType: n.roomType,
      isStart: n.isStart,
      isFinal: n.isFinal,
      doors: n.doors,
      secretDoors: n.secretDoors,
      visited: n.isStart,
      revealed: n.isStart,
      cleared: isSafeRoom,
      roomSeed,
      template,
      pickedUpWeaponIds: [],
      brokenObstacleIds: [],
      chestOpened: false,
      shopPurchasedIndices: [],
      healUsed: false,
    };
    roomOrder.push(n.id);
  }

  const graph: DungeonGraph = {
    dungeonIndex,
    biomeId,
    rooms,
    roomOrder,
    startRoomId: startNode.id,
    finalRoomId: finalNode.id,
  };
  markRoomVisitedAndRevealNeighbors(graph, startNode.id);
  return graph;
}

export function markRoomVisitedAndRevealNeighbors(
  dungeon: DungeonGraph,
  roomId: string
): void {
  const node = dungeon.rooms[roomId];
  if (!node) return;
  node.visited = true;
  node.revealed = true;
  for (const adjId of Object.values(node.doors)) {
    if (adjId && dungeon.rooms[adjId]) {
      dungeon.rooms[adjId].revealed = true;
    }
  }
}

export function createHubNode(
  biomeId: BiomeId,
  seedNum: number,
  afterDungeon: number
): DungeonRoomNode {
  const id = `hub_after_d${afterDungeon}`;
  const template: RoomTemplate = {
    ...requireRoom('dungeon_hub_sanctuary'),
    id,
    name: `Wayfarer Sanctuary (After D${afterDungeon})`,
    biomeId,
    roomType: 'hub',
    isCombatRoom: false,
    hasExitPortal: true,
    doorways: [{ side: 'north', width: 4.2 }],
  };
  return {
    id,
    gx: 0,
    gz: 0,
    roomType: 'hub',
    isStart: false,
    isFinal: false,
    doors: {},
    secretDoors: {},
    visited: true,
    revealed: true,
    cleared: true,
    roomSeed: (seedNum ^ (afterDungeon * 0x27d4eb2d)) >>> 0,
    template,
    pickedUpWeaponIds: [],
    brokenObstacleIds: [],
    chestOpened: false,
    shopPurchasedIndices: [],
    healUsed: false,
  };
}

export function generateRunState(seedStr: string, levelIndex = 1): RunState {
  const seedNum = hashStringSeed(seedStr);
  const allBiomes = listBiomes();
  const levels = getLevelSpecs();
  const levelSpec = getLevelSpec(levelIndex - 1);
  const biomeId =
    levelSpec?.biomeId ??
    levels[(levelIndex - 1) % Math.max(1, levels.length)]?.biomeId ??
    allBiomes[(levelIndex - 1) % allBiomes.length].id;
  const biome = getBiome(biomeId);
  const d1 = generateDungeonGraph(seedNum, biomeId, 1);
  const d2 = generateDungeonGraph(seedNum, biomeId, 2);
  const d3 = generateDungeonGraph(seedNum, biomeId, 3);
  const hubNode = createHubNode(biomeId, seedNum, 1);

  return {
    seedStr,
    seedNum,
    levelIndex,
    biomeId,
    bossId: biome?.bossId ?? levelSpec.bossId,
    scaling: biome?.scaling ?? levelSpec.scaling,
    currentDungeonIndex: 1,
    inHub: false,
    dungeons: [d1, d2, d3],
    hubNode,
    currentRoomId: d1.startRoomId,
    bossGateOpenedByDebug: false,
  };
}

export function getActiveDungeon(run: RunState): DungeonGraph {
  return run.dungeons[run.currentDungeonIndex - 1];
}

export function getCurrentRunRoomNode(run: RunState): DungeonRoomNode {
  if (run.inHub) return run.hubNode;
  const d = getActiveDungeon(run);
  return d.rooms[run.currentRoomId] ?? d.rooms[d.startRoomId];
}

export function isDungeonBossGateLocked(run: RunState): boolean {
  if (run.bossGateOpenedByDebug) return false;
  const d3 = run.dungeons[2];
  const bossNode = d3.rooms[d3.finalRoomId];
  // Boss room is enterable as soon as the player has seen/revealed it on the minimap
  return !bossNode?.revealed;
}
