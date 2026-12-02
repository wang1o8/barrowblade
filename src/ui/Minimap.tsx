import type { DoorSide, RoomType } from '../data/rooms';
import { HandDrawnPanel } from './HandDrawnPanel';

export interface MinimapRoomInfo {
  id: string;
  gx: number;
  gz: number;
  roomType: RoomType;
  visited: boolean;
  revealed?: boolean;
  cleared: boolean;
  doors: Partial<Record<DoorSide, string>>;
  secretDoors?: Partial<Record<DoorSide, boolean>>;
}

export interface RunHudInfo {
  seed: string;
  levelIndex: number;
  biomeName: string;
  dungeonIndex: 1 | 2 | 3;
  inHub: boolean;
  currentRoomId: string;
  roomsVisited: number;
  totalRooms: number;
  rooms: MinimapRoomInfo[];
  bossGateLocked: boolean;
}

function getRoomIcon(roomType: RoomType, cleared: boolean): string {
  switch (roomType) {
    case 'start':
      return '⌂';
    case 'boss':
      return '☠';
    case 'elite':
      return '★';
    case 'treasure':
      return '◆';
    case 'shop':
      return '$';
    case 'heal':
      return '+';
    case 'secret':
      return '?';
    case 'hub':
      return '✦';
    case 'combat':
      return cleared ? '✓' : '⚔';
    default:
      return '·';
  }
}

function getRoomFill(room: MinimapRoomInfo, isCurrent: boolean): string {
  if (isCurrent) return '#2F7CF6';
  if (!room.visited) return 'rgba(42, 33, 28, 0.45)';
  switch (room.roomType) {
    case 'boss':
      return '#73372C';
    case 'elite':
      return '#6B4E23';
    case 'treasure':
      return '#635325';
    case 'shop':
      return '#3F523B';
    case 'heal':
      return '#2C5C44';
    case 'secret':
      return '#3B4866';
    default:
      return room.cleared ? '#3B4A3E' : '#4A3B33';
  }
}

function DungeonMapGrid({
  run,
  cellSize,
  gap,
  showLabels,
}: {
  run: RunHudInfo;
  cellSize: number;
  gap: number;
  showLabels: boolean;
}) {
  const byId = new Map<string, MinimapRoomInfo>();
  for (const r of run.rooms) byId.set(r.id, r);

  // Show visited rooms + revealed/unvisited rooms directly adjacent to a visited room (faded)
  const visibleRooms = run.rooms.filter((r) => {
    if (r.visited || r.revealed || r.id === run.currentRoomId) return true;
    return Object.values(r.doors).some((adjId) => adjId && byId.get(adjId)?.visited);
  });

  if (visibleRooms.length === 0) return null;

  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const r of visibleRooms) {
    if (r.gx < minX) minX = r.gx;
    if (r.gx > maxX) maxX = r.gx;
    if (r.gz < minZ) minZ = r.gz;
    if (r.gz > maxZ) maxZ = r.gz;
  }

  const cols = maxX - minX + 1;
  const rows = maxZ - minZ + 1;
  const step = cellSize + gap;
  const width = cols * step - gap + 12;
  const height = rows * step - gap + 12;

  return (
    <div className="relative" style={{ width, height }}>
      {/* Connectors */}
      {visibleRooms.map((r) => {
        const cx = 6 + (r.gx - minX) * step + cellSize / 2;
        const cz = 6 + (r.gz - minZ) * step + cellSize / 2;
        const elements: React.ReactNode[] = [];

        if (r.doors.east) {
          const target = byId.get(r.doors.east);
          if (target && (r.visited || target.visited)) {
            const faded = !r.visited || !target.visited;
            elements.push(
              <div
                key={`${r.id}-e`}
                style={{
                  position: 'absolute',
                  left: cx + cellSize / 2 - 1,
                  top: cz - 2,
                  width: gap + 2,
                  height: 4,
                  background: faded ? 'rgba(255, 243, 209, 0.28)' : '#FFF3D1',
                }}
              />
            );
          }
        }
        if (r.doors.south) {
          const target = byId.get(r.doors.south);
          if (target && (r.visited || target.visited)) {
            const faded = !r.visited || !target.visited;
            elements.push(
              <div
                key={`${r.id}-s`}
                style={{
                  position: 'absolute',
                  left: cx - 2,
                  top: cz + cellSize / 2 - 1,
                  width: 4,
                  height: gap + 2,
                  background: faded ? 'rgba(255, 243, 209, 0.28)' : '#FFF3D1',
                }}
              />
            );
          }
        }
        return elements;
      })}

      {/* Room Nodes */}
      {visibleRooms.map((r) => {
        const isCurrent = r.id === run.currentRoomId;
        const left = 6 + (r.gx - minX) * step;
        const top = 6 + (r.gz - minZ) * step;
        const faded = !r.visited && !isCurrent;

        return (
          <div
            key={r.id}
            title={r.visited ? `${r.roomType} (${r.id})` : 'Unexplored'}
            style={{
              position: 'absolute',
              left,
              top,
              width: cellSize,
              height: cellSize,
              background: getRoomFill(r, isCurrent),
              border: isCurrent
                ? '2.5px solid #FFF3D1'
                : faded
                ? '1.5px dashed rgba(255, 243, 209, 0.35)'
                : '2px solid #1E1713',
              opacity: faded ? 0.55 : 1,
              boxShadow: isCurrent ? '0 0 0 2px #2F7CF6' : undefined,
            }}
            className="flex flex-col items-center justify-center select-none"
          >
            <span
              className="font-black leading-none"
              style={{
                fontSize: showLabels ? 14 : 11,
                color: isCurrent ? '#FFF3D1' : faded ? '#C8BEAA' : '#FFE066',
              }}
            >
              {r.visited || r.revealed ? getRoomIcon(r.roomType, r.cleared) : '·'}
            </span>
            {showLabels && r.visited && (
              <span className="text-[9px] font-bold text-[#E6DAC2] capitalize leading-none mt-0.5">
                {r.roomType}
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}

export function Minimap({
  run,
  fullMapOpen,
  onToggleFullMap,
}: {
  run: RunHudInfo;
  fullMapOpen: boolean;
  onToggleFullMap: () => void;
}) {
  return (
    <>
      {/* Compact Corner Minimap */}
      <div className="pointer-events-auto" data-testid="hud-minimap">
        <HandDrawnPanel variant="slab" fill="rgba(35, 29, 25, 0.9)">
          <div className="px-2.5 py-2 flex flex-col items-center gap-1">
            <div className="w-full flex items-center justify-between gap-2 text-[10px] font-extrabold text-[#E6DAC2]">
              <span className="text-[#FFE066]">
                {run.inHub ? 'Sanctuary Hub' : `Dungeon ${run.dungeonIndex}/3`}
              </span>
              <span className="tabular-nums text-[#B9D4B0]">
                {run.roomsVisited}/{run.totalRooms}
              </span>
            </div>
            {!run.inHub && (
              <DungeonMapGrid run={run} cellSize={20} gap={6} showLabels={false} />
            )}
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleFullMap();
              }}
              className="cursor-pointer text-[10px] font-bold text-[#85BDFC] hover:text-[#FFF3D1]"
            >
              Map (M)
            </button>
          </div>
        </HandDrawnPanel>
      </div>

      {/* Larger Full Map Modal (M) */}
      {fullMapOpen && (
        <div
          className="fixed inset-0 z-30 flex items-center justify-center bg-[rgba(18,22,20,0.68)] pointer-events-auto"
          role="dialog"
          aria-modal="true"
          aria-label="Dungeon Map"
          data-testid="full-map-modal"
        >
          <HandDrawnPanel variant="crest" fill="rgba(38, 31, 27, 0.97)" className="min-w-[340px]">
            <div className="px-6 py-5 flex flex-col items-center gap-3">
              <div className="w-full flex items-center justify-between gap-6 border-b border-[#4B3D35] pb-2">
                <div>
                  <h2 className="text-lg font-black text-[#FFE066] hud-text-stroke">
                    Level {run.levelIndex} · {run.biomeName}
                  </h2>
                  <p className="text-xs font-bold text-[#B9D4B0]">
                    {run.inHub
                      ? 'Wayfarer Sanctuary (Between Dungeons)'
                      : `Dungeon ${run.dungeonIndex} of 3 · ${run.roomsVisited}/${run.totalRooms} rooms visited`}
                  </p>
                </div>
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onToggleFullMap();
                  }}
                  className="cursor-pointer px-2.5 py-1 bg-[#3A302A] hover:bg-[#4D4038] text-[#FFF3D1] border-2 border-[#1E1713] font-bold text-xs"
                >
                  Close (M)
                </button>
              </div>

              <div className="p-4 bg-[#221B17] border-2 border-[#14100D]">
                {run.inHub ? (
                  <div className="text-xs font-bold text-[#3CE09B] px-6 py-4">
                    Safe Sanctuary · Step into the North Portal to enter Dungeon{' '}
                    {run.dungeonIndex}
                  </div>
                ) : (
                  <DungeonMapGrid run={run} cellSize={42} gap={14} showLabels={true} />
                )}
              </div>

              <div className="flex flex-wrap items-center justify-center gap-3 text-[11px] font-bold text-[#E6DAC2]">
                <span>⌂ Start</span>
                <span>⚔ Combat</span>
                <span className="text-[#F4B43A]">★ Elite</span>
                <span className="text-[#FFE066]">◆ Treasure</span>
                <span className="text-[#56FF8C]">+ Heal</span>
                <span className="text-[#FF7B4A]">☠ Boss</span>
              </div>
            </div>
          </HandDrawnPanel>
        </div>
      )}
    </>
  );
}
