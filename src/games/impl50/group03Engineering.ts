import * as THREE from 'three';
import { createGridFloorTexture } from '../shared/threeHelpers';
import { BRIDGE_COSTS, type BridgeMaterial, evaluateBridgeSpan } from '../shared/rules50';
import {
  BaseThreeGame,
  buildCargoTruck,
  buildMechWalker,
} from '../shared/threeHelpers50';
import type { GameId, HudSnapshot } from '../types';

// ============================================================================
// 11. Marble Factory — Automated Track Builder
// ============================================================================
export class MarbleFactoryGame extends BaseThreeGame {
  public readonly id: GameId = 'marble-factory';
  private tiles: Array<{ gx: number; gz: number; kind: 'empty' | 'ramp' | 'split' | 'boost'; mesh: THREE.Mesh }> = [];
  private marbles: Array<{ x: number; z: number; vx: number; vz: number; color: number; mesh: THREE.Mesh }> = [];
  private selectedKind: 'ramp' | 'split' | 'boost' = 'ramp';
  private delivered = 0;
  private timeLeft = 75;

  protected setupScene(): void {
    this.setupAtmosphere(0x0f172a, 28, 85, { skyColor: 0x14b8a6, groundColor: 0x1e293b });
    const tex = createGridFloorTexture('#0b1120', '#1e293b', '#14b8a6', this.ctx.renderer, 6);
    const floor = new THREE.Mesh(
      new THREE.BoxGeometry(16, 0.5, 16),
      new THREE.MeshStandardMaterial({ map: tex, color: 0xffffff, roughness: 0.7 }),
    );
    floor.position.y = -0.25;
    this.root.add(floor);

    this.tiles = [];
    for (let gx = -2; gx <= 2; gx++) {
      for (let gz = -2; gz <= 2; gz++) {
        const m = new THREE.Mesh(
          new THREE.BoxGeometry(2.6, 0.16, 2.6),
          new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.6 }),
        );
        m.position.set(gx * 2.8, 0.08, gz * 2.8);
        this.root.add(m);
        this.tiles.push({ gx, gz, kind: 'empty', mesh: m });
      }
    }

    const hopper = new THREE.Mesh(
      new THREE.CylinderGeometry(1.3, 0.9, 0.9, 16),
      new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x16a34a, emissiveIntensity: 0.5 }),
    );
    hopper.position.set(5.6, 0.45, 5.6);
    this.root.add(hopper);
  }

  protected onStartRun(): void {
    this.delivered = 0;
    this.timeLeft = 75;
    this.marbles.forEach((mb) => this.root.remove(mb.mesh));
    this.marbles = [];
    this.tiles.forEach((t) => {
      t.kind = 'empty';
      (t.mesh.material as THREE.MeshStandardMaterial).color.setHex(0x1e293b);
    });
    this.spawnMarble();
  }

  private spawnMarble(): void {
    if (this.marbles.length >= 12) return;
    const hex = this.marbles.length % 2 === 0 ? 0x38bdf8 : 0xfbbf24;
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.38, 12, 10),
      new THREE.MeshStandardMaterial({ color: hex, metalness: 0.6, roughness: 0.2 }),
    );
    mesh.position.set(-5.6, 0.45, -5.6);
    this.root.add(mesh);
    this.marbles.push({ x: -5.6, z: -5.6, vx: 3.2, vz: 2.8, color: hex, mesh });
  }

  public override handlePointerDown(ndcX: number, ndcY: number): void {
    const hits = this.raycastObjects(ndcX, ndcY, this.tiles.map((t) => t.mesh));
    if (hits.length === 0) return;
    const tile = this.tiles.find((t) => t.mesh === hits[0].object);
    if (!tile) return;
    tile.kind = this.selectedKind;
    const col = this.selectedKind === 'ramp' ? 0x14b8a6 : this.selectedKind === 'split' ? 0xf59e0b : 0x38bdf8;
    (tile.mesh.material as THREE.MeshStandardMaterial).color.setHex(col);
    this.ctx.audio.playClick();
  }

  public override handleKeyDown(code: string): void {
    if (code === 'Digit1') this.selectedKind = 'ramp';
    if (code === 'Digit2') this.selectedKind = 'split';
    if (code === 'Digit3') this.selectedKind = 'boost';
    if (code === 'Space') this.spawnMarble();
  }

  public override selectTool(toolId: string): void {
    if (toolId === 'ramp' || toolId === 'split' || toolId === 'boost') this.selectedKind = toolId;
  }

  public override handleAction(actionId: string): void {
    if (actionId === 'release') this.spawnMarble();
  }

  protected onStep(dt: number): void {
    this.timeLeft = Math.max(0, this.timeLeft - dt);
    if (this.timeLeft <= 0) {
      this.triggerFinish(this.delivered >= 8, 'Production Shift Ended', [
        { label: 'Delivered', value: `${this.delivered}/10` },
        { label: 'Score', value: `${this.score}` },
        { label: 'Best', value: `${Math.max(this.ctx.bestScore, this.score)}` },
      ]);
      return;
    }

    if (Math.random() < dt * 0.45) this.spawnMarble();

    for (let i = this.marbles.length - 1; i >= 0; i--) {
      const m = this.marbles[i];
      for (const t of this.tiles) {
        if (t.kind !== 'empty' && Math.hypot(m.x - t.gx * 2.8, m.z - t.gz * 2.8) < 1.35) {
          if (t.kind === 'boost') {
            m.vx += 4 * dt;
            m.vz += 4 * dt;
          } else if (t.kind === 'split') {
            m.vx = 3.5;
            m.vz = 1.5;
          } else {
            m.vx = 2.6;
            m.vz = 3.2;
          }
        }
      }
      m.x += m.vx * dt;
      m.z += m.vz * dt;
      if (m.x > 6.8 || m.x < -6.8) m.vx *= -0.9;
      if (m.z > 6.8 || m.z < -6.8) m.vz *= -0.9;
      m.mesh.position.set(m.x, 0.45, m.z);

      if (Math.hypot(m.x - 5.6, m.z - 5.6) < 1.5) {
        this.root.remove(m.mesh);
        this.marbles.splice(i, 1);
        this.delivered++;
        this.addScore(150);
        this.ctx.audio.playPickup();
        this.particles.burst(5.6, 0.8, 5.6, 10, 0x22c55e, 5);
        if (this.delivered >= 10) {
          this.triggerFinish(true, 'Quota Met!', [
            { label: 'Delivered', value: '10/10' },
            { label: 'Time Left', value: `${Math.ceil(this.timeLeft)}s` },
            { label: 'Score', value: `${this.score}` },
          ]);
          return;
        }
      }
    }

    this.dampCamera(0, 15, 13, 0, 0, 0, dt, 6);
  }

  public getHudSnapshot(): HudSnapshot {
    return {
      score: this.score,
      best: Math.max(this.ctx.bestScore, this.score),
      primaryLabel: 'Orders',
      primaryValue: `${this.delivered}/10`,
      secondaryLabel: 'Time',
      secondaryValue: `${Math.ceil(this.timeLeft)}s`,
      statusBanner: '1-3 Select Track · Click Grid Place · Space Release',
      tools: [
        { id: 'ramp', label: 'Chute', keyHint: '1', badgeText: 'Guide', roleHint: 'Aim Hopper', active: this.selectedKind === 'ramp' },
        { id: 'split', label: 'Diverter', keyHint: '2', badgeText: 'Steer X', roleHint: 'Redirect', active: this.selectedKind === 'split' },
        { id: 'boost', label: 'Booster', keyHint: '3', badgeText: '2x Spd', roleHint: 'Accelerate', active: this.selectedKind === 'boost' },
      ],
      actions: [{ id: 'release', label: 'Release Marble', keyHint: 'Space', primary: true }],
    };
  }
}

// ============================================================================
// 12. Stack Architect — Crane Precision Tower Stacker
// ============================================================================
export class StackArchitectGame extends BaseThreeGame {
  public readonly id: GameId = 'stack-architect';
  private blocks: THREE.Mesh[] = [];
  private craneBlock!: THREE.Mesh;
  private craneX = 0;
  private towerTopX = 0;
  private floors = 0;
  private stability = 100;

  protected setupScene(): void {
    this.setupAtmosphere(0x0f172a, 28, 95, { skyColor: 0x38bdf8, groundColor: 0x1e293b });
    const plinth = new THREE.Mesh(
      new THREE.BoxGeometry(5, 0.8, 5),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.7 }),
    );
    plinth.position.y = -0.4;
    this.root.add(plinth);

    this.craneBlock = new THREE.Mesh(
      new THREE.BoxGeometry(3.2, 0.9, 3.2),
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.35, metalness: 0.25 }),
    );
    this.root.add(this.craneBlock);
  }

  protected onStartRun(): void {
    this.blocks.forEach((b) => this.root.remove(b));
    this.blocks = [];
    this.floors = 0;
    this.towerTopX = 0;
    this.stability = 100;
  }

  public override handleKeyDown(code: string): void {
    if (code === 'Space') this.dropBlock();
  }

  public override handlePointerDown(): void {
    this.dropBlock();
  }

  public override handleAction(actionId: string): void {
    if (actionId === 'drop') this.dropBlock();
  }

  private dropBlock(): void {
    const offset = Math.abs(this.craneX - this.towerTopX);
    if (offset > 1.85) {
      this.ctx.audio.playCrash(0.7);
      this.triggerFinish(this.floors >= 6, 'Tower Toppled!', [
        { label: 'Floors', value: `${this.floors}` },
        { label: 'Score', value: `${this.score}` },
        { label: 'Best', value: `${Math.max(this.ctx.bestScore, this.score)}` },
      ]);
      return;
    }
    const w = Math.max(1.2, 3.2 - this.floors * 0.08);
    const colors = [0x38bdf8, 0xf59e0b, 0x22c55e, 0xa855f7];
    const placed = new THREE.Mesh(
      new THREE.BoxGeometry(w, 0.9, w),
      new THREE.MeshStandardMaterial({ color: colors[this.floors % colors.length], roughness: 0.4 }),
    );
    placed.position.set(this.craneX, 0.45 + this.floors * 0.9, 0);
    placed.castShadow = true;
    this.root.add(placed);
    this.blocks.push(placed);
    this.towerTopX = this.craneX;
    this.floors++;
    this.stability = Math.max(15, Math.round(this.stability - offset * 28));
    this.addScore(100 + Math.round((1.85 - offset) * 120));
    this.ctx.audio.playPickup();
    this.particles.burst(this.craneX, placed.position.y, 0, 12, 0xfacc15, 5);
    if (this.floors >= 12) {
      this.triggerFinish(true, 'Skyscraper Complete!', [
        { label: 'Floors', value: '12/12' },
        { label: 'Stability', value: `${this.stability}%` },
        { label: 'Score', value: `${this.score}` },
      ]);
    }
  }

  protected onStep(dt: number): void {
    this.craneX = Math.sin(this.elapsedRun * (2.2 + this.floors * 0.14)) * 3.1;
    const h = 2.4 + this.floors * 0.9;
    this.craneBlock.position.set(this.craneX, h, 0);
    this.dampCamera(0, h + 3.5, 13, 0, Math.max(1, h - 1.5), 0, dt, 5);
  }

  public getHudSnapshot(): HudSnapshot {
    return {
      score: this.score,
      best: Math.max(this.ctx.bestScore, this.score),
      primaryLabel: 'Floors',
      primaryValue: `${this.floors}/12`,
      secondaryLabel: 'Stability',
      secondaryValue: `${this.stability}%`,
      healthPct: this.stability,
      statusBanner: 'Space or Click when Block Aligns Above Tower',
      actions: [{ id: 'drop', label: 'Drop Block', keyHint: 'Space', primary: true }],
    };
  }
}

// ============================================================================
// 13. Bridge Builder Blitz — Span Truss & Truck Load Test
// ============================================================================
export class BridgeBuilderBlitzGame extends BaseThreeGame {
  public readonly id: GameId = 'bridge-builder-blitz';
  private spans: Array<{ idx: number; mat: BridgeMaterial | null; mesh: THREE.Mesh }> = [];
  private truck!: THREE.Group;
  private selectedMat: BridgeMaterial = 'steel';
  private budget = 160;
  private testing = false;
  private truckX = -9;

  protected setupScene(): void {
    this.setupAtmosphere(0x38bdf8, 30, 100, { skyColor: 0xe0f2fe, groundColor: 0x334155 });
    const cliffMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.85 });
    const leftCliff = new THREE.Mesh(new THREE.BoxGeometry(7, 8, 10), cliffMat);
    leftCliff.position.set(-9.5, -4, 0);
    const rightCliff = new THREE.Mesh(new THREE.BoxGeometry(7, 8, 10), cliffMat);
    rightCliff.position.set(9.5, -4, 0);
    const river = new THREE.Mesh(
      new THREE.PlaneGeometry(36, 24),
      new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.15 }),
    );
    river.rotation.x = -Math.PI / 2;
    river.position.y = -5;
    this.root.add(leftCliff, rightCliff, river);

    this.spans = [];
    for (let i = 0; i < 4; i++) {
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(2.9, 0.35, 3.2),
        new THREE.MeshStandardMaterial({ color: 0x1e293b, transparent: true, opacity: 0.38 }),
      );
      m.position.set(-4.5 + i * 3, -0.18, 0);
      this.root.add(m);
      this.spans.push({ idx: i, mat: null, mesh: m });
    }

    this.truck = buildCargoTruck(0xf59e0b);
    this.truck.rotation.y = -Math.PI / 2;
    this.truck.position.set(-9, 0, 0);
    this.root.add(this.truck);
  }

  protected onStartRun(): void {
    this.budget = 160;
    this.testing = false;
    this.truckX = -9;
    this.truck.position.set(-9, 0, 0);
    this.spans.forEach((s) => {
      s.mat = null;
      const mat = s.mesh.material as THREE.MeshStandardMaterial;
      mat.color.setHex(0x1e293b);
      mat.opacity = 0.38;
    });
  }

  public override handlePointerDown(ndcX: number, ndcY: number): void {
    if (this.testing) return;
    const hits = this.raycastObjects(ndcX, ndcY, this.spans.map((s) => s.mesh));
    if (hits.length === 0) return;
    const span = this.spans.find((s) => s.mesh === hits[0].object);
    if (!span) return;
    const cost = BRIDGE_COSTS[this.selectedMat].cost;
    const refund = span.mat ? BRIDGE_COSTS[span.mat].cost : 0;
    if (this.budget + refund < cost) return;
    this.budget = this.budget + refund - cost;
    span.mat = this.selectedMat;
    const mat = span.mesh.material as THREE.MeshStandardMaterial;
    mat.color.setHex(this.selectedMat === 'timber' ? 0xb45309 : this.selectedMat === 'steel' ? 0x64748b : 0x38bdf8);
    mat.opacity = 1;
    this.ctx.audio.playClick();
  }

  public override handleKeyDown(code: string): void {
    if (code === 'Digit1') this.selectedMat = 'timber';
    if (code === 'Digit2') this.selectedMat = 'steel';
    if (code === 'Digit3') this.selectedMat = 'cable';
    if (code === 'Space') this.startTest();
  }

  public override selectTool(toolId: string): void {
    if (toolId === 'timber' || toolId === 'steel' || toolId === 'cable') this.selectedMat = toolId;
  }

  public override handleAction(actionId: string): void {
    if (actionId === 'test') this.startTest();
  }

  private startTest(): void {
    if (this.testing) return;
    this.testing = true;
    this.truckX = -9;
    this.ctx.audio.playDash();
  }

  protected onStep(dt: number): void {
    if (this.testing) {
      this.truckX += 6.5 * dt;
      const spanIdx = Math.floor((this.truckX + 6) / 3);
      if (spanIdx >= 0 && spanIdx < 4) {
        const span = this.spans[spanIdx];
        const evalRes = evaluateBridgeSpan(span.mat ? [span.mat] : [], 999, 1.4);
        if (!evalRes.valid) {
          this.ctx.audio.playCrash(0.8);
          this.triggerFinish(false, 'Bridge Collapsed!', [
            { label: 'Spans', value: `${this.spans.filter((s) => s.mat).length}/4` },
            { label: 'Budget Left', value: `$${this.budget}` },
            { label: 'Score', value: `${this.score}` },
          ]);
          return;
        }
      }
      if (this.truckX >= 9) {
        this.addScore(400 + this.budget * 4);
        this.triggerFinish(true, 'Truck Crossed Safely!', [
          { label: 'Budget Saved', value: `$${this.budget}` },
          { label: 'Spans Built', value: '4/4' },
          { label: 'Score', value: `${this.score}` },
        ]);
        return;
      }
      this.truck.position.set(this.truckX, 0, 0);
    }
    this.dampCamera(0, 8, 16, 0, -0.5, 0, dt, 6);
  }

  public getHudSnapshot(): HudSnapshot {
    const built = this.spans.filter((s) => s.mat).length;
    return {
      score: this.score,
      best: Math.max(this.ctx.bestScore, this.score),
      primaryLabel: 'Budget',
      primaryValue: `$${this.budget}`,
      secondaryLabel: 'Spans',
      secondaryValue: `${built}/4`,
      statusBanner: '1-3 Material · Click 4 Gap Spans · Space Test Truck',
      tools: [
        { id: 'timber', label: 'Timber', keyHint: '1', badgeText: '$20', roleHint: 'Light Load', active: this.selectedMat === 'timber' },
        { id: 'steel', label: 'Steel', keyHint: '2', badgeText: '$45', roleHint: 'Heavy Truss', active: this.selectedMat === 'steel' },
        { id: 'cable', label: 'Cable', keyHint: '3', badgeText: '$30', roleHint: 'Balanced', active: this.selectedMat === 'cable' },
      ],
      actions: [{ id: 'test', label: 'Test Truck', keyHint: 'Space', primary: true, disabled: this.testing }],
    };
  }
}

// ============================================================================
// 14. Mech Workshop Duel — Assemble Mech & Battle AI
// ============================================================================
export class MechWorkshopDuelGame extends BaseThreeGame {
  public readonly id: GameId = 'mech-workshop-duel';
  private playerMech!: THREE.Group;
  private enemyMech!: THREE.Group;
  private hullType: 'scout' | 'titan' = 'scout';
  private weaponType: 'laser' | 'missile' = 'laser';
  private dueling = false;
  private hp = 100;
  private enemyHp = 100;
  private px = -4;
  private pz = 0;
  private fireCd = 0;

  protected setupScene(): void {
    this.setupAtmosphere(0x0b0f17, 26, 80, { skyColor: 0xf97316, groundColor: 0x1e293b });
    const tex = createGridFloorTexture('#0f172a', '#334155', '#f97316', this.ctx.renderer, 8);
    const floor = new THREE.Mesh(
      new THREE.CylinderGeometry(13, 13.5, 0.5, 32),
      new THREE.MeshStandardMaterial({ map: tex, color: 0xffffff, roughness: 0.6 }),
    );
    floor.position.y = -0.25;
    this.root.add(floor);

    this.playerMech = buildMechWalker(0xf97316, 0x38bdf8);
    this.enemyMech = buildMechWalker(0xef4444, 0xfacc15);
    this.root.add(this.playerMech, this.enemyMech);
  }

  protected onStartRun(): void {
    this.dueling = false;
    this.hp = this.hullType === 'titan' ? 140 : 100;
    this.enemyHp = 100;
    this.px = -4;
    this.pz = 0;
    this.fireCd = 0;
    this.playerMech.position.set(-4, 0, 0);
    this.playerMech.rotation.y = -Math.PI / 2;
    this.enemyMech.position.set(4, 0, 0);
    this.enemyMech.rotation.y = Math.PI / 2;
  }

  public override handleKeyDown(code: string): void {
    if (code === 'Digit1') this.selectTool('scout');
    if (code === 'Digit2') this.selectTool('titan');
    if (code === 'Digit3') this.selectTool('weapon');
    if (code === 'Space') this.startDuelOrFire();
  }

  public override selectTool(toolId: string): void {
    if (this.dueling) return;
    if (toolId === 'scout') {
      this.hullType = 'scout';
      this.hp = 100;
      this.playerMech.scale.setScalar(0.95);
    } else if (toolId === 'titan') {
      this.hullType = 'titan';
      this.hp = 140;
      this.playerMech.scale.setScalar(1.18);
    } else if (toolId === 'weapon') {
      this.weaponType = this.weaponType === 'laser' ? 'missile' : 'laser';
    }
    this.ctx.audio.playClick();
  }

  public override handleAction(actionId: string): void {
    if (actionId === 'duel') this.startDuelOrFire();
  }

  private startDuelOrFire(): void {
    if (!this.dueling) {
      this.dueling = true;
      this.ctx.audio.playDash();
      return;
    }
    if (this.fireCd <= 0) {
      this.fireCd = this.weaponType === 'laser' ? 0.35 : 0.65;
      const dmg = this.weaponType === 'laser' ? 14 : 26;
      this.enemyHp = Math.max(0, this.enemyHp - dmg);
      this.addScore(dmg * 4);
      this.particles.burst(this.enemyMech.position.x, 1.3, this.enemyMech.position.z, 12, 0x38bdf8, 6);
      this.ctx.audio.playShoot();
      if (this.enemyHp <= 0) {
        this.addScore(400);
        this.triggerFinish(true, 'Arena Champion!', [
          { label: 'Hull Left', value: `${Math.round(this.hp)}` },
          { label: 'Loadout', value: `${this.hullType}/${this.weaponType}` },
          { label: 'Score', value: `${this.score}` },
        ]);
      }
    }
  }

  protected onStep(dt: number): void {
    if (!this.dueling) {
      this.playerMech.rotation.y += dt * 0.6;
      this.dampCamera(0, 5.5, 11, 0, 1.1, 0, dt, 6);
      return;
    }

    this.fireCd = Math.max(0, this.fireCd - dt);
    const mx = (this.ctx.input.isHeld('KeyD') || this.ctx.input.isHeld('ArrowRight') ? 1 : 0) -
      (this.ctx.input.isHeld('KeyA') || this.ctx.input.isHeld('ArrowLeft') ? 1 : 0);
    const mz = (this.ctx.input.isHeld('KeyS') || this.ctx.input.isHeld('ArrowDown') ? 1 : 0) -
      (this.ctx.input.isHeld('KeyW') || this.ctx.input.isHeld('ArrowUp') ? 1 : 0);
    const spd = this.hullType === 'scout' ? 8.5 : 5.2;
    this.px = THREE.MathUtils.clamp(this.px + mx * spd * dt, -9, 9);
    this.pz = THREE.MathUtils.clamp(this.pz + mz * spd * dt, -9, 9);
    this.playerMech.position.set(this.px, 0, this.pz);
    this.playerMech.lookAt(this.enemyMech.position.x, 0, this.enemyMech.position.z);

    // Enemy orbit & fire
    const ex = Math.cos(this.elapsedRun * 0.9) * 5.5;
    const ez = Math.sin(this.elapsedRun * 0.9) * 5.5;
    this.enemyMech.position.set(ex, 0, ez);
    this.enemyMech.lookAt(this.px, 0, this.pz);

    this.hp -= dt * 7.5;
    if (this.hp <= 0) {
      this.triggerFinish(false, 'Mech Disabled', [
        { label: 'Enemy HP', value: `${Math.round(this.enemyHp)}` },
        { label: 'Score', value: `${this.score}` },
        { label: 'Best', value: `${Math.max(this.ctx.bestScore, this.score)}` },
      ]);
      return;
    }

    this.dampCamera(0, 10, 15, 0, 1, 0, dt, 6);
  }

  public getHudSnapshot(): HudSnapshot {
    return {
      score: this.score,
      best: Math.max(this.ctx.bestScore, this.score),
      primaryLabel: this.dueling ? 'Enemy HP' : 'Config',
      primaryValue: this.dueling ? `${Math.round(this.enemyHp)}` : this.hullType.toUpperCase(),
      secondaryLabel: 'Your HP',
      secondaryValue: `${Math.round(this.hp)}`,
      healthPct: Math.min(100, Math.round((this.hp / (this.hullType === 'titan' ? 140 : 100)) * 100)),
      statusBanner: this.dueling ? 'WASD Strafe · Space Fire Weapon' : 'Pick Chassis/Weapon · Space Start Duel',
      tools: this.dueling
        ? []
        : [
            { id: 'scout', label: 'Scout Frame', keyHint: '1', badgeText: 'Fast', roleHint: '100 HP', active: this.hullType === 'scout' },
            { id: 'titan', label: 'Titan Frame', keyHint: '2', badgeText: 'Heavy', roleHint: '140 HP', active: this.hullType === 'titan' },
            { id: 'weapon', label: this.weaponType === 'laser' ? 'Laser' : 'Missile', keyHint: '3', badgeText: 'Swap', roleHint: 'Weapon', active: true },
          ],
      actions: [{ id: 'duel', label: this.dueling ? 'Fire Weapon' : 'Start Duel', keyHint: 'Space', primary: true }],
    };
  }
}

// ============================================================================
// 15. Blocksmith Arena — Modular Vehicle Craft & Trial
// ============================================================================
export class BlocksmithArenaGame extends BaseThreeGame {
  public readonly id: GameId = 'blocksmith-arena';
  private rig!: THREE.Group;
  private gates: THREE.Mesh[] = [];
  private slots: Array<{ id: string; added: boolean; mesh: THREE.Mesh }> = [];
  private trialActive = false;
  private vx = 0;
  private vz = 14;
  private powerScore = 1;

  protected setupScene(): void {
    this.setupAtmosphere(0x1e293b, 30, 100, { skyColor: 0xfb923c, groundColor: 0x0f172a });
    const tex = createGridFloorTexture('#0f172a', '#334155', '#fb923c', this.ctx.renderer, 12);
    const track = new THREE.Mesh(
      new THREE.PlaneGeometry(24, 64),
      new THREE.MeshStandardMaterial({ map: tex, color: 0xffffff, roughness: 0.7 }),
    );
    track.rotation.x = -Math.PI / 2;
    this.root.add(track);

    this.rig = new THREE.Group();
    const core = new THREE.Mesh(
      new THREE.BoxGeometry(1.5, 0.55, 2.6),
      new THREE.MeshStandardMaterial({ color: 0xfb923c, roughness: 0.35 }),
    );
    core.position.y = 0.5;
    this.rig.add(core);

    const slotDefs: Array<[string, number, number, number, number]> = [
      ['thruster', 0, 0.65, 1.5, 0x38bdf8],
      ['bumper', 0, 0.45, -1.5, 0xfacc15],
      ['shield', 0, 1.05, 0, 0x22c55e],
    ];
    this.slots = [];
    slotDefs.forEach(([id, x, y, z, hex]) => {
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(1.1, 0.45, 0.6),
        new THREE.MeshStandardMaterial({ color: hex, transparent: true, opacity: 0.3 }),
      );
      m.position.set(x, y, z);
      this.rig.add(m);
      this.slots.push({ id, added: false, mesh: m });
    });
    this.root.add(this.rig);

    this.gates = [];
    for (let i = 0; i < 4; i++) {
      const gate = new THREE.Mesh(
        new THREE.BoxGeometry(4.5, 1.8, 0.5),
        new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.5 }),
      );
      gate.position.set(((i % 2) * 2 - 1) * 2.5, 0.9, -i * 10);
      this.root.add(gate);
      this.gates.push(gate);
    }
  }

  protected onStartRun(): void {
    this.trialActive = false;
    this.vx = 0;
    this.vz = 14;
    this.powerScore = 1;
    this.rig.position.set(0, 0, 14);
    this.slots.forEach((s) => {
      s.added = false;
      (s.mesh.material as THREE.MeshStandardMaterial).opacity = 0.28;
    });
    this.gates.forEach((g) => (g.visible = true));
  }

  public override handleKeyDown(code: string): void {
    if (code === 'Digit1') this.selectTool('thruster');
    if (code === 'Digit2') this.selectTool('bumper');
    if (code === 'Digit3') this.selectTool('shield');
    if (code === 'Space') this.launchTrial();
  }

  public override selectTool(toolId: string): void {
    if (this.trialActive) return;
    const slot = this.slots.find((s) => s.id === toolId);
    if (!slot || slot.added) return;
    slot.added = true;
    (slot.mesh.material as THREE.MeshStandardMaterial).opacity = 1;
    this.powerScore++;
    this.ctx.audio.playPickup();
  }

  public override handleAction(actionId: string): void {
    if (actionId === 'run') this.launchTrial();
  }

  private launchTrial(): void {
    if (this.trialActive) return;
    this.trialActive = true;
    this.ctx.audio.playDash();
  }

  protected onStep(dt: number): void {
    if (!this.trialActive) {
      this.rig.rotation.y = Math.sin(this.elapsedRun * 0.9) * 0.4;
      this.dampCamera(0, 4.5, 21, 0, 0.8, 14, dt, 6);
      return;
    }
    this.rig.rotation.y = 0;
    const steer = (this.ctx.input.isHeld('KeyD') || this.ctx.input.isHeld('ArrowRight') ? 1 : 0) -
      (this.ctx.input.isHeld('KeyA') || this.ctx.input.isHeld('ArrowLeft') ? 1 : 0);
    this.vx = THREE.MathUtils.clamp(this.vx + steer * 9 * dt, -6.5, 6.5);
    const spd = 8 + (this.slots[0].added ? 5 : 0);
    this.vz -= spd * dt;
    this.rig.position.set(this.vx, 0, this.vz);

    this.gates.forEach((g) => {
      if (g.visible && Math.abs(g.position.z - this.vz) < 1.3 && Math.abs(g.position.x - this.vx) < 2.6) {
        g.visible = false;
        this.addScore(this.slots[1].added ? 220 : 120);
        this.particles.burst(g.position.x, 1, g.position.z, 14, 0xef4444, 6);
        this.ctx.audio.playCrash(0.5);
      }
    });

    if (this.vz <= -30) {
      this.addScore(this.powerScore * 150);
      this.triggerFinish(true, 'Trial Run Complete!', [
        { label: 'Modules', value: `${this.powerScore - 1}/3` },
        { label: 'Score', value: `${this.score}` },
        { label: 'Best', value: `${Math.max(this.ctx.bestScore, this.score)}` },
      ]);
      return;
    }

    this.dampCamera(this.vx * 0.5, 5.5, this.vz + 9.5, this.vx, 0.8, this.vz - 4, dt, 7);
  }

  public getHudSnapshot(): HudSnapshot {
    return {
      score: this.score,
      best: Math.max(this.ctx.bestScore, this.score),
      primaryLabel: 'Modules',
      primaryValue: `${this.powerScore - 1}/3`,
      secondaryLabel: 'Progress',
      secondaryValue: `${Math.max(0, Math.round(((14 - this.vz) / 44) * 100))}%`,
      statusBanner: this.trialActive ? 'A/D Steer Through Gates' : 'Snap Modules 1-3 · Space Run Trial',
      tools: this.trialActive
        ? []
        : [
            { id: 'thruster', label: 'Thruster', keyHint: '1', badgeText: '+Spd', roleHint: 'Boost', active: this.slots[0]?.added },
            { id: 'bumper', label: 'Ram Bumper', keyHint: '2', badgeText: '+Smash', roleHint: 'Gate Bonus', active: this.slots[1]?.added },
            { id: 'shield', label: 'Roll Cage', keyHint: '3', badgeText: '+Armor', roleHint: 'Stability', active: this.slots[2]?.added },
          ],
      actions: this.trialActive ? [] : [{ id: 'run', label: 'Run Trial', keyHint: 'Space', primary: true }],
    };
  }
}
