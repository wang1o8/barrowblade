import * as THREE from 'three';
import { lerp } from '../../core/math';
import type { EnemySimState } from '../../game/encounter';
import type { ProjectileSimState } from '../../game/simulation';

interface AfterimageSlot {
  active: boolean;
  age: number;
  life: number;
  mesh: THREE.Group;
  mat: THREE.MeshBasicMaterial;
}

interface ShockwaveSlot {
  active: boolean;
  age: number;
  life: number;
  maxScale: number;
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
}

interface DamageNumberSlot {
  active: boolean;
  worldX: number;
  worldY: number;
  worldZ: number;
  vy: number;
  age: number;
  life: number;
  baseScale: number;
  el: HTMLSpanElement;
}

interface EnemyHpBarSlot {
  wrap: HTMLDivElement;
  ghost: HTMLDivElement;
  fill: HTMLDivElement;
  ghostPct: number;
}

const _proj = new THREE.Vector3();

export class CombatVfxPool {
  private readonly afterimages: AfterimageSlot[] = [];
  private readonly shockwaves: ShockwaveSlot[] = [];
  private readonly damageNumbers: DamageNumberSlot[] = [];
  private readonly enemyHpBars: EnemyHpBarSlot[] = [];
  private readonly aiLabels: HTMLSpanElement[] = [];
  private readonly projectileMeshes: { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial }[] = [];
  private readonly dmgContainer: HTMLDivElement;
  private afterimageCursor = 0;
  private shockwaveCursor = 0;
  private dmgCursor = 0;
  private readonly sharedGeos: THREE.BufferGeometry[] = [];

  constructor(scene: THREE.Scene, overlayHost: HTMLElement) {
    // 1. Pooled Dash Afterimage Silhouettes (6 pre-allocated groups)
    const bodyGeo = new THREE.CylinderGeometry(0.36, 0.44, 0.85, 8);
    const headGeo = new THREE.DodecahedronGeometry(0.4, 0);
    this.sharedGeos.push(bodyGeo, headGeo);

    for (let i = 0; i < 6; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0x4fb3ff,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const g = new THREE.Group();
      const body = new THREE.Mesh(bodyGeo, mat);
      body.position.y = 0.6;
      const head = new THREE.Mesh(headGeo, mat);
      head.position.y = 1.25;
      g.add(body, head);
      g.visible = false;
      scene.add(g);
      this.afterimages.push({ active: false, age: 0, life: 0.24, mesh: g, mat });
    }

    // 2. Pooled Shockwave Rings (Parry + Uppercut Finisher)
    const ringGeo = new THREE.RingGeometry(0.62, 1.0, 28);
    ringGeo.rotateX(-Math.PI / 2);
    this.sharedGeos.push(ringGeo);

    for (let i = 0; i < 4; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0x4ce8ff,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(ringGeo, mat);
      mesh.visible = false;
      mesh.raycast = () => {};
      scene.add(mesh);
      this.shockwaves.push({ active: false, age: 0, life: 0.28, maxScale: 3.0, mesh, mat });
    }

    // 2b. Pooled Projectile Meshes (24 pre-allocated cel-bright bolts/slugs)
    const projGeo = new THREE.OctahedronGeometry(0.24, 0);
    this.sharedGeos.push(projGeo);
    for (let i = 0; i < 24; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xffd447 });
      const mesh = new THREE.Mesh(projGeo, mat);
      mesh.visible = false;
      mesh.raycast = () => {};
      scene.add(mesh);
      this.projectileMeshes.push({ mesh, mat });
    }

    // 3. Pooled Floating Damage Numbers (24 DOM spans mutated in-place, zero React re-renders)
    this.dmgContainer = document.createElement('div');
    this.dmgContainer.style.position = 'fixed';
    this.dmgContainer.style.inset = '0';
    this.dmgContainer.style.pointerEvents = 'none';
    this.dmgContainer.style.overflow = 'hidden';
    this.dmgContainer.style.zIndex = '15';
    overlayHost.appendChild(this.dmgContainer);

    for (let i = 0; i < 24; i++) {
      const el = document.createElement('span');
      el.style.position = 'absolute';
      el.style.left = '0';
      el.style.top = '0';
      el.style.fontWeight = '900';
      el.style.fontVariantNumeric = 'tabular-nums';
      el.style.whiteSpace = 'nowrap';
      el.style.paintOrder = 'stroke fill';
      el.style.webkitTextStroke = '4px #1E1713';
      el.style.textShadow = '0 2px 0 #1E1713';
      el.style.opacity = '0';
      el.style.willChange = 'transform, opacity';
      this.dmgContainer.appendChild(el);
      this.damageNumbers.push({
        active: false,
        worldX: 0,
        worldY: 0,
        worldZ: 0,
        vy: 1.5,
        age: 0,
        life: 0.65,
        baseScale: 1,
        el,
      });
    }

    // 4. Pooled Hand-Drawn Enemy HP Bars (16 slots, visible only after damage or on elites)
    for (let i = 0; i < 16; i++) {
      const wrap = document.createElement('div');
      wrap.style.position = 'absolute';
      wrap.style.left = '0';
      wrap.style.top = '0';
      wrap.style.width = '54px';
      wrap.style.height = '9px';
      wrap.style.background = '#261F1A';
      wrap.style.border = '2px solid #1E1713';
      wrap.style.boxShadow = '0 2px 0 #1E1713';
      wrap.style.overflow = 'hidden';
      wrap.style.opacity = '0';
      wrap.style.willChange = 'transform, opacity';

      const ghost = document.createElement('div');
      ghost.style.position = 'absolute';
      ghost.style.inset = '0 auto 0 0';
      ghost.style.width = '100%';
      ghost.style.background = '#FFF3D1';

      const fill = document.createElement('div');
      fill.style.position = 'absolute';
      fill.style.inset = '0 auto 0 0';
      fill.style.width = '100%';
      fill.style.background = '#FF4D5E';

      wrap.appendChild(ghost);
      wrap.appendChild(fill);
      this.dmgContainer.appendChild(wrap);
      this.enemyHpBars.push({ wrap, ghost, fill, ghostPct: 100 });

      const aiEl = document.createElement('span');
      aiEl.style.position = 'absolute';
      aiEl.style.left = '0';
      aiEl.style.top = '0';
      aiEl.style.padding = '1px 5px';
      aiEl.style.fontSize = '10px';
      aiEl.style.fontWeight = '800';
      aiEl.style.color = '#FFF3D1';
      aiEl.style.background = 'rgba(30, 23, 19, 0.9)';
      aiEl.style.border = '1.5px solid #4CE8FF';
      aiEl.style.whiteSpace = 'nowrap';
      aiEl.style.opacity = '0';
      aiEl.style.willChange = 'transform, opacity';
      this.dmgContainer.appendChild(aiEl);
      this.aiLabels.push(aiEl);
    }
  }

  public getActiveCount(): number {
    let n = 0;
    for (const a of this.afterimages) if (a.active) n++;
    for (const s of this.shockwaves) if (s.active) n++;
    for (const d of this.damageNumbers) if (d.active) n++;
    return n;
  }

  public spawnAfterimage(x: number, z: number, facingAngle: number, colorHex = 0x4fb3ff): void {
    const slot = this.afterimages[this.afterimageCursor];
    this.afterimageCursor = (this.afterimageCursor + 1) % this.afterimages.length;
    slot.active = true;
    slot.age = 0;
    slot.life = 0.22;
    slot.mesh.visible = true;
    slot.mesh.position.set(x, 0, z);
    slot.mesh.rotation.set(0.32, Math.PI / 2 - facingAngle, 0);
    slot.mat.color.setHex(colorHex);
    slot.mat.opacity = 0.58;
  }

  public spawnShockwave(
    x: number,
    z: number,
    colorHex: number,
    maxScale = 3.2,
    life = 0.28
  ): void {
    const slot = this.shockwaves[this.shockwaveCursor];
    this.shockwaveCursor = (this.shockwaveCursor + 1) % this.shockwaves.length;
    slot.active = true;
    slot.age = 0;
    slot.life = life;
    slot.maxScale = maxScale;
    slot.mesh.visible = true;
    slot.mesh.position.set(x, 0.1, z);
    slot.mesh.scale.setScalar(0.5);
    slot.mat.color.setHex(colorHex);
    slot.mat.opacity = 0.92;
  }

  public spawnDamageNumber(opts: {
    x: number;
    y: number;
    z: number;
    text: string;
    color: string;
    scale?: number;
  }): void {
    const slot = this.damageNumbers[this.dmgCursor];
    this.dmgCursor = (this.dmgCursor + 1) % this.damageNumbers.length;
    slot.active = true;
    slot.worldX = opts.x + (Math.random() - 0.5) * 0.45;
    slot.worldY = opts.y;
    slot.worldZ = opts.z + (Math.random() - 0.5) * 0.25;
    slot.vy = 2.4;
    slot.age = 0;
    slot.life = 0.72;
    slot.baseScale = opts.scale ?? 1.0;
    slot.el.textContent = opts.text;
    slot.el.style.color = opts.color;
    slot.el.style.fontSize = `${Math.round(20 * slot.baseScale)}px`;
    slot.el.style.opacity = '1';
  }

  public syncProjectiles(
    projectiles: readonly ProjectileSimState[],
    alpha: number,
    elapsedReal: number
  ): void {
    for (let i = 0; i < this.projectileMeshes.length; i++) {
      const slot = this.projectileMeshes[i];
      if (i >= projectiles.length) {
        slot.mesh.visible = false;
        continue;
      }
      const p = projectiles[i];
      slot.mesh.visible = true;
      slot.mesh.position.set(lerp(p.prevX, p.x, alpha), 0.85, lerp(p.prevZ, p.z, alpha));
      slot.mesh.rotation.set(elapsedReal * 8, elapsedReal * 10, 0);
      slot.mesh.scale.setScalar(Math.max(0.65, p.radius * 3.0));
      slot.mat.color.set(p.color);
    }
  }

  public syncEnemyOverlays(
    enemies: readonly EnemySimState[],
    alpha: number,
    realDt: number,
    camera: THREE.Camera,
    viewW: number,
    viewH: number,
    attackTokens: ReadonlySet<string>,
    showAiDebug: boolean
  ): void {
    for (let i = 0; i < this.enemyHpBars.length; i++) {
      const bar = this.enemyHpBars[i];
      const aiEl = this.aiLabels[i];

      if (i >= enemies.length) {
        bar.wrap.style.opacity = '0';
        aiEl.style.opacity = '0';
        continue;
      }

      const e = enemies[i];
      if (e.aiState === 'dead') {
        bar.wrap.style.opacity = '0';
        aiEl.style.opacity = '0';
        continue;
      }

      const rx = lerp(e.prevX, e.x, alpha);
      const rz = lerp(e.prevZ, e.z, alpha);
      const barWorldY = e.isElite ? 2.35 : 1.9;

      _proj.set(rx, barWorldY, rz).project(camera);
      if (_proj.z < -1 || _proj.z > 1) {
        bar.wrap.style.opacity = '0';
        aiEl.style.opacity = '0';
        continue;
      }

      const sx = (_proj.x * 0.5 + 0.5) * viewW;
      const sy = (-_proj.y * 0.5 + 0.5) * viewH;

      const showBar = e.hp < e.maxHp || e.isElite;
      if (showBar) {
        const pct = Math.max(0, Math.min(100, (e.hp / Math.max(1, e.maxHp)) * 100));
        bar.ghostPct += (pct - bar.ghostPct) * (1 - Math.exp(-6 * realDt));
        if (bar.ghostPct < pct) bar.ghostPct = pct;
        bar.fill.style.width = `${pct.toFixed(1)}%`;
        bar.fill.style.background = e.isElite ? '#F4B43A' : '#FF4D5E';
        bar.ghost.style.width = `${bar.ghostPct.toFixed(1)}%`;
        bar.wrap.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -50%)`;
        bar.wrap.style.opacity = '1';
      } else {
        bar.wrap.style.opacity = '0';
      }

      if (showAiDebug) {
        const hasToken = attackTokens.has(e.id);
        aiEl.textContent = hasToken ? `${e.aiState} [Token]` : e.aiState;
        aiEl.style.borderColor =
          e.aiState === 'windup' || e.aiState === 'attack'
            ? '#FF2E7E'
            : hasToken
            ? '#FFE66D'
            : '#4CE8FF';
        const labelOffsetY = showBar ? sy - 16 : sy;
        aiEl.style.transform = `translate3d(${sx.toFixed(1)}px, ${labelOffsetY.toFixed(1)}px, 0) translate(-50%, -50%)`;
        aiEl.style.opacity = '1';
      } else {
        aiEl.style.opacity = '0';
      }
    }
  }

  public update(realDt: number, camera: THREE.Camera, viewW: number, viewH: number): void {
    for (let i = 0; i < this.afterimages.length; i++) {
      const a = this.afterimages[i];
      if (!a.active) continue;
      a.age += realDt;
      if (a.age >= a.life) {
        a.active = false;
        a.mesh.visible = false;
      } else {
        const t = a.age / a.life;
        a.mat.opacity = 0.56 * (1 - t);
      }
    }

    for (let i = 0; i < this.shockwaves.length; i++) {
      const s = this.shockwaves[i];
      if (!s.active) continue;
      s.age += realDt;
      if (s.age >= s.life) {
        s.active = false;
        s.mesh.visible = false;
      } else {
        const t = s.age / s.life;
        const ease = 1 - Math.pow(1 - t, 3);
        s.mesh.scale.setScalar(0.5 + ease * s.maxScale);
        s.mat.opacity = 0.92 * (1 - t);
      }
    }

    for (let i = 0; i < this.damageNumbers.length; i++) {
      const d = this.damageNumbers[i];
      if (!d.active) continue;
      d.age += realDt;
      if (d.age >= d.life) {
        d.active = false;
        d.el.style.opacity = '0';
        continue;
      }
      d.worldY += d.vy * realDt;
      d.vy = Math.max(0.3, d.vy - 4.2 * realDt);

      _proj.set(d.worldX, d.worldY, d.worldZ).project(camera);
      if (_proj.z < -1 || _proj.z > 1) {
        d.el.style.opacity = '0';
        continue;
      }

      const sx = (_proj.x * 0.5 + 0.5) * viewW;
      const sy = (-_proj.y * 0.5 + 0.5) * viewH;
      const t = d.age / d.life;
      // Punch-scale pops up sharply in first 120ms, then settles to 1.0
      const punch = t < 0.18 ? 1 + (0.45 * (0.18 - t)) / 0.18 : 1.0;
      const alpha = t > 0.65 ? (1 - t) / 0.35 : 1.0;

      d.el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -50%) scale(${punch.toFixed(2)})`;
      d.el.style.opacity = alpha.toFixed(2);
    }
  }

  public dispose(): void {
    for (const g of this.sharedGeos) g.dispose();
    for (const a of this.afterimages) a.mat.dispose();
    for (const s of this.shockwaves) s.mat.dispose();
    for (const p of this.projectileMeshes) p.mat.dispose();
    this.dmgContainer.remove();
  }
}
