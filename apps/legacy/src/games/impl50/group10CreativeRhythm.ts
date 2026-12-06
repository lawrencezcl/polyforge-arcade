import * as THREE from 'three';
import { createGridFloorTexture, disposeObject3D } from '../shared/threeHelpers';
import { judgeBeatTiming, reflectVelocity2D } from '../shared/rules50';
import { BaseThreeGame, buildBotWorker } from '../shared/threeHelpers50';
import type { GameId, HudSnapshot } from '../types';

// ============================================================================
// 46. Battle Chef Arena — 3 Culinary Rounds, Shifting Sweet Zone & Rival Duel
// ============================================================================
export class BattleChefArenaGame extends BaseThreeGame {
  public readonly id: GameId = 'battle-chef-arena';
  private cursorMesh!: THREE.Mesh;
  private sweetMesh!: THREE.Mesh;
  private round = 1;
  private beatPhase = 0;
  private sweetX = 0;
  private rivalScore = 0;
  private strikesInRound = 0;
  private totalStrikes = 0;
  private streak = 0;

  private readonly roundSpecs = [
    { beats: 5, speed: 2.9, rivalPerBeat: 75, zoneW: 1.45, shiftZone: false },
    { beats: 6, speed: 3.7, rivalPerBeat: 95, zoneW: 1.25, shiftZone: true },
    { beats: 7, speed: 4.5, rivalPerBeat: 115, zoneW: 1.1, shiftZone: true },
  ];

  protected setupScene(): void {
    this.setupAtmosphere(0x1f110b, 22, 65, { skyColor: 0xf97316, groundColor: 0x0f172a });
    const stage = new THREE.Mesh(
      new THREE.BoxGeometry(12, 0.5, 8),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.6 }),
    );
    stage.position.y = -0.25;
    this.root.add(stage);

    this.sweetMesh = new THREE.Mesh(
      new THREE.BoxGeometry(1.4, 0.3, 2.2),
      new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x16a34a, emissiveIntensity: 0.7 }),
    );
    this.sweetMesh.position.set(0, 0.15, 0);
    this.root.add(this.sweetMesh);

    this.cursorMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.78, 0.9, 1.4),
      new THREE.MeshStandardMaterial({ color: 0xf97316, emissive: 0xea580c, emissiveIntensity: 0.55 }),
    );
    this.cursorMesh.position.set(0, 0.55, 0);
    this.root.add(this.cursorMesh);
  }

  protected onStartRun(): void {
    this.round = 1;
    this.beatPhase = 0;
    this.sweetX = 0;
    this.rivalScore = 0;
    this.strikesInRound = 0;
    this.totalStrikes = 0;
    this.streak = 0;
    this.syncZoneVisual();
  }

  private syncZoneVisual(): void {
    const spec = this.roundSpecs[this.round - 1];
    this.sweetMesh.scale.x = spec.zoneW / 1.4;
    this.sweetMesh.position.x = this.sweetX;
    const isGolden = (this.strikesInRound + 1) % 3 === 0;
    const cMat = this.cursorMesh.material as THREE.MeshStandardMaterial;
    cMat.color.setHex(isGolden ? 0xfacc15 : 0xf97316);
    cMat.emissive.setHex(isGolden ? 0xeab308 : 0xea580c);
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
    const spec = this.roundSpecs[this.round - 1];
    const pos = Math.sin(this.beatPhase * spec.speed) * 4.0;
    const delta = Math.abs(pos - this.sweetX) * 0.085;
    const res = judgeBeatTiming(delta);
    const isGolden = (this.strikesInRound + 1) % 3 === 0;

    this.strikesInRound++;
    this.totalStrikes++;

    if (res.points > 0) {
      this.streak++;
      const mult = isGolden ? 2 : 1;
      this.addScore(res.points * mult + this.streak * 10);
      this.ctx.audio.playPickup();
      this.particles.burst(this.sweetX, 1.1, 0, 14, isGolden ? 0xfacc15 : 0x22c55e, 6);
    } else {
      this.streak = 0;
      this.score = Math.max(0, this.score - 40);
      this.trauma = 0.35;
      this.ctx.audio.playHurt();
    }

    this.rivalScore += spec.rivalPerBeat;

    if (spec.shiftZone) {
      this.sweetX = ((this.totalStrikes % 3) - 1) * 1.45;
    } else {
      this.sweetX = 0;
    }

    if (this.strikesInRound >= spec.beats) {
      if (this.round < 3) {
        this.round++;
        this.strikesInRound = 0;
        this.ctx.audio.playWin();
      } else {
        const won = this.score >= this.rivalScore;
        this.triggerFinish(won, won ? 'Iron Chef Champion!' : 'Rival Outscored You!', [
          { label: 'Your Score', value: `${this.score}` },
          { label: 'Rival Chef', value: `${this.rivalScore}` },
          { label: 'Rounds', value: '3/3' },
        ]);
        return;
      }
    }
    this.syncZoneVisual();
  }

  protected onStep(rawDt: number): void {
    const dt = Math.min(rawDt, 0.05);
    const spec = this.roundSpecs[this.round - 1];
    this.beatPhase += dt;
    this.cursorMesh.position.x = Math.sin(this.beatPhase * spec.speed) * 4.0;
    this.dampCamera(0, 7.5, 9.5, 0, 0.5, 0, dt, 6);
  }

  public getHudSnapshot(): HudSnapshot {
    const spec = this.roundSpecs[this.round - 1];
    const isGolden = (this.strikesInRound + 1) % 3 === 0;
    return {
      score: this.score,
      best: Math.max(this.ctx.bestScore, this.score),
      primaryLabel: `Round ${this.round}/3`,
      primaryValue: `${this.strikesInRound}/${spec.beats}`,
      secondaryLabel: 'Vs Rival',
      secondaryValue: `${this.score} vs ${this.rivalScore}`,
      tertiaryLabel: isGolden ? '2x Gold Beat!' : 'Streak',
      tertiaryValue: isGolden ? 'DOUBLE PTS' : `x${this.streak}`,
      statusBanner: 'Space or Click When Moving Block Crosses Green Zone (Gold Beat = 2x Points!)',
      actions: [{ id: 'strike', label: 'Chop / Sear Beat', keyHint: 'Space', primary: true }],
    };
  }
}

// ============================================================================
// 47. Beat Blocks 3D — 3 Phases, Double Chords & Red Hazard Mines
// ============================================================================
export class BeatBlocks3DGame extends BaseThreeGame {
  public readonly id: GameId = 'beat-blocks-3d';
  private notes: Array<{ lane: number; z: number; hit: boolean; mine: boolean; mesh: THREE.Mesh }> = [];
  private combo = 0;
  private maxCombo = 0;
  private hype = 100;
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
    this.notes.forEach((n) => {
      disposeObject3D(n.mesh);
      this.root.remove(n.mesh);
    });
    this.notes = [];
    this.combo = 0;
    this.maxCombo = 0;
    this.hype = 100;
    this.spawnTimer = 0.2;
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
    const target = this.notes.find((n) => !n.hit && n.lane === lane && Math.abs(n.z - 5) < 2.15);
    if (!target) {
      this.combo = 0;
      this.hype = Math.max(0, this.hype - 6);
      this.ctx.audio.playHurt();
      return;
    }

    target.hit = true;
    target.mesh.visible = false;

    if (target.mine) {
      this.combo = 0;
      this.hype = Math.max(0, this.hype - 25);
      this.trauma = 0.7;
      this.ctx.audio.playHurt();
      this.particles.burst(-3 + lane * 2, 0.8, 5, 16, 0xef4444, 6);
      if (this.hype <= 0) {
        this.triggerFinish(false, 'Show Stopped — Struck Mines!', [
          { label: 'Max Combo', value: `${this.maxCombo}` },
          { label: 'Score', value: `${this.score}` },
          { label: 'Best', value: `${Math.max(this.ctx.bestScore, this.score)}` },
        ]);
      }
      return;
    }

    const res = judgeBeatTiming(Math.abs(target.z - 5) * 0.08);
    this.combo++;
    if (this.combo > this.maxCombo) this.maxCombo = this.combo;
    this.hype = Math.min(100, this.hype + 4);
    this.addScore(res.points + this.combo * 12);
    this.ctx.audio.playPickup();
    this.particles.burst(-3 + lane * 2, 0.8, 5, 10, 0xec4899, 5);
  }

  private spawnBlock(lane: number, mine: boolean): void {
    const laneColors = [0xec4899, 0x06b6d4, 0xfacc15, 0x22c55e];
    const col = mine ? 0xef4444 : laneColors[lane];
    const mesh = new THREE.Mesh(
      mine ? new THREE.OctahedronGeometry(0.65, 0) : new THREE.BoxGeometry(1.3, 0.7, 0.7),
      new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: mine ? 0.9 : 0.5 }),
    );
    mesh.position.set(-3 + lane * 2, 0.45, -14);
    this.root.add(mesh);
    this.notes.push({ lane, z: -14, hit: false, mine, mesh });
  }

  protected onStep(rawDt: number): void {
    const dt = Math.min(rawDt, 0.05);
    this.timeLeft = Math.max(0, this.timeLeft - dt);
    if (this.timeLeft <= 0) {
      this.triggerFinish(this.score >= 1200, 'Synthwave Encore Complete!', [
        { label: 'Max Combo', value: `x${this.maxCombo}` },
        { label: 'Crowd Hype', value: `${Math.round(this.hype)}%` },
        { label: 'Score', value: `${this.score}` },
      ]);
      return;
    }

    const phase = this.timeLeft > 30 ? 1 : this.timeLeft > 15 ? 2 : 3;
    const interval = phase === 1 ? 0.62 : phase === 2 ? 0.52 : 0.44;
    const speed = phase === 1 ? 11.5 : phase === 2 ? 14 : 16.5;

    this.spawnTimer += dt;
    if (this.spawnTimer >= interval) {
      this.spawnTimer = 0;
      const lane = Math.floor(Math.random() * 4);
      const isMine = phase >= 2 && Math.random() < (phase === 3 ? 0.25 : 0.16);
      this.spawnBlock(lane, isMine);
      if (phase >= 2 && !isMine && Math.random() < 0.32) {
        const secondLane = (lane + 2) % 4;
        this.spawnBlock(secondLane, false);
      }
    }

    for (let i = this.notes.length - 1; i >= 0; i--) {
      const n = this.notes[i];
      n.z += speed * dt;
      n.mesh.position.z = n.z;
      if (n.mine) n.mesh.rotation.y += dt * 4;
      if (n.z > 7.5) {
        if (!n.hit && !n.mine) {
          this.combo = 0;
          this.hype = Math.max(0, this.hype - 9);
          if (this.hype <= 0) {
            this.triggerFinish(false, 'Crowd Walked Out!', [
              { label: 'Max Combo', value: `x${this.maxCombo}` },
              { label: 'Score', value: `${this.score}` },
              { label: 'Best', value: `${Math.max(this.ctx.bestScore, this.score)}` },
            ]);
            return;
          }
        }
        disposeObject3D(n.mesh);
        this.root.remove(n.mesh);
        this.notes.splice(i, 1);
      }
    }

    this.dampCamera(0, 7.8, 11.5, 0, 0, 0, dt, 6);
  }

  public getHudSnapshot(): HudSnapshot {
    const phase = this.timeLeft > 30 ? 1 : this.timeLeft > 15 ? 2 : 3;
    return {
      score: this.score,
      best: Math.max(this.ctx.bestScore, this.score),
      primaryLabel: `Phase ${phase}/3`,
      primaryValue: `${Math.ceil(this.timeLeft)}s`,
      secondaryLabel: 'Combo / Hype',
      secondaryValue: `x${this.combo} · ${Math.round(this.hype)}%`,
      healthPct: Math.round(this.hype),
      statusBanner: 'D / F / J / K or 1-4 Strike Colored Blocks · DO NOT Hit Red Spiked Mines!',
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
// 48. Light Painter — 3 Guided 3D Constellation Blueprints & Stroke Par
// ============================================================================
export class LightPainterGame extends BaseThreeGame {
  public readonly id: GameId = 'light-painter';
  private stageGroup = new THREE.Group();
  private brush!: THREE.Mesh;
  private anchors: Array<{ x: number; z: number; lit: boolean; ring: THREE.Mesh }> = [];
  private stamps: THREE.Mesh[] = [];
  private constellation = 1;
  private strokesLeft = 9;
  private bx = 0;
  private bz = 0;
  private colorIdx = 0;
  private readonly colors = [0x2dd4bf, 0x818cf8, 0xf472b6, 0xfacc15];

  private readonly blueprints: Array<{
    name: string;
    maxStrokes: number;
    stars: Array<[number, number]>;
  }> = [
    {
      name: 'Orion Belt',
      maxStrokes: 8,
      stars: [[-4, -3], [4, -3], [-1.5, 0], [0, 0], [1.5, 0]],
    },
    {
      name: 'Royal Crown',
      maxStrokes: 9,
      stars: [[-5, 2], [-2.5, -2.5], [0, 1.5], [2.5, -2.5], [5, 2], [0, -4.5]],
    },
    {
      name: 'Astral Infinity',
      maxStrokes: 10,
      stars: [[-5.5, 0], [-3, -3], [-3, 3], [0, 0], [3, -3], [3, 3], [5.5, 0]],
    },
  ];

  protected setupScene(): void {
    this.setupAtmosphere(0x030712, 22, 70, { skyColor: 0x2dd4bf, groundColor: 0x0f172a });
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(24, 20),
      new THREE.MeshStandardMaterial({ color: 0x090d16, roughness: 0.9 }),
    );
    floor.rotation.x = -Math.PI / 2;
    this.root.add(floor);

    this.stageGroup = new THREE.Group();
    this.root.add(this.stageGroup);

    this.brush = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.45, 0),
      new THREE.MeshStandardMaterial({ color: 0x2dd4bf, emissive: 0x2dd4bf, emissiveIntensity: 1.2 }),
    );
    this.brush.position.y = 1.4;
    this.root.add(this.brush);
  }

  protected onStartRun(): void {
    this.constellation = 1;
    this.loadBlueprint(1);
  }

  private loadBlueprint(idx: number): void {
    disposeObject3D(this.stageGroup);
    this.anchors = [];
    this.stamps = [];
    this.constellation = idx;
    const bp = this.blueprints[idx - 1];
    this.strokesLeft = bp.maxStrokes;
    this.bx = 0;
    this.bz = 0;

    for (const [sx, sz] of bp.stars) {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.85, 0.1, 8, 20),
        new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.7 }),
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.set(sx, 1.3, sz);
      this.stageGroup.add(ring);
      this.anchors.push({ x: sx, z: sz, lit: false, ring });
    }
  }

  public override handleKeyDown(code: string): void {
    if (code === 'Space') this.stampGlow(this.bx, 1.4, this.bz);
    if (code >= 'Digit1' && code <= 'Digit4') this.setColor(Number(code.replace('Digit', '')) - 1);
  }

  public override selectTool(toolId: string): void {
    const idx = Number(toolId.replace('c', ''));
    if (!Number.isNaN(idx)) this.setColor(idx);
  }

  private setColor(idx: number): void {
    this.colorIdx = idx;
    const hex = this.colors[idx];
    const mat = this.brush.material as THREE.MeshStandardMaterial;
    mat.color.setHex(hex);
    mat.emissive.setHex(hex);
  }

  public override handlePointerDown(ndcX: number, ndcY: number): void {
    const pt = this.raycastFloor(ndcX, ndcY, 1.3);
    if (!pt) return;
    this.bx = THREE.MathUtils.clamp(pt.x, -8, 8);
    this.bz = THREE.MathUtils.clamp(pt.z, -6, 6);
    this.stampGlow(this.bx, 1.4, this.bz);
  }

  public override handleAction(actionId: string): void {
    if (actionId === 'stamp') this.stampGlow(this.bx, 1.4, this.bz);
  }

  private stampGlow(x: number, y: number, z: number): void {
    if (this.strokesLeft <= 0) return;
    this.strokesLeft--;
    const hex = this.colors[this.colorIdx];
    const m = new THREE.Mesh(
      new THREE.SphereGeometry(0.32, 12, 10),
      new THREE.MeshStandardMaterial({ color: hex, emissive: hex, emissiveIntensity: 1.1 }),
    );
    m.position.set(x, y, z);
    this.stageGroup.add(m);
    this.stamps.push(m);
    this.particles.burst(x, y, z, 10, hex, 4);

    let matched = false;
    for (const a of this.anchors) {
      if (!a.lit && Math.hypot(a.x - x, a.z - z) < 1.35) {
        a.lit = true;
        matched = true;
        const mat = a.ring.material as THREE.MeshStandardMaterial;
        mat.color.setHex(0xfacc15);
        mat.emissive.setHex(0xeab308);
        a.ring.scale.setScalar(1.2);
        this.addScore(180);
      }
    }

    if (matched) {
      this.ctx.audio.playPickup();
    } else {
      this.ctx.audio.playClick();
    }

    if (this.anchors.every((a) => a.lit)) {
      this.addScore(250 + this.strokesLeft * 50);
      this.ctx.audio.playWin();
      if (this.constellation < 3) {
        this.loadBlueprint(this.constellation + 1);
      } else {
        this.triggerFinish(true, 'Starlight Gallery Completed!', [
          { label: 'Constellations', value: '3/3' },
          { label: 'Score', value: `${this.score}` },
          { label: 'Best', value: `${Math.max(this.ctx.bestScore, this.score)}` },
        ]);
      }
      return;
    }

    const unlit = this.anchors.filter((a) => !a.lit).length;
    if (this.strokesLeft < unlit) {
      this.triggerFinish(false, 'Out of Starlight Strokes!', [
        { label: 'Blueprint', value: `${this.constellation}/3` },
        { label: 'Stars Lit', value: `${this.anchors.length - unlit}/${this.anchors.length}` },
        { label: 'Score', value: `${this.score}` },
      ]);
    }
  }

  protected onStep(rawDt: number): void {
    const dt = Math.min(rawDt, 0.05);
    const mx = (this.ctx.input.isHeld('KeyD') || this.ctx.input.isHeld('ArrowRight') ? 1 : 0) -
      (this.ctx.input.isHeld('KeyA') || this.ctx.input.isHeld('ArrowLeft') ? 1 : 0);
    const mz = (this.ctx.input.isHeld('KeyS') || this.ctx.input.isHeld('ArrowDown') ? 1 : 0) -
      (this.ctx.input.isHeld('KeyW') || this.ctx.input.isHeld('ArrowUp') ? 1 : 0);
    this.bx = THREE.MathUtils.clamp(this.bx + mx * 7.5 * dt, -8, 8);
    this.bz = THREE.MathUtils.clamp(this.bz + mz * 7.5 * dt, -6, 6);
    this.brush.position.set(this.bx, 1.4 + Math.sin(this.elapsedRun * 4) * 0.2, this.bz);
    this.brush.rotation.y += dt * 2;
    this.dampCamera(0, 11.5, 11.5, 0, 1, 0, dt, 6);
  }

  public getHudSnapshot(): HudSnapshot {
    const bp = this.blueprints[this.constellation - 1];
    const lit = this.anchors.filter((a) => a.lit).length;
    return {
      score: this.score,
      best: Math.max(this.ctx.bestScore, this.score),
      primaryLabel: `${bp.name} (${this.constellation}/3)`,
      primaryValue: `${lit}/${this.anchors.length} Stars`,
      secondaryLabel: 'Strokes Left',
      secondaryValue: `${this.strokesLeft}`,
      statusBanner: 'Click Cyan Star Rings (or WASD + Space) Within Par Strokes to Complete Constellation!',
      tools: ['Teal', 'Indigo', 'Rose', 'Gold'].map((name, i) => ({
        id: `c${i}`,
        label: name,
        keyHint: `${i + 1}`,
        badgeText: 'Color',
        roleHint: 'Brush Hue',
        active: this.colorIdx === i,
      })),
      actions: [{ id: 'stamp', label: 'Stamp Star', keyHint: 'Space', primary: true }],
    };
  }
}

// ============================================================================
// 49. Mini Golf Course Builder — 3 Architect Contracts With Walls & Water Traps
// ============================================================================
export class MiniGolfCourseBuilderGame extends BaseThreeGame {
  public readonly id: GameId = 'mini-golf-course-builder';
  private stageGroup = new THREE.Group();
  private props: Array<{ kind: 'bumper' | 'boost'; angleIdx: number; mesh: THREE.Mesh }> = [];
  private walls: Array<{ x: number; z: number; w: number; d: number }> = [];
  private waters: Array<{ x: number; z: number; w: number; d: number }> = [];
  private ball!: THREE.Mesh;
  private contract = 1;
  private attemptsLeft = 4;
  private testing = false;
  private bx = 0;
  private bz = 6.2;
  private vx = 0;
  private vz = 0;
  private toolKind: 'bumper' | 'boost' = 'bumper';
  private bumperAngleIdx = 0; // 0: +45 deg deflect Right, 1: -45 deg deflect Left

  private readonly contracts: Array<{
    name: string;
    maxProps: number;
    walls: Array<{ x: number; z: number; w: number; d: number }>;
    waters: Array<{ x: number; z: number; w: number; d: number }>;
  }> = [
    {
      name: 'Dogleg Wall',
      maxProps: 5,
      walls: [{ x: 0, z: 0, w: 4.8, d: 0.9 }],
      waters: [],
    },
    {
      name: 'Moat Ricochet',
      maxProps: 5,
      walls: [{ x: -1.4, z: 0.5, w: 4.4, d: 0.9 }],
      waters: [{ x: 2.6, z: -2.2, w: 3.4, d: 2.6 }],
    },
    {
      name: 'S-Curve Gauntlet',
      maxProps: 6,
      walls: [
        { x: -1.2, z: 2.0, w: 4.4, d: 0.8 },
        { x: 1.2, z: -2.2, w: 4.4, d: 0.8 },
      ],
      waters: [{ x: -3.2, z: -4.2, w: 2.8, d: 2.2 }],
    },
  ];

  protected setupScene(): void {
    this.setupAtmosphere(0x166534, 26, 85, { skyColor: 0xbae6fd, groundColor: 0x14532d });
    const green = new THREE.Mesh(
      new THREE.BoxGeometry(10, 0.5, 16),
      new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.75 }),
    );
    green.position.y = -0.25;
    this.root.add(green);

    const cup = new THREE.Mesh(
      new THREE.CylinderGeometry(0.68, 0.68, 0.12, 16),
      new THREE.MeshStandardMaterial({ color: 0x0f172a }),
    );
    cup.position.set(0, 0.06, -6.2);
    this.root.add(cup);

    this.stageGroup = new THREE.Group();
    this.root.add(this.stageGroup);

    this.ball = new THREE.Mesh(
      new THREE.SphereGeometry(0.3, 14, 12),
      new THREE.MeshStandardMaterial({ color: 0xffffff }),
    );
    this.root.add(this.ball);
  }

  protected onStartRun(): void {
    this.contract = 1;
    this.loadContract(1);
  }

  private loadContract(c: number): void {
    disposeObject3D(this.stageGroup);
    this.props = [];
    this.contract = c;
    this.attemptsLeft = 4;
    this.testing = false;
    this.bx = 0;
    this.bz = 6.2;
    this.vx = 0;
    this.vz = 0;

    const cfg = this.contracts[c - 1];
    this.walls = cfg.walls;
    this.waters = cfg.waters;

    for (const w of this.walls) {
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(w.w, 1.0, w.d),
        new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.75 }),
      );
      mesh.position.set(w.x, 0.5, w.z);
      this.stageGroup.add(mesh);
    }

    for (const wt of this.waters) {
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(wt.w, 0.14, wt.d),
        new THREE.MeshStandardMaterial({ color: 0x0284c7, emissive: 0x0369a1, emissiveIntensity: 0.45 }),
      );
      mesh.position.set(wt.x, 0.07, wt.z);
      this.stageGroup.add(mesh);
    }
  }

  public override handlePointerDown(ndcX: number, ndcY: number): void {
    if (this.testing) return;
    // Check if clicking an existing bumper to rotate its angle
    const bumperMeshes = this.props.filter((p) => p.kind === 'bumper').map((p) => p.mesh);
    if (bumperMeshes.length > 0) {
      const bHits = this.raycastObjects(ndcX, ndcY, bumperMeshes);
      if (bHits.length > 0) {
        const p = this.props.find((pr) => pr.mesh === bHits[0].object);
        if (p) {
          p.angleIdx = (p.angleIdx + 1) % 2;
          p.mesh.rotation.y = p.angleIdx === 0 ? Math.PI / 4 : -Math.PI / 4;
          this.ctx.audio.playClick();
          return;
        }
      }
    }

    const cfg = this.contracts[this.contract - 1];
    if (this.props.length >= cfg.maxProps) {
      this.ctx.audio.playHurt();
      return;
    }

    const pt = this.raycastFloor(ndcX, ndcY, 0);
    if (!pt) return;
    const px = THREE.MathUtils.clamp(pt.x, -4.2, 4.2);
    const pz = THREE.MathUtils.clamp(pt.z, -5.2, 5.2);

    const hex = this.toolKind === 'bumper' ? 0xf97316 : 0x38bdf8;
    const m = new THREE.Mesh(
      this.toolKind === 'bumper' ? new THREE.BoxGeometry(2.1, 0.7, 0.35) : new THREE.BoxGeometry(1.7, 0.16, 1.7),
      new THREE.MeshStandardMaterial({ color: hex }),
    );
    m.position.set(px, this.toolKind === 'bumper' ? 0.35 : 0.08, pz);
    if (this.toolKind === 'bumper') {
      m.rotation.y = this.bumperAngleIdx === 0 ? Math.PI / 4 : -Math.PI / 4;
    }
    this.stageGroup.add(m);
    this.props.push({ kind: this.toolKind, angleIdx: this.bumperAngleIdx, mesh: m });
    this.ctx.audio.playClick();
  }

  public override handleKeyDown(code: string): void {
    if (code === 'Digit1') this.toolKind = 'bumper';
    if (code === 'Digit2') this.toolKind = 'boost';
    if (code === 'KeyR') this.bumperAngleIdx = (this.bumperAngleIdx + 1) % 2;
    if (code === 'Space') this.startPlaytest();
  }

  public override selectTool(toolId: string): void {
    if (toolId === 'bumper' || toolId === 'boost') this.toolKind = toolId;
    if (toolId === 'rotate') this.bumperAngleIdx = (this.bumperAngleIdx + 1) % 2;
  }

  public override handleAction(actionId: string): void {
    if (actionId === 'play') this.startPlaytest();
  }

  private startPlaytest(): void {
    if (this.testing) return;
    this.testing = true;
    this.bx = 0;
    this.bz = 6.2;
    this.vx = 0;
    this.vz = -12.5;
    this.ctx.audio.playDash();
  }

  protected onStep(rawDt: number): void {
    const dt = Math.min(rawDt, 0.05);
    if (this.testing) {
      this.bx += this.vx * dt;
      this.bz += this.vz * dt;
      this.vx *= 1 - dt * 0.38;
      this.vz *= 1 - dt * 0.38;

      if (this.bx > 4.65 || this.bx < -4.65) {
        this.bx = THREE.MathUtils.clamp(this.bx, -4.65, 4.65);
        this.vx *= -0.92;
        this.ctx.audio.playClick();
      }
      if (this.bz > 7.65 || this.bz < -7.65) {
        this.bz = THREE.MathUtils.clamp(this.bz, -7.65, 7.65);
        this.vz *= -0.92;
        this.ctx.audio.playClick();
      }

      // Solid brick wall collision
      for (const w of this.walls) {
        const hw = w.w / 2 + 0.3;
        const hd = w.d / 2 + 0.3;
        if (Math.abs(this.bx - w.x) < hw && Math.abs(this.bz - w.z) < hd) {
          const ox = hw - Math.abs(this.bx - w.x);
          const oz = hd - Math.abs(this.bz - w.z);
          if (ox < oz) {
            const nx = this.bx < w.x ? -1 : 1;
            const r = reflectVelocity2D(this.vx, this.vz, nx, 0, 0.85);
            this.vx = r.vx;
            this.vz = r.vz;
            this.bx += nx * ox;
          } else {
            const nz = this.bz < w.z ? -1 : 1;
            const r = reflectVelocity2D(this.vx, this.vz, 0, nz, 0.85);
            this.vx = r.vx;
            this.vz = r.vz;
            this.bz += nz * oz;
          }
          this.ctx.audio.playClick();
        }
      }

      // Water hazard trap
      for (const wt of this.waters) {
        if (Math.abs(this.bx - wt.x) < wt.w / 2 && Math.abs(this.bz - wt.z) < wt.d / 2) {
          this.failAttempt();
          return;
        }
      }

      // Placed player props
      for (const p of this.props) {
        const dist = Math.hypot(this.bx - p.mesh.position.x, this.bz - p.mesh.position.z);
        if (dist < 1.05) {
          if (p.kind === 'boost') {
            const spd = Math.hypot(this.vx, this.vz) || 1;
            this.vx = (this.vx / spd) * Math.min(16, spd + 5 * dt * 10);
            this.vz = (this.vz / spd) * Math.min(16, spd + 5 * dt * 10);
          } else {
            // Angled bumper reflection normal
            const nx = p.angleIdx === 0 ? 0.707 : -0.707;
            const nz = 0.707;
            const dot = this.vx * nx + this.vz * nz;
            const sign = dot < 0 ? 1 : -1;
            const ref = reflectVelocity2D(this.vx, this.vz, nx * sign, nz * sign, 0.96);
            this.vx = ref.vx;
            this.vz = ref.vz;
            this.bx += nx * sign * 0.35;
            this.bz += nz * sign * 0.35;
            this.addScore(40);
            this.ctx.audio.playPickup();
          }
        }
      }

      if (Math.hypot(this.bx, this.bz + 6.2) < 0.88) {
        this.addScore(350 + this.attemptsLeft * 80);
        this.ctx.audio.playWin();
        this.particles.burst(0, 0.5, -6.2, 16, 0xfacc15, 6);
        if (this.contract < 3) {
          this.loadContract(this.contract + 1);
        } else {
          this.triggerFinish(true, 'Master Course Architect!', [
            { label: 'Contracts', value: '3/3' },
            { label: 'Score', value: `${this.score}` },
            { label: 'Best', value: `${Math.max(this.ctx.bestScore, this.score)}` },
          ]);
        }
        return;
      }

      if (Math.hypot(this.vx, this.vz) < 0.45) {
        this.failAttempt();
        return;
      }
    }

    this.ball.position.set(this.bx, 0.3, this.bz);
    this.dampCamera(0, 13, 11.5, 0, 0, -0.5, dt, 6);
  }

  private failAttempt(): void {
    this.testing = false;
    this.attemptsLeft--;
    this.bx = 0;
    this.bz = 6.2;
    this.vx = 0;
    this.vz = 0;
    this.ctx.audio.playHurt();
    if (this.attemptsLeft <= 0) {
      this.triggerFinish(false, 'Course Playtests Failed!', [
        { label: 'Contract', value: `${this.contract}/3` },
        { label: 'Score', value: `${this.score}` },
        { label: 'Best', value: `${Math.max(this.ctx.bestScore, this.score)}` },
      ]);
    }
  }

  public getHudSnapshot(): HudSnapshot {
    const cfg = this.contracts[this.contract - 1];
    return {
      score: this.score,
      best: Math.max(this.ctx.bestScore, this.score),
      primaryLabel: `${cfg.name} (${this.contract}/3)`,
      primaryValue: `${this.props.length}/${cfg.maxProps} Props`,
      secondaryLabel: 'Tests Left',
      secondaryValue: `${this.attemptsLeft}`,
      statusBanner: '1 Angled Bumper (Click Bumper to Flip / or \\) · 2 Boost · Space Test Shot Around Red Walls!',
      tools: [
        { id: 'bumper', label: 'Bumper', keyHint: '1', badgeText: this.bumperAngleIdx === 0 ? '/' : '\\', roleHint: 'Bank Shot', active: this.toolKind === 'bumper' },
        { id: 'boost', label: 'Boost Pad', keyHint: '2', badgeText: '+Speed', roleHint: 'Push Far', active: this.toolKind === 'boost' },
        { id: 'rotate', label: 'Flip Angle', keyHint: 'R', badgeText: this.bumperAngleIdx === 0 ? '+45°' : '-45°', roleHint: 'Toggle Tilt', active: false },
      ],
      actions: [{ id: 'play', label: 'Test Hole', keyHint: 'Space', primary: true, disabled: this.testing }],
    };
  }
}

// ============================================================================
// 50. Dungeon Room Designer — 3 Waves, Armored Paladins & Gold Budget
// ============================================================================
export class DungeonRoomDesignerGame extends BaseThreeGame {
  public readonly id: GameId = 'dungeon-room-designer';
  private traps: Array<{ kind: 'spike' | 'turret'; mesh: THREE.Mesh }> = [];
  private heroes: Array<{ z: number; hp: number; maxHp: number; armored: boolean; speed: number; mesh: THREE.Group }> = [];
  private wave = 1;
  private gold = 150;
  private vaultHp = 100;
  private selectedTrap: 'spike' | 'turret' = 'spike';
  private testing = false;
  private totalDefeated = 0;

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
      new THREE.BoxGeometry(2.0, 1.1, 1.2),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.5 }),
    );
    chest.position.set(0, 0.55, -7);
    this.root.add(chest);
  }

  protected onStartRun(): void {
    this.wave = 1;
    this.gold = 150;
    this.vaultHp = 100;
    this.testing = false;
    this.totalDefeated = 0;
    this.traps.forEach((t) => {
      disposeObject3D(t.mesh);
      this.root.remove(t.mesh);
    });
    this.traps = [];
    this.heroes.forEach((h) => {
      disposeObject3D(h.mesh);
      this.root.remove(h.mesh);
    });
    this.heroes = [];
  }

  public override handlePointerDown(ndcX: number, ndcY: number): void {
    if (this.testing) return;
    const cost = this.selectedTrap === 'spike' ? 30 : 45;
    if (this.gold < cost || this.traps.length >= 10) {
      this.ctx.audio.playHurt();
      return;
    }
    const pt = this.raycastFloor(ndcX, ndcY, 0);
    if (!pt) return;

    this.gold -= cost;
    const hex = this.selectedTrap === 'spike' ? 0xef4444 : 0xa855f7;
    const m = new THREE.Mesh(
      this.selectedTrap === 'spike' ? new THREE.ConeGeometry(0.65, 1.1, 6) : new THREE.CylinderGeometry(0.55, 0.7, 1.4, 10),
      new THREE.MeshStandardMaterial({ color: hex }),
    );
    m.position.set(THREE.MathUtils.clamp(pt.x, -4.2, 4.2), 0.55, THREE.MathUtils.clamp(pt.z, -5.2, 5.2));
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
    if (this.testing || this.traps.length === 0) return;
    this.testing = true;

    const count = this.wave === 1 ? 4 : this.wave === 2 ? 5 : 6;
    for (let i = 0; i < count; i++) {
      const isBoss = this.wave === 3 && i === count - 1;
      const armored = isBoss || (this.wave >= 2 && i % 2 === 1);
      const col = isBoss ? 0xfacc15 : armored ? 0x94a3b8 : 0x38bdf8;
      const m = buildBotWorker(col);
      if (isBoss) m.scale.setScalar(1.45);
      m.position.set(((i % 3) - 1) * 2.1, 0, 7 + Math.floor(i / 3) * 2.2);
      this.root.add(m);
      const hp = isBoss ? 140 : armored ? 85 : 55;
      const speed = isBoss ? 2.6 : 3.2 + this.wave * 0.25;
      this.heroes.push({ z: m.position.z, hp, maxHp: hp, armored, speed, mesh: m });
    }
    this.ctx.audio.playDash();
  }

  protected onStep(rawDt: number): void {
    const dt = Math.min(rawDt, 0.05);
    if (!this.testing) {
      this.dampCamera(0, 13, 12, 0, 0, 0, dt, 6);
      return;
    }

    for (let i = this.heroes.length - 1; i >= 0; i--) {
      const h = this.heroes[i];
      h.z -= h.speed * dt;
      h.mesh.position.z = h.z;
      for (const t of this.traps) {
        const range = t.kind === 'turret' ? 3.2 : 1.7;
        if (Math.hypot(h.mesh.position.x - t.mesh.position.x, h.z - t.mesh.position.z) < range) {
          // Armored heroes resist physical spikes (half damage); turrets zap full damage!
          const dmg = t.kind === 'spike' ? (h.armored ? 18 : 42) : 34;
          h.hp -= dmg * dt;
        }
      }

      if (h.hp <= 0) {
        disposeObject3D(h.mesh);
        this.root.remove(h.mesh);
        this.heroes.splice(i, 1);
        this.totalDefeated++;
        this.addScore(180 + (h.armored ? 80 : 0));
        this.particles.burst(h.mesh.position.x, 1, h.z, 12, 0xa855f7, 5);
        this.ctx.audio.playPickup();
      } else if (h.z <= -6.5) {
        disposeObject3D(h.mesh);
        this.root.remove(h.mesh);
        this.heroes.splice(i, 1);
        this.vaultHp = Math.max(0, this.vaultHp - (h.armored ? 35 : 25));
        this.trauma = 0.65;
        this.ctx.audio.playHurt();
        if (this.vaultHp <= 0) {
          this.triggerFinish(false, 'Dungeon Vault Plundered!', [
            { label: 'Wave', value: `${this.wave}/3` },
            { label: 'Heroes Stopped', value: `${this.totalDefeated}` },
            { label: 'Score', value: `${this.score}` },
          ]);
          return;
        }
      }
    }

    if (this.heroes.length === 0) {
      this.testing = false;
      if (this.wave < 3) {
        this.wave++;
        this.gold += this.wave === 2 ? 120 : 150;
        this.addScore(320);
        this.ctx.audio.playWin();
      } else {
        this.addScore(Math.round(this.vaultHp * 5));
        this.triggerFinish(true, 'Dungeon Fortress Impenetrable!', [
          { label: 'Waves', value: '3/3' },
          { label: 'Heroes Stopped', value: `${this.totalDefeated}` },
          { label: 'Vault HP', value: `${Math.round(this.vaultHp)}%` },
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
      primaryLabel: `Wave ${this.wave}/3`,
      primaryValue: `Gold $${this.gold}`,
      secondaryLabel: 'Vault HP',
      secondaryValue: `${Math.round(this.vaultHp)}%`,
      tertiaryLabel: 'Traps',
      tertiaryValue: `${this.traps.length}/10`,
      healthPct: Math.round(this.vaultHp),
      statusBanner: '1 Spike ($30) · 2 Arc Turret ($45 — Melts Armored Paladins!) · Space Send Raid!',
      tools: [
        { id: 'spike', label: 'Spike Trap', keyHint: '1', badgeText: '$30', roleHint: 'Anti-Scout', active: this.selectedTrap === 'spike' },
        { id: 'turret', label: 'Arc Turret', keyHint: '2', badgeText: '$45', roleHint: 'Pierces Armor', active: this.selectedTrap === 'turret' },
      ],
      actions: [{ id: 'test', label: `Send Wave ${this.wave}`, keyHint: 'Space', primary: true, disabled: this.testing || this.traps.length === 0 }],
    };
  }
}
