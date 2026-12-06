import * as THREE from 'three';
import { mulberry32 } from '../shared/rules';
import { getDailySeed } from '../shared/rules50';
import { createGridFloorTexture, disposeObject3D } from '../shared/threeHelpers';
import { BaseThreeGame, buildCrashDummy, buildCrystalCluster, buildLowPolyTree } from '../shared/threeHelpers50';
import type { GameId, HudSnapshot } from '../types';

// ============================================================================
// 21. Tiny Detective 3D — 3 Dioramas, Decoy Props & Warrant Strike Limit
// ============================================================================
export class TinyDetective3DGame extends BaseThreeGame {
  public readonly id: GameId = 'tiny-detective-3d';
  private stageGroup = new THREE.Group();
  private items: Array<{ isClue: boolean; found: boolean; mesh: THREE.Mesh }> = [];
  private orbitYaw = 0.5;
  private diorama = 1;
  private warrantsLeft = 5;
  private timeLeft = 65;

  protected setupScene(): void {
    this.setupAtmosphere(0x1e1b18, 22, 70, { skyColor: 0xfde68a, groundColor: 0x451a03 });
    this.root.add(this.stageGroup);
    this.buildDiorama(1);
  }

  private buildDiorama(diorama: number): void {
    disposeObject3D(this.stageGroup);
    this.items = [];
    this.diorama = diorama;
    this.orbitYaw = 0.45;
    this.timeLeft = 65 - diorama * 5;

    const floorColors = [0x78350f, 0x334155, 0x312e81];
    const roomFloor = new THREE.Mesh(
      new THREE.BoxGeometry(11, 0.4, 11),
      new THREE.MeshStandardMaterial({ color: floorColors[diorama - 1], roughness: 0.7 }),
    );
    roomFloor.position.y = -0.2;
    this.stageGroup.add(roomFloor);

    // Furniture occluders (player must Q/E orbit behind desk/pillars!)
    const desk = new THREE.Mesh(
      new THREE.BoxGeometry(3.4, 1.3, 1.9),
      new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.6 }),
    );
    desk.position.set(0, 0.65, -2.1);
    const pillar = new THREE.Mesh(
      new THREE.BoxGeometry(1.4, 2.4, 1.4),
      new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.6 }),
    );
    pillar.position.set(-2.4, 1.2, 0.8);
    this.stageGroup.add(desk, pillar);

    const rng = mulberry32(4100 + diorama * 79);
    const clueCount = 4 + diorama;
    const decoyCount = 4 + diorama;

    // Clues (Octahedron gold/cyan/emerald shards)
    const clueColors = [0xf59e0b, 0x38bdf8, 0x22c55e, 0xfacc15, 0xec4899, 0xa855f7, 0x22d3ee];
    for (let i = 0; i < clueCount; i++) {
      const angle = (i / clueCount) * Math.PI * 2 + rng() * 0.6;
      const rad = 2.0 + rng() * 2.4;
      const m = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.42, 0),
        new THREE.MeshStandardMaterial({ color: clueColors[i % clueColors.length], emissive: clueColors[i % clueColors.length], emissiveIntensity: 0.5 }),
      );
      m.position.set(Math.cos(angle) * rad, i === 0 ? 1.45 : 0.35, Math.sin(angle) * rad);
      this.stageGroup.add(m);
      this.items.push({ isClue: true, found: false, mesh: m });
    }

    // Decoys (Red/Slate cubes — false leads!)
    for (let i = 0; i < decoyCount; i++) {
      const angle = ((i + 0.5) / decoyCount) * Math.PI * 2;
      const rad = 1.6 + rng() * 2.8;
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(0.46, 0.46, 0.46),
        new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.55 }),
      );
      m.position.set(Math.cos(angle) * rad, 0.25, Math.sin(angle) * rad);
      this.stageGroup.add(m);
      this.items.push({ isClue: false, found: false, mesh: m });
    }
  }

  protected onStartRun(): void {
    this.warrantsLeft = 5;
    this.buildDiorama(1);
  }

  public override handlePointerDown(ndcX: number, ndcY: number): void {
    const hits = this.raycastObjects(ndcX, ndcY, this.items.map((c) => c.mesh));
    if (hits.length === 0) return;
    const item = this.items.find((c) => c.mesh === hits[0].object);
    if (!item || item.found) return;

    if (!item.isClue) {
      item.found = true;
      item.mesh.visible = false;
      this.warrantsLeft--;
      this.trauma = 0.55;
      this.ctx.audio.playHurt();
      this.particles.burst(item.mesh.position.x, 0.5, item.mesh.position.z, 12, 0xef4444, 5);
      if (this.warrantsLeft <= 0) {
        this.triggerFinish(false, 'Too Many False Accusations!', [
          { label: 'Scene', value: `${this.diorama}/3` },
          { label: 'Score', value: `${this.score}` },
          { label: 'Best', value: `${Math.max(this.ctx.bestScore, this.score)}` },
        ]);
      }
      return;
    }

    item.found = true;
    item.mesh.scale.setScalar(0.3);
    this.addScore(180);
    this.ctx.audio.playPickup();
    this.particles.burst(item.mesh.position.x, item.mesh.position.y + 0.4, item.mesh.position.z, 12, 0xfacc15, 5);

    const clues = this.items.filter((i) => i.isClue);
    if (clues.every((c) => c.found)) {
      this.addScore(this.warrantsLeft * 60);
      this.ctx.audio.playWin();
      if (this.diorama >= 3) {
        this.triggerFinish(true, 'Master Detective — Trilogy Solved!', [
          { label: 'Scenes', value: '3/3' },
          { label: 'Warrants Left', value: `${this.warrantsLeft}/5` },
          { label: 'Score', value: `${this.score}` },
        ]);
        return;
      }
      this.buildDiorama(this.diorama + 1);
    }
  }

  protected onStep(dt: number): void {
    this.timeLeft = Math.max(0, this.timeLeft - dt);
    if (this.timeLeft <= 0) {
      this.triggerFinish(false, `Case Gone Cold in Scene ${this.diorama}!`, [
        { label: 'Scene', value: `${this.diorama}/3` },
        { label: 'Score', value: `${this.score}` },
        { label: 'Best', value: `${Math.max(this.ctx.bestScore, this.score)}` },
      ]);
      return;
    }
    const rot = (this.ctx.input.isHeld('KeyE') || this.ctx.input.isHeld('KeyD') ? 1 : 0) -
      (this.ctx.input.isHeld('KeyQ') || this.ctx.input.isHeld('KeyA') ? 1 : 0);
    this.orbitYaw += rot * 1.6 * dt;
    this.items.forEach((c) => {
      if (c.isClue && !c.found) c.mesh.rotation.y += dt * 1.8;
    });
    this.dampCamera(Math.sin(this.orbitYaw) * 11.5, 8.8, Math.cos(this.orbitYaw) * 11.5, 0, 0.8, 0, dt, 6);
  }

  public getHudSnapshot(): HudSnapshot {
    const clues = this.items.filter((i) => i.isClue);
    const found = clues.filter((c) => c.found).length;
    return {
      score: this.score,
      best: Math.max(this.ctx.bestScore, this.score),
      primaryLabel: `Scene ${this.diorama}/3`,
      primaryValue: `${found}/${clues.length} Clues`,
      secondaryLabel: 'Warrants',
      secondaryValue: `${this.warrantsLeft}/5`,
      tertiaryLabel: 'Time',
      tertiaryValue: `${Math.ceil(this.timeLeft)}s`,
      statusBanner: 'Q/E Orbit Room · Click Diamond Clues (Avoid Red Decoy Cubes!)',
    };
  }
}

// ============================================================================
// 22. Treasure Map Cartographer — 3 Seeded Charts, Reef Traps & 7-Dig Cap
// ============================================================================
export class TreasureMapCartographerGame extends BaseThreeGame {
  public readonly id: GameId = 'treasure-map-cartographer';
  private stageGroup = new THREE.Group();
  private tiles: Array<{ gx: number; gz: number; dug: boolean; reef: boolean; mesh: THREE.Mesh }> = [];
  private treasure = { gx: 1, gz: -1 };
  private chart = 1;
  private stamina = 7;
  private lastHint = 'Read Compass';

  protected setupScene(): void {
    this.setupAtmosphere(0x0284c7, 30, 100, { skyColor: 0xe0f2fe, groundColor: 0x0369a1 });
    const ocean = new THREE.Mesh(
      new THREE.PlaneGeometry(60, 60),
      new THREE.MeshStandardMaterial({ color: 0x0369a1, roughness: 0.25 }),
    );
    ocean.rotation.x = -Math.PI / 2;
    ocean.position.y = -0.35;
    this.root.add(ocean, this.stageGroup);

    // Landmarks: Lighthouse West (-7,0) & Volcano North (0,-7)
    const lh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.4, 0.7, 3.6, 10),
      new THREE.MeshStandardMaterial({ color: 0xef4444 }),
    );
    lh.position.set(-7.5, 1.5, 0);
    const vol = new THREE.Mesh(
      new THREE.ConeGeometry(1.8, 3.2, 8),
      new THREE.MeshStandardMaterial({ color: 0x57534e }),
    );
    vol.position.set(0, 1.3, -7.5);
    this.root.add(lh, vol);
    this.buildChart(1);
  }

  private buildChart(chart: number): void {
    disposeObject3D(this.stageGroup);
    this.tiles = [];
    this.chart = chart;
    this.stamina = 7;

    const rng = mulberry32((this.ctx.dailySeed ?? getDailySeed()) + chart * 313);
    this.treasure = {
      gx: Math.floor(rng() * 5) - 2,
      gz: Math.floor(rng() * 5) - 2,
    };
    const reefSet = new Set<string>();
    while (reefSet.size < 2 + chart) {
      const rx = Math.floor(rng() * 5) - 2;
      const rz = Math.floor(rng() * 5) - 2;
      if (rx === this.treasure.gx && rz === this.treasure.gz) continue;
      reefSet.add(`${rx},${rz}`);
    }

    for (let gx = -2; gx <= 2; gx++) {
      for (let gz = -2; gz <= 2; gz++) {
        const isReef = reefSet.has(`${gx},${gz}`);
        const sand = new THREE.Mesh(
          new THREE.BoxGeometry(2.3, 0.5, 2.3),
          new THREE.MeshStandardMaterial({ color: isReef ? 0x7f1d1d : 0xfde68a, roughness: 0.85 }),
        );
        sand.position.set(gx * 2.5, 0, gz * 2.5);
        this.stageGroup.add(sand);
        this.tiles.push({ gx, gz, dug: false, reef: isReef, mesh: sand });
      }
    }

    const ew = this.treasure.gx > 0 ? `${this.treasure.gx}E` : this.treasure.gx < 0 ? `${-this.treasure.gx}W` : 'Center-X';
    const ns = this.treasure.gz < 0 ? `${-this.treasure.gz}N` : this.treasure.gz > 0 ? `${this.treasure.gz}S` : 'Equator';
    this.lastHint = chart === 1 ? `Near ${ns}, ${ew}` : chart === 2 ? `Ring around (${ns})` : 'Follow Hot/Warm Rings!';
  }

  protected onStartRun(): void {
    this.buildChart(1);
  }

  public override handlePointerDown(ndcX: number, ndcY: number): void {
    const hits = this.raycastObjects(ndcX, ndcY, this.tiles.map((t) => t.mesh));
    if (hits.length === 0) return;
    const tile = this.tiles.find((t) => t.mesh === hits[0].object);
    if (!tile || tile.dug || this.stamina <= 0) return;

    tile.dug = true;
    const cost = tile.reef ? 2 : 1;
    this.stamina = Math.max(0, this.stamina - cost);

    if (tile.gx === this.treasure.gx && tile.gz === this.treasure.gz) {
      (tile.mesh.material as THREE.MeshStandardMaterial).color.setHex(0x22c55e);
      this.addScore(280 + this.stamina * 75);
      this.particles.burst(tile.gx * 2.5, 1, tile.gz * 2.5, 22, 0xfacc15, 7);
      this.ctx.audio.playWin();
      if (this.chart >= 3) {
        this.triggerFinish(true, 'Archipelago Hoard Claimed!', [
          { label: 'Charts', value: '3/3' },
          { label: 'Score', value: `${this.score}` },
          { label: 'Best', value: `${Math.max(this.ctx.bestScore, this.score)}` },
        ]);
        return;
      }
      this.buildChart(this.chart + 1);
      return;
    }

    const dist = Math.abs(tile.gx - this.treasure.gx) + Math.abs(tile.gz - this.treasure.gz);
    (tile.mesh.material as THREE.MeshStandardMaterial).color.setHex(dist === 1 ? 0xf97316 : dist === 2 ? 0xfacc15 : 0x64748b);
    this.lastHint = dist === 1 ? 'SCORCHING HOT (1 tile away!)' : dist === 2 ? 'WARM (2 tiles away)' : `COLD (${dist} tiles away)`;
    if (tile.reef) this.ctx.audio.playHurt();
    else this.ctx.audio.playClick();

    if (this.stamina <= 0) {
      this.triggerFinish(false, `Exhausted Stamina on Chart ${this.chart}!`, [
        { label: 'Chart', value: `${this.chart}/3` },
        { label: 'Score', value: `${this.score}` },
        { label: 'Best', value: `${Math.max(this.ctx.bestScore, this.score)}` },
      ]);
    }
  }

  protected onStep(dt: number): void {
    this.dampCamera(0, 14.5, 13.5, 0, 0, -0.5, dt, 6);
  }

  public getHudSnapshot(): HudSnapshot {
    return {
      score: this.score,
      best: Math.max(this.ctx.bestScore, this.score),
      primaryLabel: `Chart ${this.chart}/3`,
      primaryValue: `${this.stamina}/7 Stamina`,
      secondaryLabel: 'Triangulation',
      secondaryValue: this.lastHint,
      statusBanner: 'Click Sand to Triangulate Treasure · Red Reefs Cost 2 Stamina!',
    };
  }
}

// ============================================================================
// 23. Museum Heist Puzzle — 3 Security Wings, Laser Terminal & Guard Cones
// ============================================================================
export class MuseumHeistPuzzleGame extends BaseThreeGame {
  public readonly id: GameId = 'museum-heist-puzzle';
  private stageGroup = new THREE.Group();
  private thief!: THREE.Group;
  private guards: Array<{ x: number; z: number; angle: number; speed: number; mesh: THREE.Group }> = [];
  private relic!: THREE.Mesh;
  private terminal!: THREE.Mesh;
  private laserFence!: THREE.Mesh;
  private wing = 1;
  private px = -6.5;
  private pz = 6.5;
  private hasRelic = false;
  private lasersOff = false;

  protected setupScene(): void {
    this.setupAtmosphere(0x0f172a, 24, 75, { skyColor: 0xec4899, groundColor: 0x090d16 });
    const tex = createGridFloorTexture('#111827', '#1e293b', '#ec4899', this.ctx.renderer, 8);
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(18, 18),
      new THREE.MeshStandardMaterial({ map: tex, color: 0xffffff, roughness: 0.65 }),
    );
    floor.rotation.x = -Math.PI / 2;
    this.root.add(floor, this.stageGroup);

    this.thief = buildCrashDummy(0x38bdf8);
    this.root.add(this.thief);
    this.buildWing(1);
  }

  private buildWing(wing: number): void {
    disposeObject3D(this.stageGroup);
    this.guards = [];
    this.wing = wing;
    this.px = -6.5;
    this.pz = 6.5;
    this.hasRelic = false;
    this.lasersOff = wing === 1;

    this.relic = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.6, 0),
      new THREE.MeshStandardMaterial({ color: 0xec4899, emissive: 0xdb2777, emissiveIntensity: 1.1 }),
    );
    this.relic.position.set(0, 1.0, -5.5);
    this.stageGroup.add(this.relic);

    // Hackable Laser Terminal in Wing 2 & 3
    this.terminal = new THREE.Mesh(
      new THREE.CylinderGeometry(0.75, 0.75, 0.35, 14),
      new THREE.MeshStandardMaterial({ color: 0x22d3ee, emissive: 0x06b6d4, emissiveIntensity: 0.9 }),
    );
    this.terminal.position.set(6.0, 0.2, 5.5);
    this.terminal.visible = wing >= 2;
    this.stageGroup.add(this.terminal);

    this.laserFence = new THREE.Mesh(
      new THREE.BoxGeometry(8, 1.8, 0.25),
      new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xdc2626, emissiveIntensity: 1.0, transparent: true, opacity: 0.65 }),
    );
    this.laserFence.position.set(0, 0.9, -2.8);
    this.laserFence.visible = wing >= 2;
    this.stageGroup.add(this.laserFence);

    const guardSpecs: Array<[number, number, number]> =
      wing === 1
        ? [[-2.5, 0.5, 1.2], [2.5, -2.0, 1.5]]
        : wing === 2
          ? [[-3.2, 1.5, 1.4], [3.2, -1.2, 1.7], [0, 3.5, 1.9]]
          : [[-3.5, 2.0, 1.7], [3.5, 2.0, 1.9], [-2.5, -3.5, 2.1], [2.8, -3.5, 2.2]];

    guardSpecs.forEach(([gx, gz, speed]) => {
      const grp = new THREE.Group();
      const body = buildCrashDummy(0x64748b);
      const cone = new THREE.Mesh(
        new THREE.ConeGeometry(2.1, 4.5, 16),
        new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.26 }),
      );
      cone.rotation.x = Math.PI / 2;
      cone.position.set(0, 0.4, -2.4);
      grp.add(body, cone);
      grp.position.set(gx, 0, gz);
      this.stageGroup.add(grp);
      this.guards.push({ x: gx, z: gz, angle: 0, speed, mesh: grp });
    });
  }

  protected onStartRun(): void {
    this.buildWing(1);
  }

  protected onStep(dt: number): void {
    const mx = (this.ctx.input.isHeld('KeyD') || this.ctx.input.isHeld('ArrowRight') ? 1 : 0) -
      (this.ctx.input.isHeld('KeyA') || this.ctx.input.isHeld('ArrowLeft') ? 1 : 0);
    const mz = (this.ctx.input.isHeld('KeyS') || this.ctx.input.isHeld('ArrowDown') ? 1 : 0) -
      (this.ctx.input.isHeld('KeyW') || this.ctx.input.isHeld('ArrowUp') ? 1 : 0);

    const nx = THREE.MathUtils.clamp(this.px + mx * 6.5 * dt, -7.8, 7.8);
    const nz = THREE.MathUtils.clamp(this.pz + mz * 6.5 * dt, -7.8, 7.8);

    // Block or trip on active laser fence
    if (!this.lasersOff && Math.abs(nx) < 4.2 && Math.abs(nz + 2.8) < 0.6) {
      this.triggerFinish(false, `Tripped Vault Laser in Wing ${this.wing}!`, [
        { label: 'Wing', value: `${this.wing}/3` },
        { label: 'Score', value: `${this.score}` },
        { label: 'Best', value: `${Math.max(this.ctx.bestScore, this.score)}` },
      ]);
      return;
    }
    this.px = nx;
    this.pz = nz;

    if (!this.lasersOff && Math.hypot(this.px - 6.0, this.pz - 5.5) < 1.35) {
      this.lasersOff = true;
      this.laserFence.visible = false;
      this.terminal.visible = false;
      this.addScore(150);
      this.ctx.audio.playPickup();
      this.particles.burst(6.0, 0.8, 5.5, 14, 0x22d3ee, 6);
    }

    for (let i = 0; i < this.guards.length; i++) {
      const g = this.guards[i];
      g.angle = this.elapsedRun * g.speed + i * Math.PI * 0.7;
      g.mesh.rotation.y = g.angle;
      const fx = -Math.sin(g.angle);
      const fz = -Math.cos(g.angle);
      const dx = this.px - g.x;
      const dz = this.pz - g.z;
      const d = Math.hypot(dx, dz);
      if (d < 4.1 && (dx / (d || 1)) * fx + (dz / (d || 1)) * fz > 0.7) {
        this.triggerFinish(false, `Spotted by Guard in Wing ${this.wing}!`, [
          { label: 'Wing', value: `${this.wing}/3` },
          { label: 'Score', value: `${this.score}` },
          { label: 'Best', value: `${Math.max(this.ctx.bestScore, this.score)}` },
        ]);
        return;
      }
    }

    if (!this.hasRelic && Math.hypot(this.px, this.pz + 5.5) < 1.35) {
      this.hasRelic = true;
      this.relic.visible = false;
      this.addScore(320);
      this.ctx.audio.playPickup();
      this.particles.burst(0, 1, -5.5, 16, 0xec4899, 6);
    }

    if (this.hasRelic && Math.hypot(this.px + 6.5, this.pz - 6.5) < 1.55) {
      this.addScore(300);
      this.ctx.audio.playWin();
      if (this.wing >= 3) {
        this.triggerFinish(true, 'Phantom Master Thief!', [
          { label: 'Wings Cleared', value: '3/3' },
          { label: 'Score', value: `${this.score}` },
          { label: 'Best', value: `${Math.max(this.ctx.bestScore, this.score)}` },
        ]);
        return;
      }
      this.buildWing(this.wing + 1);
      return;
    }

    this.relic.rotation.y += dt * 2.2;
    this.thief.position.set(this.px, 0, this.pz);
    this.dampCamera(0, 14.5, 11.5, 0, 0, 0, dt, 6);
  }

  public getHudSnapshot(): HudSnapshot {
    const obj = !this.lasersOff ? 'Hack Cyan Terminal (SE)' : !this.hasRelic ? 'Grab Pink Relic (N)' : 'Escape SW Exit';
    return {
      score: this.score,
      best: Math.max(this.ctx.bestScore, this.score),
      primaryLabel: `Wing ${this.wing}/3`,
      primaryValue: obj,
      secondaryLabel: 'Time',
      secondaryValue: `${this.elapsedRun.toFixed(1)}s`,
      statusBanner: 'WASD Evade Spotlight Cones · Disable Red Laser Before Taking Relic',
    };
  }
}

// ============================================================================
// 24. Time Loop Workshop — 3 Chambers, Multi-Clone Switches & 10s Paradox Clock
// ============================================================================
export class TimeLoopWorkshopGame extends BaseThreeGame {
  public readonly id: GameId = 'time-loop-workshop';
  private stageGroup = new THREE.Group();
  private hero!: THREE.Group;
  private ghosts: THREE.Group[] = [];
  private door!: THREE.Mesh;
  private sweeper!: THREE.Mesh;
  private recordedPaths: Array<Array<{ x: number; z: number }>> = [];
  private activeRecording: Array<{ x: number; z: number }> = [];
  private padPositions: Array<{ x: number; z: number }> = [];
  private chamber = 1;
  private px = -5;
  private pz = 4.5;
  private loopCount = 1;
  private loopTime = 0;

  protected setupScene(): void {
    this.setupAtmosphere(0x0b1120, 24, 75, { skyColor: 0x22d3ee, groundColor: 0x1e293b });
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(16, 14),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.75 }),
    );
    floor.rotation.x = -Math.PI / 2;
    this.root.add(floor, this.stageGroup);

    const exit = new THREE.Mesh(
      new THREE.CylinderGeometry(1.1, 1.1, 0.14, 16),
      new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x16a34a, emissiveIntensity: 0.9 }),
    );
    exit.position.set(5.2, 0.08, -4.5);
    this.root.add(exit);

    this.door = new THREE.Mesh(
      new THREE.BoxGeometry(2.8, 2.6, 0.5),
      new THREE.MeshStandardMaterial({ color: 0xef4444 }),
    );
    this.door.position.set(5.2, 1.3, -2.0);
    this.sweeper = new THREE.Mesh(
      new THREE.BoxGeometry(5.5, 0.35, 0.35),
      new THREE.MeshStandardMaterial({ color: 0xf43f5e, emissive: 0xe11d48, emissiveIntensity: 0.95 }),
    );
    this.sweeper.position.set(0, 0.85, 0);
    this.root.add(this.door, this.sweeper);

    this.hero = buildCrashDummy(0x38bdf8);
    this.root.add(this.hero);
    for (let i = 0; i < 2; i++) {
      const g = buildCrashDummy(i === 0 ? 0xa855f7 : 0xfacc15);
      g.visible = false;
      this.root.add(g);
      this.ghosts.push(g);
    }
    this.buildChamber(1);
  }

  private buildChamber(chamber: number): void {
    disposeObject3D(this.stageGroup);
    this.chamber = chamber;
    this.recordedPaths = [];
    this.activeRecording = [];
    this.loopCount = 1;
    this.loopTime = 0;
    this.px = -5.2;
    this.pz = 4.5;
    this.ghosts.forEach((g) => (g.visible = false));

    this.padPositions = chamber === 1 ? [{ x: -4.2, z: -3.2 }] : [{ x: -4.5, z: -3.5 }, { x: 0, z: 3.5 }];
    this.padPositions.forEach((p) => {
      const pad = new THREE.Mesh(
        new THREE.CylinderGeometry(1.1, 1.1, 0.14, 16),
        new THREE.MeshStandardMaterial({ color: 0x22d3ee, emissive: 0x06b6d4, emissiveIntensity: 0.85 }),
      );
      pad.position.set(p.x, 0.08, p.z);
      this.stageGroup.add(pad);
    });
    this.sweeper.visible = chamber >= 2;
  }

  protected onStartRun(): void {
    this.buildChamber(1);
  }

  public override handleKeyDown(code: string): void {
    if (code === 'Space') this.nextLoop();
  }

  public override handleAction(actionId: string): void {
    if (actionId === 'loop') this.nextLoop();
  }

  private nextLoop(): void {
    if (this.loopCount >= 5) {
      this.triggerFinish(false, `Paradox Collapse in Chamber ${this.chamber}!`, [
        { label: 'Chamber', value: `${this.chamber}/3` },
        { label: 'Score', value: `${this.score}` },
        { label: 'Best', value: `${Math.max(this.ctx.bestScore, this.score)}` },
      ]);
      return;
    }
    if (this.activeRecording.length > 0) {
      this.recordedPaths.unshift([...this.activeRecording]);
      if (this.recordedPaths.length > 2) this.recordedPaths.pop();
    }
    this.activeRecording = [];
    this.loopCount++;
    this.loopTime = 0;
    this.px = -5.2;
    this.pz = 4.5;
    this.ghosts.forEach((g, idx) => {
      g.visible = idx < this.recordedPaths.length;
    });
    this.ctx.audio.playJump();
  }

  protected onStep(dt: number): void {
    this.loopTime += dt;
    if (this.loopTime >= 10.0) {
      this.nextLoop();
      return;
    }

    const mx = (this.ctx.input.isHeld('KeyD') || this.ctx.input.isHeld('ArrowRight') ? 1 : 0) -
      (this.ctx.input.isHeld('KeyA') || this.ctx.input.isHeld('ArrowLeft') ? 1 : 0);
    const mz = (this.ctx.input.isHeld('KeyS') || this.ctx.input.isHeld('ArrowDown') ? 1 : 0) -
      (this.ctx.input.isHeld('KeyW') || this.ctx.input.isHeld('ArrowUp') ? 1 : 0);

    const doorOpen = this.door.position.y > 1.8;
    const nz = THREE.MathUtils.clamp(this.pz + mz * 6.8 * dt, -5.8, 5.8);
    const nx = THREE.MathUtils.clamp(this.px + mx * 6.8 * dt, -6.8, 6.8);
    if (doorOpen || Math.abs(nx - 5.2) > 1.6 || Math.abs(nz + 2.0) > 0.65) {
      this.px = nx;
      this.pz = nz;
    }

    if (this.sweeper.visible) {
      this.sweeper.rotation.y = this.elapsedRun * (this.chamber === 3 ? 2.1 : 1.3);
      const sx = Math.cos(this.sweeper.rotation.y);
      const sz = -Math.sin(this.sweeper.rotation.y);
      const d = Math.hypot(this.px, this.pz);
      if (d < 2.8 && Math.abs(this.px * sz - this.pz * sx) < 0.45) {
        this.ctx.audio.playHurt();
        this.nextLoop();
        return;
      }
    }

    this.activeRecording.push({ x: this.px, z: this.pz });
    const actorPositions: Array<{ x: number; z: number }> = [{ x: this.px, z: this.pz }];
    this.recordedPaths.forEach((path, i) => {
      const idx = Math.min(path.length - 1, this.activeRecording.length - 1);
      const pt = path[idx];
      this.ghosts[i].position.set(pt.x, 0, pt.z);
      actorPositions.push(pt);
    });

    const allSwitchesActive = this.padPositions.every((pad) =>
      actorPositions.some((a) => Math.hypot(a.x - pad.x, a.z - pad.z) < 1.3),
    );
    this.door.position.y = THREE.MathUtils.damp(this.door.position.y, allSwitchesActive ? 3.8 : 1.3, 9, dt);

    if (Math.hypot(this.px - 5.2, this.pz + 4.5) < 1.3) {
      this.addScore(Math.max(250, 750 - this.loopCount * 90));
      this.ctx.audio.playWin();
      if (this.chamber >= 3) {
        this.triggerFinish(true, 'Chrono Workshop Mastered!', [
          { label: 'Chambers', value: '3/3' },
          { label: 'Final Loops', value: `${this.loopCount}/5` },
          { label: 'Score', value: `${this.score}` },
        ]);
        return;
      }
      this.buildChamber(this.chamber + 1);
      return;
    }

    this.hero.position.set(this.px, 0, this.pz);
    this.dampCamera(0, 13.5, 12.5, 0, 0.5, 0, dt, 6);
  }

  public getHudSnapshot(): HudSnapshot {
    return {
      score: this.score,
      best: Math.max(this.ctx.bestScore, this.score),
      primaryLabel: `Chamber ${this.chamber}/3`,
      primaryValue: `Loop ${this.loopCount}/5`,
      secondaryLabel: 'Switches',
      secondaryValue: `${this.padPositions.length} Needed`,
      tertiaryLabel: '10s Timer',
      tertiaryValue: `${(10 - this.loopTime).toFixed(1)}s`,
      statusBanner: this.chamber >= 2 ? 'Hold BOTH Cyan Pads w/ Clones + Dodge Red Laser!' : 'Hold Cyan Pad, Press Space to Record Echo Clone & Walk to Exit',
      actions: [{ id: 'loop', label: 'Spawn Clone Loop', keyHint: 'Space', primary: true }],
    };
  }
}

// ============================================================================
// 25. World Seed Challenge — 3 Daily-Seeded Trials, Storm Shrink & Guardians
// ============================================================================
export class WorldSeedChallengeGame extends BaseThreeGame {
  public readonly id: GameId = 'world-seed-challenge';
  private stageGroup = new THREE.Group();
  private hero!: THREE.Group;
  private stormRing!: THREE.Mesh;
  private beacons: Array<{ collected: boolean; y: number; mesh: THREE.Group }> = [];
  private guardians: Array<{ cx: number; cz: number; radius: number; speed: number; phase: number; mesh: THREE.Mesh }> = [];
  private stage = 1;
  private px = 0;
  private pz = 0;
  private py = 0;
  private vy = 0;
  private seed = 20261205;
  private collected = 0;
  private totalBeacons = 5;
  private stormRadius = 15.2;
  private timeLeft = 45;
  private hitCd = 0;

  protected setupScene(): void {
    this.setupAtmosphere(0x0ea5e9, 32, 100, { skyColor: 0xe0f2fe, groundColor: 0x166534 });
    this.seed = this.ctx.dailySeed ?? getDailySeed();
    const grassTex = createGridFloorTexture('#22c55e', '#16a34a', '#4ade80', this.ctx.renderer, 8);
    const island = new THREE.Mesh(
      new THREE.CylinderGeometry(16, 13, 2, 24),
      new THREE.MeshStandardMaterial({ map: grassTex, roughness: 0.78 }),
    );
    island.position.y = -1;
    island.receiveShadow = true;
    this.root.add(island, this.stageGroup);

    this.stormRing = new THREE.Mesh(
      new THREE.RingGeometry(1, 1.05, 48),
      new THREE.MeshBasicMaterial({ color: 0xa855f7, side: THREE.DoubleSide }),
    );
    this.stormRing.rotation.x = -Math.PI / 2;
    this.stormRing.position.y = 0.08;
    this.root.add(this.stormRing);

    this.hero = buildCrashDummy(0x10b981);
    this.root.add(this.hero);
    this.buildStage(1);
  }

  private buildStage(stage: number): void {
    disposeObject3D(this.stageGroup);
    this.beacons = [];
    this.guardians = [];
    this.stage = stage;
    this.totalBeacons = 4 + stage;
    this.collected = 0;
    this.px = 0;
    this.pz = 0;
    this.py = 0;
    this.vy = 0;
    this.stormRadius = 15.2;
    this.timeLeft = 46 - stage * 3;
    this.hitCd = 0;

    const rng = mulberry32(this.seed + stage * 509);
    for (let i = 0; i < 8; i++) {
      const ta = rng() * Math.PI * 2;
      const tr = 3.5 + rng() * 10.5;
      const tree = buildLowPolyTree(0.75 + rng() * 0.45, i % 2 === 0 ? 0x15803d : 0x166534);
      tree.position.set(Math.cos(ta) * tr, 0, Math.sin(ta) * tr);
      this.stageGroup.add(tree);
    }

    for (let i = 0; i < this.totalBeacons; i++) {
      const a = (i / this.totalBeacons) * Math.PI * 2 + rng() * 0.4;
      const r = 6 + rng() * 6.5;
      const bx = Math.cos(a) * r;
      const bz = Math.sin(a) * r;
      const elevated = stage >= 2 && i % 2 === 1;
      const by = elevated ? 1.5 : 0;

      if (elevated) {
        const pillar = new THREE.Mesh(
          new THREE.CylinderGeometry(1.3, 1.4, 1.5, 10),
          new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.75 }),
        );
        pillar.position.set(bx, 0.75, bz);
        this.stageGroup.add(pillar);
      }

      const grp = buildCrystalCluster(0x10b981);
      const beam = new THREE.Mesh(
        new THREE.CylinderGeometry(0.14, 0.22, 8, 8),
        new THREE.MeshBasicMaterial({ color: 0x34d399, transparent: true, opacity: 0.32 }),
      );
      beam.position.y = 4;
      grp.add(beam);
      grp.position.set(bx, by, bz);
      this.stageGroup.add(grp);
      this.beacons.push({ collected: false, y: by, mesh: grp });

      if (stage >= 2 && i < stage) {
        const gm = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.55, 0),
          new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xdc2626, emissiveIntensity: 0.9 }),
        );
        this.stageGroup.add(gm);
        this.guardians.push({ cx: bx, cz: bz, radius: 2.3, speed: 2.0 + stage * 0.5, phase: i, mesh: gm });
      }
    }
  }

  protected onStartRun(): void {
    this.buildStage(1);
  }

  public override handleKeyDown(code: string): void {
    if (code === 'Space' && this.py <= 0.05) {
      this.vy = 10.2;
      this.ctx.audio.playJump();
    }
  }

  protected onStep(dt: number): void {
    this.timeLeft = Math.max(0, this.timeLeft - dt);
    this.hitCd = Math.max(0, this.hitCd - dt);
    this.stormRadius = Math.max(6.2, 15.2 - (1 - this.timeLeft / (46 - this.stage * 3)) * 8.5);
    this.stormRing.scale.setScalar(this.stormRadius);

    if (this.timeLeft <= 0) {
      this.triggerFinish(false, `Storm Consumed Stage ${this.stage}!`, [
        { label: 'Stage', value: `${this.stage}/3` },
        { label: 'Beacons', value: `${this.collected}/${this.totalBeacons}` },
        { label: 'Score', value: `${this.score}` },
      ]);
      return;
    }

    const mx = (this.ctx.input.isHeld('KeyD') || this.ctx.input.isHeld('ArrowRight') ? 1 : 0) -
      (this.ctx.input.isHeld('KeyA') || this.ctx.input.isHeld('ArrowLeft') ? 1 : 0);
    const mz = (this.ctx.input.isHeld('KeyS') || this.ctx.input.isHeld('ArrowDown') ? 1 : 0) -
      (this.ctx.input.isHeld('KeyW') || this.ctx.input.isHeld('ArrowUp') ? 1 : 0);

    const nextX = this.px + mx * 9.8 * dt;
    const nextZ = this.pz + mz * 9.8 * dt;
    if (Math.hypot(nextX, nextZ) < 15.0) {
      this.px = nextX;
      this.pz = nextZ;
    }
    this.vy -= 24 * dt;
    this.py = Math.max(0, this.py + this.vy * dt);
    if (this.py === 0) this.vy = 0;

    if (Math.hypot(this.px, this.pz) > this.stormRadius) {
      this.timeLeft = Math.max(0, this.timeLeft - dt * 2.2);
    }

    for (const g of this.guardians) {
      const gx = g.cx + Math.cos(this.elapsedRun * g.speed + g.phase) * g.radius;
      const gz = g.cz + Math.sin(this.elapsedRun * g.speed + g.phase) * g.radius;
      g.mesh.position.set(gx, 0.9, gz);
      g.mesh.rotation.y += dt * 3;
      if (this.hitCd <= 0 && Math.hypot(this.px - gx, this.pz - gz) < 1.15 && this.py < 1.2) {
        this.hitCd = 0.9;
        this.timeLeft = Math.max(0, this.timeLeft - 5);
        this.trauma = 0.6;
        this.ctx.audio.playHurt();
        this.particles.burst(this.px, 0.8, this.pz, 12, 0xef4444, 5);
      }
    }

    this.beacons.forEach((b) => {
      if (!b.collected && Math.hypot(b.mesh.position.x - this.px, b.mesh.position.z - this.pz) < 1.55 && this.py >= b.y - 0.5) {
        b.collected = true;
        b.mesh.visible = false;
        this.collected++;
        this.addScore(180 + Math.round(this.timeLeft * 4));
        this.ctx.audio.playPickup();
        this.particles.burst(b.mesh.position.x, b.y + 1, b.mesh.position.z, 14, 0x10b981, 6);
      }
    });

    if (this.collected >= this.totalBeacons) {
      this.ctx.audio.playWin();
      if (this.stage >= 3) {
        this.triggerFinish(true, 'Daily Seed Triathlon Cleared!', [
          { label: 'Stages', value: '3/3' },
          { label: 'Seed', value: `#${this.seed % 10000}` },
          { label: 'Score', value: `${this.score}` },
        ]);
        return;
      }
      this.buildStage(this.stage + 1);
      return;
    }

    this.hero.position.set(this.px, this.py, this.pz);
    this.dampCamera(this.px * 0.5, 11.5, this.pz + 13.5, this.px, 0.5, this.pz, dt, 6);
  }

  public getHudSnapshot(): HudSnapshot {
    return {
      score: this.score,
      best: Math.max(this.ctx.bestScore, this.score),
      primaryLabel: `Seed Stage ${this.stage}/3`,
      primaryValue: `${this.collected}/${this.totalBeacons}`,
      secondaryLabel: 'Clock',
      secondaryValue: `${Math.ceil(this.timeLeft)}s`,
      tertiaryLabel: 'Seed',
      tertiaryValue: `#${this.seed % 10000}`,
      statusBanner: 'WASD Sprint · Space Jump Elevated Pillars · Outrun Purple Storm & Red Guardians',
    };
  }
}
