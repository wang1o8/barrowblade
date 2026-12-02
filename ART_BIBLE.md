# ART BIBLE — Barrowblade (2.5D Dungeon Crawler)

> **LOCKED**: Never alter the art style, palette rules, lighting model, or silhouette rules unless explicitly instructed by the user. Re-read this document before creating any new biome, character, enemy, boss, prop, or VFX asset.

---

## 1. Render & Shading Pipeline
- **Geometry Style**: Low-poly 3D with **flat shading** (`flatShading: true` on all meshes; no smooth normals, no realistic PBR textures or normal-mapped photorealism).
- **Lighting Rig**:
  - One **Directional Key Light** (warm/biome-tinted, tight shadow frustum, `PCFSoftShadowMap` when hardware WebGL is active).
  - One **Hemisphere Fill Light** (sky-to-ground gradient matching biome light temperature and shadow tint).
  - Subtle **studio environment fill** (`RoomEnvironment`) kept restrained so toon bands remain crisp.
- **Toon Ramp**:
  - **3-step toon ramp** (`shadow` / `mid` / `light`) via nearest-filtered 3-band gradient map.
  - **Shadow band tinting**: Shadows are NEVER neutral gray or pure black — they are tinted toward the active biome's `shadowTint` color.
  - **Character Rim Light**: Subtle rim highlight applied to characters, enemies, and bosses ONLY (never environment walls/floors) to separate actors from the dungeon floor.
- **Camera**:
  - Perspective camera (`FOV 42°`), **fixed pitch ~52°**, zero yaw rotation during gameplay.
  - Exponentially damped follow camera with subtle aim-direction lead.

## 2. Inverted-Hull Cel Outlines
- **Technique**: Inverted-hull (`THREE.BackSide`) extruded along vertex normals in clip space so screen-space line weight remains stable regardless of distance.
- **Thickness**:
  - Standard actors & hero props: **2.0px** equivalent at base camera distance, scaling cleanly with camera distance.
  - Elites & Bosses: **3.0px–3.5px** thicker silhouette outline.
- **Color**: Base surface color **darkened by 55%** and **slightly hue-shifted** toward cool shadow hue — **NEVER pure black (`#000000`)**.

## 3. Tone, Proportions & Silhouette Rules
- **Tone**: Chunky, tactile, charming fantasy — never grimdark, never gritty realism.
- **Actor Proportions**:
  - **Big Head**: ~40% of total character height, rounded-bevel low-poly silhouette.
  - **Thick Limbs & Short Legs**: Stubby, readable arms and fists; short legs with clear gait-synced swing.
  - **Readable Faces**: Dot eyes + expressive angled brows (no complex facial topology).
- **Props**: Oversized, chunky bevels, thick silhouettes (pillars, crates, braziers, archways).
- **Bosses**: **3x–5x** standard enemy scale using the same chunky language.
- **Silhouette Rule**: Every enemy, boss, and hero must be **identifiable by silhouette alone at 64px height**. No two enemy types or bosses may share a silhouette.

## 4. Textures & Surface Detail
- **No Photographic Assets**: Zero external image files or photo textures.
- **Generated Micro-Detail**: Flat colors + subtle procedural canvas noise (low-contrast dither dots, hand-painted brush streaks) for stone floors and moss/wood trims.

## 5. Palette & UI Rules
- **Biome Saturation Hierarchy**:
  - Environment (floors, walls, pillars): **Lower saturation** so the arena never fights gameplay readability.
  - Actors, projectiles, pickups, telegraphs, VFX: **Higher saturation** and **always high contrast against the biome's floor**.
  - **Telegraph color (`#FF2E7E`)**: Telegraph color is reserved; no biome accent may be within a similar hue.
  - **Never** near-black backgrounds paired with a single neon accent.
- **Constant Player Team Accent**:
  - Player wears **Hero Cobalt (`#2F7CF6`)** + **Warm Cream Scarf (`#FFF3D1`)** across ALL biomes so the player is always immediately findable regardless of floor palette.
- **UI Style**:
  - **Never use all-caps UI labels** (use Sentence case or Title Case everywhere, e.g., `Hp`, `Energy`, `Bare Hands`, `Play`, `Pause`).
  - **Chunky hand-drawn panel style** with varied, asymmetric beveled/notched silhouettes and thick dark-ink borders (`#2A211C`) — never identical uniform rounded cards.

## 6. Biomes (Data-Driven in `src/data/biomes.ts`)
Each biome defines **5 base colors + 1 accent + shadow tint + fog + light temperature + unique hazards**:

1. **Mossy Forest Ruins**
   - Base: moss green, weathered limestone, bark brown, fern slate, damp loam
   - Accent: glowing mushroom coral-amber
   - Shadow tint: deep moss-teal (`#1E332B`) | Fog: `#2B4035` | Light: warm dappled sunlight
   - Hazards: thorn vines, poison spores, bog water (slow), falling logs
2. **Crypt Catacombs**
   - Base: bone cream, slate violet-gray, aged mortar, iron-dust, tomb moss
   - Accent: candle-amber
   - Shadow tint: deep plum-slate (`#241E33`) | Fog: `#2B253A` | Light: warm flickering candle
   - Hazards: spike floors, collapsing tiles, skeleton spawners
3. **Volcano Forge**
   - Base: basalt brown-red, charred slate, copper bronze, ash gray, ember stone
   - Accent: molten yellow
   - Shadow tint: deep soot-burgundy (`#30181A`) | Fog: `#3B201E` | Light: hot forge amber
   - Hazards: lava pools (DoT), telegraphed geysers, rolling boulders, crumbling bridges
4. **Frozen Caverns**
   - Base: ice blue, snow white, deep teal, frost slate, glacier granite
   - Accent: pale aurora green crystal
   - Shadow tint: deep arctic indigo (`#1A2B44`) | Fog: `#233A54` | Light: crisp glacial daylight
   - Hazards: ice floor (low friction), icicle drops, freezing water, blizzard gusts
5. **Sunken Temple**
   - Base: seafoam teal, sand gold, weathered sandstone, kelp olive, barnacle stone
   - Accent: vibrant coral
   - Shadow tint: deep trench teal (`#153038`) | Fog: `#1E424A` | Light: filtered sunlitaqua
   - Hazards: flooding rooms, current streams, tide traps, pressure plates
6. **Mountain Peaks (Sky Shrine)**
   - Base: stone gray-blue, sunrise peach, cloud cream, alpine slate, timber cedar
   - Accent: luminous jade
   - Shadow tint: dusk twilight blue (`#242E47`) | Fog: `#3D4966` | Light: warm golden sunrise
   - Hazards: wind gusts, falling rocks, narrow ledges, lightning strikes
