# Content Registry Design (`docs/CONTENT_REGISTRY.md`)

Mục tiêu (TASK D): chuẩn hóa dữ liệu biome, level, boss, enemy, weapon, character, room và hazard vào một Content Registry tập trung (`src/content/registry.ts`) và Hazard Handler Registry trong `src/sim/`, để việc thêm biome/level mới (ví dụ Phase 7B Volcano M2, Phase 7C Frozen Caverns) chỉ cần **thêm một thư mục `src/content/biomes/<id>/` + đăng ký** mà không sửa logic core.

---

## 1. Các chỗ đang hardcode theo biome / level / boss / hazard

### A. `src/data/*` (Dữ liệu phân mảnh, lặp chéo)
- **`src/data/biomes.ts`**: Hardcode union `BiomeId`, bảng `BIOMES` (6 biome gồm 3 bản hoàn chỉnh/partial + 3 stub màu theo `ART_BIBLE.md`), `BIOME_ORDER`, và `BIOME_PACKS` (chỉ có 3 biome). Thông tin một biome bị tách đôi giữa `BIOMES` và `BIOME_PACKS`.
- **`src/data/levels.ts`**: Hardcode mảng `LEVEL_ORDER` (level `1..3`) lặp lại `bossId` và `scaling` đã có trong `BIOME_PACKS`.
- **`src/data/rooms.ts`**: Export từng constant riêng lẻ (`PHASE1_TEST_ROOM`, `DUNGEON_*`, `VOLCANO_*`) và map thủ công `ROOM_REGISTRY`, kèm union cứng `RoomHazardZone['kind']`.
- **`src/data/bosses.ts`**: Bảng `BOSSES` (`bramble_warden`, `ossuary_king`; chưa có `forge_titan` dù `BIOMES`/`LEVEL_ORDER` đã trỏ tới).
- **`src/data/enemies.ts`**: Bảng `ENEMIES` (19 archetype), mảng thủ công `SPAWNABLE_ARCHETYPE_IDS` (18 con không phải `minion`), và 3 biến wave tách rời `COMBAT_ARENA_WAVES`, `CRYPT_COMBAT_WAVES`, `VOLCANO_COMBAT_WAVES`.
- **`src/data/characters.ts`, `weapons.ts`, `dummies.ts`**: Các bảng static `CHARACTERS`, `CHARACTER_ORDER`, `WEAPONS`, `RACK_WEAPON_IDS`, `TRAINING_DUMMIES`.

### B. `src/sim/*` (Core simulation)
- **`src/sim/systems/roomBounds.ts`**:
  - `getWavesForRoom`: hardcode `room.biomeId === 'crypt_catacombs' ? CRYPT_COMBAT_WAVES : COMBAT_ARENA_WAVES` (`VOLCANO_COMBAT_WAVES` chưa được nối).
  - `getBossIdForRoom`: fallback cứng `'bramble_warden'`.
  - `buildHazardsFromRoom`: switch cứng tên hazard (`thorn_vines`, `spike_floor`, `collapsing_tile`, `geyser`, `rolling_boulder`, `crumbling_bridge`) để tính `phase` và `timer` ban đầu.
- **`src/sim/systems/hazards.ts`**: `stepHazards` chứa chuỗi `if / else if` dài switch trực tiếp theo từng `h.kind` (`thorn_vines`, `spike_floor`, `geyser`, `collapsing_tile`, `crumbling_bridge`, `rolling_boulder`, `pit`, `lava_pool`, `bog_water`, `poison_spore`). Thêm hazard mới buộc phải sửa body `stepHazards`.
- **`src/sim/systems/boss.ts`**: Fallback cứng `BOSSES[defId] ?? BOSSES.bramble_warden` ở 5 nơi, `def.attacks.root_slam`, `atk.summonArchetypeId ?? 'thorn_sprite'`, và `forceBossPhase` lặp lại rule khởi tạo hazard (`thorn_vines`, `spike_floor`, `collapsing_tile`).
- **`src/sim/systems/destructibles.ts`**: Hardcode `grave_mound` sinh `'skeleton_grunt'`.
- **`src/sim/systems/player.ts` & `skills.ts` & `dash.ts`**: Hardcode id nhân vật (`cobalt_warden`, `astral_weaver`), skill id (`aegis_slam`, `arcane_volley`, `ward_brace`, `frost_nova`), và cờ `inBogSlow`.

### C. `src/systems/*` & `src/game/encounter.ts`
- **`src/systems/dungeon.ts`**:
  - Hardcode `dungeonIndex: 1 | 2 | 3`, `afterDungeon: 1 | 2`, `dungeons: [DungeonGraph, DungeonGraph, DungeonGraph]`.
  - `materializeRoomTemplate` switch cứng `if (biomeId === 'crypt_catacombs')` và `else if (biomeId === 'volcano_forge')` để remap obstacle (`brazier -> candelabra`, `crate_cluster -> coffin/bone_pile` hoặc `forge_anvil/slag_pile`), thêm prop (`grave_mound`, `cobweb`, `hanging_chain`), remap hazard và chèn fallback hazard.
  - Hardcode `secretWallKind` (`biomeId === 'crypt_catacombs' ? 'coffin' : 'crate_cluster'`).
  - Hardcode `bossTitle` (`volcano_forge -> 'Forge Titan'`, `crypt_catacombs -> 'Bone Regent'`, `mossy_forest -> 'Bramble Throne'`).
  - `validateSafePathBetweenDoors` hardcode danh sách hazard dạng hố (`pit`, `lava`, `lava_pool`, `collapsing_tile`, `crumbling_bridge`).
  - `getCombatTemplatesPool()` liệt kê tay các template.
- **`src/game/encounter.ts`**:
  - `createDefaultEncounterState` hardcode `COMBAT_ARENA_WAVES.length`.
  - `createEnemyFromArchetype` hardcode `def.biomeVariants.mossy_forest` trước khi fallback.
- **`src/systems/combat/dash.ts`**: `isPointSafeInRoom` hardcode danh sách hazard chặn điểm đáp dash (`pit`, `lava`, `hazard`, `thorn_vines`, `lava_pool`, `spike_floor`).

### D. Render / Entities / UI & `src/game/GameEngine.ts` (không sửa trong Task D)
- **`src/systems/render/roomBuilder.ts`**: Switch `biome.id === 'crypt_catacombs'` / `'volcano_forge'` cho cụm trang trí chân tường; switch lớn cho 15 `obs.kind` và 9 `hz.kind` mesh/shader; dùng palette của `BiomeDefinition` (theo `ART_BIBLE.md`).
- **`src/entities/boss.ts` & `src/entities/enemy.ts`**: Switch theo `sim.defId === 'ossuary_king'` (boss) và `shapeId` (enemy silhouettes); fallback `BOSSES.bramble_warden`.
- **`src/debug/DebugPanel.tsx`, `src/ui/GameHud.tsx`, `src/App.tsx`**: Hardcode nút spawn `bramble_warden` / `ossuary_king`, `TUNABLE_WEAPON_IDS`, chữ `'Mossy Peddler'`, `INITIAL_HUD` (`totalLevels: 2`, `'Bramble Throne'`).
- **`src/game/GameEngine.ts`** *(để nguyên vì agent khác đang tách sang `src/engine/**`)*:
  - Đọc trực tiếp `BIOMES[...]`, `LEVEL_ORDER.length`, `BOSSES[b.defId] ?? BOSSES.bramble_warden`.
  - `afterDungeon: 1 | 2` (`enterHubImmediate`, `checkDoorwayOrPortalTrigger`).
  - `debugSpawnBossInArena` hardcode `'moss_combat_arena'` và fallback `'bramble_warden'`.
  - `this.currentRoom.biomeId === 'crypt_catacombs'` hardcode ambient VFX (`crypt_dust_motes`, `crypt_candle_glow`, `crypt_pebbles`).
  - `enterVfxLab` hardcode base `PHASE1_TEST_ROOM`.
  - `debugToggleHazards` và `debugTriggerCollapseTiles` duplicate logic `buildHazardsFromRoom` và hardcode `'thorn_vines' | 'spike_floor' | 'collapsing_tile'`.

---

## 2. Kiến trúc Content Registry

### `src/content/registry.ts`
- Helper generic `createContentRegistry<T extends { id: string }>(kind)` chống trùng lặp:
  - `register(item)` (kiểm tra `id` hợp lệ & không trùng lặp), `get(id)`, `require(id)`, `has(id)`, `list()`, `ids()`, `clear()`.
- Các API typed:
  - `registerBiome` / `getBiome` / `listBiomes` / `getBiomeByLevel` / `getLevelSpecs`
  - `registerBoss` / `getBoss` / `listBosses`
  - `registerEnemy` / `getEnemy` / `listEnemies`
  - `registerWeapon` / `getWeapon` / `listWeapons`
  - `registerCharacter` / `getCharacter` / `listCharacters`
  - `registerHazard` / `getHazard` / `listHazards`
  - `registerRoom` / `getRoom` / `listRooms`
  - `registerDummy` / `getDummy` / `listDummies`
- Kiểu **`BiomeDef`**:
  ```ts
  {
    id, name, level?, status,
    rooms, templates?,
    enemyPool, elitePool, combatWaves?,
    bossId, bossTitle?,
    hazards, loreHazards?,
    palette, materials?, propSet?, wallAccentStyle?,
    floor?: { slippery?: boolean },
    ambientVfx?, music?, scaling?,
    dungeonRules?: { secretWallKind?, remapObstacle?, extraObstacles?, remapHazard?, fallbackCombatHazards? }
  }
  ```

### Cấu trúc thư mục `src/content/`
- `src/content/core/`: dữ liệu dùng chung (`characters`, `weapons`, `dummies`, base `rooms`, generic `hazards`).
- `src/content/biomes/mossy_forest/`: Biome L1 hoàn chỉnh (biome + boss `bramble_warden` + enemies + waves + combat rooms + hazards).
- `src/content/biomes/crypt_catacombs/`: Biome L2 hoàn chỉnh (biome + boss `ossuary_king` + enemies + waves + hazards + dungeon remap rules).
- `src/content/biomes/volcano_forge/`: Biome L3 Phase 7B M1 (biome + enemies + waves + volcano rooms + hazards + dungeon remap rules; `bossId: 'forge_titan'` đang chờ M2).
- `src/content/biomes/planned.ts`: 3 palette stub theo `ART_BIBLE.md` (`frozen_caverns`, `sunken_temple`, `mountain_peaks`) để giữ nguyên `BIOMES` / `BIOME_ORDER`.
- `src/content/index.ts`: entry point nạp `core` và các biome theo thứ tự chuẩn.

### Tương thích ngược (`src/data/*`) & Hazard Registry (`src/sim/`)
- `src/data/*` nạp `../content` và xuất derived views (`BIOMES`, `BIOME_ORDER`, `BIOME_PACKS`, `LEVEL_ORDER`, `BOSSES`, `ENEMIES`, `SPAWNABLE_ARCHETYPE_IDS`, `COMBAT_ARENA_WAVES`, `CRYPT_COMBAT_WAVES`, `VOLCANO_COMBAT_WAVES`, `WEAPONS`, `RACK_WEAPON_IDS`, `CHARACTERS`, `CHARACTER_ORDER`, `ROOM_REGISTRY`, `TRAINING_DUMMIES`) giữ nguyên 100% giá trị snapshot.
- `src/sim/systems/hazards.ts`: bổ sung `registerHazardHandler` / `getHazardHandler` / `initHazardSimState` ánh xạ `hazardType -> handler` (`initState`, `step`) để `stepHazards`, `buildHazardsFromRoom`, `forceBossPhase` không phải sửa body khi thêm hazard mới.
- Các module core (`sim/world.ts`, `sim/systems/roomBounds.ts`, `sim/systems/boss.ts`, `sim/systems/player.ts`, `systems/dungeon.ts`, `game/encounter.ts`, `systems/combat/dash.ts`, `systems/render/roomBuilder.ts` wall-accent) đọc qua registry với 0 thay đổi gameplay.
