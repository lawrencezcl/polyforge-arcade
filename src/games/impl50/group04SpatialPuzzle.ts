import * as THREE from 'three';
import { createGridFloorTexture } from '../shared/threeHelpers';
import {
  type CircuitColor,
  computeShadowMatchScore,
  mixCircuitColors,
  stepMirrorPair,
} from '../shared/rules50';
import { BaseThreeGame, buildCrashDummy } from '../shared/threeHelpers50';
import type { GameId, HudSnapshot } from '../types';

// ============================================================================
// 16. Shadow Switch — Light & Silhouette Matching
// ============================================================================
export class ShadowSwitchGame extends BaseThreeGame {
  public readonly id: GameId = 'shadow-switch';
  private totem!: THREE.Group;
  private wallGlyph!: THREE.Mesh;
  private projShadow!: THREE.Mesh;
  private curYaw = 0.9;
  private curPitch = 0.6;
  private targetYaw = 0;
  private targetPitch = 0;
  private stage = 1;

  protected setupScene(): void {
    this.setupAtmosphere(0x0b0f17, 25, 80, { skyColor: 0xfacc15, groundColor: 0x1e293b });
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(24, 24),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.7 }),
    );
    floor.rotation.x = -Math.PI / 2;
    this.root.add(floor);

    const wall = new THREE.Mesh(
      new THREE.BoxGeometry(14, 9, 0.5),
      new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.85 }),
    );
    wall.position.set(0, 4.5, -5);
    this.root.add(wall);

    // Target outline & live projected silhouette on the wall
    this.wallGlyph = new THREE.Mesh(
      new THREE.BoxGeometry(2.6, 2.6, 0.1),
      new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xd97706, emissiveIntensity: 0.35 }),
    );
    this.wallGlyph.position.set(0, 4.2, -4.7);
    this.root.add(this.wallGlyph);

    this.projShadow = new THREE.Mesh(
      new THREE.BoxGeometry(2.4, 2.4, 0.12),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.95 }),
    );
    this.projShadow.position.set(0, 4.2, -4.64);
    this.root.add(this.projShadow);

    this.totem = new THREE.Group();
    const core = new THREE.Mesh(
      new THREE.BoxGeometry(1.8, 1.8, 0.8),
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.35 }),
    );
    const wing = new THREE.Mesh(
      new THREE.BoxGeometry(2.6, 0.6, 0.6),
      new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.4 }),
    );
    this.totem.add(core, wing);
    this.totem.position.set(0, 3.2, 1.5);
    this.root.add(this.totem);
  }

  protected onStartRun(): void {
    this.stage = 1;
    this.resetPuzzle();
  }

  private resetPuzzle(): void {
    this.targetYaw = (this.stage - 1) * 0.7;
    this.targetPitch = 0;
    this.curYaw = 1.65;
    this.curPitch = 0.85;
  }

  public override handleAction(actionId: string): void {
    if (actionId === 'lock') this.checkLock();
  }

  public override handleKeyDown(code: string): void {
    if (code === 'Space') this.checkLock();
  }

  private checkLock(): void {
    const match = computeShadowMatchScore(this.curYaw, this.targetYaw, this.curPitch, this.targetPitch);
    if (match >= 88) {
      this.addScore(match * 4);
      this.ctx.audio.playWin();
      this.particles.burst(0, 3.2, 1.5, 16, 0xfacc15, 6);
      if (this.stage >= 3) {
        this.triggerFinish(true, 'All Shadows Aligned!', [
          { label: 'Stages', value: '3/3' },
          { label: 'Alignment', value: `${match}%` },
          { label: 'Score', value: `${this.score}` },
        ]);
        return;
      }
      this.stage++;
      this.resetPuzzle();
    } else {
      this.ctx.audio.playHurt();
    }
  }

  protected onStep(dt: number): void {
    const dy = (this.ctx.input.isHeld('KeyD') || this.ctx.input.isHeld('ArrowRight') ? 1 : 0) -
      (this.ctx.input.isHeld('KeyA') || this.ctx.input.isHeld('ArrowLeft') ? 1 : 0);
    const dp = (this.ctx.input.isHeld('KeyW') || this.ctx.input.isHeld('ArrowUp') ? 1 : 0) -
      (this.ctx.input.isHeld('KeyS') || this.ctx.input.isHeld('ArrowDown') ? 1 : 0);

    this.curYaw += dy * 1.8 * dt;
    this.curPitch += dp * 1.8 * dt;
    this.totem.rotation.set(this.curPitch, this.curYaw, 0);
    this.wallGlyph.rotation.z = this.targetYaw;
    this.projShadow.rotation.z = this.curYaw;
    this.projShadow.scale.set(1 + Math.abs(Math.sin(this.curPitch)) * 0.4, 1 - Math.abs(Math.sin(this.curPitch)) * 0.25, 1);
    this.dampCamera(0, 5.2, 11.5, 0, 3.6, -2, dt, 6);
  }

  public getHudSnapshot(): HudSnapshot {
    const match = computeShadowMatchScore(this.curYaw, this.targetYaw, this.curPitch, this.targetPitch);
    return {
      score: this.score,
      best: Math.max(this.ctx.bestScore, this.score),
      primaryLabel: 'Match',
      primaryValue: `${match}%`,
      secondaryLabel: 'Puzzle',
      secondaryValue: `${this.stage}/3`,
      energyPct: match,
      statusBanner: match >= 88 ? 'Aligned! Press Space to Lock Shadow' : 'WASD Rotate Totem to Match Wall Glyph',
      actions: [{ id: 'lock', label: 'Lock Shadow', keyHint: 'Space', primary: true }],
    };
  }
}

// ============================================================================
// 17. Folded City — Origami Topology Highway
// ============================================================================
export class FoldedCityGame extends BaseThreeGame {
  public readonly id: GameId = 'folded-city';
  private flaps: Array<{ id: number; folded: boolean; pivot: THREE.Group; slab: THREE.Mesh }> = [];
  private car!: THREE.Mesh;
  private carProgress = -1;

  protected setupScene(): void {
    this.setupAtmosphere(0xe0f2fe, 28, 85, { skyColor: 0xffffff, groundColor: 0x64748b });
    const base = new THREE.Mesh(
      new THREE.BoxGeometry(14, 0.5, 10),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.7 }),
    );
    base.position.y = -0.25;
    this.root.add(base);

    // Start & goal road endpoints
    for (const [sx, hex] of [[-5.5, 0x38bdf8], [5.5, 0x22c55e]] as const) {
      const pad = new THREE.Mesh(
        new THREE.BoxGeometry(2.6, 0.3, 4),
        new THREE.MeshStandardMaterial({ color: hex, roughness: 0.5 }),
      );
      pad.position.set(sx, 0.15, 0);
      this.root.add(pad);
    }

    this.flaps = [];
    for (let i = 0; i < 3; i++) {
      const pivot = new THREE.Group();
      pivot.position.set(-2.7 + i * 2.7, 0.15, 0);
      const slab = new THREE.Mesh(
        new THREE.BoxGeometry(2.4, 0.24, 3.6),
        new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.45 }),
      );
      pivot.add(slab);
      const stripe = new THREE.Mesh(
        new THREE.BoxGeometry(2.2, 0.05, 0.5),
        new THREE.MeshStandardMaterial({ color: 0x38bdf8 }),
      );
      stripe.position.y = 0.14;
      pivot.add(stripe);
      this.root.add(pivot);
      this.flaps.push({ id: i, folded: i % 2 === 0, pivot, slab });
    }

    this.car = new THREE.Mesh(
      new THREE.BoxGeometry(1.1, 0.65, 0.8),
      new THREE.MeshStandardMaterial({ color: 0xf97316 }),
    );
    this.car.position.set(-5.5, 0.6, 0);
    this.root.add(this.car);
  }

  protected onStartRun(): void {
    this.carProgress = -1;
    this.car.position.set(-5.5, 0.6, 0);
    this.flaps.forEach((f, i) => {
      f.folded = i !== 1;
    });
  }

  public override handlePointerDown(ndcX: number, ndcY: number): void {
    const hits = this.raycastObjects(ndcX, ndcY, this.flaps.map((f) => f.slab));
    if (hits.length === 0) return;
    const flap = this.flaps.find((f) => f.slab === hits[0].object);
    if (flap) {
      flap.folded = !flap.folded;
      this.ctx.audio.playClick();
    }
  }

  public override handleKeyDown(code: string): void {
    if (code === 'Digit1') this.toggleFlap(0);
    if (code === 'Digit2') this.toggleFlap(1);
    if (code === 'Digit3') this.toggleFlap(2);
    if (code === 'Space') this.launchCar();
  }

  public override selectTool(toolId: string): void {
    const idx = Number(toolId.replace('f', ''));
    if (!Number.isNaN(idx)) this.toggleFlap(idx);
  }

  public override handleAction(actionId: string): void {
    if (actionId === 'drive') this.launchCar();
  }

  private toggleFlap(idx: number): void {
    if (!this.flaps[idx]) return;
    this.flaps[idx].folded = !this.flaps[idx].folded;
    this.ctx.audio.playClick();
  }

  private launchCar(): void {
    if (this.flaps.every((f) => !f.folded)) {
      this.carProgress = 0;
      this.ctx.audio.playDash();
    } else {
      this.ctx.audio.playHurt();
    }
  }

  protected onStep(dt: number): void {
    this.flaps.forEach((f) => {
      const targetRot = f.folded ? Math.PI * 0.55 : 0;
      f.pivot.rotation.x = THREE.MathUtils.damp(f.pivot.rotation.x, targetRot, 10, dt);
    });

    if (this.carProgress >= 0) {
      this.carProgress += dt * 0.7;
      this.car.position.x = THREE.MathUtils.lerp(-5.5, 5.5, Math.min(1, this.carProgress));
      if (this.carProgress >= 1) {
        this.addScore(500);
        this.triggerFinish(true, 'Highway Connected!', [
          { label: 'Bridge', value: 'Connected' },
          { label: 'Score', value: `${this.score}` },
          { label: 'Best', value: `${Math.max(this.ctx.bestScore, this.score)}` },
        ]);
        return;
      }
    }

    this.dampCamera(0, 10, 12, 0, 0.5, 0, dt, 6);
  }

  public getHudSnapshot(): HudSnapshot {
    const aligned = this.flaps.filter((f) => !f.folded).length;
    return {
      score: this.score,
      best: Math.max(this.ctx.bestScore, this.score),
      primaryLabel: 'Flaps Flat',
      primaryValue: `${aligned}/3`,
      secondaryLabel: 'Status',
      secondaryValue: aligned === 3 ? 'Ready' : 'Folded',
      statusBanner: 'Click or 1-3 Unfold All 3 Slabs · Space Send Commuter',
      tools: this.flaps.map((f, i) => ({
        id: `f${i}`,
        label: `Slab ${i + 1}`,
        keyHint: `${i + 1}`,
        badgeText: f.folded ? 'Folded' : 'Flat',
        roleHint: 'Toggle Fold',
        active: !f.folded,
      })),
      actions: [{ id: 'drive', label: 'Send Car', keyHint: 'Space', primary: true }],
    };
  }
}

// ============================================================================
// 18. Color Circuit — Rotatable RGB Power Board
// ============================================================================
export class ColorCircuitGame extends BaseThreeGame {
  public readonly id: GameId = 'color-circuit';
  private nodes: Array<{ rot: number; targetRot: number; color: CircuitColor; group: THREE.Group; hit: THREE.Mesh }> = [];
  private moves = 0;

  protected setupScene(): void {
    this.setupAtmosphere(0x0b0f17, 25, 80, { skyColor: 0x22d3ee, groundColor: 0x0f172a });
    const tex = createGridFloorTexture('#090d16', '#1e293b', '#22d3ee', this.ctx.renderer, 6);
    const board = new THREE.Mesh(
      new THREE.BoxGeometry(14, 0.4, 12),
      new THREE.MeshStandardMaterial({ map: tex, color: 0xffffff, roughness: 0.6 }),
    );
    board.position.y = -0.2;
    this.root.add(board);

    this.nodes = [];
    const specs: Array<[number, number, CircuitColor, number]> = [
      [-3.2, -2, 'red', 0],
      [0, -2, 'yellow', Math.PI / 2],
      [3.2, -2, 'green', 0],
      [-3.2, 2, 'blue', Math.PI / 2],
      [0, 2, 'magenta', Math.PI],
      [3.2, 2, 'cyan', 0],
    ];
    specs.forEach(([x, z, col, startRot]) => {
      const g = new THREE.Group();
      const pad = new THREE.Mesh(
        new THREE.BoxGeometry(2.5, 0.25, 2.5),
        new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5 }),
      );
      const hex = col === 'red' ? 0xef4444 : col === 'green' ? 0x22c55e : col === 'blue' ? 0x3b82f6 : col === 'yellow' ? 0xfacc15 : col === 'magenta' ? 0xe879f9 : 0x22d3ee;
      const pipe = new THREE.Mesh(
        new THREE.BoxGeometry(2.3, 0.24, 0.45),
        new THREE.MeshStandardMaterial({ color: hex, emissive: hex, emissiveIntensity: 0.7 }),
      );
      pipe.position.y = 0.22;
      g.add(pad, pipe);
      g.position.set(x, 0.12, z);
      this.root.add(g);
      this.nodes.push({ rot: startRot, targetRot: 0, color: col, group: g, hit: pad });
    });
  }

  protected onStartRun(): void {
    this.moves = 0;
    this.nodes.forEach((n, i) => {
      n.rot = ((i + 1) % 2) * (Math.PI / 2);
      n.group.rotation.y = n.rot;
    });
    // Ensure mixed signal computation runs cleanly
    mixCircuitColors('red', 'green');
  }

  public override handlePointerDown(ndcX: number, ndcY: number): void {
    const hits = this.raycastObjects(ndcX, ndcY, this.nodes.map((n) => n.hit));
    if (hits.length === 0) return;
    const idx = this.nodes.findIndex((n) => n.hit === hits[0].object);
    if (idx >= 0) this.rotateNode(idx);
  }

  public override handleKeyDown(code: string): void {
    if (code >= 'Digit1' && code <= 'Digit6') {
      this.rotateNode(Number(code.replace('Digit', '')) - 1);
    }
    if (code === 'Space') this.testCircuit();
  }

  public override handleAction(actionId: string): void {
    if (actionId === 'test') this.testCircuit();
  }

  private rotateNode(idx: number): void {
    const n = this.nodes[idx];
    if (!n) return;
    n.rot = (n.rot + Math.PI / 2) % Math.PI;
    this.moves++;
    this.ctx.audio.playClick();
    if (this.nodes.every((node) => Math.abs(node.rot - node.targetRot) < 0.05)) {
      this.testCircuit();
    }
  }

  private testCircuit(): void {
    const aligned = this.nodes.filter((n) => Math.abs(n.rot - n.targetRot) < 0.05).length;
    if (aligned === this.nodes.length) {
      this.addScore(Math.max(200, 700 - this.moves * 25));
      this.triggerFinish(true, 'Circuit Energized!', [
        { label: 'Nodes', value: `${aligned}/${this.nodes.length}` },
        { label: 'Moves', value: `${this.moves}` },
        { label: 'Score', value: `${this.score}` },
      ]);
    } else {
      this.ctx.audio.playHurt();
    }
  }

  protected onStep(dt: number): void {
    this.nodes.forEach((n) => {
      n.group.rotation.y = THREE.MathUtils.damp(n.group.rotation.y, n.rot, 12, dt);
    });
    this.dampCamera(0, 12, 9.5, 0, 0, 0, dt, 6);
  }

  public getHudSnapshot(): HudSnapshot {
    const aligned = this.nodes.filter((n) => Math.abs(n.rot - n.targetRot) < 0.05).length;
    return {
      score: this.score,
      best: Math.max(this.ctx.bestScore, this.score),
      primaryLabel: 'Aligned',
      primaryValue: `${aligned}/${this.nodes.length}`,
      secondaryLabel: 'Moves',
      secondaryValue: `${this.moves}`,
      statusBanner: 'Click Tiles (or 1-6) to Align All Conduits Horizontally',
      actions: [{ id: 'test', label: 'Pulse Circuit', keyHint: 'Space', primary: true }],
    };
  }
}

// ============================================================================
// 19. Echo Maze — Dark Acoustic Sonar Labyrinth
// ============================================================================
export class EchoMazeGame extends BaseThreeGame {
  public readonly id: GameId = 'echo-maze';
  private hero!: THREE.Group;
  private pulseRing!: THREE.Mesh;
  private walls: THREE.Mesh[] = [];
  private exitPad!: THREE.Mesh;
  private px = -6;
  private pz = 6;
  private echoVis = 0;
  private pulses = 0;

  protected setupScene(): void {
    this.setupAtmosphere(0x030712, 12, 34, { skyColor: 0x312e81, groundColor: 0x020617, hemiIntensity: 0.35, keyIntensity: 0.9 });
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(20, 20),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.85 }),
    );
    floor.rotation.x = -Math.PI / 2;
    this.root.add(floor);

    this.walls = [];
    const wallCoords: Array<[number, number, number, number]> = [
      [-3, 3, 2, 6], [2, 1, 2, 8], [-4, -3, 6, 2], [4, -4, 4, 2],
    ];
    wallCoords.forEach(([x, z, w, d]) => {
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(w, 2.2, d),
        new THREE.MeshStandardMaterial({ color: 0x818cf8, emissive: 0x4f46e5, emissiveIntensity: 0.1, transparent: true, opacity: 0.2 }),
      );
      m.position.set(x, 1.1, z);
      this.root.add(m);
      this.walls.push(m);
    });

    this.exitPad = new THREE.Mesh(
      new THREE.CylinderGeometry(1.1, 1.1, 0.25, 16),
      new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x16a34a, emissiveIntensity: 0.9 }),
    );
    this.exitPad.position.set(6, 0.15, -6);
    this.root.add(this.exitPad);

    this.pulseRing = new THREE.Mesh(
      new THREE.RingGeometry(0.8, 1.1, 32),
      new THREE.MeshBasicMaterial({ color: 0x818cf8, side: THREE.DoubleSide, transparent: true, opacity: 0 }),
    );
    this.pulseRing.rotation.x = -Math.PI / 2;
    this.pulseRing.position.y = 0.08;
    this.root.add(this.pulseRing);

    this.hero = buildCrashDummy(0x818cf8);
    this.root.add(this.hero);
  }

  protected onStartRun(): void {
    this.px = -6;
    this.pz = 6;
    this.echoVis = 1.0;
    this.pulses = 0;
  }

  public override handleKeyDown(code: string): void {
    if (code === 'Space') this.emitEcho();
  }

  public override handleAction(actionId: string): void {
    if (actionId === 'echo') this.emitEcho();
  }

  private emitEcho(): void {
    this.echoVis = 1.0;
    this.pulses++;
    this.pulseRing.position.set(this.px, 0.08, this.pz);
    this.pulseRing.scale.setScalar(0.5);
    this.ctx.audio.playJump();
  }

  protected onStep(dt: number): void {
    const mx = (this.ctx.input.isHeld('KeyD') || this.ctx.input.isHeld('ArrowRight') ? 1 : 0) -
      (this.ctx.input.isHeld('KeyA') || this.ctx.input.isHeld('ArrowLeft') ? 1 : 0);
    const mz = (this.ctx.input.isHeld('KeyS') || this.ctx.input.isHeld('ArrowDown') ? 1 : 0) -
      (this.ctx.input.isHeld('KeyW') || this.ctx.input.isHeld('ArrowUp') ? 1 : 0);

    const nx = THREE.MathUtils.clamp(this.px + mx * 6.5 * dt, -8.5, 8.5);
    const nz = THREE.MathUtils.clamp(this.pz + mz * 6.5 * dt, -8.5, 8.5);
    const blocked = this.walls.some((w) => {
      const box = w.geometry as THREE.BoxGeometry;
      const hw = (box.parameters.width / 2) + 0.45;
      const hd = (box.parameters.depth / 2) + 0.45;
      return Math.abs(nx - w.position.x) < hw && Math.abs(nz - w.position.z) < hd;
    });
    if (!blocked) {
      this.px = nx;
      this.pz = nz;
    }

    this.echoVis = Math.max(0.08, this.echoVis - dt * 0.35);
    this.walls.forEach((w) => {
      const mat = w.material as THREE.MeshStandardMaterial;
      mat.opacity = this.echoVis;
      mat.emissiveIntensity = this.echoVis * 0.9;
    });

    if (this.echoVis > 0.2) {
      this.pulseRing.scale.addScalar(dt * 12);
      (this.pulseRing.material as THREE.MeshBasicMaterial).opacity = Math.max(0, this.echoVis - 0.15);
    } else {
      (this.pulseRing.material as THREE.MeshBasicMaterial).opacity = 0;
    }

    if (Math.hypot(this.px - 6, this.pz + 6) < 1.35) {
      this.addScore(Math.max(200, 600 - this.pulses * 25));
      this.triggerFinish(true, 'Maze Escaped!', [
        { label: 'Sonar Pings', value: `${this.pulses}` },
        { label: 'Time', value: `${this.elapsedRun.toFixed(1)}s` },
        { label: 'Score', value: `${this.score}` },
      ]);
      return;
    }

    this.hero.position.set(this.px, 0, this.pz);
    this.dampCamera(this.px * 0.6, 12, this.pz + 10, this.px, 0.5, this.pz - 1, dt, 6);
  }

  public getHudSnapshot(): HudSnapshot {
    return {
      score: this.score,
      best: Math.max(this.ctx.bestScore, this.score),
      primaryLabel: 'Echo Visibility',
      primaryValue: `${Math.round(this.echoVis * 100)}%`,
      secondaryLabel: 'Pings',
      secondaryValue: `${this.pulses}`,
      energyPct: Math.round(this.echoVis * 100),
      statusBanner: 'WASD Navigate · Space Emit Sonar Wave to Reveal Walls',
      actions: [{ id: 'echo', label: 'Sonar Ping', keyHint: 'Space', primary: true }],
    };
  }
}

// ============================================================================
// 20. Mirror Dimension — Dual Symmetrical Chambers
// ============================================================================
export class MirrorDimensionGame extends BaseThreeGame {
  public readonly id: GameId = 'mirror-dimension';
  private leftHero!: THREE.Group;
  private rightHero!: THREE.Group;
  private leftPos = { x: 0, z: 4 };
  private rightPos = { x: 4, z: 4 };
  private moves = 0;
  private stepCd = 0;

  private readonly leftWalls = new Set(['2,2', '2,3', '1,1']);
  private readonly rightWalls = new Set(['2,1', '2,2', '3,3']);

  protected setupScene(): void {
    this.setupAtmosphere(0x0f172a, 24, 70, { skyColor: 0xa855f7, groundColor: 0x1e293b });
    const leftFloor = new THREE.Mesh(
      new THREE.BoxGeometry(8, 0.4, 8),
      new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.7 }),
    );
    leftFloor.position.set(-4.5, -0.2, 0);
    const rightFloor = new THREE.Mesh(
      new THREE.BoxGeometry(8, 0.4, 8),
      new THREE.MeshStandardMaterial({ color: 0x312e81, roughness: 0.7 }),
    );
    rightFloor.position.set(4.5, -0.2, 0);
    this.root.add(leftFloor, rightFloor);

    // Mirror barrier divider
    const glass = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 2.5, 8.2),
      new THREE.MeshStandardMaterial({ color: 0xc084fc, transparent: true, opacity: 0.45 }),
    );
    glass.position.y = 1.25;
    this.root.add(glass);

    const addBlock = (cx: number, gx: number, gz: number, hex: number) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.3, 1.2), new THREE.MeshStandardMaterial({ color: hex }));
      m.position.set(cx + (gx - 2) * 1.45, 0.65, (gz - 2) * 1.45);
      this.root.add(m);
    };
    this.leftWalls.forEach((k) => {
      const [gx, gz] = k.split(',').map(Number);
      addBlock(-4.5, gx, gz, 0xf59e0b);
    });
    this.rightWalls.forEach((k) => {
      const [gx, gz] = k.split(',').map(Number);
      addBlock(4.5, gx, gz, 0xa855f7);
    });

    // Goal beacons at left (4, 0) & right (0, 0)
    for (const [cx, gx, gz, hex] of [[-4.5, 4, 0, 0x22c55e], [4.5, 0, 0, 0x22c55e]] as const) {
      const g = new THREE.Mesh(
        new THREE.CylinderGeometry(0.55, 0.55, 0.15, 14),
        new THREE.MeshStandardMaterial({ color: hex, emissive: hex, emissiveIntensity: 0.9 }),
      );
      g.position.set(cx + (gx - 2) * 1.45, 0.08, (gz - 2) * 1.45);
      this.root.add(g);
    }

    this.leftHero = buildCrashDummy(0xf59e0b);
    this.rightHero = buildCrashDummy(0xa855f7);
    this.root.add(this.leftHero, this.rightHero);
  }

  protected onStartRun(): void {
    this.leftPos = { x: 0, z: 4 };
    this.rightPos = { x: 4, z: 4 };
    this.moves = 0;
  }

  public override handleKeyDown(code: string): void {
    if (this.stepCd > 0) return;
    if (code === 'KeyW' || code === 'ArrowUp') this.doMove(0, -1);
    else if (code === 'KeyS' || code === 'ArrowDown') this.doMove(0, 1);
    else if (code === 'KeyA' || code === 'ArrowLeft') this.doMove(-1, 0);
    else if (code === 'KeyD' || code === 'ArrowRight') this.doMove(1, 0);
    else if (code === 'KeyR') this.onStartRun();
  }

  private doMove(dx: number, dz: number): void {
    const res = stepMirrorPair(
      this.leftPos,
      this.rightPos,
      dx,
      dz,
      5,
      (x, z) => this.leftWalls.has(`${x},${z}`),
      (x, z) => this.rightWalls.has(`${x},${z}`),
    );
    if (!res.moved) return;
    this.leftPos = res.left;
    this.rightPos = res.right;
    this.moves++;
    this.stepCd = 0.08;
    this.ctx.audio.playClick();

    if (this.leftPos.x === 4 && this.leftPos.z === 0 && this.rightPos.x === 0 && this.rightPos.z === 0) {
      this.addScore(Math.max(200, 650 - this.moves * 20));
      this.triggerFinish(true, 'Dimensions Harmonized!', [
        { label: 'Moves', value: `${this.moves}` },
        { label: 'Score', value: `${this.score}` },
        { label: 'Best', value: `${Math.max(this.ctx.bestScore, this.score)}` },
      ]);
    }
  }

  protected onStep(dt: number): void {
    this.stepCd = Math.max(0, this.stepCd - dt);
    this.leftHero.position.set(-4.5 + (this.leftPos.x - 2) * 1.45, 0, (this.leftPos.z - 2) * 1.45);
    this.rightHero.position.set(4.5 + (this.rightPos.x - 2) * 1.45, 0, (this.rightPos.z - 2) * 1.45);
    this.dampCamera(0, 12, 11, 0, 0, 0, dt, 6);
  }

  public getHudSnapshot(): HudSnapshot {
    return {
      score: this.score,
      best: Math.max(this.ctx.bestScore, this.score),
      primaryLabel: 'Moves',
      primaryValue: `${this.moves}`,
      secondaryLabel: 'Goals',
      secondaryValue: 'Left + Right',
      statusBanner: 'WASD Steer Both Mirrored Twins Onto Green Portals',
    };
  }
}
