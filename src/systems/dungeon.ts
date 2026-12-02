import { createSeededRng, hashStringSeed } from '../core/math';
import { BIOME_ORDER, BIOME_PACKS, type BiomeId } from '../data/biomes';
import { getLevelSpec, type LevelScalingSpec } from '../data/levels';
import {
  COMBAT_ARENA_ROOM,
  DUNGEON_BOSS_TEMPLATE,
  DUNGEON_COMBAT_CORRIDOR_TEMPLATE,
  DUNGEON_COMBAT_OPEN_TEMPLATE,
  DUNGEON_COMBAT_PILLARS_TEMPLATE,
  DUNGEON_COMBAT_PIT_RING_TEMPLATE,
  DUNGEON_COMBAT_SPLIT_LEDGE_TEMPLATE,
  DUNGEON_HEAL_TEMPLATE,
  DUNGEON_HUB_TEMPLATE,
  DUNGEON_SECRET_TEMPLATE,
  DUNGEON_SHOP_TEMPLATE,
  DUNGEON_START_TEMPLATE,
  DUNGEON_TREASURE_TEMPLATE,
  VOLCANO_ISLAND_RING_TEMPLATE,
  VOLCANO_LAVA_RIVER_TEMPLATE,
  type CircleObstacle,
  type DoorSide,
  type DoorwayDef,
  type RoomTemplate,
  type RoomType,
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

function getCombatTemplatesPool(): RoomTemplate[] {
  return [
    DUNGEON_COMBAT_OPEN_TEMPLATE,
    DUNGEON_COMBAT_PILLARS_TEMPLATE,
    DUNGEON_COMBAT_CORRIDOR_TEMPLATE,
    DUNGEON_COMBAT_SPLIT_LEDGE_TEMPLATE,
    DUNGEON_COMBAT_PIT_RING_TEMPLATE,
    VOLCANO_LAVA_RIVER_TEMPLATE,
    VOLCANO_ISLAND_RING_TEMPLATE,
    COMBAT_ARENA_ROOM,
  ];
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
  let base: RoomTemplate;
  if (roomType === 'start') {
    base = DUNGEON_START_TEMPLATE;
  } else if (roomType === 'boss') {
    base = DUNGEON_BOSS_TEMPLATE;
  } else if (roomType === 'hub') {
    base = DUNGEON_HUB_TEMPLATE;
  } else if (roomType === 'treasure') {
    base = DUNGEON_TREASURE_TEMPLATE;
  } else if (roomType === 'shop') {
    base = DUNGEON_SHOP_TEMPLATE;
  } else if (roomType === 'heal') {
    base = DUNGEON_HEAL_TEMPLATE;
  } else if (roomType === 'secret') {
    base = DUNGEON_SECRET_TEMPLATE;
  } else {
    const pool = getCombatTemplatesPool();
    const packLayouts = BIOME_PACKS[biomeId]?.extraRoomLayouts;
    const filtered =
      packLayouts && packLayouts.length > 0
        ? pool.filter((t) => packLayouts.includes(t.id))
        : pool;
    const activePool = filtered.length > 0 ? filtered : pool;
    base = activePool[Math.floor(rng() * activePool.length)];
  }

  const doorways: DoorwayDef[] = [];
  const extraObstacles: CircleObstacle[] = [];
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
        kind: biomeId === 'crypt_catacombs' ? 'coffin' : 'crate_cluster',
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

  if (biomeId === 'crypt_catacombs') {
    finalObstacles = finalObstacles.map((o, idx) => {
      if (o.id.startsWith('secret_wall_')) return o;
      if (o.kind === 'brazier') return { ...o, kind: 'candelabra' as const };
      if (o.kind === 'crate_cluster') {
        return { ...o, kind: idx % 2 === 0 ? ('coffin' as const) : ('bone_pile' as const) };
      }
      if (o.kind === 'pillar' && idx % 3 === 1 && roomType !== 'boss') {
        return { ...o, kind: 'tombstone' as const, height: 1.8 };
      }
      return o;
    });
    if (roomType === 'combat' || roomType === 'elite') {
      finalObstacles.push(
        {
          id: `${id}_grave_mound_1`,
          kind: 'grave_mound',
          x: -base.halfWidth + 3.2,
          z: -base.halfDepth + 3.2,
          radius: 0.95,
          height: 0.85,
          destructible: true,
          hp: 40,
        },
        {
          id: `${id}_cobweb_nw`,
          kind: 'cobweb',
          x: -base.halfWidth + 1.1,
          z: -base.halfDepth + 1.1,
          radius: 0.65,
          height: 2.0,
        }
      );
    } else if (roomType === 'boss') {
      finalObstacles.push(
        {
          id: `${id}_grave_mound_w`,
          kind: 'grave_mound',
          x: -base.halfWidth + 3.0,
          z: -2.5,
          radius: 0.95,
          height: 0.85,
          destructible: true,
          hp: 45,
        },
        {
          id: `${id}_grave_mound_e`,
          kind: 'grave_mound',
          x: base.halfWidth - 3.0,
          z: -2.5,
          radius: 0.95,
          height: 0.85,
          destructible: true,
          hp: 45,
        }
      );
    }

    finalHazards = finalHazards.map((h, idx) => {
      if (h.kind === 'thorn_vines' || h.kind === 'bog_water') {
        return { ...h, kind: 'spike_floor' as const };
      }
      if (h.kind === 'poison_spore') {
        return { ...h, kind: idx % 2 === 0 ? ('collapsing_tile' as const) : ('spike_floor' as const) };
      }
      return h;
    });
    if ((roomType === 'combat' || roomType === 'elite') && finalHazards.length === 0) {
      finalHazards.push(
        { id: `${id}_crypt_spike_1`, kind: 'spike_floor', x: -3.2, z: 0, radius: 1.45 },
        { id: `${id}_crypt_collapse_1`, kind: 'collapsing_tile', x: 3.2, z: 0, radius: 1.35 }
      );
    }
  } else if (biomeId === 'volcano_forge') {
    finalObstacles = finalObstacles.map((o, idx) => {
      if (o.id.startsWith('secret_wall_')) return o;
      if (o.kind === 'crate_cluster') {
        return { ...o, kind: idx % 2 === 0 ? ('forge_anvil' as const) : ('slag_pile' as const) };
      }
      if (o.kind === 'pillar' && roomType !== 'boss') {
        return { ...o, kind: idx % 3 === 1 ? ('obsidian_shard' as const) : ('basalt_column' as const) };
      }
      return o;
    });
    if (roomType === 'combat' || roomType === 'elite') {
      finalObstacles.push({
        id: `${id}_chain_nw`,
        kind: 'hanging_chain',
        x: -base.halfWidth + 1.2,
        z: -base.halfDepth + 1.2,
        radius: 0.55,
        height: 2.8,
      });
    }
    finalHazards = finalHazards.map((h) => {
      if (h.kind === 'bog_water') return { ...h, kind: 'lava_pool' as const };
      if (h.kind === 'poison_spore' || h.kind === 'thorn_vines') return { ...h, kind: 'geyser' as const };
      return h;
    });
    if ((roomType === 'combat' || roomType === 'elite') && finalHazards.length === 0) {
      finalHazards.push(
        { id: `${id}_volc_lava_1`, kind: 'lava_pool', x: -4.2, z: -2.6, radius: 1.55 },
        { id: `${id}_volc_geyser_1`, kind: 'geyser', x: 3.8, z: 2.4, radius: 1.3 }
      );
    }
  }

  const defaultWaves =
    roomType === 'combat' || roomType === 'elite' ? 1 + Math.floor(rng() * 3) : 0;
  const waveCount = waveCountOverride ?? defaultWaves;
  const isCombat = (roomType === 'combat' || roomType === 'elite' || roomType === 'start') && waveCount > 0;
  const bossTitle =
    biomeId === 'volcano_forge'
      ? 'Forge Titan'
      : biomeId === 'crypt_catacombs'
      ? 'Bone Regent'
      : biomeId === 'mossy_forest'
      ? 'Bramble Throne'
      : BIOME_PACKS[biomeId]?.name ?? 'Boss Chamber';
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
      const isPitLike =
        h.kind === 'pit' ||
        h.kind === 'lava' ||
        h.kind === 'lava_pool' ||
        (h.kind === 'collapsing_tile' && collapsedHazardIds?.has(h.id)) ||
        (h.kind === 'crumbling_bridge' && collapsedHazardIds?.has(h.id));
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

  const avgWaveBonus = BIOME_PACKS[biomeId]?.scaling.avgWaveBonus ?? 0;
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

export function createHubNode(biomeId: BiomeId, seedNum: number, afterDungeon: 1 | 2): DungeonRoomNode {
  const id = `hub_after_d${afterDungeon}`;
  const template: RoomTemplate = {
    ...DUNGEON_HUB_TEMPLATE,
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
  const levelSpec = getLevelSpec(levelIndex - 1);
  const biomeId = levelSpec.biomeId ?? BIOME_ORDER[(levelIndex - 1) % BIOME_ORDER.length];
  const pack = BIOME_PACKS[biomeId];
  const d1 = generateDungeonGraph(seedNum, biomeId, 1);
  const d2 = generateDungeonGraph(seedNum, biomeId, 2);
  const d3 = generateDungeonGraph(seedNum, biomeId, 3);
  const hubNode = createHubNode(biomeId, seedNum, 1);

  return {
    seedStr,
    seedNum,
    levelIndex,
    biomeId,
    bossId: pack?.bossId ?? levelSpec.bossId,
    scaling: pack?.scaling ?? levelSpec.scaling,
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
