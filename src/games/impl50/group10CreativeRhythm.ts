import * as THREE from 'three';
import { createGridFloorTexture } from '../shared/threeHelpers';
import { judgeBeatTiming } from '../shared/rules50';
import { BaseThreeGame, buildBotWorker } from '../shared/threeHelpers50';
import type { GameId, HudSnapshot } from '../types';

// ============================================================================
// 46. Battle Chef Arena — Rhythm Culinary Duel
// ============================================================================
export class BattleChefArenaGame extends BaseThreeGame {
  public readonly id: GameId = 'battle-chef-arena';
  private cursorMesh!: THREE.Mesh;
  private beatPhase = 0;
  private rivalScore = 0;
  private strikes = 0;

  protected setupScene(): void {
    this.setupAtmosphere(0x1f110b, 22, 65, { skyColor: 0xf97316, groundColor: 0x0f172a });
    const stage = new THREE.Mesh(
      new THREE.BoxGeometry(12, 0.5, 8),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.6 }),
    );
    stage.position.y = -0.25;
    this.root.add(stage);

    const sweetZone = new THREE.Mesh(
      new THREE.BoxGeometry(1.4, 0.3, 2.2),
      new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x16a34a, emissiveIntensity: 0.7 }),
    );
    sweetZone.position.set(0, 0.15, 0);
    this.root.add(sweetZone);

    this.cursorMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.8, 0.9, 1.4),
      new THREE.MeshStandardMaterial({ color: 0xf97316, emissive: 0xea580c, emissiveIntensity: 0.5 }),
    );
    this.cursorMesh.position.set(0, 0.55, 0);
    this.root.add(this.cursorMesh);
  }

  protected onStartRun(): void {
    this.beatPhase = 0;
    this.rivalScore = 0;
    this.strikes = 0;
  }

  public override handleKeyDown(code: string): void {
    if (code === 'Space') this.strikeBeat();
  }

  public override handlePointerDown(): void {
    this.strikeBeat();
  }

  public override handleAction(actionId: string): void {
    if (actionId === 'strike') this.strikeBeat();
  }

  private strikeBeat(): void {
    const pos = Math.sin(this.beatPhase * 2.8) * 3.8;
    const res = judgeBeatTiming(Math.abs(pos) * 0.08);
    this.strikes++;
    if (res.points > 0) {
      this.addScore(res.points);
      this.ctx.audio.playPickup();
      this.particles.burst(0, 1.1, 0, 14, 0x22c55e, 6);
    } else {
      this.ctx.audio.playHurt();
    }
    this.rivalScore += 85;
    if (this.strikes >= 10) {
      this.triggerFinish(this.score >= this.rivalScore, this.score >= this.rivalScore ? 'Iron Chef Victory!' : 'Rival Won!', [
        { label: 'Your Score', value: `${this.score}` },
        { label: 'Rival Chef', value: `${this.rivalScore}` },
        { label: 'Best', value: `${Math.max(this.ctx.bestScore, this.score)}` },
      ]);
    }
  }

  protected onStep(dt: number): void {
    this.beatPhase += dt;
    this.cursorMesh.position.x = Math.sin(this.beatPhase * 2.8) * 3.8;
    this.dampCamera(0, 7.5, 9.5, 0, 0.5, 0, dt, 6);
  }

  public getHudSnapshot(): HudSnapshot {
    return {
      score: this.score,
      best: Math.max(this.ctx.bestScore, this.score),
      primaryLabel: 'Round',
      primaryValue: `${this.strikes}/10`,
      secondaryLabel: 'Vs Rival',
      secondaryValue: `${this.score} vs ${this.rivalScore}`,
      statusBanner: 'Press Space or Click When Orange Block Hits Green Zone!',
      actions: [{ id: 'strike', label: 'Chop / Sear Beat', keyHint: 'Space', primary: true }],
    };
  }
}

// ============================================================================
// 47. Beat Blocks 3D — 4-Lane Rhythm Highway
// ============================================================================
export class BeatBlocks3DGame extends BaseThreeGame {
  public readonly id: GameId = 'beat-blocks-3d';
  private notes: Array<{ lane: number; z: number; hit: boolean; mesh: THREE.Mesh }> = [];
  private combo = 0;
  private spawnTimer = 0;
  private timeLeft = 45;

  protected setupScene(): void {
    this.setupAtmosphere(0x0b0f17, 26, 85, { skyColor: 0xec4899, groundColor: 0x06b6d4 });
    const highway = new THREE.Mesh(
      new THREE.PlaneGeometry(10, 32),
      new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.7 }),
    );
    highway.rotation.x = -Math.PI / 2;
    this.root.add(highway);

    const laneColors = [0xec4899, 0x06b6d4, 0xfacc15, 0x22c55e];
    [-3, -1, 1, 3].forEach((lx, i) => {
      const pad = new THREE.Mesh(
        new THREE.BoxGeometry(1.6, 0.25, 0.8),
        new THREE.MeshStandardMaterial({ color: laneColors[i], emissive: laneColors[i], emissiveIntensity: 0.6 }),
      );
      pad.position.set(lx, 0.14, 5);
      this.root.add(pad);
    });
  }

  protected onStartRun(): void {
    this.notes.forEach((n) => this.root.remove(n.mesh));
    this.notes = [];
    this.combo = 0;
    this.spawnTimer = 0;
    this.timeLeft = 45;
  }

  public override handleKeyDown(code: string): void {
    const map: Record<string, number> = { KeyD: 0, KeyF: 1, KeyJ: 2, KeyK: 3, Digit1: 0, Digit2: 1, Digit3: 2, Digit4: 3 };
    if (code in map) this.hitLane(map[code]);
  }

  public override selectTool(toolId: string): void {
    const idx = Number(toolId.replace('lane', ''));
    if (!Number.isNaN(idx)) this.hitLane(idx);
  }

  private hitLane(lane: number): void {
    const target = this.notes.find((n) => !n.hit && n.lane === lane && Math.abs(n.z - 5) < 2.2);
    if (target) {
      const res = judgeBeatTiming(Math.abs(target.z - 5) * 0.08);
      target.hit = true;
      target.mesh.visible = false;
      this.combo++;
      this.addScore(res.points + this.combo * 10);
      this.ctx.audio.playPickup();
      this.particles.burst(-3 + lane * 2, 0.8, 5, 10, 0xec4899, 5);
    } else {
      this.combo = 0;
      this.ctx.audio.playHurt();
    }
  }

  protected onStep(dt: number): void {
    this.timeLeft = Math.max(0, this.timeLeft - dt);
    if (this.timeLeft <= 0) {
      this.triggerFinish(this.score >= 800, 'Track Complete!', [
        { label: 'Max Combo', value: `${this.combo}` },
        { label: 'Score', value: `${this.score}` },
        { label: 'Best', value: `${Math.max(this.ctx.bestScore, this.score)}` },
      ]);
      return;
    }

    this.spawnTimer += dt;
    if (this.spawnTimer >= 0.65) {
      this.spawnTimer = 0;
      const lane = Math.floor(Math.random() * 4);
      const laneColors = [0xec4899, 0x06b6d4, 0xfacc15, 0x22c55e];
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(1.3, 0.7, 0.7),
        new THREE.MeshStandardMaterial({ color: laneColors[lane], emissive: laneColors[lane], emissiveIntensity: 0.5 }),
      );
      mesh.position.set(-3 + lane * 2, 0.4, -14);
      this.root.add(mesh);
      this.notes.push({ lane, z: -14, hit: false, mesh });
    }

    for (let i = this.notes.length - 1; i >= 0; i--) {
      const n = this.notes[i];
      n.z += 11 * dt;
      n.mesh.position.z = n.z;
      if (n.z > 8) {
        this.root.remove(n.mesh);
        this.notes.splice(i, 1);
      }
    }

    this.dampCamera(0, 7.5, 11.5, 0, 0, 0, dt, 6);
  }

  public getHudSnapshot(): HudSnapshot {
    return {
      score: this.score,
      best: Math.max(this.ctx.bestScore, this.score),
      primaryLabel: 'Score',
      primaryValue: `${this.score}`,
      secondaryLabel: 'Combo',
      secondaryValue: `x${this.combo}`,
      tertiaryLabel: 'Time',
      tertiaryValue: `${Math.ceil(this.timeLeft)}s`,
      statusBanner: 'Press D/F/J/K or 1-4 as Notes Cross Strike Pads',
      tools: [0, 1, 2, 3].map((i) => ({
        id: `lane${i}`,
        label: `Lane ${i + 1}`,
        keyHint: ['D', 'F', 'J', 'K'][i],
        badgeText: 'Hit',
        roleHint: 'Strike Beat',
        active: false,
      })),
    };
  }
}

// ============================================================================
// 48. Light Painter — Interactive 3D Luminous Constellation Studio
// ============================================================================
export class LightPainterGame extends BaseThreeGame {
  public readonly id: GameId = 'light-painter';
  private brush!: THREE.Mesh;
  private stamps: THREE.Mesh[] = [];
  private bx = 0;
  private bz = 0;
  private colorIdx = 0;
  private readonly colors = [0x2dd4bf, 0x818cf8, 0xf472b6, 0xfacc15];

  protected setupScene(): void {
    this.setupAtmosphere(0x030712, 22, 70, { skyColor: 0x2dd4bf, groundColor: 0x0f172a });
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(24, 20),
      new THREE.MeshStandardMaterial({ color: 0x090d16, roughness: 0.9 }),
    );
    floor.rotation.x = -Math.PI / 2;
    this.root.add(floor);

    this.brush = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.45, 0),
      new THREE.MeshStandardMaterial({ color: 0x2dd4bf, emissive: 0x2dd4bf, emissiveIntensity: 1.2 }),
    );
    this.brush.position.y = 1.4;
    this.root.add(this.brush);
  }

  protected onStartRun(): void {
    this.stamps.forEach((s) => this.root.remove(s));
    this.stamps = [];
    this.bx = 0;
    this.bz = 0;
  }

  public override handleKeyDown(code: string): void {
    if (code === 'Space') this.stampGlow(this.bx, 1.4, this.bz);
    if (code >= 'Digit1' && code <= 'Digit4') this.colorIdx = Number(code.replace('Digit', '')) - 1;
  }

  public override selectTool(toolId: string): void {
    const idx = Number(toolId.replace('c', ''));
    if (!Number.isNaN(idx)) this.colorIdx = idx;
  }

  public override handlePointerDown(ndcX: number, ndcY: number): void {
    const pt = this.raycastFloor(ndcX, ndcY, 1.2);
    if (!pt) return;
    this.bx = THREE.MathUtils.clamp(pt.x, -8, 8);
    this.bz = THREE.MathUtils.clamp(pt.z, -6, 6);
    this.stampGlow(this.bx, 1.4, this.bz);
  }

  public override handleAction(actionId: string): void {
    if (actionId === 'finish') {
      this.triggerFinish(true, 'Light Sculpture Saved!', [
        { label: 'Nodes Placed', value: `${this.stamps.length}` },
        { label: 'Score', value: `${this.score}` },
        { label: 'Best', value: `${Math.max(this.ctx.bestScore, this.score)}` },
      ]);
    }
  }

  private stampGlow(x: number, y: number, z: number): void {
    const hex = this.colors[this.colorIdx];
    const m = new THREE.Mesh(
      new THREE.SphereGeometry(0.32, 12, 10),
      new THREE.MeshStandardMaterial({ color: hex, emissive: hex, emissiveIntensity: 1.1 }),
    );
    m.position.set(x, y, z);
    this.root.add(m);
    this.stamps.push(m);
    this.addScore(50);
    this.ctx.audio.playPickup();
    this.particles.burst(x, y, z, 8, hex, 4);
  }

  protected onStep(dt: number): void {
    const mx = (this.ctx.input.isHeld('KeyD') || this.ctx.input.isHeld('ArrowRight') ? 1 : 0) -
      (this.ctx.input.isHeld('KeyA') || this.ctx.input.isHeld('ArrowLeft') ? 1 : 0);
    const mz = (this.ctx.input.isHeld('KeyS') || this.ctx.input.isHeld('ArrowDown') ? 1 : 0) -
      (this.ctx.input.isHeld('KeyW') || this.ctx.input.isHeld('ArrowUp') ? 1 : 0);
    this.bx = THREE.MathUtils.clamp(this.bx + mx * 7 * dt, -8, 8);
    this.bz = THREE.MathUtils.clamp(this.bz + mz * 7 * dt, -6, 6);
    this.brush.position.set(this.bx, 1.4 + Math.sin(this.elapsedRun * 4) * 0.2, this.bz);
    this.brush.rotation.y += dt * 2;
    this.dampCamera(0, 10, 12, 0, 1, 0, dt, 6);
  }

  public getHudSnapshot(): HudSnapshot {
    return {
      score: this.score,
      best: Math.max(this.ctx.bestScore, this.score),
      primaryLabel: 'Light Nodes',
      primaryValue: `${this.stamps.length}`,
      secondaryLabel: 'Palette',
      secondaryValue: ['Teal', 'Indigo', 'Rose', 'Gold'][this.colorIdx],
      statusBanner: 'Click Canvas or WASD + Space to Sculpt Glowing 3D Light Art',
      tools: ['Teal', 'Indigo', 'Rose', 'Gold'].map((name, i) => ({
        id: `c${i}`,
        label: name,
        keyHint: `${i + 1}`,
        badgeText: 'Color',
        roleHint: 'Brush Hue',
        active: this.colorIdx === i,
      })),
      actions: [{ id: 'finish', label: 'Save Gallery', primary: true }],
    };
  }
}

// ============================================================================
// 49. Mini Golf Course Builder — Build Hole & Playtest
// ============================================================================
export class MiniGolfCourseBuilderGame extends BaseThreeGame {
  public readonly id: GameId = 'mini-golf-course-builder';
  private props: Array<{ kind: 'bumper' | 'boost'; mesh: THREE.Mesh }> = [];
  private ball!: THREE.Mesh;
  private testing = false;
  private bx = 0;
  private bz = 6;
  private vx = 0;
  private vz = 0;
  private toolKind: 'bumper' | 'boost' = 'bumper';

  protected setupScene(): void {
    this.setupAtmosphere(0x166534, 26, 85, { skyColor: 0xbae6fd, groundColor: 0x14532d });
    const green = new THREE.Mesh(
      new THREE.BoxGeometry(10, 0.5, 16),
      new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.75 }),
    );
    green.position.y = -0.25;
    this.root.add(green);

    const cup = new THREE.Mesh(
      new THREE.CylinderGeometry(0.65, 0.65, 0.1, 16),
      new THREE.MeshStandardMaterial({ color: 0x0f172a }),
    );
    cup.position.set(0, 0.05, -6);
    this.root.add(cup);

    this.ball = new THREE.Mesh(
      new THREE.SphereGeometry(0.3, 14, 12),
      new THREE.MeshStandardMaterial({ color: 0xffffff }),
    );
    this.root.add(this.ball);
  }

  protected onStartRun(): void {
    this.testing = false;
    this.bx = 0;
    this.bz = 6;
    this.vx = 0;
    this.vz = 0;
    this.props.forEach((p) => this.root.remove(p.mesh));
    this.props = [];
  }

  public override handlePointerDown(ndcX: number, ndcY: number): void {
    if (this.testing) return;
    const pt = this.raycastFloor(ndcX, ndcY, 0);
    if (!pt || this.props.length >= 6) return;
    const hex = this.toolKind === 'bumper' ? 0xf97316 : 0x38bdf8;
    const m = new THREE.Mesh(
      this.toolKind === 'bumper' ? new THREE.CylinderGeometry(0.7, 0.7, 0.6, 12) : new THREE.BoxGeometry(1.8, 0.16, 1.8),
      new THREE.MeshStandardMaterial({ color: hex }),
    );
    m.position.set(THREE.MathUtils.clamp(pt.x, -4, 4), 0.3, THREE.MathUtils.clamp(pt.z, -4, 4));
    this.root.add(m);
    this.props.push({ kind: this.toolKind, mesh: m });
    this.addScore(60);
    this.ctx.audio.playClick();
  }

  public override handleKeyDown(code: string): void {
    if (code === 'Digit1') this.toolKind = 'bumper';
    if (code === 'Digit2') this.toolKind = 'boost';
    if (code === 'Space') this.startPlaytest();
  }

  public override selectTool(toolId: string): void {
    if (toolId === 'bumper' || toolId === 'boost') this.toolKind = toolId;
  }

  public override handleAction(actionId: string): void {
    if (actionId === 'play') this.startPlaytest();
  }

  private startPlaytest(): void {
    if (this.testing) return;
    this.testing = true;
    this.vx = (Math.random() - 0.5) * 1.6;
    this.vz = -11;
    this.ctx.audio.playDash();
  }

  protected onStep(dt: number): void {
    if (this.testing) {
      this.bx += this.vx * dt;
      this.bz += this.vz * dt;
      this.vx *= 1 - dt * 0.4;
      this.vz *= 1 - dt * 0.4;
      if (this.bx > 4.6 || this.bx < -4.6) this.vx *= -0.9;
      for (const p of this.props) {
        if (Math.hypot(this.bx - p.mesh.position.x, this.bz - p.mesh.position.z) < 1.1) {
          if (p.kind === 'boost') this.vz -= 6 * dt;
          else {
            this.vx += (this.bx - p.mesh.position.x) * 6;
            this.addScore(40);
          }
        }
      }
      if (Math.hypot(this.bx, this.bz + 6) < 0.85) {
        this.addScore(350);
        this.triggerFinish(true, 'Course Verified!', [
          { label: 'Course Props', value: `${this.props.length}` },
          { label: 'Score', value: `${this.score}` },
          { label: 'Best', value: `${Math.max(this.ctx.bestScore, this.score)}` },
        ]);
        return;
      }
      if (this.bz < -8.5 || Math.hypot(this.vx, this.vz) < 0.3) {
        this.testing = false;
        this.bx = 0;
        this.bz = 6;
      }
    }
    this.ball.position.set(this.bx, 0.3, this.bz);
    this.dampCamera(0, 12, 11, 0, 0, -1, dt, 6);
  }

  public getHudSnapshot(): HudSnapshot {
    return {
      score: this.score,
      best: Math.max(this.ctx.bestScore, this.score),
      primaryLabel: 'Course Props',
      primaryValue: `${this.props.length}/6`,
      secondaryLabel: 'Mode',
      secondaryValue: this.testing ? 'Playtest' : 'Editor',
      statusBanner: 'Click Green to Place Bumpers/Boosters · Space Playtest Your Hole',
      tools: [
        { id: 'bumper', label: 'Bumper', keyHint: '1', badgeText: 'Bounce', roleHint: 'Deflect', active: this.toolKind === 'bumper' },
        { id: 'boost', label: 'Boost Pad', keyHint: '2', badgeText: '+Spd', roleHint: 'Accelerate', active: this.toolKind === 'boost' },
      ],
      actions: [{ id: 'play', label: 'Test Hole', keyHint: 'Space', primary: true, disabled: this.testing }],
    };
  }
}

// ============================================================================
// 50. Dungeon Room Designer — Build Traps & Defend Against AI Heroes
// ============================================================================
export class DungeonRoomDesignerGame extends BaseThreeGame {
  public readonly id: GameId = 'dungeon-room-designer';
  private traps: Array<{ kind: 'spike' | 'turret'; mesh: THREE.Mesh }> = [];
  private heroes: Array<{ z: number; hp: number; mesh: THREE.Group }> = [];
  private selectedTrap: 'spike' | 'turret' = 'spike';
  private testing = false;
  private defeated = 0;

  protected setupScene(): void {
    this.setupAtmosphere(0x1e1024, 24, 75, { skyColor: 0xa855f7, groundColor: 0x0f172a });
    const tex = createGridFloorTexture('#18181b', '#27272a', '#a855f7', this.ctx.renderer, 6);
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(14, 18),
      new THREE.MeshStandardMaterial({ map: tex, color: 0xffffff, roughness: 0.75 }),
    );
    floor.rotation.x = -Math.PI / 2;
    this.root.add(floor);

    const chest = new THREE.Mesh(
      new THREE.BoxGeometry(1.8, 1.1, 1.2),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.5 }),
    );
    chest.position.set(0, 0.55, -7);
    this.root.add(chest);
  }

  protected onStartRun(): void {
    this.testing = false;
    this.defeated = 0;
    this.traps.forEach((t) => this.root.remove(t.mesh));
    this.traps = [];
    this.heroes.forEach((h) => this.root.remove(h.mesh));
    this.heroes = [];
  }

  public override handlePointerDown(ndcX: number, ndcY: number): void {
    if (this.testing) return;
    const pt = this.raycastFloor(ndcX, ndcY, 0);
    if (!pt || this.traps.length >= 6) return;
    const hex = this.selectedTrap === 'spike' ? 0xef4444 : 0xa855f7;
    const m = new THREE.Mesh(
      this.selectedTrap === 'spike' ? new THREE.ConeGeometry(0.65, 1.1, 6) : new THREE.CylinderGeometry(0.55, 0.7, 1.4, 10),
      new THREE.MeshStandardMaterial({ color: hex }),
    );
    m.position.set(THREE.MathUtils.clamp(pt.x, -4, 4), 0.55, THREE.MathUtils.clamp(pt.z, -5, 5));
    this.root.add(m);
    this.traps.push({ kind: this.selectedTrap, mesh: m });
    this.ctx.audio.playClick();
  }

  public override handleKeyDown(code: string): void {
    if (code === 'Digit1') this.selectedTrap = 'spike';
    if (code === 'Digit2') this.selectedTrap = 'turret';
    if (code === 'Space') this.spawnHeroes();
  }

  public override selectTool(toolId: string): void {
    if (toolId === 'spike' || toolId === 'turret') this.selectedTrap = toolId;
  }

  public override handleAction(actionId: string): void {
    if (actionId === 'test') this.spawnHeroes();
  }

  private spawnHeroes(): void {
    if (this.testing) return;
    this.testing = true;
    for (let i = 0; i < 4; i++) {
      const m = buildBotWorker(0x38bdf8);
      m.position.set((i - 1.5) * 1.8, 0, 7 + i * 1.4);
      this.root.add(m);
      this.heroes.push({ z: 7 + i * 1.4, hp: 50, mesh: m });
    }
    this.ctx.audio.playDash();
  }

  protected onStep(dt: number): void {
    if (this.testing) {
      for (let i = this.heroes.length - 1; i >= 0; i--) {
        const h = this.heroes[i];
        h.z -= 3.2 * dt;
        h.mesh.position.z = h.z;
        for (const t of this.traps) {
          if (Math.hypot(h.mesh.position.x - t.mesh.position.x, h.z - t.mesh.position.z) < 2.2) {
            h.hp -= (t.kind === 'spike' ? 35 : 25) * dt;
          }
        }
        if (h.hp <= 0) {
          this.root.remove(h.mesh);
          this.heroes.splice(i, 1);
          this.defeated++;
          this.addScore(180);
          this.particles.burst(h.mesh.position.x, 1, h.z, 12, 0xa855f7, 5);
          this.ctx.audio.playPickup();
        } else if (h.z <= -6.5) {
          this.triggerFinish(false, 'Vault Looted!', [
            { label: 'Heroes Stopped', value: `${this.defeated}/4` },
            { label: 'Score', value: `${this.score}` },
            { label: 'Best', value: `${Math.max(this.ctx.bestScore, this.score)}` },
          ]);
          return;
        }
      }
      if (this.heroes.length === 0) {
        this.triggerFinish(true, 'Dungeon Unbeatable!', [
          { label: 'Heroes Stopped', value: '4/4' },
          { label: 'Traps Used', value: `${this.traps.length}` },
          { label: 'Score', value: `${this.score}` },
        ]);
        return;
      }
    }
    this.dampCamera(0, 13, 12, 0, 0, 0, dt, 6);
  }

  public getHudSnapshot(): HudSnapshot {
    return {
      score: this.score,
      best: Math.max(this.ctx.bestScore, this.score),
      primaryLabel: 'Traps',
      primaryValue: `${this.traps.length}/6`,
      secondaryLabel: 'Stopped',
      secondaryValue: `${this.defeated}/4`,
      statusBanner: 'Place Up to 6 Traps · Space Unleash AI Adventurers',
      tools: [
        { id: 'spike', label: 'Spike Trap', keyHint: '1', badgeText: 'High Dmg', roleHint: 'Melee Floor', active: this.selectedTrap === 'spike' },
        { id: 'turret', label: 'Arc Turret', keyHint: '2', badgeText: 'Ranged', roleHint: 'Zap Radius', active: this.selectedTrap === 'turret' },
      ],
      actions: [{ id: 'test', label: 'Send Heroes', keyHint: 'Space', primary: true, disabled: this.testing }],
    };
  }
}
