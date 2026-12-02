import type { WeightClass } from '../combat/feel';

export class SoundSynth {
  private ctx: AudioContext | null = null;
  private muted = false;
  private lastPitchMultiplier = 1.0;

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(m: boolean): void {
    this.muted = m;
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    return this.muted;
  }

  public unlock(): void {
    if (typeof window === 'undefined') return;
    const active = (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } })
      .userActivation?.hasBeenActive;
    if (active === false) return;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  private nextPitch(): number {
    let candidate = 1.0;
    for (let i = 0; i < 4; i++) {
      candidate = 0.92 + Math.random() * 0.16;
      if (Math.abs(candidate - this.lastPitchMultiplier) > 0.025) break;
    }
    this.lastPitchMultiplier = candidate;
    return candidate;
  }

  private playNoiseBurst(durationSec: number, filterFreq: number, q: number, volume: number): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const bufLen = Math.max(64, Math.floor(this.ctx.sampleRate * durationSec));
    const buf = this.ctx.createBuffer(1, bufLen, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < bufLen; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / bufLen);
    }
    const noise = this.ctx.createBufferSource();
    noise.buffer = buf;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(filterFreq, now);
    filter.Q.value = q;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + durationSec);

    noise.connect(filter).connect(gain).connect(this.ctx.destination);
    noise.start(now);
  }

  public playPunch(stepIndex: number): void {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx || this.ctx.state !== 'running') return;

    const now = this.ctx.currentTime;
    const p = this.nextPitch();
    const isFinisher = stepIndex >= 2;

    const thump = this.ctx.createOscillator();
    const thumpGain = this.ctx.createGain();
    thump.type = isFinisher ? 'triangle' : 'sine';
    thump.frequency.setValueAtTime((isFinisher ? 185 : 140) * p, now);
    thump.frequency.exponentialRampToValueAtTime(42, now + (isFinisher ? 0.15 : 0.09));
    thumpGain.gain.setValueAtTime(isFinisher ? 0.22 : 0.14, now);
    thumpGain.gain.exponentialRampToValueAtTime(0.001, now + (isFinisher ? 0.16 : 0.1));
    thump.connect(thumpGain).connect(this.ctx.destination);
    thump.start(now);
    thump.stop(now + 0.18);

    this.playNoiseBurst(isFinisher ? 0.13 : 0.075, (isFinisher ? 920 : 1280) * p, 1.8, isFinisher ? 0.18 : 0.12);
  }

  public playHitImpact(stepIndex: number, isCrit: boolean, weightClass: WeightClass): void {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx || this.ctx.state !== 'running') return;

    const now = this.ctx.currentTime;
    const p = this.nextPitch();
    const isFinisher = stepIndex >= 2;

    // Layer 1: Low Thump
    const low = this.ctx.createOscillator();
    const lowGain = this.ctx.createGain();
    low.type = 'sine';
    low.frequency.setValueAtTime((isFinisher ? 130 : 105) * p, now);
    low.frequency.exponentialRampToValueAtTime(34, now + (isFinisher ? 0.2 : 0.11));
    lowGain.gain.setValueAtTime(isFinisher ? 0.34 : 0.22, now);
    lowGain.gain.exponentialRampToValueAtTime(0.001, now + (isFinisher ? 0.22 : 0.12));
    low.connect(lowGain).connect(this.ctx.destination);
    low.start(now);
    low.stop(now + 0.23);

    // Layer 2: Mid Crack
    this.playNoiseBurst(isFinisher ? 0.14 : 0.08, (weightClass === 'heavy' ? 680 : 1150) * p, 2.2, isFinisher ? 0.26 : 0.18);

    // Layer 3: High Tick (armored metallic clank or crit punch chime)
    const tick = this.ctx.createOscillator();
    const tickGain = this.ctx.createGain();
    tick.type = weightClass === 'armored' ? 'triangle' : 'square';
    const baseTick = weightClass === 'armored' ? 880 : isCrit ? 760 : 520;
    tick.frequency.setValueAtTime(baseTick * p, now);
    tick.frequency.exponentialRampToValueAtTime(baseTick * 0.45 * p, now + 0.08);
    tickGain.gain.setValueAtTime(isCrit || weightClass === 'armored' ? 0.14 : 0.07, now);
    tickGain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    tick.connect(tickGain).connect(this.ctx.destination);
    tick.start(now);
    tick.stop(now + 0.1);
  }

  public playParrySuccess(): void {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const p = this.nextPitch();

    const freqs = [587, 880, 1318];
    for (const f of freqs) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f * p, now);
      osc.frequency.exponentialRampToValueAtTime(f * 0.96 * p, now + 0.32);
      gain.gain.setValueAtTime(0.16, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
      osc.connect(gain).connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.36);
    }
    this.playNoiseBurst(0.09, 2200 * p, 3.0, 0.2);
  }

  public playGuardBlock(): void {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const p = this.nextPitch();

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(240 * p, now);
    osc.frequency.exponentialRampToValueAtTime(85, now + 0.1);
    gain.gain.setValueAtTime(0.2, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.12);
    this.playNoiseBurst(0.06, 900 * p, 2.0, 0.14);
  }

  public playDash(isPerfectDodge: boolean): void {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx || this.ctx.state !== 'running') return;
    const p = this.nextPitch();
    this.playNoiseBurst(0.12, 1600 * p, 1.2, 0.14);

    if (isPerfectDodge) {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(740 * p, now);
      osc.frequency.exponentialRampToValueAtTime(1180 * p, now + 0.18);
      gain.gain.setValueAtTime(0.15, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
      osc.connect(gain).connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.21);
    }
  }

  public playTelegraphCue(): void {
    if (this.muted) return;
    if (!this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(440, now + 0.24);
    gain.gain.setValueAtTime(0.06, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.26);
  }

  public playFootstep(): void {
    if (this.muted) return;
    if (!this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const p = this.nextPitch();

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(95 * p, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.045);
    gain.gain.setValueAtTime(0.045, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.055);
  }

  public playWeaponSwing(archetype: string, stepIndex: number): void {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const p = this.nextPitch();

    if (archetype === 'pistol_shot') {
      this.playNoiseBurst(0.11, 2100 * p, 1.5, 0.24);
      const pop = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      pop.type = 'triangle';
      pop.frequency.setValueAtTime(340 * p, now);
      pop.frequency.exponentialRampToValueAtTime(75, now + 0.09);
      g.gain.setValueAtTime(0.22, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
      pop.connect(g).connect(this.ctx.destination);
      pop.start(now);
      pop.stop(now + 0.11);
      return;
    }

    if (archetype === 'staff_bolt') {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(480 * p, now);
      osc.frequency.exponentialRampToValueAtTime(920 * p, now + 0.14);
      g.gain.setValueAtTime(0.14, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
      osc.connect(g).connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.16);
      return;
    }

    if (archetype === 'hammer_slam') {
      this.playPunch(2);
      return;
    }

    if (archetype === 'sword_slash' || archetype === 'spear_thrust') {
      const freq = archetype === 'spear_thrust' ? 1650 : 1220;
      this.playNoiseBurst(0.09, freq * p, 2.4, 0.16);
      return;
    }

    this.playPunch(stepIndex);
  }

  public playWeaponSwap(): void {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const p = this.nextPitch();
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(360 * p, now);
    osc.frequency.exponentialRampToValueAtTime(640 * p, now + 0.07);
    g.gain.setValueAtTime(0.1, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    osc.connect(g).connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  public playSkillCast(slot: 'Q' | 'E', characterId: string): void {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const p = this.nextPitch();
    const base = characterId === 'astral_weaver' ? (slot === 'Q' ? 540 : 660) : slot === 'Q' ? 170 : 320;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = characterId === 'astral_weaver' ? 'sine' : 'triangle';
    osc.frequency.setValueAtTime(base * p, now);
    osc.frequency.exponentialRampToValueAtTime(slot === 'Q' ? base * 1.45 : base * 0.7, now + 0.22);
    g.gain.setValueAtTime(0.18, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(g).connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.25);
  }

  public playShieldBlock(): void {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const p = this.nextPitch();
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(195 * p, now);
    osc.frequency.exponentialRampToValueAtTime(75, now + 0.11);
    g.gain.setValueAtTime(0.22, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(g).connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.13);
    this.playNoiseBurst(0.06, 750 * p, 2.2, 0.15);
  }

  public playExplosion(): void {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(145, now);
    osc.frequency.exponentialRampToValueAtTime(28, now + 0.34);
    g.gain.setValueAtTime(0.32, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
    osc.connect(g).connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.38);
    this.playNoiseBurst(0.26, 480, 1.1, 0.32);
  }

  public playPickup(kind: 'coin' | 'energy_orb' | 'heal_orb'): void {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const p = this.nextPitch();
    const f1 = kind === 'coin' ? 880 : kind === 'energy_orb' ? 620 : 523;
    const f2 = kind === 'coin' ? 1320 : kind === 'energy_orb' ? 930 : 784;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = kind === 'coin' ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(f1 * p, now);
    osc.frequency.setValueAtTime(f2 * p, now + 0.045);
    g.gain.setValueAtTime(0.14, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.connect(g).connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  public playGateSlam(locked: boolean): void {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(locked ? 130 : 280, now);
    osc.frequency.exponentialRampToValueAtTime(locked ? 44 : 420, now + 0.2);
    g.gain.setValueAtTime(0.2, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc.connect(g).connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.24);
    if (locked) this.playNoiseBurst(0.12, 340, 1.4, 0.2);
  }

  public playEnemySpawnPoof(): void {
    if (this.muted) return;
    if (!this.ctx || this.ctx.state !== 'running') return;
    const p = this.nextPitch();
    this.playNoiseBurst(0.09, 980 * p, 1.8, 0.1);
  }

  public playRoomClearFanfare(): void {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    for (let i = 0; i < notes.length; i++) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      const t0 = now + i * 0.075;
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(notes[i], t0);
      g.gain.setValueAtTime(0.14, t0);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.3);
      osc.connect(g).connect(this.ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.32);
    }
  }

  public playArmorBreak(): void {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    this.playNoiseBurst(0.08, 3200, 3.0, 0.2);
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1100, now);
    osc.frequency.exponentialRampToValueAtTime(340, now + 0.12);
    g.gain.setValueAtTime(0.16, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    osc.connect(g).connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.14);
  }
}
