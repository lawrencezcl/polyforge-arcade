import * as THREE from 'three';
import { createGridFloorTexture, disposeObject3D } from '../shared/threeHelpers';
import { GOLF_HOLE_SPECS, computeGolfParRating, reflectVelocity2D } from '../shared/rules50';
import { BaseThreeGame } from '../shared/threeHelpers50';
import type { GameId, HudSnapshot } from '../types';

// ============================================================================
// 06. Magnet Mayhem — 4 Chambers, Spike Walls & Moving Shield Gates
// ============================================================================
export class MagnetMayhemGame extends BaseThreeGame {
  public readonly id: GameId = 'magnet-mayhem';
  private stageGroup = new THREE.Group();
  private magnets: Array<{ x: number; z: number; pole: 1 | -1; mesh: THREE.Group }> = [];
  private spikes: Array<{ x: number; z: number; w: number; d: number }> = [];
  private gate: { x: number; z: number; w: number; d: number; ampZ: number; mesh: THREE.Mesh } | null = null;
  private ball!: THREE.Mesh;
  private goalMesh!: THREE.Mesh;
  private bx = -7;
  private bz = 5.5;
  private vx = 0;
  private vz = 0;
  private goalX = 7.2;
  private goalZ = -5.5;
  private chamber = 1;
  private lives = 5;
  private flips = 0;

  protected setupScene(): void {
    this.setupAtmosphere(0x0b1120, 26, 80, { skyColor: 0x60a5fa, groundColor: 0x1e293b });
    const tex = createGridFloorTexture('#0f172a', '#1e293b', '#3b82f6', this.ctx.renderer, 8);
    const floor = new THREE.Mesh(
      new THREE.BoxGeometry(20, 0.5, 16),
      new THREE.MeshStandardMaterial({ map: tex, color: 0xffffff, roughness: 0.65 }),
    );
    floor.position.y = -0.25;
    floor.receiveShadow = true;
    this.root.add(floor);

    this.goalMesh = new THREE.Mesh(
      new THREE.TorusGeometry(1.1, 0.16, 10, 24),
      new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x16a34a, emissiveIntensity: 1.0 }),
    );
    this.goalMesh.rotation.x = Math.PI / 2;
    this.root.add(this.goalMesh);

    this.root.add(this.stageGroup);

    this.ball = new THREE.Mesh(
      new THREE.SphereGeometry(0.55, 18, 14),
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.9, roughness: 0.15 }),
    );
    this.ball.castShadow = true;
    this.root.add(this.ball);
    this.buildChamber(1);
  }

  private buildChamber(chamber: number): void {
    disposeObject3D(this.stageGroup);
    this.magnets = [];
    this.spikes = [];
    this.gate = null;
    this.chamber = chamber;

    const magSpecs: Array<[number, number]> =
      chamber === 1
        ? [[-3, 0], [3, 0], [0, -5]]
        : chamber === 2
          ? [[-3.5, 2], [3.5, -2], [0, -5.2]]
          : chamber === 3
            ? [[-4, -2.5], [0, 3.2], [4, -2.5]]
            : [[-4.5, 3], [-1, -3.5], [3.5, 3], [5, -4]];

    magSpecs.forEach(([mx, mz]) => {
      const grp = new THREE.Group();
      const base = new THREE.Mesh(
        new THREE.CylinderGeometry(0.85, 0.95, 0.9, 16),
        new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 0.4, roughness: 0.35 }),
      );
      base.position.y = 0.45;
      grp.add(base);
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(1.3, 0.06, 8, 24),
        new THREE.MeshStandardMaterial({ color: 0x38bdf8 }),
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.12;
      grp.add(ring);
      grp.position.set(mx, 0, mz);
      this.stageGroup.add(grp);
      this.magnets.push({ x: mx, z: mz, pole: 1, mesh: grp });
    });

    const spikeDefs: Array<[number, number, number, number]> =
      chamber === 1
        ? [[0, 1.5, 1.8, 3.4]]
        : chamber === 2
          ? [[-1.5, -2.2, 1.6, 3.8], [3.2, 3.2, 2.2, 1.6]]
          : chamber === 3
            ? [[-2.5, 1.2, 1.4, 4.4], [2.5, -1.2, 1.4, 4.4]]
            : [[-2.2, 0.5, 1.4, 5.2], [2.2, -0.5, 1.4, 5.2], [6.5, 1.8, 2.2, 1.2]];

    const spikeMat = new THREE.MeshStandardMaterial({ color: 0xf43f5e, emissive: 0xbe123c, emissiveIntensity: 0.7 });
    spikeDefs.forEach(([sx, sz, w, d]) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.85, d), spikeMat);
      m.position.set(sx, 0.42, sz);
      this.stageGroup.add(m);
      this.spikes.push({ x: sx, z: sz, w: w / 2 + 0.45, d: d / 2 + 0.45 });
    });

    if (chamber >= 3) {
      const gm = new THREE.Mesh(
        new THREE.BoxGeometry(0.7, 1.0, 3.0),
        new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xd97706, emissiveIntensity: 0.7 }),
      );
      gm.position.set(0.2, 0.5, 0);
      this.stageGroup.add(gm);
      this.gate = { x: 0.2, z: 0, w: 0.35 + 0.5, d: 1.5 + 0.5, ampZ: 3.6, mesh: gm };
    }

    this.goalX = 7.4;
    this.goalZ = chamber % 2 === 1 ? -5.5 : 5.2;
    this.goalMesh.position.set(this.goalX, 0.15, this.goalZ);
    this.resetBall();
  }

  protected onStartRun(): void {
    this.lives = 5;
    this.flips = 0;
    this.buildChamber(1);
  }

  private resetBall(): void {
    this.bx = -7.4;
    this.bz = this.chamber % 2 === 1 ? 5.2 : -5.2;
    this.vx = 1.6;
    this.vz = this.chamber % 2 === 1 ? -0.9 : 0.9;
    this.magnets.forEach((m, i) => {
      m.pole = i % 2 === 0 ? 1 : -1;
      this.syncMagnetVisual(m);
    });
  }

  private syncMagnetVisual(m: { pole: 1 | -1; mesh: THREE.Group }): void {
    const base = m.mesh.children[0] as THREE.Mesh;
    const mat = base.material as THREE.MeshStandardMaterial;
    const hex = m.pole > 0 ? 0xef4444 : 0x3b82f6;
    mat.color.setHex(hex);
    mat.emissive.setHex(hex);
  }

  public override handleKeyDown(code: string): void {
    if (code >= 'Digit1' && code <= 'Digit4') this.flipMagnet(Number(code.replace('Digit', '')) - 1);
    if (code === 'Space') this.magnets.forEach((_, i) => this.flipMagnet(i));
    if (code === 'KeyR') this.resetBall();
  }

  public override selectTool(toolId: string): void {
    const idx = Number(toolId.replace('m', ''));
    if (!Number.isNaN(idx)) this.flipMagnet(idx);
  }

  public override handleAction(actionId: string): void {
    if (actionId === 'flipAll') this.magnets.forEach((_, i) => this.flipMagnet(i));
  }

  public override handlePointerDown(ndcX: number, ndcY: number): void {
    const hits = this.raycastObjects(ndcX, ndcY, this.magnets.map((m) => m.mesh));
    if (hits.length > 0) {
      const idx = this.magnets.findIndex((m) => hits[0].object === m.mesh || hits[0].object.parent === m.mesh);
      if (idx >= 0) this.flipMagnet(idx);
    }
  }

  private flipMagnet(idx: number): void {
    const m = this.magnets[idx];
    if (!m) return;
    m.pole = m.pole === 1 ? -1 : 1;
    this.flips++;
    this.syncMagnetVisual(m);
    this.ctx.audio.playClick();
    this.particles.burst(m.x, 0.9, m.z, 8, m.pole > 0 ? 0xef4444 : 0x3b82f6, 4);
  }

  protected onStep(dt: number): void {
    for (const m of this.magnets) {
      const dx = m.x - this.bx;
      const dz = m.z - this.bz;
      const d2 = Math.max(2.1, dx * dx + dz * dz);
      const dist = Math.sqrt(d2);
      const force = (m.pole * 26) / d2;
      this.vx += (dx / dist) * force * dt;
      this.vz += (dz / dist) * force * dt;
    }
    this.vx *= 1 - dt * 0.3;
    this.vz *= 1 - dt * 0.3;
    this.bx += this.vx * dt;
    this.bz += this.vz * dt;

    if (this.bx > 9 || this.bx < -9) {
      this.bx = THREE.MathUtils.clamp(this.bx, -9, 9);
      this.vx *= -0.82;
    }
    if (this.bz > 7 || this.bz < -7) {
      this.bz = THREE.MathUtils.clamp(this.bz, -7, 7);
      this.vz *= -0.82;
    }

    if (this.gate) {
      this.gate.z = Math.sin(this.elapsedRun * 1.9) * this.gate.ampZ;
      this.gate.mesh.position.z = this.gate.z;
      if (Math.abs(this.bx - this.gate.x) < this.gate.w && Math.abs(this.bz - this.gate.z) < this.gate.d) {
        this.vx *= -1.05;
        this.bx = this.bx < this.gate.x ? this.gate.x - this.gate.w - 0.08 : this.gate.x + this.gate.w + 0.08;
        this.ctx.audio.playJump();
      }
    }

    const hitSpike = this.spikes.some((s) => Math.abs(this.bx - s.x) < s.w && Math.abs(this.bz - s.z) < s.d);
    if (hitSpike) {
      this.lives--;
      this.trauma = 0.7;
      this.ctx.audio.playCrash(0.6);
      this.particles.burst(this.bx, 0.7, this.bz, 16, 0xf43f5e, 7);
      if (this.lives <= 0) {
        this.triggerFinish(false, 'Core Shattered on Laser Spikes!', [
          { label: 'Chamber', value: `${this.chamber}/4` },
          { label: 'Flips', value: `${this.flips}` },
          { label: 'Score', value: `${this.score}` },
        ]);
        return;
      }
      this.resetBall();
    }

    if (Math.hypot(this.bx - this.goalX, this.bz - this.goalZ) < 1.3) {
      this.addScore(Math.max(180, 480 - this.flips * 8));
      this.ctx.audio.playWin();
      this.particles.burst(this.goalX, 0.8, this.goalZ, 18, 0x22c55e, 7);
      if (this.chamber >= 4) {
        this.triggerFinish(true, 'Grand Magnet Master!', [
          { label: 'Chambers', value: '4/4' },
          { label: 'Balls Left', value: `${this.lives}/5` },
          { label: 'Score', value: `${this.score}` },
        ]);
        return;
      }
      this.buildChamber(this.chamber + 1);
    }

    this.ball.position.set(this.bx, 0.55, this.bz);
    this.dampCamera(0, 14.5, 15.5, 0, 0, 0, dt, 6);
  }

  public getHudSnapshot(): HudSnapshot {
    return {
      score: this.score,
      best: Math.max(this.ctx.bestScore, this.score),
      primaryLabel: 'Chamber',
      primaryValue: `${this.chamber}/4`,
      secondaryLabel: 'Balls',
      secondaryValue: `${this.lives}/5`,
      tertiaryLabel: 'Flips',
      tertiaryValue: `${this.flips}`,
      healthPct: Math.round((this.lives / 5) * 100),
      statusBanner: 'Avoid Red Spike Walls! Click Magnets (1-4) to Steer Ball to Green Goal',
      tools: this.magnets.map((m, i) => ({
        id: `m${i}`,
        label: `Magnet ${i + 1}`,
        keyHint: `${i + 1}`,
        badgeText: m.pole > 0 ? '+ Attract' : '- Repel',
        roleHint: 'Toggle Pole',
        active: m.pole > 0,
      })),
      actions: [{ id: 'flipAll', label: 'Flip All', keyHint: 'Space', primary: true }],
    };
  }
}

// ============================================================================
// 07. Micro Golf Worlds — 4 Course Holes w/ Sand, Water & Moving Windmill
// ============================================================================
export class MicroGolfWorldsGame extends BaseThreeGame {
  public readonly id: GameId = 'micro-golf-worlds';
  private courseGroup = new THREE.Group();
  private ball!: THREE.Mesh;
  private aimArrow!: THREE.Mesh;
  private cupMesh!: THREE.Mesh;
  private flagPole!: THREE.Mesh;
  private movingGateMesh: THREE.Mesh | null = null;
  private bx = 0;
  private bz = 6.8;
  private lastSafeX = 0;
  private lastSafeZ = 6.8;
  private vx = 0;
  private vz = 0;
  private aimAngle = 0;
  private power = 65;
  private strokes = 0;
  private totalStrokes = 0;
  private holeIdx = 0;
  private rolling = false;

  protected setupScene(): void {
    this.setupAtmosphere(0x86efac, 30, 90, { skyColor: 0xe0f2fe, groundColor: 0x166534 });
    const green = new THREE.Mesh(
      new THREE.BoxGeometry(10, 0.5, 18),
      new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.78 }),
    );
    green.position.y = -0.25;
    green.receiveShadow = true;
    this.root.add(green);

    const railMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.45 });
    for (const sx of [-5.2, 5.2]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.7, 18.4), railMat);
      rail.position.set(sx, 0.35, 0);
      this.root.add(rail);
    }
    for (const sz of [-9.2, 9.2]) {
      const end = new THREE.Mesh(new THREE.BoxGeometry(10.8, 0.7, 0.4), railMat);
      end.position.set(0, 0.35, sz);
      this.root.add(end);
    }

    this.cupMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.62, 0.62, 0.08, 18),
      new THREE.MeshStandardMaterial({ color: 0x0f172a }),
    );
    this.flagPole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.05, 0.05, 2.4, 8),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc }),
    );
    this.root.add(this.cupMesh, this.flagPole, this.courseGroup);

    this.ball = new THREE.Mesh(
      new THREE.SphereGeometry(0.28, 14, 12),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.25 }),
    );
    this.root.add(this.ball);

    this.aimArrow = new THREE.Mesh(
      new THREE.ConeGeometry(0.22, 1.2, 8),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xeab308, emissiveIntensity: 0.6 }),
    );
    this.aimArrow.rotation.x = -Math.PI / 2;
    this.root.add(this.aimArrow);

    this.setupHole(0);
  }

  protected onStartRun(): void {
    this.totalStrokes = 0;
    this.setupHole(0);
  }

  private setupHole(idx: number): void {
    disposeObject3D(this.courseGroup);
    this.movingGateMesh = null;
    this.holeIdx = idx;
    const spec = GOLF_HOLE_SPECS[idx];

    this.bx = spec.start[0];
    this.bz = spec.start[1];
    this.lastSafeX = this.bx;
    this.lastSafeZ = this.bz;
    this.vx = 0;
    this.vz = 0;
    this.strokes = 0;
    this.rolling = false;
    this.aimAngle = Math.atan2(-(spec.cup[0] - this.bx), -(spec.cup[1] - this.bz));

    this.cupMesh.position.set(spec.cup[0], 0.02, spec.cup[1]);
    this.flagPole.position.set(spec.cup[0], 1.2, spec.cup[1]);

    const wallMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.5 });
    spec.walls.forEach((w) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w.w, 0.75, w.d), wallMat);
      m.position.set(w.x, 0.37, w.z);
      this.courseGroup.add(m);
    });

    const sandMat = new THREE.MeshStandardMaterial({ color: 0xfde68a, roughness: 0.95 });
    spec.sands.forEach((s) => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(s.r, s.r, 0.05, 18), sandMat);
      m.position.set(s.x, 0.025, s.z);
      this.courseGroup.add(m);
    });

    const waterMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, emissive: 0x0369a1, emissiveIntensity: 0.35, roughness: 0.15 });
    spec.waters.forEach((wt) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(wt.w, 0.06, wt.d), waterMat);
      m.position.set(wt.x, 0.03, wt.z);
      this.courseGroup.add(m);
    });

    if (spec.movingGate) {
      this.movingGateMesh = new THREE.Mesh(
        new THREE.BoxGeometry(spec.movingGate.w, 0.85, spec.movingGate.d),
        new THREE.MeshStandardMaterial({ color: 0xf97316, emissive: 0xea580c, emissiveIntensity: 0.45 }),
      );
      this.movingGateMesh.position.set(spec.movingGate.x, 0.42, spec.movingGate.z);
      this.courseGroup.add(this.movingGateMesh);
    }
  }

  public override handleKeyDown(code: string): void {
    if (code === 'Space') this.putt();
  }

  public override handleAction(actionId: string): void {
    if (actionId === 'putt') this.putt();
  }

  public override handlePointerDown(ndcX: number, ndcY: number): void {
    const pt = this.raycastFloor(ndcX, ndcY, 0);
    if (!pt || this.rolling) return;
    this.aimAngle = Math.atan2(-(pt.x - this.bx), -(pt.z - this.bz));
    this.putt();
  }

  private putt(): void {
    if (this.rolling) return;
    const spec = GOLF_HOLE_SPECS[this.holeIdx];
    if (this.strokes >= spec.maxStrokes) return;
    this.lastSafeX = this.bx;
    this.lastSafeZ = this.bz;
    const spd = 6 + (this.power / 100) * 16.5;
    this.vx = -Math.sin(this.aimAngle) * spd;
    this.vz = -Math.cos(this.aimAngle) * spd;
    this.strokes++;
    this.totalStrokes++;
    this.rolling = true;
    this.ctx.audio.playClick();
  }

  private collideBox(x: number, z: number, w: number, d: number): void {
    const hw = w / 2 + 0.28;
    const hd = d / 2 + 0.28;
    const dx = this.bx - x;
    const dz = this.bz - z;
    if (Math.abs(dx) < hw && Math.abs(dz) < hd) {
      const penX = hw - Math.abs(dx);
      const penZ = hd - Math.abs(dz);
      if (penX < penZ) {
        const nx = dx >= 0 ? 1 : -1;
        this.bx = x + nx * hw;
        const r = reflectVelocity2D(this.vx, this.vz, nx, 0, 0.84);
        this.vx = r.vx;
        this.vz = r.vz;
      } else {
        const nz = dz >= 0 ? 1 : -1;
        this.bz = z + nz * hd;
        const r = reflectVelocity2D(this.vx, this.vz, 0, nz, 0.84);
        this.vx = r.vx;
        this.vz = r.vz;
      }
      this.ctx.audio.playClick();
    }
  }

  protected onStep(dt: number): void {
    const spec = GOLF_HOLE_SPECS[this.holeIdx];
    let gateX = spec.movingGate ? spec.movingGate.x : 0;
    if (spec.movingGate && this.movingGateMesh) {
      gateX = spec.movingGate.x + Math.sin(this.elapsedRun * spec.movingGate.speed) * spec.movingGate.ampX;
      this.movingGateMesh.position.x = gateX;
    }

    if (!this.rolling) {
      const turn = (this.ctx.input.isHeld('KeyA') || this.ctx.input.isHeld('ArrowLeft') ? 1 : 0) -
        (this.ctx.input.isHeld('KeyD') || this.ctx.input.isHeld('ArrowRight') ? 1 : 0);
      const pwr = (this.ctx.input.isHeld('KeyW') || this.ctx.input.isHeld('ArrowUp') ? 1 : 0) -
        (this.ctx.input.isHeld('KeyS') || this.ctx.input.isHeld('ArrowDown') ? 1 : 0);
      this.aimAngle += turn * 1.9 * dt;
      this.power = THREE.MathUtils.clamp(this.power + pwr * 55 * dt, 15, 100);
    } else {
      this.bx += this.vx * dt;
      this.bz += this.vz * dt;
      const inSand = spec.sands.some((s) => Math.hypot(this.bx - s.x, this.bz - s.z) < s.r);
      const drag = inSand ? 4.8 : 1.25;
      this.vx *= Math.max(0, 1 - dt * drag);
      this.vz *= Math.max(0, 1 - dt * drag);

      if (this.bx > 4.7 || this.bx < -4.7) {
        const res = reflectVelocity2D(this.vx, this.vz, this.bx > 0 ? -1 : 1, 0, 0.84);
        this.vx = res.vx;
        this.vz = res.vz;
        this.bx = THREE.MathUtils.clamp(this.bx, -4.7, 4.7);
      }
      if (this.bz > 8.7 || this.bz < -8.7) {
        const res = reflectVelocity2D(this.vx, this.vz, 0, this.bz > 0 ? -1 : 1, 0.84);
        this.vx = res.vx;
        this.vz = res.vz;
        this.bz = THREE.MathUtils.clamp(this.bz, -8.7, 8.7);
      }

      spec.walls.forEach((w) => this.collideBox(w.x, w.z, w.w, w.d));
      if (spec.movingGate) this.collideBox(gateX, spec.movingGate.z, spec.movingGate.w, spec.movingGate.d);

      // Water hazard drop & stroke penalty
      const inWater = spec.waters.some(
        (wt) => Math.abs(this.bx - wt.x) < wt.w / 2 && Math.abs(this.bz - wt.z) < wt.d / 2,
      );
      if (inWater) {
        this.particles.burst(this.bx, 0.4, this.bz, 14, 0x38bdf8, 5);
        this.ctx.audio.playHurt();
        this.bx = this.lastSafeX;
        this.bz = this.lastSafeZ;
        this.vx = 0;
        this.vz = 0;
        this.rolling = false;
        this.strokes++;
        this.totalStrokes++;
        if (this.strokes >= spec.maxStrokes) {
          this.triggerFinish(false, `Water Penalty — Max Strokes on Hole ${spec.hole}`, [
            { label: 'Hole', value: `${spec.hole}/${GOLF_HOLE_SPECS.length}` },
            { label: 'Strokes', value: `${this.strokes}/${spec.maxStrokes}` },
            { label: 'Score', value: `${this.score}` },
          ]);
          return;
        }
      }

      // Cup sink
      if (Math.hypot(this.bx - spec.cup[0], this.bz - spec.cup[1]) < 0.72) {
        const rating = computeGolfParRating(this.strokes, spec.par);
        this.addScore(rating.score);
        this.ctx.audio.playWin();
        this.particles.burst(spec.cup[0], 0.5, spec.cup[1], 18, 0xfacc15, 6);
        if (this.holeIdx + 1 >= GOLF_HOLE_SPECS.length) {
          this.triggerFinish(true, `${rating.label} — Tour Complete!`, [
            { label: 'Holes', value: `${GOLF_HOLE_SPECS.length}/${GOLF_HOLE_SPECS.length}` },
            { label: 'Total Strokes', value: `${this.totalStrokes}` },
            { label: 'Score', value: `${this.score}` },
          ]);
          return;
        }
        this.setupHole(this.holeIdx + 1);
        return;
      }

      if (Math.hypot(this.vx, this.vz) < 0.25) {
        this.vx = 0;
        this.vz = 0;
        this.rolling = false;
        if (this.strokes >= spec.maxStrokes) {
          this.triggerFinish(false, `Out of Strokes on Hole ${spec.hole}!`, [
            { label: 'Hole', value: `${spec.hole}/${GOLF_HOLE_SPECS.length}` },
            { label: 'Max', value: `${spec.maxStrokes}` },
            { label: 'Score', value: `${this.score}` },
          ]);
          return;
        }
      }
    }

    this.ball.position.set(this.bx, 0.28, this.bz);
    this.aimArrow.visible = !this.rolling;
    this.aimArrow.position.set(this.bx - Math.sin(this.aimAngle) * 1.2, 0.35, this.bz - Math.cos(this.aimAngle) * 1.2);
    this.aimArrow.rotation.y = this.aimAngle;
    this.dampCamera(0, 14.5, 12.5, 0, 0, -1, dt, 6);
  }

  public getHudSnapshot(): HudSnapshot {
    const spec = GOLF_HOLE_SPECS[this.holeIdx];
    return {
      score: this.score,
      best: Math.max(this.ctx.bestScore, this.score),
      primaryLabel: `Hole ${spec.hole}/${GOLF_HOLE_SPECS.length}`,
      primaryValue: `Par ${spec.par}`,
      secondaryLabel: 'Strokes',
      secondaryValue: `${this.strokes}/${spec.maxStrokes}`,
      tertiaryLabel: 'Power',
      tertiaryValue: `${Math.round(this.power)}%`,
      energyPct: Math.round(this.power),
      statusBanner: `${spec.name} · Avoid Water & Sand · A/D Aim · Space Putt`,
      actions: [{ id: 'putt', label: 'Putt Ball', keyHint: 'Space', primary: true, disabled: this.rolling }],
    };
  }
}

// ============================================================================
// 08. Pinball Planet — 3 Cosmic Waves, True Drain & Drop-Target Multipliers
// ============================================================================
export class PinballPlanetGame extends BaseThreeGame {
  public readonly id: GameId = 'pinball-planet';
  private ball!: THREE.Mesh;
  private leftFlip!: THREE.Group;
  private rightFlip!: THREE.Group;
  private spinnerBar!: THREE.Mesh;
  private bumpers: Array<{ x: number; z: number; mesh: THREE.Mesh }> = [];
  private targets: Array<{ x: number; z: number; down: boolean; mesh: THREE.Mesh }> = [];
  private bx = 0;
  private bz = -2;
  private vx = 4;
  private vz = 6;
  private ballsLeft = 3;
  private wave = 1;
  private mult = 1;
  private readonly waveGoals = [1000, 2400, 4200];

  protected setupScene(): void {
    this.setupAtmosphere(0x1e1b4b, 26, 75, { skyColor: 0xf43f5e, groundColor: 0x0f172a });
    const table = new THREE.Mesh(
      new THREE.BoxGeometry(10.5, 0.6, 16),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.4, metalness: 0.5 }),
    );
    table.position.y = -0.3;
    this.root.add(table);

    const railMat = new THREE.MeshStandardMaterial({ color: 0xf43f5e, emissive: 0xbe123c, emissiveIntensity: 0.45 });
    for (const sx of [-5.2, 5.2]) {
      const r = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.8, 16), railMat);
      r.position.set(sx, 0.4, 0);
      this.root.add(r);
    }
    const topWall = new THREE.Mesh(new THREE.BoxGeometry(10.8, 0.8, 0.45), railMat);
    topWall.position.set(0, 0.4, -8);
    this.root.add(topWall);

    // Side slanted guide rails funneling toward flippers (real drain gap in center!)
    for (const [gx, rotY] of [[-4.0, -0.55], [4.0, 0.55]] as const) {
      const g = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.5, 0.35), railMat);
      g.position.set(gx, 0.25, 4.9);
      g.rotation.y = rotY;
      this.root.add(g);
    }

    this.bumpers = [];
    const bPos: Array<[number, number, number]> = [[-2.3, -4.4, 0xfacc15], [2.3, -4.4, 0x38bdf8], [0, -2.0, 0xf43f5e]];
    bPos.forEach(([x, z, hex]) => {
      const m = new THREE.Mesh(
        new THREE.CylinderGeometry(0.9, 1.0, 0.6, 16),
        new THREE.MeshStandardMaterial({ color: hex, emissive: hex, emissiveIntensity: 0.65 }),
      );
      m.position.set(x, 0.3, z);
      this.root.add(m);
      this.bumpers.push({ x, z, mesh: m });
    });

    // 3 Drop Targets for 2x / 3x multiplier
    this.targets = [];
    [[-4.2, -2.0], [4.2, -2.0], [0, -6.4]].forEach(([tx, tz]) => {
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(0.9, 0.7, 0.45),
        new THREE.MeshStandardMaterial({ color: 0x22d3ee, emissive: 0x06b6d4, emissiveIntensity: 0.85 }),
      );
      m.position.set(tx, 0.35, tz);
      this.root.add(m);
      this.targets.push({ x: tx, z: tz, down: false, mesh: m });
    });

    this.spinnerBar = new THREE.Mesh(
      new THREE.BoxGeometry(2.4, 0.45, 0.32),
      new THREE.MeshStandardMaterial({ color: 0xa855f7, emissive: 0x9333ea, emissiveIntensity: 0.8 }),
    );
    this.spinnerBar.position.set(0, 0.25, 0.8);
    this.root.add(this.spinnerBar);

    const mkFlipper = (dir: number) => {
      const grp = new THREE.Group();
      const arm = new THREE.Mesh(
        new THREE.BoxGeometry(2.35, 0.42, 0.46),
        new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xd97706, emissiveIntensity: 0.55 }),
      );
      arm.position.x = dir * 1.12;
      grp.add(arm);
      return grp;
    };
    this.leftFlip = mkFlipper(1);
    this.leftFlip.position.set(-2.95, 0.25, 5.8);
    this.rightFlip = mkFlipper(-1);
    this.rightFlip.position.set(2.95, 0.25, 5.8);
    this.root.add(this.leftFlip, this.rightFlip);

    this.ball = new THREE.Mesh(
      new THREE.SphereGeometry(0.35, 16, 14),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, metalness: 0.92, roughness: 0.1 }),
    );
    this.root.add(this.ball);
  }

  protected onStartRun(): void {
    this.ballsLeft = 3;
    this.wave = 1;
    this.mult = 1;
    this.targets.forEach((t) => {
      t.down = false;
      t.mesh.visible = true;
    });
    this.launchBall();
  }

  private launchBall(): void {
    this.bx = (Math.random() - 0.5) * 3.5;
    this.bz = -6.2;
    this.vx = (Math.random() - 0.5) * 8;
    this.vz = 5.5 + this.wave * 0.9;
  }

  public override handleKeyDown(code: string): void {
    if (code === 'Space') {
      this.vz -= 4.5;
      this.vx += (Math.random() - 0.5) * 4;
      this.ctx.audio.playJump();
    }
  }

  public override handleAction(actionId: string): void {
    if (actionId === 'plunger') {
      this.vz -= 4.5;
      this.ctx.audio.playJump();
    }
  }

  protected onStep(dt: number): void {
    const leftUp = this.ctx.input.isHeld('KeyA') || this.ctx.input.isHeld('ArrowLeft');
    const rightUp = this.ctx.input.isHeld('KeyD') || this.ctx.input.isHeld('ArrowRight');
    this.leftFlip.rotation.y = leftUp ? 0.58 : -0.35;
    this.rightFlip.rotation.y = rightUp ? -0.58 : 0.35;

    this.spinnerBar.visible = this.wave >= 2;
    if (this.wave >= 2) {
      this.spinnerBar.rotation.y += dt * (2.2 + this.wave * 1.1);
      if (Math.hypot(this.bx, this.bz - 0.8) < 1.25) {
        const res = reflectVelocity2D(this.vx, this.vz, this.bx, this.bz - 0.8, 1.1);
        this.vx = res.vx;
        this.vz = res.vz;
        this.ctx.audio.playClick();
      }
    }

    this.vz += (11.5 + this.wave * 1.2) * dt;
    this.bx += this.vx * dt;
    this.bz += this.vz * dt;

    if (this.bx > 4.65 || this.bx < -4.65) {
      this.bx = THREE.MathUtils.clamp(this.bx, -4.65, 4.65);
      this.vx *= -0.88;
    }
    if (this.bz < -7.4) {
      this.bz = -7.4;
      this.vz = Math.abs(this.vz) * 0.92;
    }

    // Slanted apron funnel deflecting balls down toward flipper center
    if (this.bz > 4.3 && this.bz < 5.6 && Math.abs(this.bx) > 3.1) {
      this.vx += (this.bx < 0 ? 1 : -1) * 18 * dt;
    }

    for (const b of this.bumpers) {
      const dx = this.bx - b.x;
      const dz = this.bz - b.z;
      const d = Math.hypot(dx, dz);
      if (d < 1.25 && d > 0.001) {
        const nx = dx / d;
        const nz = dz / d;
        this.bx = b.x + nx * 1.28;
        this.bz = b.z + nz * 1.28;
        this.vx = nx * (13 + this.wave);
        this.vz = nz * (13 + this.wave);
        this.addScore(100 * this.mult);
        this.ctx.audio.playPickup();
        this.particles.burst(b.x, 0.7, b.z, 10, 0xfacc15, 6);
      }
    }

    for (const t of this.targets) {
      if (!t.down && Math.hypot(this.bx - t.x, this.bz - t.z) < 0.85) {
        t.down = true;
        t.mesh.visible = false;
        this.addScore(150 * this.mult);
        this.ctx.audio.playPickup();
        if (this.targets.every((tg) => tg.down)) {
          this.mult = Math.min(3, this.mult + 1);
          this.addScore(300);
          this.ctx.audio.playWin();
          this.targets.forEach((tg) => {
            tg.down = false;
            tg.mesh.visible = true;
          });
        }
      }
    }

    // Strict active flipper hit only — NO free floor drain bounce!
    if (this.bz > 5.05 && this.bz < 6.45 && this.vz > 0) {
      if ((this.bx < -0.25 && this.bx > -3.1 && leftUp) || (this.bx > 0.25 && this.bx < 3.1 && rightUp)) {
        this.vz = -(16.5 + this.wave * 0.8);
        this.vx += (this.bx < 0 ? 1 : -1) * 3.5 + (Math.random() - 0.5) * 5;
        this.addScore(50 * this.mult);
        this.ctx.audio.playJump();
      }
    }

    // Check wave progression
    if (this.wave < 3 && this.score >= this.waveGoals[this.wave - 1]) {
      this.wave++;
      this.ctx.audio.playWin();
      this.particles.burst(0, 1, 0, 22, 0x38bdf8, 8);
    }
    if (this.score >= this.waveGoals[2]) {
      this.triggerFinish(true, 'Cosmic Pinball Champion!', [
        { label: 'Final Score', value: `${this.score}` },
        { label: 'Multiplier', value: `${this.mult}x` },
        { label: 'Balls Left', value: `${this.ballsLeft}` },
      ]);
      return;
    }

    if (this.bz > 8.2) {
      this.ballsLeft--;
      this.mult = 1;
      if (this.ballsLeft <= 0) {
        this.triggerFinish(false, 'All Balls Drained!', [
          { label: 'Final Score', value: `${this.score}` },
          { label: 'Wave Reached', value: `${this.wave}/3` },
          { label: 'Target', value: `${this.waveGoals[this.wave - 1]}` },
        ]);
        return;
      }
      this.ctx.audio.playHurt();
      this.launchBall();
    }

    this.ball.position.set(this.bx, 0.36, this.bz);
    this.dampCamera(0, 14.5, 13, 0, 0, 0, dt, 6);
  }

  public getHudSnapshot(): HudSnapshot {
    const goal = this.waveGoals[this.wave - 1];
    return {
      score: this.score,
      best: Math.max(this.ctx.bestScore, this.score),
      primaryLabel: `Wave ${this.wave}/3`,
      primaryValue: `${this.score}/${goal}`,
      secondaryLabel: 'Balls / Mult',
      secondaryValue: `${this.ballsLeft} · ${this.mult}x`,
      tertiaryLabel: 'Drop Targets',
      tertiaryValue: `${this.targets.filter((t) => t.down).length}/3`,
      statusBanner: 'Only Raised Flippers [A / D] Save Drain · Hit Cyan Targets for 3x',
      actions: [{ id: 'plunger', label: 'Table Nudge', keyHint: 'Space', primary: true }],
    };
  }
}

// ============================================================================
// 09. Cannonball Architect — 3 Stages, Blast Shield Walls, Rotatable Plates & 5 Ammo Cap
// ============================================================================
export class CannonballArchitectGame extends BaseThreeGame {
  public readonly id: GameId = 'cannonball-architect';
  private stageGroup = new THREE.Group();
  private reflectors: Array<{ x: number; z: number; angle: number; mesh: THREE.Mesh }> = [];
  private blockers: Array<{ x: number; z: number; w: number; d: number }> = [];
  private targets: Array<{ x: number; z: number; baseZ: number; ampZ: number; hit: boolean; mesh: THREE.Mesh }> = [];
  private ball!: THREE.Mesh;
  private cannon!: THREE.Mesh;
  private bx = -8;
  private bz = 5;
  private vx = 0;
  private vz = 0;
  private shotFlight = 0;
  private aim = 0.2;
  private firing = false;
  private shotsLeft = 5;
  private stage = 1;

  protected setupScene(): void {
    this.setupAtmosphere(0x1e293b, 30, 90, { skyColor: 0xfbbf24, groundColor: 0x0f172a });
    const tex = createGridFloorTexture('#0f172a', '#334155', '#f59e0b', this.ctx.renderer, 9);
    const deck = new THREE.Mesh(
      new THREE.BoxGeometry(20, 0.5, 16),
      new THREE.MeshStandardMaterial({ map: tex, color: 0xffffff, roughness: 0.7 }),
    );
    deck.position.y = -0.25;
    this.root.add(deck);

    this.cannon = new THREE.Mesh(
      new THREE.CylinderGeometry(0.45, 0.6, 1.8, 12),
      new THREE.MeshStandardMaterial({ color: 0xf59e0b, metalness: 0.7, roughness: 0.3 }),
    );
    this.cannon.rotation.z = Math.PI / 2;
    this.cannon.position.set(-8, 0.55, 5);
    this.root.add(this.cannon, this.stageGroup);

    this.ball = new THREE.Mesh(
      new THREE.SphereGeometry(0.38, 14, 12),
      new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xf59e0b, emissiveIntensity: 0.6 }),
    );
    this.ball.visible = false;
    this.root.add(this.ball);
    this.buildStage(1);
  }

  private buildStage(stage: number): void {
    disposeObject3D(this.stageGroup);
    this.reflectors.forEach((r) => {
      this.root.remove(r.mesh);
      r.mesh.geometry.dispose();
    });
    this.reflectors = [];
    this.blockers = [];
    this.targets = [];
    this.stage = stage;
    this.shotsLeft = 5;
    this.firing = false;
    this.ball.visible = false;

    const targetDefs: Array<[number, number, number]> =
      stage === 1
        ? [[-1, -5, 0], [6.5, -5, 0], [7, 4, 0]]
        : stage === 2
          ? [[2, -5.5, 0], [7.5, -2.5, 0], [6.5, 5, 0]]
          : [[1.5, -5.5, 1.4], [7.5, 0, 2.5], [6.5, 5, 0]];

    targetDefs.forEach(([tx, tz, ampZ]) => {
      const m = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.75, 0),
        new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xdc2626, emissiveIntensity: 0.8 }),
      );
      m.position.set(tx, 0.85, tz);
      this.stageGroup.add(m);
      this.targets.push({ x: tx, z: tz, baseZ: tz, ampZ, hit: false, mesh: m });
    });

    const wallMat = new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.6, roughness: 0.35 });
    const blockerDefs: Array<[number, number, number, number]> =
      stage === 1
        ? [[-2.5, 0.5, 1.0, 5.5]]
        : stage === 2
          ? [[-2.0, 0.8, 1.0, 7.0], [4.5, -1.5, 1.0, 5.5]]
          : [[-2.5, 0, 1.1, 8.2], [4.2, 2.0, 1.1, 6.0]];

    blockerDefs.forEach(([bx, bz, w, d]) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, 1.4, d), wallMat);
      m.position.set(bx, 0.7, bz);
      this.stageGroup.add(m);
      this.blockers.push({ x: bx, z: bz, w: w / 2 + 0.38, d: d / 2 + 0.38 });
    });
  }

  protected onStartRun(): void {
    this.buildStage(1);
  }

  public override handlePointerDown(ndcX: number, ndcY: number): void {
    if (this.firing) return;
    // Click existing reflector to rotate it 30 deg!
    const existingHits = this.raycastObjects(ndcX, ndcY, this.reflectors.map((r) => r.mesh));
    if (existingHits.length > 0) {
      const r = this.reflectors.find((rf) => rf.mesh === existingHits[0].object);
      if (r) {
        r.angle += Math.PI / 6;
        r.mesh.rotation.y = r.angle;
        this.ctx.audio.playClick();
        return;
      }
    }

    const pt = this.raycastFloor(ndcX, ndcY, 0);
    if (!pt || this.reflectors.length >= 4) return;
    const m = new THREE.Mesh(
      new THREE.BoxGeometry(2.8, 0.9, 0.35),
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.45 }),
    );
    const angle = Math.PI / 4;
    m.rotation.y = angle;
    m.position.set(THREE.MathUtils.clamp(pt.x, -7, 8), 0.45, THREE.MathUtils.clamp(pt.z, -6, 6));
    this.root.add(m);
    this.reflectors.push({ x: m.position.x, z: m.position.z, angle, mesh: m });
    this.ctx.audio.playClick();
  }

  public override handleKeyDown(code: string): void {
    if (code === 'Space') this.fire();
    if (code === 'KeyQ') this.aim -= 0.12;
    if (code === 'KeyE') this.aim += 0.12;
    if (code === 'KeyR') this.rotateLastPlate();
  }

  public override handleAction(actionId: string): void {
    if (actionId === 'fire') this.fire();
    if (actionId === 'aimLeft') this.aim -= 0.14;
    if (actionId === 'aimRight') this.aim += 0.14;
    if (actionId === 'rotate') this.rotateLastPlate();
  }

  private rotateLastPlate(): void {
    const r = this.reflectors[this.reflectors.length - 1];
    if (!r || this.firing) return;
    r.angle += Math.PI / 6;
    r.mesh.rotation.y = r.angle;
    this.ctx.audio.playClick();
  }

  private fire(): void {
    if (this.firing || this.shotsLeft <= 0) return;
    this.shotsLeft--;
    this.shotFlight = 0;
    this.firing = true;
    this.bx = -7.5;
    this.bz = 5;
    this.vx = Math.cos(this.aim) * 16;
    this.vz = -Math.sin(this.aim) * 16;
    this.ball.visible = true;
    this.ctx.audio.playCrash(0.4);
  }

  protected onStep(dt: number): void {
    this.cannon.rotation.y = this.aim;
    this.targets.forEach((t, idx) => {
      t.mesh.rotation.y += dt * 2.5;
      if (t.ampZ > 0) {
        t.z = t.baseZ + Math.sin(this.elapsedRun * 2.1 + idx) * t.ampZ;
        t.mesh.position.z = t.z;
      }
    });

    if (this.firing) {
      this.shotFlight += dt;
      this.bx += this.vx * dt;
      this.bz += this.vz * dt;
      if (this.bx > 9.5 || this.bx < -9.5) this.vx *= -1;
      if (this.bz > 7.5 || this.bz < -7.5) this.vz *= -1;
      this.bx = THREE.MathUtils.clamp(this.bx, -9.5, 9.5);
      this.bz = THREE.MathUtils.clamp(this.bz, -7.5, 7.5);

      // Armored steel shield wall bounces (or absorbs energy)
      for (const blk of this.blockers) {
        if (Math.abs(this.bx - blk.x) < blk.w && Math.abs(this.bz - blk.z) < blk.d) {
          const penX = blk.w - Math.abs(this.bx - blk.x);
          const penZ = blk.d - Math.abs(this.bz - blk.z);
          if (penX < penZ) this.vx *= -0.85;
          else this.vz *= -0.85;
          this.ctx.audio.playCrash(0.3);
        }
      }

      for (const r of this.reflectors) {
        if (Math.hypot(this.bx - r.x, this.bz - r.z) < 1.35) {
          const nx = -Math.sin(r.angle);
          const nz = Math.cos(r.angle);
          const res = reflectVelocity2D(this.vx, this.vz, nx, nz, 1.0);
          this.vx = res.vx;
          this.vz = res.vz;
          this.bx += nx * 0.25;
          this.bz += nz * 0.25;
          this.ctx.audio.playJump();
        }
      }

      for (const t of this.targets) {
        if (!t.hit && Math.hypot(this.bx - t.x, this.bz - t.z) < 1.2) {
          t.hit = true;
          t.mesh.visible = false;
          this.addScore(300);
          this.ctx.audio.playWin();
          this.particles.burst(t.x, 0.9, t.z, 18, 0xef4444, 7);
        }
      }

      if (this.targets.every((t) => t.hit)) {
        this.addScore(this.shotsLeft * 120);
        if (this.stage >= 3) {
          this.triggerFinish(true, 'Master Ballistics Architect!', [
            { label: 'Stages', value: '3/3' },
            { label: 'Ammo Bonus', value: `${this.shotsLeft * 120}` },
            { label: 'Score', value: `${this.score}` },
          ]);
          return;
        }
        this.buildStage(this.stage + 1);
        return;
      }

      if (this.shotFlight > 3.6) {
        this.firing = false;
        this.ball.visible = false;
        if (this.shotsLeft <= 0) {
          this.triggerFinish(false, 'Out of Cannonballs!', [
            { label: 'Stage', value: `${this.stage}/3` },
            { label: 'Targets Left', value: `${this.targets.filter((t) => !t.hit).length}` },
            { label: 'Score', value: `${this.score}` },
          ]);
          return;
        }
      }
      this.ball.position.set(this.bx, 0.5, this.bz);
    }

    this.dampCamera(0, 15.5, 13.5, 0, 0, 0, dt, 6);
  }

  public getHudSnapshot(): HudSnapshot {
    const remaining = this.targets.filter((t) => !t.hit).length;
    return {
      score: this.score,
      best: Math.max(this.ctx.bestScore, this.score),
      primaryLabel: `Stage ${this.stage}/3`,
      primaryValue: `${remaining} Left`,
      secondaryLabel: 'Plates',
      secondaryValue: `${this.reflectors.length}/4`,
      tertiaryLabel: 'Ammo',
      tertiaryValue: `${this.shotsLeft}/5`,
      statusBanner: 'Click Deck to Place Plate · Click Plate or [R] Rotate · [Space] Fire',
      actions: [
        { id: 'aimLeft', label: 'Aim Left [Q]', keyHint: 'Q' },
        { id: 'aimRight', label: 'Aim Right [E]', keyHint: 'E' },
        { id: 'rotate', label: 'Rotate Plate', keyHint: 'R', disabled: this.reflectors.length === 0 || this.firing },
        { id: 'fire', label: 'Fire Cannon', keyHint: 'Space', primary: true, disabled: this.firing },
      ],
    };
  }
}

// ============================================================================
// 10. Balance Bistro — 3 Courses, Fan Gusts & Stable Zone Serve-Lock
// ============================================================================
export class BalanceBistroGame extends BaseThreeGame {
  public readonly id: GameId = 'balance-bistro';
  private trayGroup!: THREE.Group;
  private dishes: Array<{ x: number; z: number; vx: number; vz: number; stackH: number; mesh: THREE.Group }> = [];
  private tiltX = 0;
  private tiltZ = 0;
  private course = 1;
  private courseTarget = 4;
  private courseServed = 0;
  private totalServed = 0;
  private stableHold = 0;
  private gustTimer = 4.0;
  private gustDir = 0;
  private timeLeft = 65;

  protected setupScene(): void {
    this.setupAtmosphere(0x1f1629, 24, 70, { skyColor: 0xfb923c, groundColor: 0x312e81 });
    const ped = new THREE.Mesh(
      new THREE.CylinderGeometry(0.4, 0.65, 2.2, 12),
      new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.7, roughness: 0.25 }),
    );
    ped.position.y = -1.1;
    this.root.add(ped);

    this.trayGroup = new THREE.Group();
    const platter = new THREE.Mesh(
      new THREE.CylinderGeometry(4.4, 4.1, 0.28, 28),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.25, metalness: 0.3 }),
    );
    const centerRing = new THREE.Mesh(
      new THREE.RingGeometry(1.4, 1.65, 28),
      new THREE.MeshBasicMaterial({ color: 0x22c55e, side: THREE.DoubleSide }),
    );
    centerRing.rotation.x = -Math.PI / 2;
    centerRing.position.y = 0.15;
    this.trayGroup.add(platter, centerRing);
    this.root.add(this.trayGroup);
  }

  protected onStartRun(): void {
    this.course = 1;
    this.totalServed = 0;
    this.timeLeft = 70;
    this.setupCourse(1);
  }

  private setupCourse(course: number): void {
    this.course = course;
    this.courseTarget = 3 + course;
    this.courseServed = 0;
    this.tiltX = 0;
    this.tiltZ = 0;
    this.stableHold = 0;
    this.gustTimer = 3.5;
    this.gustDir = 0;
    this.dishes.forEach((d) => {
      this.trayGroup.remove(d.mesh);
      disposeObject3D(d.mesh);
    });
    this.dishes = [];
    this.spawnBatch();
  }

  private spawnBatch(): void {
    const colors = [0xfb923c, 0xf43f5e, 0xfacc15, 0x38bdf8];
    const count = 1 + this.course;
    for (let i = 0; i < count; i++) {
      const grp = new THREE.Group();
      const tiers = 1 + (this.course >= 2 ? 1 : 0) + (this.course >= 3 && i === 0 ? 1 : 0);
      for (let t = 0; t < tiers; t++) {
        const bowl = new THREE.Mesh(
          new THREE.CylinderGeometry(0.58 - t * 0.1, 0.45 - t * 0.08, 0.52, 14),
          new THREE.MeshStandardMaterial({ color: colors[(i + t) % colors.length], roughness: 0.35 }),
        );
        bowl.position.y = 0.4 + t * 0.54;
        grp.add(bowl);
      }
      const x = (Math.random() - 0.5) * 2.2;
      const z = (Math.random() - 0.5) * 2.2;
      grp.position.set(x, 0, z);
      this.trayGroup.add(grp);
      this.dishes.push({ x, z, vx: 0, vz: 0, stackH: tiers, mesh: grp });
    }
  }

  public override handleKeyDown(code: string): void {
    if (code === 'Space') this.serveBatch();
  }

  public override handleAction(actionId: string): void {
    if (actionId === 'serve') this.serveBatch();
  }

  private serveBatch(): void {
    if (this.dishes.length === 0) return;
    if (this.stableHold < 0.75) {
      // Serving while unstable jostles the tray!
      this.tiltX += (Math.random() - 0.5) * 0.14;
      this.tiltZ += (Math.random() - 0.5) * 0.14;
      this.ctx.audio.playHurt();
      return;
    }
    this.courseServed += this.dishes.length;
    this.totalServed += this.dishes.length;
    this.addScore(this.dishes.length * (150 + this.course * 30));
    this.ctx.audio.playWin();
    this.particles.burst(0, 1.2, 0, 16, 0xfacc15, 5);
    this.dishes.forEach((d) => {
      this.trayGroup.remove(d.mesh);
      disposeObject3D(d.mesh);
    });
    this.dishes = [];
    this.stableHold = 0;

    if (this.courseServed >= this.courseTarget) {
      if (this.course >= 3) {
        this.triggerFinish(true, 'Five-Star Head Server!', [
          { label: 'Courses', value: '3/3' },
          { label: 'Dishes Served', value: `${this.totalServed}` },
          { label: 'Score', value: `${this.score}` },
        ]);
        return;
      }
      this.timeLeft = Math.min(75, this.timeLeft + 18);
      this.setupCourse(this.course + 1);
      return;
    }
    this.spawnBatch();
  }

  protected onStep(dt: number): void {
    this.timeLeft = Math.max(0, this.timeLeft - dt);
    if (this.timeLeft <= 0) {
      this.triggerFinish(false, `Course ${this.course} Service Timed Out!`, [
        { label: 'Course', value: `${this.course}/3` },
        { label: 'Served', value: `${this.totalServed}` },
        { label: 'Score', value: `${this.score}` },
      ]);
      return;
    }

    const tx = (this.ctx.input.isHeld('KeyD') || this.ctx.input.isHeld('ArrowRight') ? 1 : 0) -
      (this.ctx.input.isHeld('KeyA') || this.ctx.input.isHeld('ArrowLeft') ? 1 : 0);
    const tz = (this.ctx.input.isHeld('KeyS') || this.ctx.input.isHeld('ArrowDown') ? 1 : 0) -
      (this.ctx.input.isHeld('KeyW') || this.ctx.input.isHeld('ArrowUp') ? 1 : 0);

    this.gustTimer -= dt;
    if (this.gustTimer <= 0) {
      this.gustDir = this.gustDir === 0 ? (Math.random() < 0.5 ? -1 : 1) : 0;
      this.gustTimer = this.gustDir === 0 ? Math.max(2.2, 4.4 - this.course * 0.6) : 1.5;
    }

    const wobbleAmp = 0.14 + this.course * 0.05;
    const wobbleX = Math.sin(this.elapsedRun * 2.1) * wobbleAmp + this.gustDir * 0.18;
    const wobbleZ = Math.cos(this.elapsedRun * 1.6) * wobbleAmp;
    this.tiltX = THREE.MathUtils.clamp(this.tiltX + (tx * 0.85 + wobbleX) * dt, -0.34, 0.34);
    this.tiltZ = THREE.MathUtils.clamp(this.tiltZ + (tz * 0.85 + wobbleZ) * dt, -0.34, 0.34);

    const insideGreen = Math.hypot(this.tiltX, this.tiltZ) < 0.15 &&
      this.dishes.every((d) => Math.hypot(d.x, d.z) < 2.5);
    this.stableHold = insideGreen ? Math.min(1, this.stableHold + dt * 0.9) : Math.max(0, this.stableHold - dt * 0.6);

    for (let i = this.dishes.length - 1; i >= 0; i--) {
      const d = this.dishes[i];
      const slideFactor = 13 + d.stackH * 2.2;
      d.vx += this.tiltX * slideFactor * dt;
      d.vz += this.tiltZ * slideFactor * dt;
      d.vx *= 0.96;
      d.vz *= 0.96;
      d.x += d.vx * dt;
      d.z += d.vz * dt;
      d.mesh.position.set(d.x, 0, d.z);
      if (Math.hypot(d.x, d.z) > 4.2) {
        this.trayGroup.remove(d.mesh);
        disposeObject3D(d.mesh);
        this.dishes.splice(i, 1);
        this.ctx.audio.playCrash(0.45);
        this.trauma = 0.6;
        if (this.dishes.length === 0) {
          this.triggerFinish(false, 'Entrees Crashed Off Tray!', [
            { label: 'Course', value: `${this.course}/3` },
            { label: 'Served', value: `${this.totalServed}` },
            { label: 'Score', value: `${this.score}` },
          ]);
          return;
        }
      }
    }

    this.trayGroup.rotation.z = -this.tiltX;
    this.trayGroup.rotation.x = this.tiltZ;
    this.dampCamera(0, 7.8, 9.8, 0, 0.4, 0, dt, 6);
  }

  public getHudSnapshot(): HudSnapshot {
    const pct = Math.round(this.stableHold * 100);
    return {
      score: this.score,
      best: Math.max(this.ctx.bestScore, this.score),
      primaryLabel: `Course ${this.course}/3`,
      primaryValue: `${this.courseServed}/${this.courseTarget}`,
      secondaryLabel: 'Serve Lock',
      secondaryValue: `${pct}%`,
      tertiaryLabel: 'Time',
      tertiaryValue: `${Math.ceil(this.timeLeft)}s`,
      energyPct: pct,
      statusBanner: this.gustDir !== 0
        ? `AC FAN GUST ${this.gustDir > 0 ? 'RIGHT' : 'LEFT'}! Counter-Tilt [WASD]`
        : pct >= 75
          ? 'LOCKED! Press [Space] to Serve Order!'
          : 'WASD Hold Dishes Centered Inside Green Ring to Charge Serve Lock',
      actions: [{ id: 'serve', label: pct >= 75 ? 'Serve Order!' : `Locking ${pct}%`, keyHint: 'Space', primary: true, disabled: pct < 75 }],
    };
  }
}
