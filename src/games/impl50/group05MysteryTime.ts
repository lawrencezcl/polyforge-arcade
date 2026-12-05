import * as THREE from 'three';
import { mulberry32 } from '../shared/rules';
import { getDailySeed } from '../shared/rules50';
import { createGridFloorTexture } from '../shared/threeHelpers';
import { BaseThreeGame, buildCrashDummy, buildCrystalCluster, buildLowPolyTree } from '../shared/threeHelpers50';
import type { GameId, HudSnapshot } from '../types';

// ============================================================================
// 21. Tiny Detective 3D — Diorama Anomaly Investigation
// ============================================================================
export class TinyDetective3DGame extends BaseThreeGame {
  public readonly id: GameId = 'tiny-detective-3d';
  private clues: Array<{ found: boolean; label: string; mesh: THREE.Mesh }> = [];
  private orbitYaw = 0.5;
  private clicks = 0;

  protected setupScene(): void {
    this.setupAtmosphere(0x1e1b18, 22, 70, { skyColor: 0xfde68a, groundColor: 0x451a03 });
    const roomFloor = new THREE.Mesh(
      new THREE.BoxGeometry(10, 0.4, 10),
      new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.7 }),
    );
    roomFloor.position.y = -0.2;
    this.root.add(roomFloor);

    // Desk & Bookshelf props
    const desk = new THREE.Mesh(
      new THREE.BoxGeometry(3.2, 1.1, 1.8),
      new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.6 }),
    );
    desk.position.set(0, 0.55, -2.2);
    this.root.add(desk);

    this.clues = [];
    const clueDefs: Array<[string, number, number, number, number]> = [
      ['Muddy Footprint', -2.5, 0.15, 2.2, 0xf59e0b],
      ['Cracked Pocketwatch', 0.4, 1.25, -2.1, 0xfacc15],
      ['Torn Train Ticket', 2.8, 0.15, 0.8, 0x38bdf8],
      ['Fallen Candlestick', -3.2, 0.35, -1.6, 0xef4444],
      ['Hidden Safe Key', 2.2, 0.15, -3.1, 0x22c55e],
    ];
    clueDefs.forEach(([label, x, y, z, hex]) => {
      const m = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.45, 0),
        new THREE.MeshStandardMaterial({ color: hex, emissive: hex, emissiveIntensity: 0.45 }),
      );
      m.position.set(x, y, z);
      this.root.add(m);
      this.clues.push({ found: false, label, mesh: m });
    });
  }

  protected onStartRun(): void {
    this.clicks = 0;
    this.orbitYaw = 0.45;
    this.clues.forEach((c) => {
      c.found = false;
      c.mesh.scale.setScalar(1);
    });
  }

  public override handlePointerDown(ndcX: number, ndcY: number): void {
    this.clicks++;
    const hits = this.raycastObjects(ndcX, ndcY, this.clues.map((c) => c.mesh));
    if (hits.length === 0) return;
    const clue = this.clues.find((c) => c.mesh === hits[0].object);
    if (clue && !clue.found) {
      clue.found = true;
      clue.mesh.scale.setScalar(0.35);
      this.addScore(200);
      this.ctx.audio.playPickup();
      this.particles.burst(clue.mesh.position.x, clue.mesh.position.y + 0.4, clue.mesh.position.z, 12, 0xfacc15, 5);
      if (this.clues.every((c) => c.found)) {
        this.triggerFinish(true, 'Case Solved!', [
          { label: 'Clues', value: '5/5' },
          { label: 'Inspections', value: `${this.clicks}` },
          { label: 'Score', value: `${this.score}` },
        ]);
      }
    }
  }

  protected onStep(dt: number): void {
    const rot = (this.ctx.input.isHeld('KeyE') || this.ctx.input.isHeld('KeyD') ? 1 : 0) -
      (this.ctx.input.isHeld('KeyQ') || this.ctx.input.isHeld('KeyA') ? 1 : 0);
    this.orbitYaw += rot * 1.4 * dt;
    this.clues.forEach((c) => {
      if (!c.found) c.mesh.rotation.y += dt * 1.8;
    });
    this.dampCamera(Math.sin(this.orbitYaw) * 11, 8.5, Math.cos(this.orbitYaw) * 11, 0, 0.8, 0, dt, 6);
  }

  public getHudSnapshot(): HudSnapshot {
    const found = this.clues.filter((c) => c.found).length;
    return {
      score: this.score,
      best: Math.max(this.ctx.bestScore, this.score),
      primaryLabel: 'Evidence',
      primaryValue: `${found}/${this.clues.length}`,
      secondaryLabel: 'Inspections',
      secondaryValue: `${this.clicks}`,
      statusBanner: 'Click Glowing Anomalies in Study · Q/E Orbit Room',
    };
  }
}

// ============================================================================
// 22. Treasure Map Cartographer — Clue Triangulation
// ============================================================================
export class TreasureMapCartographerGame extends BaseThreeGame {
  public readonly id: GameId = 'treasure-map-cartographer';
  private tiles: Array<{ gx: number; gz: number; dug: boolean; mesh: THREE.Mesh }> = [];
  private treasure = { gx: 1, gz: -1 };
  private digs = 0;

  protected setupScene(): void {
    this.setupAtmosphere(0x0284c7, 30, 100, { skyColor: 0xe0f2fe, groundColor: 0x0369a1 });
    const ocean = new THREE.Mesh(
      new THREE.PlaneGeometry(60, 60),
      new THREE.MeshStandardMaterial({ color: 0x0369a1, roughness: 0.25 }),
    );
    ocean.rotation.x = -Math.PI / 2;
    ocean.position.y = -0.35;
    this.root.add(ocean);

    this.tiles = [];
    for (let gx = -2; gx <= 2; gx++) {
      for (let gz = -2; gz <= 2; gz++) {
        const sand = new THREE.Mesh(
          new THREE.BoxGeometry(2.3, 0.5, 2.3),
          new THREE.MeshStandardMaterial({ color: 0xfde68a, roughness: 0.85 }),
        );
        sand.position.set(gx * 2.5, 0, gz * 2.5);
        this.root.add(sand);
        this.tiles.push({ gx, gz, dug: false, mesh: sand });
      }
    }

    // Landmark beacons: Lighthouse (West, x=-6.5) & Volcano (North, z=-6.5)
    const lh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.4, 0.7, 3.6, 10),
      new THREE.MeshStandardMaterial({ color: 0xef4444 }),
    );
    lh.position.set(-7, 1.5, 0);
    const vol = new THREE.Mesh(
      new THREE.ConeGeometry(1.8, 3.2, 8),
      new THREE.MeshStandardMaterial({ color: 0x57534e }),
    );
    vol.position.set(0, 1.3, -7);
    this.root.add(lh, vol);
  }

  protected onStartRun(): void {
    this.digs = 0;
    this.treasure = { gx: 1, gz: -1 };
    this.tiles.forEach((t) => {
      t.dug = false;
      (t.mesh.material as THREE.MeshStandardMaterial).color.setHex(0xfde68a);
    });
  }

  public override handlePointerDown(ndcX: number, ndcY: number): void {
    const hits = this.raycastObjects(ndcX, ndcY, this.tiles.map((t) => t.mesh));
    if (hits.length === 0) return;
    const tile = this.tiles.find((t) => t.mesh === hits[0].object);
    if (!tile || tile.dug) return;
    tile.dug = true;
    this.digs++;
    if (tile.gx === this.treasure.gx && tile.gz === this.treasure.gz) {
      (tile.mesh.material as THREE.MeshStandardMaterial).color.setHex(0x22c55e);
      this.addScore(Math.max(200, 750 - this.digs * 80));
      this.particles.burst(tile.gx * 2.5, 1, tile.gz * 2.5, 22, 0xfacc15, 7);
      this.ctx.audio.playWin();
      this.triggerFinish(true, 'Chest Unearthed!', [
        { label: 'Digs', value: `${this.digs}` },
        { label: 'Score', value: `${this.score}` },
        { label: 'Best', value: `${Math.max(this.ctx.bestScore, this.score)}` },
      ]);
    } else {
      const dist = Math.abs(tile.gx - this.treasure.gx) + Math.abs(tile.gz - this.treasure.gz);
      (tile.mesh.material as THREE.MeshStandardMaterial).color.setHex(dist <= 2 ? 0xf97316 : 0x64748b);
      this.ctx.audio.playClick();
    }
  }

  protected onStep(dt: number): void {
    this.dampCamera(0, 14, 13, 0, 0, -0.5, dt, 6);
  }

  public getHudSnapshot(): HudSnapshot {
    return {
      score: this.score,
      best: Math.max(this.ctx.bestScore, this.score),
      primaryLabel: 'Digs',
      primaryValue: `${this.digs}`,
      secondaryLabel: 'Clue',
      secondaryValue: 'NE of Center',
      statusBanner: 'Clue: 1 East of Volcano, 1 North of Equator — Click Tile to Dig',
    };
  }
}

// ============================================================================
// 23. Museum Heist Puzzle — Stealth Guard Cones & Relic
// ============================================================================
export class MuseumHeistPuzzleGame extends BaseThreeGame {
  public readonly id: GameId = 'museum-heist-puzzle';
  private thief!: THREE.Group;
  private guards: Array<{ x: number; z: number; angle: number; mesh: THREE.Group }> = [];
  private relic!: THREE.Mesh;
  private px = -6;
  private pz = 6;
  private hasRelic = false;

  protected setupScene(): void {
    this.setupAtmosphere(0x0f172a, 24, 75, { skyColor: 0xec4899, groundColor: 0x090d16 });
    const tex = createGridFloorTexture('#111827', '#1e293b', '#ec4899', this.ctx.renderer, 8);
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(18, 18),
      new THREE.MeshStandardMaterial({ map: tex, color: 0xffffff, roughness: 0.65 }),
    );
    floor.rotation.x = -Math.PI / 2;
    this.root.add(floor);

    this.relic = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.6, 0),
      new THREE.MeshStandardMaterial({ color: 0xec4899, emissive: 0xdb2777, emissiveIntensity: 1.1 }),
    );
    this.relic.position.set(0, 1.0, -5);
    this.root.add(this.relic);

    this.guards = [];
    for (const [gx, gz] of [[-2.5, 0], [2.5, -2.5]]) {
      const grp = new THREE.Group();
      const body = buildCrashDummy(0x64748b);
      const cone = new THREE.Mesh(
        new THREE.ConeGeometry(2.1, 4.5, 16),
        new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.25 }),
      );
      cone.rotation.x = Math.PI / 2;
      cone.position.set(0, 0.4, -2.4);
      grp.add(body, cone);
      grp.position.set(gx, 0, gz);
      this.root.add(grp);
      this.guards.push({ x: gx, z: gz, angle: 0, mesh: grp });
    }

    this.thief = buildCrashDummy(0x38bdf8);
    this.root.add(this.thief);
  }

  protected onStartRun(): void {
    this.px = -6;
    this.pz = 6;
    this.hasRelic = false;
    this.relic.visible = true;
  }

  protected onStep(dt: number): void {
    const mx = (this.ctx.input.isHeld('KeyD') || this.ctx.input.isHeld('ArrowRight') ? 1 : 0) -
      (this.ctx.input.isHeld('KeyA') || this.ctx.input.isHeld('ArrowLeft') ? 1 : 0);
    const mz = (this.ctx.input.isHeld('KeyS') || this.ctx.input.isHeld('ArrowDown') ? 1 : 0) -
      (this.ctx.input.isHeld('KeyW') || this.ctx.input.isHeld('ArrowUp') ? 1 : 0);
    this.px = THREE.MathUtils.clamp(this.px + mx * 6 * dt, -7.5, 7.5);
    this.pz = THREE.MathUtils.clamp(this.pz + mz * 6 * dt, -7.5, 7.5);

    this.guards.forEach((g, i) => {
      g.angle = this.elapsedRun * (1.1 + i * 0.4) + i * Math.PI;
      g.mesh.rotation.y = g.angle;
      const fx = -Math.sin(g.angle);
      const fz = -Math.cos(g.angle);
      const dx = this.px - g.x;
      const dz = this.pz - g.z;
      const d = Math.hypot(dx, dz);
      if (d < 4.0 && (dx / (d || 1)) * fx + (dz / (d || 1)) * fz > 0.72) {
        this.triggerFinish(false, 'Spotted by Guard!', [
          { label: 'Relic', value: this.hasRelic ? 'Stolen' : 'Locked' },
          { label: 'Score', value: `${this.score}` },
          { label: 'Best', value: `${Math.max(this.ctx.bestScore, this.score)}` },
        ]);
      }
    });

    if (!this.hasRelic && Math.hypot(this.px, this.pz + 5) < 1.3) {
      this.hasRelic = true;
      this.relic.visible = false;
      this.addScore(350);
      this.ctx.audio.playPickup();
      this.particles.burst(0, 1, -5, 16, 0xec4899, 6);
    }

    if (this.hasRelic && Math.hypot(this.px + 6, this.pz - 6) < 1.5) {
      this.addScore(350);
      this.triggerFinish(true, 'Clean Getaway!', [
        { label: 'Relic', value: 'Secured' },
        { label: 'Time', value: `${this.elapsedRun.toFixed(1)}s` },
        { label: 'Score', value: `${this.score}` },
      ]);
      return;
    }

    this.relic.rotation.y += dt * 2;
    this.thief.position.set(this.px, 0, this.pz);
    this.dampCamera(0, 14, 11, 0, 0, 0, dt, 6);
  }

  public getHudSnapshot(): HudSnapshot {
    return {
      score: this.score,
      best: Math.max(this.ctx.bestScore, this.score),
      primaryLabel: 'Objective',
      primaryValue: this.hasRelic ? 'Return SW Exit' : 'Grab Pink Relic',
      secondaryLabel: 'Time',
      secondaryValue: `${this.elapsedRun.toFixed(1)}s`,
      statusBanner: 'WASD Evade Yellow Spotlight Cones',
    };
  }
}

// ============================================================================
// 24. Time Loop Workshop — Record Echo Clones for Switches
// ============================================================================
export class TimeLoopWorkshopGame extends BaseThreeGame {
  public readonly id: GameId = 'time-loop-workshop';
  private hero!: THREE.Group;
  private ghostMesh!: THREE.Group;
  private door!: THREE.Mesh;
  private recordedPath: Array<{ x: number; z: number }> = [];
  private activeRecording: Array<{ x: number; z: number }> = [];
  private px = -5;
  private pz = 4;
  private loopCount = 1;
  private loopTime = 0;

  protected setupScene(): void {
    this.setupAtmosphere(0x0b1120, 24, 75, { skyColor: 0x22d3ee, groundColor: 0x1e293b });
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(16, 14),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.75 }),
    );
    floor.rotation.x = -Math.PI / 2;
    this.root.add(floor);

    const pad = new THREE.Mesh(
      new THREE.CylinderGeometry(1.1, 1.1, 0.14, 16),
      new THREE.MeshStandardMaterial({ color: 0x22d3ee, emissive: 0x06b6d4, emissiveIntensity: 0.8 }),
    );
    pad.position.set(-4, 0.08, -3);
    this.root.add(pad);

    const exit = new THREE.Mesh(
      new THREE.CylinderGeometry(1.1, 1.1, 0.14, 16),
      new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x16a34a, emissiveIntensity: 0.9 }),
    );
    exit.position.set(5, 0.08, -4);
    this.root.add(exit);

    this.door = new THREE.Mesh(
      new THREE.BoxGeometry(2.5, 2.6, 0.5),
      new THREE.MeshStandardMaterial({ color: 0xef4444 }),
    );
    this.door.position.set(5, 1.3, -1.8);
    this.root.add(this.door);

    this.hero = buildCrashDummy(0x38bdf8);
    this.ghostMesh = buildCrashDummy(0xa855f7);
    this.ghostMesh.visible = false;
    this.root.add(this.hero, this.ghostMesh);
  }

  protected onStartRun(): void {
    this.recordedPath = [];
    this.activeRecording = [];
    this.loopCount = 1;
    this.loopTime = 0;
    this.px = -5;
    this.pz = 4;
    this.ghostMesh.visible = false;
  }

  public override handleKeyDown(code: string): void {
    if (code === 'Space') this.nextLoop();
  }

  public override handleAction(actionId: string): void {
    if (actionId === 'loop') this.nextLoop();
  }

  private nextLoop(): void {
    this.recordedPath = [...this.activeRecording];
    this.activeRecording = [];
    this.loopCount++;
    this.loopTime = 0;
    this.px = -5;
    this.pz = 4;
    this.ghostMesh.visible = this.recordedPath.length > 0;
    this.ctx.audio.playJump();
  }

  protected onStep(dt: number): void {
    this.loopTime += dt;
    const mx = (this.ctx.input.isHeld('KeyD') || this.ctx.input.isHeld('ArrowRight') ? 1 : 0) -
      (this.ctx.input.isHeld('KeyA') || this.ctx.input.isHeld('ArrowLeft') ? 1 : 0);
    const mz = (this.ctx.input.isHeld('KeyS') || this.ctx.input.isHeld('ArrowDown') ? 1 : 0) -
      (this.ctx.input.isHeld('KeyW') || this.ctx.input.isHeld('ArrowUp') ? 1 : 0);

    const doorOpen = this.door.position.y > 1.8;
    const nz = THREE.MathUtils.clamp(this.pz + mz * 6.5 * dt, -5.5, 5.5);
    const nx = THREE.MathUtils.clamp(this.px + mx * 6.5 * dt, -6.5, 6.5);
    if (doorOpen || Math.abs(nx - 5) > 1.5 || Math.abs(nz + 1.8) > 0.6) {
      this.px = nx;
      this.pz = nz;
    }

    this.activeRecording.push({ x: this.px, z: this.pz });
    let gx = -99;
    let gz = -99;
    if (this.recordedPath.length > 0) {
      const idx = Math.min(this.recordedPath.length - 1, this.activeRecording.length - 1);
      gx = this.recordedPath[idx].x;
      gz = this.recordedPath[idx].z;
      this.ghostMesh.position.set(gx, 0, gz);
    }

    const switchActive = Math.hypot(this.px + 4, this.pz + 3) < 1.3 || Math.hypot(gx + 4, gz + 3) < 1.3;
    this.door.position.y = THREE.MathUtils.damp(this.door.position.y, switchActive ? 3.8 : 1.3, 9, dt);

    if (Math.hypot(this.px - 5, this.pz + 4) < 1.3) {
      this.addScore(Math.max(200, 700 - this.loopCount * 80));
      this.triggerFinish(true, 'Timeline Solved!', [
        { label: 'Loops', value: `${this.loopCount}` },
        { label: 'Score', value: `${this.score}` },
        { label: 'Best', value: `${Math.max(this.ctx.bestScore, this.score)}` },
      ]);
      return;
    }

    this.hero.position.set(this.px, 0, this.pz);
    this.dampCamera(0, 13, 12, 0, 0.5, 0, dt, 6);
  }

  public getHudSnapshot(): HudSnapshot {
    return {
      score: this.score,
      best: Math.max(this.ctx.bestScore, this.score),
      primaryLabel: 'Loop',
      primaryValue: `#${this.loopCount}`,
      secondaryLabel: 'Clock',
      secondaryValue: `${this.loopTime.toFixed(1)}s`,
      statusBanner: 'Stand on Cyan Pad · Press Space to Spawn Clone & Walk to Exit',
      actions: [{ id: 'loop', label: 'Start Next Loop', keyHint: 'Space', primary: true }],
    };
  }
}

// ============================================================================
// 25. World Seed Challenge — Daily Seeded 3D Island Triathlon
// ============================================================================
export class WorldSeedChallengeGame extends BaseThreeGame {
  public readonly id: GameId = 'world-seed-challenge';
  private hero!: THREE.Group;
  private beacons: Array<{ collected: boolean; mesh: THREE.Group }> = [];
  private px = 0;
  private pz = 10;
  private py = 0;
  private vy = 0;
  private seed = 20261205;
  private collected = 0;
  private timeLeft = 60;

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
    this.root.add(island);

    this.beacons = [];
    const rng = mulberry32(this.seed);
    for (let i = 0; i < 10; i++) {
      const ta = rng() * Math.PI * 2;
      const tr = 3.5 + rng() * 11;
      const tree = buildLowPolyTree(0.75 + rng() * 0.45, i % 2 === 0 ? 0x15803d : 0x166534);
      tree.position.set(Math.cos(ta) * tr, 0, Math.sin(ta) * tr);
      this.root.add(tree);
    }
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + rng() * 0.4;
      const r = 6 + rng() * 6.5;
      const grp = buildCrystalCluster(0x10b981);
      const beam = new THREE.Mesh(
        new THREE.CylinderGeometry(0.14, 0.22, 8, 8),
        new THREE.MeshBasicMaterial({ color: 0x34d399, transparent: true, opacity: 0.32 }),
      );
      beam.position.y = 4;
      grp.add(beam);
      grp.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
      this.root.add(grp);
      this.beacons.push({ collected: false, mesh: grp });
    }

    this.hero = buildCrashDummy(0x10b981);
    this.root.add(this.hero);
  }

  protected onStartRun(): void {
    this.px = 0;
    this.pz = 0;
    this.py = 0;
    this.vy = 0;
    this.collected = 0;
    this.timeLeft = 60;
    this.beacons.forEach((b) => {
      b.collected = false;
      b.mesh.visible = true;
    });
  }

  public override handleKeyDown(code: string): void {
    if (code === 'Space' && this.py <= 0.05) {
      this.vy = 9.5;
      this.ctx.audio.playJump();
    }
  }

  protected onStep(dt: number): void {
    this.timeLeft = Math.max(0, this.timeLeft - dt);
    if (this.timeLeft <= 0) {
      this.triggerFinish(this.collected >= 4, 'Daily Seed Ended', [
        { label: 'Beacons', value: `${this.collected}/6` },
        { label: 'Seed', value: `${this.seed % 10000}` },
        { label: 'Score', value: `${this.score}` },
      ]);
      return;
    }

    const mx = (this.ctx.input.isHeld('KeyD') || this.ctx.input.isHeld('ArrowRight') ? 1 : 0) -
      (this.ctx.input.isHeld('KeyA') || this.ctx.input.isHeld('ArrowLeft') ? 1 : 0);
    const mz = (this.ctx.input.isHeld('KeyS') || this.ctx.input.isHeld('ArrowDown') ? 1 : 0) -
      (this.ctx.input.isHeld('KeyW') || this.ctx.input.isHeld('ArrowUp') ? 1 : 0);

    const nextX = this.px + mx * 9.5 * dt;
    const nextZ = this.pz + mz * 9.5 * dt;
    if (Math.hypot(nextX, nextZ) < 14.8) {
      this.px = nextX;
      this.pz = nextZ;
    }
    this.vy -= 24 * dt;
    this.py = Math.max(0, this.py + this.vy * dt);
    if (this.py === 0) this.vy = 0;

    this.beacons.forEach((b) => {
      if (!b.collected && Math.hypot(b.mesh.position.x - this.px, b.mesh.position.z - this.pz) < 1.45) {
        b.collected = true;
        b.mesh.visible = false;
        this.collected++;
        this.addScore(180 + Math.round(this.timeLeft * 4));
        this.ctx.audio.playPickup();
        this.particles.burst(b.mesh.position.x, 1, b.mesh.position.z, 14, 0x10b981, 6);
      }
    });

    if (this.collected >= 6) {
      this.triggerFinish(true, 'Daily Seed Cleared!', [
        { label: 'Seed', value: `#${this.seed % 10000}` },
        { label: 'Time Left', value: `${Math.ceil(this.timeLeft)}s` },
        { label: 'Score', value: `${this.score}` },
      ]);
      return;
    }

    this.hero.position.set(this.px, this.py, this.pz);
    this.dampCamera(this.px * 0.5, 11, this.pz + 13, this.px, 0.5, this.pz, dt, 6);
  }

  public getHudSnapshot(): HudSnapshot {
    return {
      score: this.score,
      best: Math.max(this.ctx.bestScore, this.score),
      primaryLabel: 'Beacons',
      primaryValue: `${this.collected}/6`,
      secondaryLabel: 'Time',
      secondaryValue: `${Math.ceil(this.timeLeft)}s`,
      tertiaryLabel: 'Seed',
      tertiaryValue: `#${this.seed % 10000}`,
      statusBanner: 'WASD Sprint · Space Jump · Collect All 6 Emerald Beacons',
    };
  }
}
