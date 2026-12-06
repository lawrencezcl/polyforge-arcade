import * as THREE from 'three';
import { createGridFloorTexture, disposeObject3D } from '../shared/threeHelpers';
import {
  BRIDGE_COSTS,
  BRIDGE_STAGE_SPECS,
  type BridgeMaterial,
  evaluateBridgeAxleLoads,
} from '../shared/rules50';
import {
  BaseThreeGame,
  buildCargoTruck,
  buildMechWalker,
} from '../shared/threeHelpers50';
import type { GameId, HudSnapshot } from '../types';

// ============================================================================
// 11. Marble Factory — 3 Lines, Dual Color Sorters & Shredder Pits
// ============================================================================
export class MarbleFactoryGame extends BaseThreeGame {
  public readonly id: GameId = 'marble-factory';
  private stageGroup = new THREE.Group();
  private tiles: Array<{ gx: number; gz: number; kind: 'empty' | 'east' | 'south' | 'sorter' | 'boost' | 'shredder' | 'wall'; mesh: THREE.Mesh }> = [];
  private marbles: Array<{ x: number; z: number; vx: number; vz: number; colorTag: 'cyan' | 'amber'; mesh: THREE.Mesh }> = [];
  private selectedKind: 'east' | 'south' | 'sorter' | 'boost' = 'east';
  private line = 1;
  private delivered = 0;
  private quota = 6;
  private shredded = 0;
  private timeLeft = 75;
  private spawnCd = 0;

  protected setupScene(): void {
    this.setupAtmosphere(0x0f172a, 28, 85, { skyColor: 0x14b8a6, groundColor: 0x1e293b });
    const tex = createGridFloorTexture('#0b1120', '#1e293b', '#14b8a6', this.ctx.renderer, 6);
    const floor = new THREE.Mesh(
      new THREE.BoxGeometry(16, 0.5, 16),
      new THREE.MeshStandardMaterial({ map: tex, color: 0xffffff, roughness: 0.7 }),
    );
    floor.position.y = -0.25;
    this.root.add(floor, this.stageGroup);

    // Two color-coded Hoppers: Cyan at (5.6, -5.6), Amber at (5.6, 5.6)
    const cyanHopper = new THREE.Mesh(
      new THREE.CylinderGeometry(1.25, 0.9, 0.9, 16),
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.65 }),
    );
    cyanHopper.position.set(5.6, 0.45, -5.6);
    const amberHopper = new THREE.Mesh(
      new THREE.CylinderGeometry(1.25, 0.9, 0.9, 16),
      new THREE.MeshStandardMaterial({ color: 0xfbbf24, emissive: 0xd97706, emissiveIntensity: 0.65 }),
    );
    amberHopper.position.set(5.6, 0.45, 5.6);
    this.root.add(cyanHopper, amberHopper);
    this.buildLine(1);
  }

  private buildLine(line: number): void {
    disposeObject3D(this.stageGroup);
    this.marbles.forEach((mb) => {
      this.root.remove(mb.mesh);
      mb.mesh.geometry.dispose();
    });
    this.marbles = [];
    this.tiles = [];
    this.line = line;
    this.delivered = 0;
    this.quota = 4 + line * 2;
    this.shredded = 0;
    this.timeLeft = 72 - (line - 1) * 8;
    this.spawnCd = 0.6;

    const shredders = new Set(
      line === 1 ? ['0,0'] : line === 2 ? ['0,0', '1,-1'] : ['-1,0', '0,1', '1,-1'],
    );
    const walls = new Set(
      line === 1 ? [] : line === 2 ? ['-1,-2'] : ['0,-2', '-1,2'],
    );

    for (let gx = -2; gx <= 2; gx++) {
      for (let gz = -2; gz <= 2; gz++) {
        const key = `${gx},${gz}`;
        const isShred = shredders.has(key);
        const isWall = walls.has(key);
        const kind = isShred ? 'shredder' : isWall ? 'wall' : 'empty';
        const col = isShred ? 0xef4444 : isWall ? 0x64748b : 0x1e293b;
        const m = new THREE.Mesh(
          new THREE.BoxGeometry(2.6, isWall ? 1.1 : 0.18, 2.6),
          new THREE.MeshStandardMaterial({ color: col, emissive: isShred ? 0x991b1b : 0x000000, emissiveIntensity: isShred ? 0.5 : 0, roughness: 0.6 }),
        );
        m.position.set(gx * 2.8, isWall ? 0.55 : 0.09, gz * 2.8);
        this.stageGroup.add(m);
        this.tiles.push({ gx, gz, kind, mesh: m });
      }
    }
    this.spawnMarble();
  }

  protected onStartRun(): void {
    this.buildLine(1);
  }

  private spawnMarble(): void {
    if (this.marbles.length >= 10) return;
    const isCyan = (this.delivered + this.marbles.length) % 2 === 0;
    const hex = isCyan ? 0x38bdf8 : 0xfbbf24;
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.38, 12, 10),
      new THREE.MeshStandardMaterial({ color: hex, metalness: 0.6, roughness: 0.2 }),
    );
    mesh.position.set(-5.6, 0.45, 0);
    this.root.add(mesh);
    this.marbles.push({ x: -5.6, z: 0, vx: 3.4 + this.line * 0.3, vz: (isCyan ? -0.4 : 0.4), colorTag: isCyan ? 'cyan' : 'amber', mesh });
  }

  public override handlePointerDown(ndcX: number, ndcY: number): void {
    const hits = this.raycastObjects(ndcX, ndcY, this.tiles.map((t) => t.mesh));
    if (hits.length === 0) return;
    const tile = this.tiles.find((t) => t.mesh === hits[0].object);
    if (!tile || tile.kind === 'shredder' || tile.kind === 'wall') return;
    tile.kind = this.selectedKind;
    const col = this.selectedKind === 'east' ? 0x14b8a6 : this.selectedKind === 'south' ? 0xf59e0b : this.selectedKind === 'sorter' ? 0xa855f7 : 0x38bdf8;
    (tile.mesh.material as THREE.MeshStandardMaterial).color.setHex(col);
    this.ctx.audio.playClick();
  }

  public override handleKeyDown(code: string): void {
    if (code === 'Digit1') this.selectedKind = 'east';
    if (code === 'Digit2') this.selectedKind = 'south';
    if (code === 'Digit3') this.selectedKind = 'sorter';
    if (code === 'Digit4') this.selectedKind = 'boost';
    if (code === 'Space') this.spawnMarble();
  }

  public override selectTool(toolId: string): void {
    if (toolId === 'east' || toolId === 'south' || toolId === 'sorter' || toolId === 'boost') this.selectedKind = toolId;
  }

  public override handleAction(actionId: string): void {
    if (actionId === 'release') this.spawnMarble();
  }

  protected onStep(dt: number): void {
    this.timeLeft = Math.max(0, this.timeLeft - dt);
    this.spawnCd -= dt;
    if (this.spawnCd <= 0) {
      this.spawnCd = Math.max(1.8, 3.2 - this.line * 0.4);
      this.spawnMarble();
    }

    if (this.timeLeft <= 0) {
      this.triggerFinish(false, `Line ${this.line} Quota Missed!`, [
        { label: 'Line', value: `${this.line}/3` },
        { label: 'Sorted', value: `${this.delivered}/${this.quota}` },
        { label: 'Score', value: `${this.score}` },
      ]);
      return;
    }

    for (let i = this.marbles.length - 1; i >= 0; i--) {
      const m = this.marbles[i];
      let destroyed = false;
      for (const t of this.tiles) {
        if (t.kind === 'empty') continue;
        if (Math.hypot(m.x - t.gx * 2.8, m.z - t.gz * 2.8) < 1.32) {
          if (t.kind === 'shredder') {
            destroyed = true;
            break;
          } else if (t.kind === 'wall') {
            m.vx *= -0.9;
            m.vz *= -0.9;
            m.x += m.vx * dt * 2;
            m.z += m.vz * dt * 2;
          } else if (t.kind === 'east') {
            m.vx = 3.6;
            m.vz *= 0.85;
          } else if (t.kind === 'south') {
            m.vx *= 0.85;
            m.vz = m.colorTag === 'cyan' ? -3.2 : 3.2;
          } else if (t.kind === 'sorter') {
            // Automatic color splitter: Cyan -> North-East (-Z), Amber -> South-East (+Z)
            m.vx = 3.5;
            m.vz = m.colorTag === 'cyan' ? -3.4 : 3.4;
          } else if (t.kind === 'boost') {
            m.vx *= 1 + dt * 2.2;
            m.vz *= 1 + dt * 2.2;
          }
        }
      }

      if (destroyed) {
        this.root.remove(m.mesh);
        m.mesh.geometry.dispose();
        this.marbles.splice(i, 1);
        this.shredded++;
        this.ctx.audio.playCrash(0.4);
        this.particles.burst(m.x, 0.5, m.z, 10, 0xef4444, 5);
        if (this.shredded >= 4) {
          this.triggerFinish(false, 'Too Many Marbles Shredded!', [
            { label: 'Line', value: `${this.line}/3` },
            { label: 'Sorted', value: `${this.delivered}/${this.quota}` },
            { label: 'Score', value: `${this.score}` },
          ]);
          return;
        }
        continue;
      }

      m.x += m.vx * dt;
      m.z += m.vz * dt;
      if (m.x > 6.8 || m.x < -6.8) m.vx *= -0.9;
      if (m.z > 6.8 || m.z < -6.8) m.vz *= -0.9;
      m.mesh.position.set(m.x, 0.45, m.z);

      const hitCyan = Math.hypot(m.x - 5.6, m.z + 5.6) < 1.5;
      const hitAmber = Math.hypot(m.x - 5.6, m.z - 5.6) < 1.5;
      if (hitCyan || hitAmber) {
        this.root.remove(m.mesh);
        m.mesh.geometry.dispose();
        this.marbles.splice(i, 1);
        const correct = (hitCyan && m.colorTag === 'cyan') || (hitAmber && m.colorTag === 'amber');
        if (correct) {
          this.delivered++;
          this.addScore(180);
          this.ctx.audio.playPickup();
          this.particles.burst(m.x, 0.8, m.z, 12, 0x22c55e, 5);
        } else {
          this.shredded++;
          this.ctx.audio.playHurt();
          this.particles.burst(m.x, 0.8, m.z, 12, 0xef4444, 5);
          if (this.shredded >= 4) {
            this.triggerFinish(false, 'Color Contamination Limit Reached!', [
              { label: 'Line', value: `${this.line}/3` },
              { label: 'Sorted', value: `${this.delivered}/${this.quota}` },
              { label: 'Score', value: `${this.score}` },
            ]);
            return;
          }
        }

        if (this.delivered >= this.quota) {
          this.ctx.audio.playWin();
          if (this.line >= 3) {
            this.triggerFinish(true, 'Master Automation Engineer!', [
              { label: 'Lines', value: '3/3' },
              { label: 'Losses', value: `${this.shredded}/4` },
              { label: 'Score', value: `${this.score}` },
            ]);
            return;
          }
          this.buildLine(this.line + 1);
          return;
        }
      }
    }

    this.dampCamera(0, 15.5, 13.5, 0, 0, 0, dt, 6);
  }

  public getHudSnapshot(): HudSnapshot {
    return {
      score: this.score,
      best: Math.max(this.ctx.bestScore, this.score),
      primaryLabel: `Line ${this.line}/3`,
      primaryValue: `${this.delivered}/${this.quota} Sorted`,
      secondaryLabel: 'Losses',
      secondaryValue: `${this.shredded}/4`,
      tertiaryLabel: 'Time',
      tertiaryValue: `${Math.ceil(this.timeLeft)}s`,
      statusBanner: '1-4 Place Track · Sorter [3] Splits Cyan North / Amber South · Avoid Red Shredders',
      tools: [
        { id: 'east', label: 'East Track', keyHint: '1', badgeText: '→ E', roleHint: 'Push East', active: this.selectedKind === 'east' },
        { id: 'south', label: 'Color Lane', keyHint: '2', badgeText: '↑↓', roleHint: 'Lane Shift', active: this.selectedKind === 'south' },
        { id: 'sorter', label: 'Color Sorter', keyHint: '3', badgeText: 'C/A', roleHint: 'Auto-Split', active: this.selectedKind === 'sorter' },
        { id: 'boost', label: 'Booster', keyHint: '4', badgeText: '2x Spd', roleHint: 'Speed Up', active: this.selectedKind === 'boost' },
      ],
      actions: [{ id: 'release', label: 'Release Marble', keyHint: 'Space', primary: true }],
    };
  }
}

// ============================================================================
// 12. Stack Architect — 3 Skyline Contracts (6/12/18F), Overhang Trim & Wind
// ============================================================================
export class StackArchitectGame extends BaseThreeGame {
  public readonly id: GameId = 'stack-architect';
  private blocks: THREE.Mesh[] = [];
  private craneBlock!: THREE.Mesh;
  private craneX = 0;
  private towerTopX = 0;
  private curWidth = 3.4;
  private floors = 0;
  private contract = 1;
  private stability = 100;
  private windOffset = 0;

  protected setupScene(): void {
    this.setupAtmosphere(0x0f172a, 28, 100, { skyColor: 0x38bdf8, groundColor: 0x1e293b });
    const plinth = new THREE.Mesh(
      new THREE.BoxGeometry(5.2, 0.8, 5.2),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.7 }),
    );
    plinth.position.y = -0.4;
    this.root.add(plinth);

    this.craneBlock = new THREE.Mesh(
      new THREE.BoxGeometry(3.4, 0.9, 3.4),
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.35, metalness: 0.25 }),
    );
    this.root.add(this.craneBlock);
  }

  protected onStartRun(): void {
    this.blocks.forEach((b) => {
      this.root.remove(b);
      b.geometry.dispose();
    });
    this.blocks = [];
    this.floors = 0;
    this.contract = 1;
    this.towerTopX = 0;
    this.curWidth = 3.4;
    this.stability = 100;
    this.windOffset = 0;
    this.craneBlock.scale.set(1, 1, 1);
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
    const offset = this.craneX - this.towerTopX;
    const absOff = Math.abs(offset);
    if (absOff >= this.curWidth * 0.88) {
      this.ctx.audio.playCrash(0.75);
      this.triggerFinish(false, 'Skyscraper Toppled!', [
        { label: 'Floors', value: `${this.floors}/18` },
        { label: 'Contract', value: `${this.contract}/3` },
        { label: 'Score', value: `${this.score}` },
      ]);
      return;
    }

    // Overhang trimming: clean alignment (< 0.22) keeps width! Messy placement slices overhang!
    const nextWidth = absOff < 0.22 ? this.curWidth : Math.max(0.75, this.curWidth - absOff * 0.72);
    const nextCenterX = absOff < 0.22 ? this.towerTopX : this.towerTopX + offset * 0.55;
    const colors = [0x38bdf8, 0xf59e0b, 0x22c55e, 0xa855f7];
    const placed = new THREE.Mesh(
      new THREE.BoxGeometry(nextWidth, 0.9, nextWidth),
      new THREE.MeshStandardMaterial({ color: colors[this.floors % colors.length], roughness: 0.4 }),
    );
    placed.position.set(nextCenterX, 0.45 + this.floors * 0.9, 0);
    placed.castShadow = true;
    this.root.add(placed);
    this.blocks.push(placed);

    this.curWidth = nextWidth;
    this.towerTopX = nextCenterX;
    this.floors++;
    this.craneBlock.scale.set(nextWidth / 3.4, 1, nextWidth / 3.4);

    this.stability = Math.max(10, Math.round(this.stability - absOff * 18 + (absOff < 0.22 ? 6 : 0)));
    const perfectBonus = absOff < 0.22 ? 120 : 0;
    this.addScore(110 + perfectBonus + this.contract * 30);
    this.ctx.audio.playPickup();
    this.particles.burst(nextCenterX, placed.position.y, 0, 12, perfectBonus > 0 ? 0x22c55e : 0xfacc15, 5);

    if (this.floors === 6 || this.floors === 12) {
      this.contract++;
      this.curWidth = Math.min(3.0, this.curWidth + 0.55); // Resupply crane slab slightly on new tier
      this.craneBlock.scale.set(this.curWidth / 3.4, 1, this.curWidth / 3.4);
      this.ctx.audio.playWin();
    }

    if (this.floors >= 18) {
      this.triggerFinish(true, '18-Floor Spire Completed!', [
        { label: 'Floors', value: '18/18' },
        { label: 'Stability', value: `${this.stability}%` },
        { label: 'Score', value: `${this.score}` },
      ]);
    }
  }

  protected onStep(dt: number): void {
    const speed = 2.3 + this.floors * 0.16;
    const gust = this.floors >= 6 ? Math.sin(this.elapsedRun * 1.1) * (0.45 + this.contract * 0.2) : 0;
    this.windOffset = gust;
    this.craneX = Math.sin(this.elapsedRun * speed) * 3.3 + gust;
    const h = 2.5 + this.floors * 0.9;
    this.craneBlock.position.set(this.craneX, h, 0);
    this.dampCamera(0, h + 3.5, 13.5, 0, Math.max(1, h - 1.5), 0, dt, 5);
  }

  public getHudSnapshot(): HudSnapshot {
    const goal = this.contract * 6;
    return {
      score: this.score,
      best: Math.max(this.ctx.bestScore, this.score),
      primaryLabel: `Contract ${this.contract}/3`,
      primaryValue: `${this.floors}/${goal}F`,
      secondaryLabel: 'Slab Width',
      secondaryValue: `${this.curWidth.toFixed(1)}m`,
      tertiaryLabel: 'Stability',
      tertiaryValue: `${this.stability}%`,
      healthPct: this.stability,
      statusBanner: this.floors >= 6 ? 'High-Altitude Crosswind! Precise Alignment Keeps Slab Width' : 'Space or Click When Crane Aligns (<0.2m = Perfect!)',
      actions: [{ id: 'drop', label: 'Drop Slab', keyHint: 'Space', primary: true }],
    };
  }
}

// ============================================================================
// 13. Bridge Builder Blitz — 3 Canyons & Per-Span Axle Load Check
// ============================================================================
export class BridgeBuilderBlitzGame extends BaseThreeGame {
  public readonly id: GameId = 'bridge-builder-blitz';
  private stageGroup = new THREE.Group();
  private spans: Array<{ idx: number; mat: BridgeMaterial | null; mesh: THREE.Mesh }> = [];
  private truck!: THREE.Group;
  private selectedMat: BridgeMaterial = 'steel';
  private canyonIdx = 0;
  private budget = 115;
  private testing = false;
  private truckX = -9.5;

  protected setupScene(): void {
    this.setupAtmosphere(0x38bdf8, 30, 100, { skyColor: 0xe0f2fe, groundColor: 0x334155 });
    const cliffMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.85 });
    const leftCliff = new THREE.Mesh(new THREE.BoxGeometry(7, 8, 10), cliffMat);
    leftCliff.position.set(-10.5, -4, 0);
    const rightCliff = new THREE.Mesh(new THREE.BoxGeometry(7, 8, 10), cliffMat);
    rightCliff.position.set(10.5, -4, 0);
    const river = new THREE.Mesh(
      new THREE.PlaneGeometry(40, 26),
      new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.15 }),
    );
    river.rotation.x = -Math.PI / 2;
    river.position.y = -5;
    this.root.add(leftCliff, rightCliff, river, this.stageGroup);

    this.truck = buildCargoTruck(0xf59e0b);
    this.truck.rotation.y = -Math.PI / 2;
    this.root.add(this.truck);
    this.buildCanyon(0);
  }

  private buildCanyon(idx: number): void {
    disposeObject3D(this.stageGroup);
    this.canyonIdx = idx;
    const spec = BRIDGE_STAGE_SPECS[idx];
    this.budget = spec.budget;
    this.testing = false;
    this.truckX = -9.5;
    this.truck.position.set(-9.5, 0, 0);
    this.spans = [];

    const totalW = 14.0;
    const segW = totalW / spec.spanCount;
    for (let i = 0; i < spec.spanCount; i++) {
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(segW - 0.12, 0.36, 3.2),
        new THREE.MeshStandardMaterial({ color: 0x1e293b, transparent: true, opacity: 0.38 }),
      );
      const sx = -7.0 + segW * 0.5 + i * segW;
      m.position.set(sx, -0.18, 0);
      this.stageGroup.add(m);
      this.spans.push({ idx: i, mat: null, mesh: m });
    }
  }

  protected onStartRun(): void {
    this.buildCanyon(0);
  }

  public override handlePointerDown(ndcX: number, ndcY: number): void {
    if (this.testing) return;
    const hits = this.raycastObjects(ndcX, ndcY, this.spans.map((s) => s.mesh));
    if (hits.length === 0) return;
    const span = this.spans.find((s) => s.mesh === hits[0].object);
    if (!span) return;
    const cost = BRIDGE_COSTS[this.selectedMat].cost;
    const refund = span.mat ? BRIDGE_COSTS[span.mat].cost : 0;
    if (this.budget + refund < cost) {
      this.ctx.audio.playHurt();
      return;
    }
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
    this.truckX = -9.5;
    this.ctx.audio.playDash();
  }

  protected onStep(dt: number): void {
    const spec = BRIDGE_STAGE_SPECS[this.canyonIdx];
    if (this.testing) {
      this.truckX += 6.5 * dt;
      const segW = 14.0 / spec.spanCount;
      const spanIdx = Math.floor((this.truckX + 7.0) / segW);
      if (spanIdx >= 0 && spanIdx < spec.spanCount) {
        const span = this.spans[spanIdx];
        const axleLoad = spec.axleLoads[spanIdx];
        if (!span.mat || BRIDGE_COSTS[span.mat].maxLoad < axleLoad) {
          this.ctx.audio.playCrash(0.85);
          this.particles.burst(this.truckX, 0, 0, 18, 0xef4444, 7);
          this.triggerFinish(false, `Span ${spanIdx + 1} Collapsed Under ${axleLoad}t Axle!`, [
            { label: 'Canyon', value: `${this.canyonIdx + 1}/${BRIDGE_STAGE_SPECS.length}` },
            { label: 'Budget Left', value: `$${this.budget}` },
            { label: 'Score', value: `${this.score}` },
          ]);
          return;
        }
      }
      if (this.truckX >= 9.5) {
        const mats = this.spans.map((s) => s.mat!);
        const res = evaluateBridgeAxleLoads(mats, spec.budget, spec.axleLoads);
        this.addScore(420 + this.budget * 5 + (res.valid ? 100 : 0));
        this.ctx.audio.playWin();
        if (this.canyonIdx + 1 >= BRIDGE_STAGE_SPECS.length) {
          this.triggerFinish(true, 'Chief Structural Engineer!', [
            { label: 'Canyons', value: `${BRIDGE_STAGE_SPECS.length}/${BRIDGE_STAGE_SPECS.length}` },
            { label: 'Budget Saved', value: `$${this.budget}` },
            { label: 'Score', value: `${this.score}` },
          ]);
          return;
        }
        this.buildCanyon(this.canyonIdx + 1);
        return;
      }
      this.truck.position.set(this.truckX, 0, 0);
    }
    this.dampCamera(0, 8.5, 17, 0, -0.5, 0, dt, 6);
  }

  public getHudSnapshot(): HudSnapshot {
    const spec = BRIDGE_STAGE_SPECS[this.canyonIdx];
    const built = this.spans.filter((s) => s.mat).length;
    return {
      score: this.score,
      best: Math.max(this.ctx.bestScore, this.score),
      primaryLabel: `Canyon ${spec.stage}/${BRIDGE_STAGE_SPECS.length}`,
      primaryValue: `$${this.budget} Left`,
      secondaryLabel: 'Spans',
      secondaryValue: `${built}/${spec.spanCount}`,
      tertiaryLabel: 'Axles (t)',
      tertiaryValue: spec.axleLoads.join('/'),
      statusBanner: `${spec.name} · Middle Spans Need Cable/Steel (${spec.axleLoads.join('t/')}t)`,
      tools: [
        { id: 'timber', label: 'Timber', keyHint: '1', badgeText: '$20 · 1.0t', roleHint: 'Edge Span', active: this.selectedMat === 'timber' },
        { id: 'steel', label: 'Steel', keyHint: '2', badgeText: '$45 · 2.4t', roleHint: 'Max Load', active: this.selectedMat === 'steel' },
        { id: 'cable', label: 'Cable', keyHint: '3', badgeText: '$30 · 1.7t', roleHint: 'Mid Value', active: this.selectedMat === 'cable' },
      ],
      actions: [{ id: 'test', label: 'Test Convoy', keyHint: 'Space', primary: true, disabled: this.testing || built < spec.spanCount }],
    };
  }
}

// ============================================================================
// 14. Mech Workshop Duel — 3 Challenger Waves, Dodgeable Bolts & Flank Shields
// ============================================================================
export class MechWorkshopDuelGame extends BaseThreeGame {
  public readonly id: GameId = 'mech-workshop-duel';
  private playerMech!: THREE.Group;
  private enemyMech!: THREE.Group;
  private enemyShieldMesh!: THREE.Mesh;
  private projectiles: Array<{ x: number; z: number; vx: number; vz: number; fromPlayer: boolean; dmg: number; mesh: THREE.Mesh }> = [];
  private hullType: 'scout' | 'titan' = 'scout';
  private weaponType: 'laser' | 'missile' = 'laser';
  private dueling = false;
  private wave = 1;
  private hp = 100;
  private maxHp = 100;
  private enemyHp = 90;
  private px = -4;
  private pz = 0;
  private ex = 4.5;
  private ez = 0;
  private fireCd = 0;
  private dashCd = 0;
  private enemyFireCd = 1.2;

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
    this.enemyShieldMesh = new THREE.Mesh(
      new THREE.BoxGeometry(2.1, 1.8, 0.18),
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0ea5e9, emissiveIntensity: 0.7, transparent: true, opacity: 0.5 }),
    );
    this.enemyShieldMesh.position.set(0, 1.1, -1.05);
    this.enemyShieldMesh.visible = false;
    this.enemyMech.add(this.enemyShieldMesh);
    this.root.add(this.playerMech, this.enemyMech);
  }

  private clearProjectiles(): void {
    this.projectiles.forEach((p) => {
      this.root.remove(p.mesh);
      p.mesh.geometry.dispose();
    });
    this.projectiles = [];
  }

  protected onStartRun(): void {
    this.clearProjectiles();
    this.dueling = false;
    this.wave = 1;
    this.maxHp = this.hullType === 'titan' ? 140 : 100;
    this.hp = this.maxHp;
    this.enemyHp = 90;
    this.px = -4.5;
    this.pz = 0;
    this.ex = 4.5;
    this.ez = 0;
    this.fireCd = 0;
    this.dashCd = 0;
    this.enemyFireCd = 1.2;
    this.enemyShieldMesh.visible = false;
    this.enemyMech.scale.setScalar(1);
    this.playerMech.position.set(-4.5, 0, 0);
    this.playerMech.rotation.y = -Math.PI / 2;
    this.enemyMech.position.set(4.5, 0, 0);
    this.enemyMech.rotation.y = Math.PI / 2;
  }

  public override handleKeyDown(code: string): void {
    if (!this.dueling) {
      if (code === 'Digit1') this.selectTool('scout');
      if (code === 'Digit2') this.selectTool('titan');
      if (code === 'Digit3') this.selectTool('weapon');
    }
    if (code === 'Space') this.startDuelOrFire();
    if (code === 'ShiftLeft' || code === 'ShiftRight' || code === 'KeyE') this.dashDodge();
  }

  public override selectTool(toolId: string): void {
    if (this.dueling) return;
    if (toolId === 'scout') {
      this.hullType = 'scout';
      this.maxHp = 100;
      this.hp = 100;
      this.playerMech.scale.setScalar(0.95);
    } else if (toolId === 'titan') {
      this.hullType = 'titan';
      this.maxHp = 140;
      this.hp = 140;
      this.playerMech.scale.setScalar(1.18);
    } else if (toolId === 'weapon') {
      this.weaponType = this.weaponType === 'laser' ? 'missile' : 'laser';
    }
    this.ctx.audio.playClick();
  }

  public override handleAction(actionId: string): void {
    if (actionId === 'duel') this.startDuelOrFire();
    if (actionId === 'dash') this.dashDodge();
  }

  private dashDodge(): void {
    if (!this.dueling || this.dashCd > 0) return;
    this.dashCd = 1.3;
    const mx = (this.ctx.input.isHeld('KeyD') || this.ctx.input.isHeld('ArrowRight') ? 1 : 0) -
      (this.ctx.input.isHeld('KeyA') || this.ctx.input.isHeld('ArrowLeft') ? 1 : 0);
    const mz = (this.ctx.input.isHeld('KeyS') || this.ctx.input.isHeld('ArrowDown') ? 1 : 0) -
      (this.ctx.input.isHeld('KeyW') || this.ctx.input.isHeld('ArrowUp') ? 1 : 0);
    const len = Math.hypot(mx, mz) || 1;
    this.px = THREE.MathUtils.clamp(this.px + (mx / len) * 3.8, -10.5, 10.5);
    this.pz = THREE.MathUtils.clamp(this.pz + (mz / len) * 3.8, -10.5, 10.5);
    this.ctx.audio.playDash();
    this.particles.burst(this.px, 0.8, this.pz, 10, 0xf97316, 5);
  }

  private startDuelOrFire(): void {
    if (!this.dueling) {
      this.dueling = true;
      this.ctx.audio.playDash();
      return;
    }
    if (this.fireCd <= 0) {
      this.fireCd = this.weaponType === 'laser' ? 0.34 : 0.62;
      const dx = this.ex - this.px;
      const dz = this.ez - this.pz;
      const dist = Math.hypot(dx, dz) || 1;
      const spd = this.weaponType === 'laser' ? 20 : 14;
      const dmg = this.weaponType === 'laser' ? 16 : 28;
      this.spawnBolt(this.px, this.pz, (dx / dist) * spd, (dz / dist) * spd, true, dmg, 0x38bdf8);
      this.ctx.audio.playShoot();
    }
  }

  private spawnBolt(x: number, z: number, vx: number, vz: number, fromPlayer: boolean, dmg: number, hex: number): void {
    const m = new THREE.Mesh(
      new THREE.SphereGeometry(fromPlayer ? 0.28 : 0.34, 8, 8),
      new THREE.MeshStandardMaterial({ color: hex, emissive: hex, emissiveIntensity: 1.2 }),
    );
    m.position.set(x, 1.2, z);
    this.root.add(m);
    this.projectiles.push({ x, z, vx, vz, fromPlayer, dmg, mesh: m });
  }

  protected onStep(dt: number): void {
    if (!this.dueling) {
      this.playerMech.rotation.y += dt * 0.6;
      this.dampCamera(0, 5.5, 11.5, 0, 1.1, 0, dt, 6);
      return;
    }

    this.fireCd = Math.max(0, this.fireCd - dt);
    this.dashCd = Math.max(0, this.dashCd - dt);
    this.enemyFireCd -= dt;

    const mx = (this.ctx.input.isHeld('KeyD') || this.ctx.input.isHeld('ArrowRight') ? 1 : 0) -
      (this.ctx.input.isHeld('KeyA') || this.ctx.input.isHeld('ArrowLeft') ? 1 : 0);
    const mz = (this.ctx.input.isHeld('KeyS') || this.ctx.input.isHeld('ArrowDown') ? 1 : 0) -
      (this.ctx.input.isHeld('KeyW') || this.ctx.input.isHeld('ArrowUp') ? 1 : 0);
    const spd = this.hullType === 'scout' ? 8.8 : 5.6;
    this.px = THREE.MathUtils.clamp(this.px + mx * spd * dt, -10.5, 10.5);
    this.pz = THREE.MathUtils.clamp(this.pz + mz * spd * dt, -10.5, 10.5);
    this.playerMech.position.set(this.px, 0, this.pz);
    this.playerMech.lookAt(this.ex, 0, this.ez);

    // Enemy orbit + Wave 2/3 shield + volley firing
    const orbitSpd = 0.75 + this.wave * 0.25;
    this.ex = Math.cos(this.elapsedRun * orbitSpd) * 6.0;
    this.ez = Math.sin(this.elapsedRun * orbitSpd) * 6.0;
    this.enemyMech.position.set(this.ex, 0, this.ez);
    // Wave 2+ raises directional shield that rotates slower than player strafing so flanking works!
    const desiredRot = Math.atan2(this.px - this.ex, this.pz - this.ez) + Math.PI;
    this.enemyMech.rotation.y = this.wave >= 2
      ? this.enemyMech.rotation.y + Math.sin(desiredRot - this.enemyMech.rotation.y) * dt * 1.9
      : desiredRot;
    this.enemyShieldMesh.visible = this.wave >= 2 && Math.sin(this.elapsedRun * 1.4) > -0.25;

    if (this.enemyFireCd <= 0) {
      this.enemyFireCd = Math.max(0.75, 1.75 - this.wave * 0.35);
      const dx = this.px - this.ex;
      const dz = this.pz - this.ez;
      const baseAngle = Math.atan2(dz, dx);
      const angles = this.wave === 3 ? [-0.28, 0, 0.28] : this.wave === 2 ? [-0.14, 0.14] : [0];
      angles.forEach((off) => {
        const a = baseAngle + off;
        const bspd = 9.5 + this.wave * 1.8;
        this.spawnBolt(this.ex, this.ez, Math.cos(a) * bspd, Math.sin(a) * bspd, false, 16 + this.wave * 3, 0xef4444);
      });
    }

    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.x += p.vx * dt;
      p.z += p.vz * dt;
      p.mesh.position.set(p.x, 1.2, p.z);
      if (Math.hypot(p.x, p.z) > 13.5) {
        this.root.remove(p.mesh);
        p.mesh.geometry.dispose();
        this.projectiles.splice(i, 1);
        continue;
      }

      if (p.fromPlayer && Math.hypot(p.x - this.ex, p.z - this.ez) < 1.25) {
        // Check directional shield front block
        let blocked = false;
        if (this.enemyShieldMesh.visible) {
          const sx = -Math.sin(this.enemyMech.rotation.y);
          const sz = -Math.cos(this.enemyMech.rotation.y);
          const toBoltX = (p.x - this.ex) / (Math.hypot(p.x - this.ex, p.z - this.ez) || 1);
          const toBoltZ = (p.z - this.ez) / (Math.hypot(p.x - this.ex, p.z - this.ez) || 1);
          if (sx * toBoltX + sz * toBoltZ > 0.35 && this.weaponType !== 'missile') blocked = true;
        }
        this.root.remove(p.mesh);
        p.mesh.geometry.dispose();
        this.projectiles.splice(i, 1);

        const actualDmg = blocked ? Math.round(p.dmg * 0.25) : p.dmg;
        this.enemyHp = Math.max(0, this.enemyHp - actualDmg);
        this.addScore(actualDmg * 4);
        this.particles.burst(this.ex, 1.3, this.ez, 10, blocked ? 0x38bdf8 : 0xfacc15, 6);
        if (this.enemyHp <= 0) {
          this.addScore(350 * this.wave);
          this.ctx.audio.playWin();
          if (this.wave >= 3) {
            this.triggerFinish(true, 'Grand Mech Arena Champion!', [
              { label: 'Waves', value: '3/3' },
              { label: 'Hull Left', value: `${Math.round(this.hp)}` },
              { label: 'Score', value: `${this.score}` },
            ]);
            return;
          }
          this.wave++;
          this.enemyHp = this.wave === 2 ? 150 : 220;
          this.hp = Math.min(this.maxHp, this.hp + 45);
          this.enemyMech.scale.setScalar(this.wave === 3 ? 1.32 : 1.12);
          this.clearProjectiles();
          break;
        }
      } else if (!p.fromPlayer && Math.hypot(p.x - this.px, p.z - this.pz) < 1.05) {
        this.root.remove(p.mesh);
        p.mesh.geometry.dispose();
        this.projectiles.splice(i, 1);
        this.hp = Math.max(0, this.hp - p.dmg);
        this.trauma = 0.65;
        this.ctx.audio.playHurt();
        this.particles.burst(this.px, 1.1, this.pz, 12, 0xef4444, 6);
        if (this.hp <= 0) {
          this.triggerFinish(false, `Disabled by Wave ${this.wave} Challenger`, [
            { label: 'Wave', value: `${this.wave}/3` },
            { label: 'Enemy HP', value: `${Math.round(this.enemyHp)}` },
            { label: 'Score', value: `${this.score}` },
          ]);
          return;
        }
      }
    }

    this.dampCamera(0, 11.5, 16, 0, 1, 0, dt, 6);
  }

  public getHudSnapshot(): HudSnapshot {
    return {
      score: this.score,
      best: Math.max(this.ctx.bestScore, this.score),
      primaryLabel: this.dueling ? `Wave ${this.wave}/3 · Enemy` : 'Config',
      primaryValue: this.dueling ? `${Math.round(this.enemyHp)} HP` : this.hullType.toUpperCase(),
      secondaryLabel: 'Your HP',
      secondaryValue: `${Math.round(this.hp)}/${this.maxHp}`,
      healthPct: Math.min(100, Math.round((this.hp / this.maxHp) * 100)),
      statusBanner: this.dueling ? 'WASD Dodge Bolts · Shift Boost · Space Fire (Missiles Pierce Shields!)' : 'Pick Chassis/Weapon · Space Start 3-Wave Tournament',
      tools: this.dueling
        ? []
        : [
            { id: 'scout', label: 'Scout Frame', keyHint: '1', badgeText: 'Fast', roleHint: '100 HP', active: this.hullType === 'scout' },
            { id: 'titan', label: 'Titan Frame', keyHint: '2', badgeText: 'Heavy', roleHint: '140 HP', active: this.hullType === 'titan' },
            { id: 'weapon', label: this.weaponType === 'laser' ? 'Laser' : 'Missile', keyHint: '3', badgeText: 'Swap', roleHint: 'Weapon', active: true },
          ],
      actions: this.dueling
        ? [
            { id: 'dash', label: 'Boost [Shift]', keyHint: 'Shift', disabled: this.dashCd > 0 },
            { id: 'duel', label: 'Fire Weapon', keyHint: 'Space', primary: true },
          ]
        : [{ id: 'duel', label: 'Start 3-Wave Duel', keyHint: 'Space', primary: true }],
    };
  }
}

// ============================================================================
// 15. Blocksmith Arena — 3 Proving Trials w/ Lasers, Gaps & Concrete Pillars
// ============================================================================
export class BlocksmithArenaGame extends BaseThreeGame {
  public readonly id: GameId = 'blocksmith-arena';
  private stageGroup = new THREE.Group();
  private rig!: THREE.Group;
  private obstacles: Array<{ x: number; z: number; kind: 'crate' | 'laser' | 'pillar' | 'gap'; hit: boolean; mesh: THREE.Mesh }> = [];
  private slots: Array<{ id: string; added: boolean; mesh: THREE.Mesh }> = [];
  private trialActive = false;
  private trial = 1;
  private hull = 100;
  private vx = 0;
  private vz = 14;
  private powerScore = 1;

  protected setupScene(): void {
    this.setupAtmosphere(0x1e293b, 30, 105, { skyColor: 0xfb923c, groundColor: 0x0f172a });
    const tex = createGridFloorTexture('#0f172a', '#334155', '#fb923c', this.ctx.renderer, 12);
    const track = new THREE.Mesh(
      new THREE.PlaneGeometry(24, 96),
      new THREE.MeshStandardMaterial({ map: tex, color: 0xffffff, roughness: 0.7 }),
    );
    track.rotation.x = -Math.PI / 2;
    this.root.add(track, this.stageGroup);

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
    this.buildTrial(1);
  }

  private buildTrial(trial: number): void {
    disposeObject3D(this.stageGroup);
    this.obstacles = [];
    this.trial = trial;
    this.trialActive = false;
    this.vx = 0;
    this.vz = 14;
    this.rig.position.set(0, 0, 14);

    // 2 Module Limit forces real trade-off on every trial!
    this.slots.forEach((s) => {
      s.added = false;
      (s.mesh.material as THREE.MeshStandardMaterial).opacity = 0.28;
    });
    this.powerScore = 1;

    const defs: Array<[number, number, 'crate' | 'laser' | 'pillar' | 'gap']> =
      trial === 1
        ? [[-2.5, 2, 'crate'], [2.5, -8, 'laser'], [0, -18, 'pillar'], [0, -28, 'crate']]
        : trial === 2
          ? [[2.8, 4, 'pillar'], [-2.4, -4, 'crate'], [0, -14, 'laser'], [0, -24, 'gap'], [-3, -32, 'pillar']]
          : [[-2.5, 5, 'laser'], [2.5, -2, 'pillar'], [0, -10, 'gap'], [-2, -19, 'crate'], [2.5, -27, 'laser'], [0, -35, 'pillar']];

    defs.forEach(([x, z, kind]) => {
      const col = kind === 'crate' ? 0xf59e0b : kind === 'laser' ? 0xf43f5e : kind === 'gap' ? 0x0284c7 : 0x64748b;
      const w = kind === 'laser' || kind === 'gap' ? 11.5 : 3.4;
      const h = kind === 'gap' ? 0.14 : 1.7;
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(w, h, 0.9),
        new THREE.MeshStandardMaterial({ color: col, emissive: kind === 'laser' ? 0xe11d48 : 0x000000, emissiveIntensity: kind === 'laser' ? 0.7 : 0 }),
      );
      m.position.set(x, h / 2, z);
      this.stageGroup.add(m);
      this.obstacles.push({ x, z, kind, hit: false, mesh: m });
    });
  }

  protected onStartRun(): void {
    this.hull = 100;
    this.buildTrial(1);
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
    if (!slot) return;
    if (slot.added) {
      slot.added = false;
      (slot.mesh.material as THREE.MeshStandardMaterial).opacity = 0.28;
      this.powerScore--;
      this.ctx.audio.playClick();
      return;
    }
    const activeCount = this.slots.filter((s) => s.added).length;
    if (activeCount >= 2) {
      // Max 2 modules per trial! Forces tactical build choice.
      this.ctx.audio.playHurt();
      return;
    }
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
      this.dampCamera(0, 4.5, 21.5, 0, 0.8, 14, dt, 6);
      return;
    }
    this.rig.rotation.y = 0;
    const steer = (this.ctx.input.isHeld('KeyD') || this.ctx.input.isHeld('ArrowRight') ? 1 : 0) -
      (this.ctx.input.isHeld('KeyA') || this.ctx.input.isHeld('ArrowLeft') ? 1 : 0);
    this.vx = THREE.MathUtils.clamp(this.vx + steer * 10.5 * dt, -6.8, 6.8);
    const spd = (8.5 + this.trial * 1.1) + (this.slots[0].added ? 5 : 0);
    this.vz -= spd * dt;
    this.rig.position.set(this.vx, 0, this.vz);

    for (const o of this.obstacles) {
      if (o.hit) continue;
      const hw = o.kind === 'laser' || o.kind === 'gap' ? 5.9 : 2.1;
      if (Math.abs(o.z - this.vz) < 1.15 && Math.abs(o.x - this.vx) < hw) {
        o.hit = true;
        if (o.kind === 'crate' && this.slots[1].added) {
          o.mesh.visible = false;
          this.addScore(220);
          this.particles.burst(o.x, 1, o.z, 14, 0xfacc15, 6);
          this.ctx.audio.playPickup();
        } else if (o.kind === 'laser' && this.slots[2].added) {
          this.addScore(180);
          this.particles.burst(this.vx, 1, this.vz, 12, 0x22c55e, 5);
          this.ctx.audio.playPickup();
        } else if (o.kind === 'gap' && this.slots[0].added) {
          this.addScore(200);
          this.particles.burst(this.vx, 0.8, this.vz, 14, 0x38bdf8, 6);
          this.ctx.audio.playJump();
        } else {
          // Unprotected collision / gap fall / concrete pillar crash!
          this.hull = Math.max(0, this.hull - (o.kind === 'pillar' ? 40 : 32));
          this.trauma = 0.7;
          this.ctx.audio.playCrash(0.6);
          this.particles.burst(this.vx, 1, this.vz, 16, 0xef4444, 7);
          if (this.hull <= 0) {
            this.triggerFinish(false, `Rig Destroyed in Trial ${this.trial}!`, [
              { label: 'Trial', value: `${this.trial}/3` },
              { label: 'Score', value: `${this.score}` },
              { label: 'Best', value: `${Math.max(this.ctx.bestScore, this.score)}` },
            ]);
            return;
          }
        }
      }
    }

    if (this.vz <= -39) {
      this.addScore(250 + this.hull * 2);
      this.ctx.audio.playWin();
      if (this.trial >= 3) {
        this.triggerFinish(true, 'All Proving Trials Cleared!', [
          { label: 'Trials', value: '3/3' },
          { label: 'Hull Left', value: `${Math.round(this.hull)}%` },
          { label: 'Score', value: `${this.score}` },
        ]);
        return;
      }
      this.hull = Math.min(100, this.hull + 25);
      this.buildTrial(this.trial + 1);
      return;
    }

    this.dampCamera(this.vx * 0.5, 5.8, this.vz + 9.5, this.vx, 0.8, this.vz - 4, dt, 7);
  }

  public getHudSnapshot(): HudSnapshot {
    const activeCount = this.slots.filter((s) => s.added).length;
    return {
      score: this.score,
      best: Math.max(this.ctx.bestScore, this.score),
      primaryLabel: `Trial ${this.trial}/3`,
      primaryValue: `${Math.max(0, Math.min(100, Math.round(((14 - this.vz) / 53) * 100)))}%`,
      secondaryLabel: 'Hull / Slots',
      secondaryValue: `${Math.round(this.hull)}% · ${activeCount}/2`,
      healthPct: Math.round(this.hull),
      statusBanner: this.trialActive
        ? 'A/D Dodge Gray Pillars · Thruster Jumps Blue Gaps · Shield/Ram Block Hazards'
        : 'Pick Max 2 Modules [1-3] for Trial Hazards · Space Run!',
      tools: this.trialActive
        ? []
        : [
            { id: 'thruster', label: 'Thruster', keyHint: '1', badgeText: 'Gaps', roleHint: 'Clear Blue', active: this.slots[0]?.added },
            { id: 'bumper', label: 'Ram Bumper', keyHint: '2', badgeText: 'Crates', roleHint: 'Smash', active: this.slots[1]?.added },
            { id: 'shield', label: 'Energy Shield', keyHint: '3', badgeText: 'Lasers', roleHint: 'Pass Red', active: this.slots[2]?.added },
          ],
      actions: this.trialActive ? [] : [{ id: 'run', label: 'Launch Trial', keyHint: 'Space', primary: true }],
    };
  }
}
