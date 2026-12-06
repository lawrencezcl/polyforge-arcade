import * as THREE from 'three';
import { createGridFloorTexture, disposeObject3D } from '../shared/threeHelpers';
import {
  CIRCUIT_PUZZLES,
  type CircuitColor,
  MIRROR_LEVELS,
  SHADOW_STAGE_SPECS,
  computeShadowMatchScore,
  evaluateCircuitBoard,
  getCellOpenPorts,
  stepMirrorPair,
} from '../shared/rules50';
import { BaseThreeGame, buildCrashDummy } from '../shared/threeHelpers50';
import type { GameId, HudSnapshot } from '../types';

function colorHexForCircuit(c: CircuitColor): number {
  switch (c) {
    case 'red':
      return 0xef4444;
    case 'green':
      return 0x22c55e;
    case 'blue':
      return 0x3b82f6;
    case 'yellow':
      return 0xfacc15;
    case 'magenta':
      return 0xe879f9;
    case 'cyan':
      return 0x22d3ee;
    case 'white':
      return 0xf8fafc;
    default:
      return 0x475569;
  }
}

// ============================================================================
// 16. Shadow Switch — 4 Sculpted Asymmetric Totem Silhouette Stages + Timer
// ============================================================================
export class ShadowSwitchGame extends BaseThreeGame {
  public readonly id: GameId = 'shadow-switch';
  private totem!: THREE.Group;
  private wallGlyph!: THREE.Group;
  private projShadow!: THREE.Group;
  private curYaw = 0.9;
  private curPitch = 0.6;
  private stageIdx = 0;
  private timeLeft = 40;

  protected setupScene(): void {
    this.setupAtmosphere(0x0b0f17, 25, 80, { skyColor: 0xfacc15, groundColor: 0x1e293b });
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(24, 24),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.7 }),
    );
    floor.rotation.x = -Math.PI / 2;
    this.root.add(floor);

    const wall = new THREE.Mesh(
      new THREE.BoxGeometry(15, 9.5, 0.5),
      new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.85 }),
    );
    wall.position.set(0, 4.7, -5);
    this.root.add(wall);

    // Asymmetric L-Glyph target silhouette & live projected shadow
    this.wallGlyph = this.buildAsymmetricGlyph(0xf59e0b, 0.35);
    this.wallGlyph.position.set(0, 4.3, -4.68);
    this.root.add(this.wallGlyph);

    this.projShadow = this.buildAsymmetricGlyph(0x0f172a, 0);
    this.projShadow.position.set(0, 4.3, -4.58);
    this.root.add(this.projShadow);

    this.totem = new THREE.Group();
    const stem = new THREE.Mesh(
      new THREE.BoxGeometry(0.9, 2.5, 0.7),
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.35 }),
    );
    const arm = new THREE.Mesh(
      new THREE.BoxGeometry(2.1, 0.8, 0.7),
      new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.4 }),
    );
    arm.position.set(0.6, 0.85, 0);
    const fin = new THREE.Mesh(
      new THREE.BoxGeometry(0.6, 0.6, 1.4),
      new THREE.MeshStandardMaterial({ color: 0xec4899, roughness: 0.35 }),
    );
    fin.position.set(-0.5, -0.7, 0.5);
    this.totem.add(stem, arm, fin);
    this.totem.position.set(0, 3.3, 1.5);
    this.root.add(this.totem);
  }

  private buildAsymmetricGlyph(hex: number, emissiveInt: number): THREE.Group {
    const grp = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ color: hex, emissive: hex, emissiveIntensity: emissiveInt });
    const v = new THREE.Mesh(new THREE.BoxGeometry(0.9, 2.5, 0.08), mat);
    const h = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.8, 0.08), mat);
    h.position.set(0.6, 0.85, 0);
    grp.add(v, h);
    return grp;
  }

  protected onStartRun(): void {
    this.loadStage(0);
  }

  private loadStage(idx: number): void {
    this.stageIdx = idx;
    const spec = SHADOW_STAGE_SPECS[idx];
    this.timeLeft = spec.timeLimit;
    this.curYaw = spec.targetYaw + (idx % 2 === 0 ? 1.75 : -1.85);
    this.curPitch = spec.targetPitch + 0.9;
  }

  public override handleAction(actionId: string): void {
    if (actionId === 'lock') this.checkLock();
  }

  public override handleKeyDown(code: string): void {
    if (code === 'Space') this.checkLock();
  }

  private checkLock(): void {
    const spec = SHADOW_STAGE_SPECS[this.stageIdx];
    const match = computeShadowMatchScore(this.curYaw, spec.targetYaw, this.curPitch, spec.targetPitch);
    if (match >= spec.threshold) {
      this.addScore(match * 4 + Math.round(this.timeLeft * 8));
      this.ctx.audio.playWin();
      this.particles.burst(0, 3.3, 1.5, 16, 0xfacc15, 6);
      if (this.stageIdx + 1 >= SHADOW_STAGE_SPECS.length) {
        this.triggerFinish(true, 'Astral Shadows Aligned!', [
          { label: 'Stages', value: `${SHADOW_STAGE_SPECS.length}/${SHADOW_STAGE_SPECS.length}` },
          { label: 'Final Match', value: `${match}%` },
          { label: 'Score', value: `${this.score}` },
        ]);
        return;
      }
      this.loadStage(this.stageIdx + 1);
    } else {
      this.timeLeft = Math.max(0, this.timeLeft - 4);
      this.trauma = 0.45;
      this.ctx.audio.playHurt();
    }
  }

  protected onStep(dt: number): void {
    const spec = SHADOW_STAGE_SPECS[this.stageIdx];
    this.timeLeft = Math.max(0, this.timeLeft - dt);
    if (this.timeLeft <= 0) {
      this.triggerFinish(false, `Light Faded on ${spec.name}!`, [
        { label: 'Stage', value: `${spec.stage}/${SHADOW_STAGE_SPECS.length}` },
        { label: 'Score', value: `${this.score}` },
        { label: 'Best', value: `${Math.max(this.ctx.bestScore, this.score)}` },
      ]);
      return;
    }

    const dy = (this.ctx.input.isHeld('KeyD') || this.ctx.input.isHeld('ArrowRight') ? 1 : 0) -
      (this.ctx.input.isHeld('KeyA') || this.ctx.input.isHeld('ArrowLeft') ? 1 : 0);
    const dp = (this.ctx.input.isHeld('KeyW') || this.ctx.input.isHeld('ArrowUp') ? 1 : 0) -
      (this.ctx.input.isHeld('KeyS') || this.ctx.input.isHeld('ArrowDown') ? 1 : 0);

    this.curYaw += dy * 1.8 * dt;
    this.curPitch += dp * 1.8 * dt;
    this.totem.rotation.set(this.curPitch, this.curYaw, 0);
    this.wallGlyph.rotation.set(spec.targetPitch * 0.45, 0, spec.targetYaw);
    this.projShadow.rotation.set(this.curPitch * 0.45, 0, this.curYaw);
    this.projShadow.scale.set(
      1 + Math.abs(Math.sin(this.curPitch - spec.targetPitch)) * 0.35,
      1 - Math.abs(Math.sin(this.curPitch - spec.targetPitch)) * 0.25,
      1,
    );
    this.dampCamera(0, 5.2, 11.5, 0, 3.6, -2, dt, 6);
  }

  public getHudSnapshot(): HudSnapshot {
    const spec = SHADOW_STAGE_SPECS[this.stageIdx];
    const match = computeShadowMatchScore(this.curYaw, spec.targetYaw, this.curPitch, spec.targetPitch);
    return {
      score: this.score,
      best: Math.max(this.ctx.bestScore, this.score),
      primaryLabel: `${spec.name}`,
      primaryValue: `${match}% / ${spec.threshold}%`,
      secondaryLabel: 'Stage',
      secondaryValue: `${spec.stage}/${SHADOW_STAGE_SPECS.length}`,
      tertiaryLabel: 'Clock',
      tertiaryValue: `${Math.ceil(this.timeLeft)}s`,
      energyPct: match,
      statusBanner: match >= spec.threshold ? 'THRESHOLD MET! Press [Space] to Lock!' : 'WASD Rotate Asymmetric Totem to Match Amber Wall Silhouette (-4s on Wrong Lock)',
      actions: [{ id: 'lock', label: 'Lock Shadow', keyHint: 'Space', primary: true }],
    };
  }
}

// ============================================================================
// 17. Folded City — 3 Coupled Origami Hinge Puzzles w/ Par Moves & Timer
// ============================================================================
export class FoldedCityGame extends BaseThreeGame {
  public readonly id: GameId = 'folded-city';
  private stageGroup = new THREE.Group();
  private flaps: Array<{ id: number; folded: boolean; links: number[]; pivot: THREE.Group; slab: THREE.Mesh }> = [];
  private car!: THREE.Mesh;
  private carProgress = -1;
  private stage = 1;
  private movesLeft = 6;
  private timeLeft = 45;

  protected setupScene(): void {
    this.setupAtmosphere(0xe0f2fe, 28, 85, { skyColor: 0xffffff, groundColor: 0x64748b });
    const base = new THREE.Mesh(
      new THREE.BoxGeometry(17, 0.5, 10),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.7 }),
    );
    base.position.y = -0.25;
    this.root.add(base, this.stageGroup);

    this.car = new THREE.Mesh(
      new THREE.BoxGeometry(1.1, 0.65, 0.8),
      new THREE.MeshStandardMaterial({ color: 0xf97316 }),
    );
    this.root.add(this.car);
    this.buildPuzzle(1);
  }

  private buildPuzzle(stage: number): void {
    disposeObject3D(this.stageGroup);
    this.flaps = [];
    this.stage = stage;
    this.carProgress = -1;
    this.timeLeft = 48 - stage * 4;

    const flapCount = stage === 1 ? 3 : stage === 2 ? 4 : 5;
    this.movesLeft = stage === 1 ? 6 : stage === 2 ? 8 : 10;

    const spanX = flapCount * 2.4;
    const endX = spanX / 2 + 1.8;
    for (const [sx, hex] of [[-endX, 0x38bdf8], [endX, 0x22c55e]] as const) {
      const pad = new THREE.Mesh(
        new THREE.BoxGeometry(2.4, 0.3, 4),
        new THREE.MeshStandardMaterial({ color: hex, roughness: 0.5 }),
      );
      pad.position.set(sx, 0.15, 0);
      this.stageGroup.add(pad);
    }
    this.car.position.set(-endX, 0.6, 0);

    // Coupled hinge graph guaranteed solvable from starting state:
    // Toggling flap toggles self + coupled neighbors!
    const linksList: number[][] =
      stage === 1
        ? [[0, 1], [1], [1, 2]]
        : stage === 2
          ? [[0, 1], [1, 2], [2, 3], [0, 3]]
          : [[0, 1], [1, 2], [2, 3], [3, 4], [0, 4]];

    const startStates: boolean[] =
      stage === 1
        ? [true, false, true] // click 0 (flips 0,1->F,T), click 2 (flips 1,2->F,F) -> All flat in 2 moves!
        : stage === 2
          ? [true, true, false, true]
          : [true, false, true, false, true];

    for (let i = 0; i < flapCount; i++) {
      const pivot = new THREE.Group();
      const px = -spanX / 2 + 1.2 + i * 2.4;
      pivot.position.set(px, 0.15, 0);
      const slab = new THREE.Mesh(
        new THREE.BoxGeometry(2.2, 0.24, 3.6),
        new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.45 }),
      );
      pivot.add(slab);
      const stripe = new THREE.Mesh(
        new THREE.BoxGeometry(2.0, 0.05, 0.5),
        new THREE.MeshStandardMaterial({ color: stage === 3 ? 0xa855f7 : 0x38bdf8 }),
      );
      stripe.position.y = 0.14;
      pivot.add(stripe);
      this.stageGroup.add(pivot);
      this.flaps.push({ id: i, folded: startStates[i], links: linksList[i], pivot, slab });
    }
  }

  protected onStartRun(): void {
    this.buildPuzzle(1);
  }

  public override handlePointerDown(ndcX: number, ndcY: number): void {
    if (this.carProgress >= 0) return;
    const hits = this.raycastObjects(ndcX, ndcY, this.flaps.map((f) => f.slab));
    if (hits.length === 0) return;
    const flap = this.flaps.find((f) => f.slab === hits[0].object);
    if (flap) this.toggleFlap(flap.id);
  }

  public override handleKeyDown(code: string): void {
    if (this.carProgress >= 0) return;
    if (code >= 'Digit1' && code <= 'Digit5') {
      this.toggleFlap(Number(code.replace('Digit', '')) - 1);
    }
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
    const f = this.flaps[idx];
    if (!f || this.carProgress >= 0 || this.movesLeft <= 0) return;
    this.movesLeft--;
    f.links.forEach((targetIdx) => {
      if (this.flaps[targetIdx]) this.flaps[targetIdx].folded = !this.flaps[targetIdx].folded;
    });
    this.ctx.audio.playClick();
    if (this.movesLeft <= 0 && !this.flaps.every((fl) => !fl.folded)) {
      this.triggerFinish(false, `Out of Fold Moves on Stage ${this.stage}!`, [
        { label: 'Stage', value: `${this.stage}/3` },
        { label: 'Score', value: `${this.score}` },
        { label: 'Best', value: `${Math.max(this.ctx.bestScore, this.score)}` },
      ]);
    }
  }

  private launchCar(): void {
    if (this.carProgress >= 0) return;
    if (this.flaps.every((f) => !f.folded)) {
      this.carProgress = 0;
      this.ctx.audio.playDash();
    } else {
      this.ctx.audio.playHurt();
    }
  }

  protected onStep(dt: number): void {
    if (this.carProgress < 0) {
      this.timeLeft = Math.max(0, this.timeLeft - dt);
      if (this.timeLeft <= 0) {
        this.triggerFinish(false, `Commuter Delayed on Stage ${this.stage}!`, [
          { label: 'Stage', value: `${this.stage}/3` },
          { label: 'Score', value: `${this.score}` },
          { label: 'Best', value: `${Math.max(this.ctx.bestScore, this.score)}` },
        ]);
        return;
      }
    }

    this.flaps.forEach((f) => {
      const targetRot = f.folded ? Math.PI * 0.55 : 0;
      f.pivot.rotation.x = THREE.MathUtils.damp(f.pivot.rotation.x, targetRot, 10, dt);
    });

    if (this.carProgress >= 0) {
      const endX = (this.flaps.length * 2.4) / 2 + 1.8;
      this.carProgress += dt * 0.85;
      this.car.position.x = THREE.MathUtils.lerp(-endX, endX, Math.min(1, this.carProgress));
      if (this.carProgress >= 1) {
        this.addScore(320 + this.movesLeft * 40 + Math.round(this.timeLeft * 5));
        this.ctx.audio.playWin();
        if (this.stage >= 3) {
          this.triggerFinish(true, 'Origami Highway Master!', [
            { label: 'Stages', value: '3/3' },
            { label: 'Score', value: `${this.score}` },
            { label: 'Best', value: `${Math.max(this.ctx.bestScore, this.score)}` },
          ]);
          return;
        }
        this.buildPuzzle(this.stage + 1);
      }
    }

    this.dampCamera(0, 10.5, 13, 0, 0.5, 0, dt, 6);
  }

  public getHudSnapshot(): HudSnapshot {
    const aligned = this.flaps.filter((f) => !f.folded).length;
    return {
      score: this.score,
      best: Math.max(this.ctx.bestScore, this.score),
      primaryLabel: `Stage ${this.stage}/3`,
      primaryValue: `${aligned}/${this.flaps.length} Flat`,
      secondaryLabel: 'Moves Left',
      secondaryValue: `${this.movesLeft}`,
      tertiaryLabel: 'Time',
      tertiaryValue: `${Math.ceil(this.timeLeft)}s`,
      statusBanner: 'Coupled Origami Hinges! Unfold All Slabs Flat · Space Drive',
      tools: this.flaps.map((f, i) => ({
        id: `f${i}`,
        label: `Slab ${i + 1}`,
        keyHint: `${i + 1}`,
        badgeText: f.folded ? 'Folded' : 'Flat',
        roleHint: `Flips ${f.links.map((l) => l + 1).join('+')}`,
        active: !f.folded,
      })),
      actions: [{ id: 'drive', label: 'Send Car', keyHint: 'Space', primary: true }],
    };
  }
}

// ============================================================================
// 18. Color Circuit — 3 True Graph-Solved Logic Boards (rules50.ts)
// ============================================================================
export class ColorCircuitGame extends BaseThreeGame {
  public readonly id: GameId = 'color-circuit';
  private boardGroup = new THREE.Group();
  private puzzleIdx = 0;
  private moves = 0;
  private cells: Array<{
    gx: number;
    gz: number;
    kind: 'emitter' | 'straight' | 'corner' | 'tee' | 'cross' | 'receiver' | 'blocker';
    rot: number;
    locked: boolean;
    emitColor?: CircuitColor;
    targetColor?: CircuitColor;
    group: THREE.Group;
    hit: THREE.Mesh;
    pipeMeshes: THREE.Mesh[];
  }> = [];

  protected setupScene(): void {
    this.setupAtmosphere(0x0b0f17, 25, 80, { skyColor: 0x22d3ee, groundColor: 0x0f172a });
    const tex = createGridFloorTexture('#090d16', '#1e293b', '#22d3ee', this.ctx.renderer, 6);
    const board = new THREE.Mesh(
      new THREE.BoxGeometry(16, 0.4, 13),
      new THREE.MeshStandardMaterial({ map: tex, color: 0xffffff, roughness: 0.6 }),
    );
    board.position.y = -0.2;
    this.root.add(board, this.boardGroup);
    this.buildBoard(0);
  }

  private buildBoard(idx: number): void {
    disposeObject3D(this.boardGroup);
    this.cells = [];
    this.puzzleIdx = idx;
    this.moves = 0;
    const spec = CIRCUIT_PUZZLES[idx];
    const spacing = 2.8;
    const ox = ((spec.cols - 1) * spacing) / 2;
    const oz = ((spec.rows - 1) * spacing) / 2;

    spec.cells.forEach((c) => {
      const g = new THREE.Group();
      const padColor = c.kind === 'blocker' ? 0x0f172a : c.locked ? 0x334155 : 0x1e293b;
      const pad = new THREE.Mesh(
        new THREE.BoxGeometry(2.45, 0.25, 2.45),
        new THREE.MeshStandardMaterial({ color: padColor, roughness: 0.5 }),
      );
      g.add(pad);

      const pipeMeshes: THREE.Mesh[] = [];
      if (c.kind !== 'blocker') {
        const coreCol = c.kind === 'emitter'
          ? colorHexForCircuit(c.emitColor ?? 'none')
          : c.kind === 'receiver'
            ? colorHexForCircuit(c.targetColor ?? 'none')
            : 0x475569;
        const hub = new THREE.Mesh(
          new THREE.CylinderGeometry(c.kind === 'receiver' || c.kind === 'emitter' ? 0.62 : 0.34, 0.38, 0.28, 12),
          new THREE.MeshStandardMaterial({ color: coreCol, emissive: coreCol, emissiveIntensity: c.locked ? 0.7 : 0.25 }),
        );
        hub.position.y = 0.22;
        g.add(hub);
        if (c.kind !== 'emitter' && c.kind !== 'receiver') pipeMeshes.push(hub);

        // Build pipe arms for local rot=0 open ports [North(-Z), East(+X), South(+Z), West(-X)]
        const basePorts = getCellOpenPorts(c.kind, 0);
        const dirs: Array<[number, number, boolean]> = [
          [0, -0.68, basePorts[0]],
          [0.68, 0, basePorts[1]],
          [0, 0.68, basePorts[2]],
          [-0.68, 0, basePorts[3]],
        ];
        dirs.forEach(([ax, az, open], dIdx) => {
          if (!open || c.kind === 'receiver') return;
          const arm = new THREE.Mesh(
            new THREE.BoxGeometry(dIdx % 2 === 1 ? 1.15 : 0.38, 0.22, dIdx % 2 === 0 ? 1.15 : 0.38),
            new THREE.MeshStandardMaterial({ color: coreCol, emissive: coreCol, emissiveIntensity: 0.55 }),
          );
          arm.position.set(ax, 0.22, az);
          g.add(arm);
          pipeMeshes.push(arm);
        });

        // Target outline ring on receivers so player sees required color clearly
        if (c.kind === 'receiver') {
          const ring = new THREE.Mesh(
            new THREE.TorusGeometry(0.86, 0.1, 8, 20),
            new THREE.MeshStandardMaterial({ color: coreCol, emissive: coreCol, emissiveIntensity: 0.9 }),
          );
          ring.rotation.x = Math.PI / 2;
          ring.position.y = 0.22;
          g.add(ring);
        }
      }

      g.position.set(c.gx * spacing - ox, 0.12, c.gz * spacing - oz);
      g.rotation.y = -c.initRot * (Math.PI / 2);
      this.boardGroup.add(g);
      this.cells.push({
        gx: c.gx,
        gz: c.gz,
        kind: c.kind,
        rot: c.initRot,
        locked: Boolean(c.locked),
        emitColor: c.emitColor,
        targetColor: c.targetColor,
        group: g,
        hit: pad,
        pipeMeshes,
      });
    });

    this.refreshCircuitColors();
  }

  private refreshCircuitColors(): { solved: boolean; lit: number; total: number } {
    const spec = CIRCUIT_PUZZLES[this.puzzleIdx];
    const evalRes = evaluateCircuitBoard(
      spec.cols,
      spec.rows,
      this.cells.map((c) => ({
        gx: c.gx,
        gz: c.gz,
        kind: c.kind,
        rot: c.rot,
        emitColor: c.emitColor,
        targetColor: c.targetColor,
      })),
    );

    this.cells.forEach((c, idx) => {
      if (c.kind === 'emitter' || c.kind === 'blocker') return;
      const colHex = colorHexForCircuit(evalRes.colors[idx]);
      c.pipeMeshes.forEach((m) => {
        const mat = m.material as THREE.MeshStandardMaterial;
        mat.color.setHex(colHex);
        mat.emissive.setHex(colHex);
        mat.emissiveIntensity = evalRes.colors[idx] === 'none' ? 0.1 : 0.85;
      });
    });

    return { solved: evalRes.solved, lit: evalRes.receiversLit, total: evalRes.receiversTotal };
  }

  protected onStartRun(): void {
    this.buildBoard(0);
  }

  public override handlePointerDown(ndcX: number, ndcY: number): void {
    const hits = this.raycastObjects(ndcX, ndcY, this.cells.map((c) => c.hit));
    if (hits.length === 0) return;
    const idx = this.cells.findIndex((c) => c.hit === hits[0].object);
    if (idx >= 0) this.rotateNode(idx);
  }

  public override handleKeyDown(code: string): void {
    if (code >= 'Digit1' && code <= 'Digit9') {
      const rotatable = this.cells.filter((c) => !c.locked && c.kind !== 'blocker');
      const target = rotatable[Number(code.replace('Digit', '')) - 1];
      if (target) this.rotateNode(this.cells.indexOf(target));
    }
    if (code === 'Space') this.testCircuit();
  }

  public override handleAction(actionId: string): void {
    if (actionId === 'test') this.testCircuit();
  }

  private rotateNode(idx: number): void {
    const n = this.cells[idx];
    if (!n || n.locked || n.kind === 'blocker') return;
    n.rot = (n.rot + 1) % 4;
    this.moves++;
    this.ctx.audio.playClick();
    const res = this.refreshCircuitColors();
    if (res.solved) {
      this.testCircuit();
    } else if (this.moves >= CIRCUIT_PUZZLES[this.puzzleIdx].maxMoves) {
      this.triggerFinish(false, `Over Move Limit on ${CIRCUIT_PUZZLES[this.puzzleIdx].name}!`, [
        { label: 'Board', value: `${this.puzzleIdx + 1}/${CIRCUIT_PUZZLES.length}` },
        { label: 'Moves', value: `${this.moves}` },
        { label: 'Score', value: `${this.score}` },
      ]);
    }
  }

  private testCircuit(): void {
    const spec = CIRCUIT_PUZZLES[this.puzzleIdx];
    const res = this.refreshCircuitColors();
    if (res.solved) {
      this.addScore(Math.max(220, 620 - this.moves * 22));
      this.ctx.audio.playWin();
      this.particles.burst(0, 1, 0, 18, 0x22d3ee, 7);
      if (this.puzzleIdx + 1 >= CIRCUIT_PUZZLES.length) {
        this.triggerFinish(true, 'All Prism Circuits Energized!', [
          { label: 'Boards', value: `${CIRCUIT_PUZZLES.length}/${CIRCUIT_PUZZLES.length}` },
          { label: 'Score', value: `${this.score}` },
          { label: 'Best', value: `${Math.max(this.ctx.bestScore, this.score)}` },
        ]);
        return;
      }
      this.buildBoard(this.puzzleIdx + 1);
    } else {
      this.ctx.audio.playHurt();
    }
  }

  protected onStep(dt: number): void {
    this.cells.forEach((n) => {
      const targetYaw = -n.rot * (Math.PI / 2);
      n.group.rotation.y = THREE.MathUtils.damp(n.group.rotation.y, targetYaw, 14, dt);
    });
    this.dampCamera(0, 13.5, 10.5, 0, 0, 0, dt, 6);
  }

  public getHudSnapshot(): HudSnapshot {
    const spec = CIRCUIT_PUZZLES[this.puzzleIdx];
    const evalRes = evaluateCircuitBoard(
      spec.cols,
      spec.rows,
      this.cells.map((c) => ({
        gx: c.gx,
        gz: c.gz,
        kind: c.kind,
        rot: c.rot,
        emitColor: c.emitColor,
        targetColor: c.targetColor,
      })),
    );
    return {
      score: this.score,
      best: Math.max(this.ctx.bestScore, this.score),
      primaryLabel: `${spec.name}`,
      primaryValue: `${evalRes.receiversLit}/${evalRes.receiversTotal} Rings`,
      secondaryLabel: 'Moves',
      secondaryValue: `${this.moves}/${spec.maxMoves}`,
      tertiaryLabel: 'Board',
      tertiaryValue: `${spec.id}/${CIRCUIT_PUZZLES.length}`,
      statusBanner: 'Click Pipes to Route & Mix Light (R+G=Yellow, G+B=Cyan, R+G+B=White) · Keep Red Pure!',
      actions: [{ id: 'test', label: 'Verify Circuit', keyHint: 'Space', primary: true }],
    };
  }
}

// ============================================================================
// 19. Echo Maze — 3 Labyrinths, Limited Sonar Charges & Sound-Hunting Sentinels
// ============================================================================
export class EchoMazeGame extends BaseThreeGame {
  public readonly id: GameId = 'echo-maze';
  private stageGroup = new THREE.Group();
  private hero!: THREE.Group;
  private pulseRing!: THREE.Mesh;
  private walls: THREE.Mesh[] = [];
  private sentinels: Array<{ x: number; z: number; baseX: number; baseZ: number; alert: number; mesh: THREE.Mesh }> = [];
  private rechargePads: Array<{ x: number; z: number; used: boolean; mesh: THREE.Mesh }> = [];
  private exitPad!: THREE.Mesh;
  private px = -7;
  private pz = 7;
  private echoVis = 0;
  private charges = 6;
  private pulses = 0;
  private level = 1;

  protected setupScene(): void {
    this.setupAtmosphere(0x030712, 12, 34, { skyColor: 0x312e81, groundColor: 0x020617, hemiIntensity: 0.35, keyIntensity: 0.9 });
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(22, 22),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.85 }),
    );
    floor.rotation.x = -Math.PI / 2;
    this.root.add(floor, this.stageGroup);

    this.exitPad = new THREE.Mesh(
      new THREE.CylinderGeometry(1.1, 1.1, 0.25, 16),
      new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x16a34a, emissiveIntensity: 0.9 }),
    );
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
    this.buildMaze(1);
  }

  private buildMaze(level: number): void {
    disposeObject3D(this.stageGroup);
    this.walls = [];
    this.sentinels = [];
    this.rechargePads = [];
    this.level = level;
    this.px = -7.5;
    this.pz = 7.5;
    this.echoVis = 1.0;
    this.charges = 6 - (level - 1);
    this.exitPad.position.set(7.5, 0.15, -7.5);

    const wallCoords: Array<[number, number, number, number]> =
      level === 1
        ? [[-4, 3, 2, 7], [2, 1.5, 2, 8], [-4.5, -3.5, 6, 2], [4.5, -4, 4, 2]]
        : level === 2
          ? [[-5, 3, 2, 7], [0, 4.5, 6, 2], [4, 0.5, 2, 8], [-4, -3.5, 7, 2], [3.5, -5.5, 5, 2]]
          : [[-5.5, 3, 2, 8], [-1.5, 0, 2, 9], [3.5, 3.5, 2, 7], [4.5, -3.5, 6, 2], [-5, -5.5, 6, 2]];

    wallCoords.forEach(([x, z, w, d]) => {
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(w, 2.2, d),
        new THREE.MeshStandardMaterial({ color: 0x818cf8, emissive: 0x4f46e5, emissiveIntensity: 0.1, transparent: true, opacity: 0.25 }),
      );
      m.position.set(x, 1.1, z);
      this.stageGroup.add(m);
      this.walls.push(m);
    });

    // Sound-sensitive Shadow Sentinels
    const sCount = level;
    for (let i = 0; i < sCount; i++) {
      const bx = -1 + i * 4.5;
      const bz = -1.5 + (i % 2) * 5;
      const m = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.65, 0),
        new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xdc2626, emissiveIntensity: 0.9 }),
      );
      m.position.set(bx, 0.9, bz);
      this.stageGroup.add(m);
      this.sentinels.push({ x: bx, z: bz, baseX: bx, baseZ: bz, alert: 0, mesh: m });
    }

    // Sonar battery recharge pads
    for (const [rx, rz] of [[-7.0, -7.0], [7.0, 7.0]] as const) {
      const pm = new THREE.Mesh(
        new THREE.CylinderGeometry(0.75, 0.75, 0.16, 14),
        new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.9 }),
      );
      pm.position.set(rx, 0.08, rz);
      this.stageGroup.add(pm);
      this.rechargePads.push({ x: rx, z: rz, used: false, mesh: pm });
    }
  }

  protected onStartRun(): void {
    this.pulses = 0;
    this.buildMaze(1);
  }

  public override handleKeyDown(code: string): void {
    if (code === 'Space') this.emitEcho();
  }

  public override handleAction(actionId: string): void {
    if (actionId === 'echo') this.emitEcho();
  }

  private emitEcho(): void {
    if (this.charges <= 0) {
      this.ctx.audio.playHurt();
      return;
    }
    this.charges--;
    this.echoVis = 1.0;
    this.pulses++;
    this.pulseRing.position.set(this.px, 0.08, this.pz);
    this.pulseRing.scale.setScalar(0.5);
    // Loud sonar alerts sentinels toward player!
    this.sentinels.forEach((s) => {
      s.alert = 3.2;
    });
    this.ctx.audio.playJump();
  }

  protected onStep(dt: number): void {
    const mx = (this.ctx.input.isHeld('KeyD') || this.ctx.input.isHeld('ArrowRight') ? 1 : 0) -
      (this.ctx.input.isHeld('KeyA') || this.ctx.input.isHeld('ArrowLeft') ? 1 : 0);
    const mz = (this.ctx.input.isHeld('KeyS') || this.ctx.input.isHeld('ArrowDown') ? 1 : 0) -
      (this.ctx.input.isHeld('KeyW') || this.ctx.input.isHeld('ArrowUp') ? 1 : 0);

    const nx = THREE.MathUtils.clamp(this.px + mx * 6.8 * dt, -9.5, 9.5);
    const nz = THREE.MathUtils.clamp(this.pz + mz * 6.8 * dt, -9.5, 9.5);
    const blocked = (x: number, z: number) =>
      this.walls.some((w) => {
        const box = w.geometry as THREE.BoxGeometry;
        const hw = box.parameters.width / 2 + 0.45;
        const hd = box.parameters.depth / 2 + 0.45;
        return Math.abs(x - w.position.x) < hw && Math.abs(z - w.position.z) < hd;
      });
    if (!blocked(nx, this.pz)) this.px = nx;
    if (!blocked(this.px, nz)) this.pz = nz;

    for (const p of this.rechargePads) {
      if (!p.used && Math.hypot(this.px - p.x, this.pz - p.z) < 1.2) {
        p.used = true;
        p.mesh.visible = false;
        this.charges = Math.min(6, this.charges + 3);
        this.ctx.audio.playPickup();
      }
    }

    for (const s of this.sentinels) {
      s.alert = Math.max(0, s.alert - dt);
      const tx = s.alert > 0 ? this.px : s.baseX + Math.sin(this.elapsedRun * 1.4 + s.baseZ) * 3.0;
      const tz = s.alert > 0 ? this.pz : s.baseZ;
      const dx = tx - s.x;
      const dz = tz - s.z;
      const d = Math.hypot(dx, dz) || 1;
      const spd = s.alert > 0 ? 3.8 + this.level * 0.4 : 2.1;
      const snx = s.x + (dx / d) * spd * dt;
      const snz = s.z + (dz / d) * spd * dt;
      if (!blocked(snx, s.z)) s.x = snx;
      if (!blocked(s.x, snz)) s.z = snz;
      s.mesh.position.set(s.x, 0.9, s.z);
      s.mesh.rotation.y += dt * 3;
      if (Math.hypot(this.px - s.x, this.pz - s.z) < 1.05) {
        this.triggerFinish(false, `Caught by Sentinel in Maze ${this.level}!`, [
          { label: 'Maze', value: `${this.level}/3` },
          { label: 'Sonar Pings', value: `${this.pulses}` },
          { label: 'Score', value: `${this.score}` },
        ]);
        return;
      }
    }

    this.echoVis = Math.max(0.06, this.echoVis - dt * 0.42);
    this.walls.forEach((w) => {
      const mat = w.material as THREE.MeshStandardMaterial;
      mat.opacity = this.echoVis;
      mat.emissiveIntensity = this.echoVis * 0.95;
    });

    if (this.echoVis > 0.2) {
      this.pulseRing.scale.addScalar(dt * 12);
      (this.pulseRing.material as THREE.MeshBasicMaterial).opacity = Math.max(0, this.echoVis - 0.15);
    } else {
      (this.pulseRing.material as THREE.MeshBasicMaterial).opacity = 0;
    }

    if (Math.hypot(this.px - 7.5, this.pz + 7.5) < 1.35) {
      this.addScore(Math.max(220, 520 - this.pulses * 18));
      this.ctx.audio.playWin();
      if (this.level >= 3) {
        this.triggerFinish(true, 'Echo Labyrinth Master!', [
          { label: 'Mazes', value: '3/3' },
          { label: 'Sonar Pings', value: `${this.pulses}` },
          { label: 'Score', value: `${this.score}` },
        ]);
        return;
      }
      this.buildMaze(this.level + 1);
      return;
    }

    this.hero.position.set(this.px, 0, this.pz);
    this.dampCamera(this.px * 0.6, 12.5, this.pz + 10.5, this.px, 0.5, this.pz - 1, dt, 6);
  }

  public getHudSnapshot(): HudSnapshot {
    return {
      score: this.score,
      best: Math.max(this.ctx.bestScore, this.score),
      primaryLabel: `Maze ${this.level}/3`,
      primaryValue: `Sonar ${this.charges} Left`,
      secondaryLabel: 'Visibility',
      secondaryValue: `${Math.round(this.echoVis * 100)}%`,
      energyPct: Math.round(this.echoVis * 100),
      statusBanner: 'Pings [Space] Reveal Walls BUT Alert Red Sentinels! Grab Blue Refill Pads',
      actions: [{ id: 'echo', label: `Sonar Ping (${this.charges})`, keyHint: 'Space', primary: true, disabled: this.charges <= 0 }],
    };
  }
}

// ============================================================================
// 20. Mirror Dimension — 3 Tested Chambers w/ Laser Spikes & Move Par
// ============================================================================
export class MirrorDimensionGame extends BaseThreeGame {
  public readonly id: GameId = 'mirror-dimension';
  private stageGroup = new THREE.Group();
  private leftHero!: THREE.Group;
  private rightHero!: THREE.Group;
  private levelIdx = 0;
  private leftPos = { x: 0, z: 4 };
  private rightPos = { x: 4, z: 4 };
  private leftWalls = new Set<string>();
  private rightWalls = new Set<string>();
  private hazards = new Set<string>();
  private moves = 0;
  private lives = 3;
  private stepCd = 0;

  protected setupScene(): void {
    this.setupAtmosphere(0x0f172a, 24, 70, { skyColor: 0xa855f7, groundColor: 0x1e293b });
    this.root.add(this.stageGroup);
    this.leftHero = buildCrashDummy(0xf59e0b);
    this.rightHero = buildCrashDummy(0xa855f7);
    this.root.add(this.leftHero, this.rightHero);
    this.buildChamber(0);
  }

  private buildChamber(idx: number): void {
    disposeObject3D(this.stageGroup);
    this.levelIdx = idx;
    const spec = MIRROR_LEVELS[idx];
    this.leftPos = { ...spec.leftStart };
    this.rightPos = { ...spec.rightStart };
    this.leftWalls = new Set(spec.leftWalls);
    this.rightWalls = new Set(spec.rightWalls);
    this.hazards = new Set(spec.hazards);
    this.moves = 0;

    const floorSize = spec.size * 1.45 + 1.0;
    const offset = floorSize * 0.56;
    const leftFloor = new THREE.Mesh(
      new THREE.BoxGeometry(floorSize, 0.4, floorSize),
      new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.7 }),
    );
    leftFloor.position.set(-offset, -0.2, 0);
    const rightFloor = new THREE.Mesh(
      new THREE.BoxGeometry(floorSize, 0.4, floorSize),
      new THREE.MeshStandardMaterial({ color: 0x312e81, roughness: 0.7 }),
    );
    rightFloor.position.set(offset, -0.2, 0);
    const glass = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 2.5, floorSize + 0.4),
      new THREE.MeshStandardMaterial({ color: 0xc084fc, transparent: true, opacity: 0.45 }),
    );
    glass.position.y = 1.25;
    this.stageGroup.add(leftFloor, rightFloor, glass);

    const half = (spec.size - 1) / 2;
    const toWorld = (cx: number, gx: number, gz: number) => [cx + (gx - half) * 1.45, (gz - half) * 1.45] as const;

    const addBlock = (cx: number, gx: number, gz: number, hex: number) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.3, 1.2), new THREE.MeshStandardMaterial({ color: hex }));
      const [wx, wz] = toWorld(cx, gx, gz);
      m.position.set(wx, 0.65, wz);
      this.stageGroup.add(m);
    };
    spec.leftWalls.forEach((k) => {
      const [gx, gz] = k.split(',').map(Number);
      addBlock(-offset, gx, gz, 0xf59e0b);
    });
    spec.rightWalls.forEach((k) => {
      const [gx, gz] = k.split(',').map(Number);
      addBlock(offset, gx, gz, 0xa855f7);
    });
    spec.hazards.forEach((k) => {
      const [gx, gz] = k.split(',').map(Number);
      for (const cx of [-offset, offset]) {
        const sp = new THREE.Mesh(
          new THREE.ConeGeometry(0.45, 0.9, 6),
          new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0x991b1b, emissiveIntensity: 0.65 }),
        );
        const [wx, wz] = toWorld(cx, gx, gz);
        sp.position.set(wx, 0.45, wz);
        this.stageGroup.add(sp);
      }
    });

    for (const [cx, pos] of [[-offset, spec.leftGoal], [offset, spec.rightGoal]] as const) {
      const g = new THREE.Mesh(
        new THREE.CylinderGeometry(0.55, 0.55, 0.15, 14),
        new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x22c55e, emissiveIntensity: 0.9 }),
      );
      const [wx, wz] = toWorld(cx, pos.x, pos.z);
      g.position.set(wx, 0.08, wz);
      this.stageGroup.add(g);
    }
  }

  protected onStartRun(): void {
    this.lives = 3;
    this.buildChamber(0);
  }

  public override handleKeyDown(code: string): void {
    if (this.stepCd > 0) return;
    if (code === 'KeyW' || code === 'ArrowUp') this.doMove(0, -1);
    else if (code === 'KeyS' || code === 'ArrowDown') this.doMove(0, 1);
    else if (code === 'KeyA' || code === 'ArrowLeft') this.doMove(-1, 0);
    else if (code === 'KeyD' || code === 'ArrowRight') this.doMove(1, 0);
    else if (code === 'KeyR') this.buildChamber(this.levelIdx);
  }

  private doMove(dx: number, dz: number): void {
    const spec = MIRROR_LEVELS[this.levelIdx];
    const res = stepMirrorPair(
      this.leftPos,
      this.rightPos,
      dx,
      dz,
      spec.size,
      (x, z) => this.leftWalls.has(`${x},${z}`),
      (x, z) => this.rightWalls.has(`${x},${z}`),
    );
    if (!res.moved) return;
    this.leftPos = res.left;
    this.rightPos = res.right;
    this.moves++;
    this.stepCd = 0.08;

    const hitSpike =
      this.hazards.has(`${this.leftPos.x},${this.leftPos.z}`) ||
      this.hazards.has(`${this.rightPos.x},${this.rightPos.z}`);
    if (hitSpike) {
      this.lives--;
      this.trauma = 0.65;
      this.ctx.audio.playHurt();
      if (this.lives <= 0) {
        this.triggerFinish(false, `Twins Pierced in ${spec.name}!`, [
          { label: 'Chamber', value: `${spec.level}/${MIRROR_LEVELS.length}` },
          { label: 'Moves', value: `${this.moves}` },
          { label: 'Score', value: `${this.score}` },
        ]);
        return;
      }
      this.leftPos = { ...spec.leftStart };
      this.rightPos = { ...spec.rightStart };
      return;
    }

    this.ctx.audio.playClick();

    if (
      this.leftPos.x === spec.leftGoal.x &&
      this.leftPos.z === spec.leftGoal.z &&
      this.rightPos.x === spec.rightGoal.x &&
      this.rightPos.z === spec.rightGoal.z
    ) {
      this.addScore(Math.max(220, 620 - Math.max(0, this.moves - spec.parMoves) * 24));
      this.ctx.audio.playWin();
      if (this.levelIdx + 1 >= MIRROR_LEVELS.length) {
        this.triggerFinish(true, 'All Mirror Dimensions Harmonized!', [
          { label: 'Chambers', value: `${MIRROR_LEVELS.length}/${MIRROR_LEVELS.length}` },
          { label: 'Lives Left', value: `${this.lives}/3` },
          { label: 'Score', value: `${this.score}` },
        ]);
        return;
      }
      this.buildChamber(this.levelIdx + 1);
      return;
    }

    if (this.moves >= spec.parMoves * 2 + 6) {
      this.triggerFinish(false, `Move Overload on ${spec.name}!`, [
        { label: 'Chamber', value: `${spec.level}/${MIRROR_LEVELS.length}` },
        { label: 'Moves', value: `${this.moves}` },
        { label: 'Score', value: `${this.score}` },
      ]);
    }
  }

  protected onStep(dt: number): void {
    const spec = MIRROR_LEVELS[this.levelIdx];
    const half = (spec.size - 1) / 2;
    const offset = (spec.size * 1.45 + 1.0) * 0.56;
    this.stepCd = Math.max(0, this.stepCd - dt);
    this.leftHero.position.set(-offset + (this.leftPos.x - half) * 1.45, 0, (this.leftPos.z - half) * 1.45);
    this.rightHero.position.set(offset + (this.rightPos.x - half) * 1.45, 0, (this.rightPos.z - half) * 1.45);
    this.dampCamera(0, 12.5 + (spec.size - 5) * 1.8, 11.5 + (spec.size - 5) * 1.8, 0, 0, 0, dt, 6);
  }

  public getHudSnapshot(): HudSnapshot {
    const spec = MIRROR_LEVELS[this.levelIdx];
    return {
      score: this.score,
      best: Math.max(this.ctx.bestScore, this.score),
      primaryLabel: `${spec.name}`,
      primaryValue: `Moves ${this.moves}/${spec.parMoves * 2 + 6}`,
      secondaryLabel: 'Lives',
      secondaryValue: `${this.lives}/3`,
      tertiaryLabel: 'Chamber',
      tertiaryValue: `${spec.level}/${MIRROR_LEVELS.length}`,
      healthPct: Math.round((this.lives / 3) * 100),
      statusBanner: 'WASD Steer Both Mirrored Twins · Avoid Red Floor Spikes · [R] Reset',
    };
  }
}
