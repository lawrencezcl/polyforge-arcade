import * as THREE from 'three';
import { createGridFloorTexture } from '../shared/threeHelpers';
import { computeGolfParRating, reflectVelocity2D } from '../shared/rules50';
import { BaseThreeGame } from '../shared/threeHelpers50';
import type { GameId, HudSnapshot } from '../types';

// ============================================================================
// 06. Magnet Mayhem — Flip Polarity Fields
// ============================================================================
export class MagnetMayhemGame extends BaseThreeGame {
  public readonly id: GameId = 'magnet-mayhem';
  private magnets: Array<{ x: number; z: number; pole: 1 | -1; mesh: THREE.Group }> = [];
  private ball!: THREE.Mesh;
  private bx = -7;
  private bz = 6;
  private vx = 0;
  private vz = 0;
  private goalX = 7;
  private goalZ = -6;
  private level = 1;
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

    const goal = new THREE.Mesh(
      new THREE.TorusGeometry(1.1, 0.16, 10, 24),
      new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x16a34a, emissiveIntensity: 1.0 }),
    );
    goal.rotation.x = Math.PI / 2;
    goal.position.set(this.goalX, 0.15, this.goalZ);
    this.root.add(goal);

    this.magnets = [];
    const positions: Array<[number, number]> = [[-3, 0], [3, 0], [0, -5]];
    positions.forEach(([mx, mz]) => {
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
      this.root.add(grp);
      this.magnets.push({ x: mx, z: mz, pole: 1, mesh: grp });
    });

    this.ball = new THREE.Mesh(
      new THREE.SphereGeometry(0.55, 18, 14),
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.9, roughness: 0.15 }),
    );
    this.ball.position.set(this.bx, 0.55, this.bz);
    this.ball.castShadow = true;
    this.root.add(this.ball);
  }

  protected onStartRun(): void {
    this.level = 1;
    this.flips = 0;
    this.resetBall();
  }

  private resetBall(): void {
    this.bx = -7;
    this.bz = 5.5 - (this.level - 1) * 2;
    this.vx = 1.5;
    this.vz = -0.8;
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
    if (code === 'Digit1') this.flipMagnet(0);
    if (code === 'Digit2') this.flipMagnet(1);
    if (code === 'Digit3') this.flipMagnet(2);
    if (code === 'Space') this.magnets.forEach((_, i) => this.flipMagnet(i));
    if (code === 'KeyR') this.resetBall();
  }

  public override selectTool(toolId: string): void {
    if (toolId === 'm0') this.flipMagnet(0);
    if (toolId === 'm1') this.flipMagnet(1);
    if (toolId === 'm2') this.flipMagnet(2);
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
      const d2 = Math.max(2.2, dx * dx + dz * dz);
      const dist = Math.sqrt(d2);
      const force = (m.pole * 24) / d2;
      this.vx += (dx / dist) * force * dt;
      this.vz += (dz / dist) * force * dt;
    }
    this.vx *= 1 - dt * 0.35;
    this.vz *= 1 - dt * 0.35;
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

    if (Math.hypot(this.bx - this.goalX, this.bz - this.goalZ) < 1.25) {
      this.addScore(Math.max(150, 420 - this.flips * 12));
      this.ctx.audio.playWin();
      this.particles.burst(this.goalX, 0.8, this.goalZ, 18, 0x22c55e, 7);
      if (this.level >= 3) {
        this.triggerFinish(true, 'Magnetic Mastery!', [
          { label: 'Stages', value: '3/3' },
          { label: 'Flips', value: `${this.flips}` },
          { label: 'Score', value: `${this.score}` },
        ]);
        return;
      }
      this.level++;
      this.resetBall();
    }

    this.ball.position.set(this.bx, 0.55, this.bz);
    this.dampCamera(0, 14, 15, 0, 0, 0, dt, 6);
  }

  public getHudSnapshot(): HudSnapshot {
    return {
      score: this.score,
      best: Math.max(this.ctx.bestScore, this.score),
      primaryLabel: 'Stage',
      primaryValue: `${this.level}/3`,
      secondaryLabel: 'Flips',
      secondaryValue: `${this.flips}`,
      tertiaryLabel: 'Score',
      tertiaryValue: `${this.score}`,
      statusBanner: 'Click Magnets or 1-3 to Flip Attract(+) / Repel(-)',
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
// 07. Micro Golf Worlds — 3-Hole Physics Putter
// ============================================================================
export class MicroGolfWorldsGame extends BaseThreeGame {
  public readonly id: GameId = 'micro-golf-worlds';
  private ball!: THREE.Mesh;
  private aimArrow!: THREE.Mesh;
  private bumper!: THREE.Mesh;
  private bx = 0;
  private bz = 6.5;
  private vx = 0;
  private vz = 0;
  private aimAngle = 0;
  private power = 65;
  private strokes = 0;
  private hole = 1;
  private cupX = 0;
  private cupZ = -6.5;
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

    const cup = new THREE.Mesh(
      new THREE.CylinderGeometry(0.65, 0.65, 0.08, 18),
      new THREE.MeshStandardMaterial({ color: 0x0f172a }),
    );
    cup.position.set(0, 0.02, -6.5);
    this.root.add(cup);

    const flagPole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.05, 0.05, 2.4, 8),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc }),
    );
    flagPole.position.set(0, 1.2, -6.5);
    this.root.add(flagPole);

    this.bumper = new THREE.Mesh(
      new THREE.CylinderGeometry(0.95, 1.05, 0.8, 16),
      new THREE.MeshStandardMaterial({ color: 0xf97316, emissive: 0xea580c, emissiveIntensity: 0.45 }),
    );
    this.bumper.position.set(0, 0.4, 0);
    this.root.add(this.bumper);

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
  }

  protected onStartRun(): void {
    this.hole = 1;
    this.setupHole();
  }

  private setupHole(): void {
    this.bx = (this.hole - 2) * 1.8;
    this.bz = 6.5;
    this.vx = 0;
    this.vz = 0;
    this.strokes = 0;
    this.rolling = false;
    this.aimAngle = 0;
    this.bumper.position.x = this.hole === 2 ? 1.2 : 0;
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
    const spd = 6 + (this.power / 100) * 16;
    this.vx = -Math.sin(this.aimAngle) * spd;
    this.vz = -Math.cos(this.aimAngle) * spd;
    this.strokes++;
    this.rolling = true;
    this.ctx.audio.playClick();
  }

  protected onStep(dt: number): void {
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
      this.vx *= 1 - dt * 1.25;
      this.vz *= 1 - dt * 1.25;

      // Walls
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
      // Bumper collision
      const bdx = this.bx - this.bumper.position.x;
      const bdz = this.bz - this.bumper.position.z;
      const dist = Math.hypot(bdx, bdz);
      if (dist < 1.25 && dist > 0.001) {
        const res = reflectVelocity2D(this.vx, this.vz, bdx / dist, bdz / dist, 1.15);
        this.vx = res.vx;
        this.vz = res.vz;
        this.ctx.audio.playJump();
      }
      // Cup sink
      if (Math.hypot(this.bx - this.cupX, this.bz - this.cupZ) < 0.72) {
        const rating = computeGolfParRating(this.strokes, 3);
        this.addScore(rating.score);
        this.ctx.audio.playWin();
        this.particles.burst(this.cupX, 0.5, this.cupZ, 18, 0xfacc15, 6);
        if (this.hole >= 3) {
          this.triggerFinish(true, rating.label, [
            { label: 'Holes', value: '3/3' },
            { label: 'Last Hole', value: rating.label },
            { label: 'Score', value: `${this.score}` },
          ]);
          return;
        }
        this.hole++;
        this.setupHole();
        return;
      }

      if (Math.hypot(this.vx, this.vz) < 0.25) {
        this.vx = 0;
        this.vz = 0;
        this.rolling = false;
      }
    }

    this.ball.position.set(this.bx, 0.28, this.bz);
    this.aimArrow.visible = !this.rolling;
    this.aimArrow.position.set(this.bx - Math.sin(this.aimAngle) * 1.2, 0.35, this.bz - Math.cos(this.aimAngle) * 1.2);
    this.aimArrow.rotation.y = this.aimAngle;
    this.dampCamera(0, 14, 12, 0, 0, -1, dt, 6);
  }

  public getHudSnapshot(): HudSnapshot {
    return {
      score: this.score,
      best: Math.max(this.ctx.bestScore, this.score),
      primaryLabel: 'Hole',
      primaryValue: `${this.hole}/3`,
      secondaryLabel: 'Strokes',
      secondaryValue: `${this.strokes}`,
      tertiaryLabel: 'Power',
      tertiaryValue: `${Math.round(this.power)}%`,
      energyPct: Math.round(this.power),
      statusBanner: 'A/D Aim · W/S Power · Space or Click to Putt',
      actions: [{ id: 'putt', label: 'Putt Ball', keyHint: 'Space', primary: true, disabled: this.rolling }],
    };
  }
}

// ============================================================================
// 08. Pinball Planet — Dual Flippers & Bumpers
// ============================================================================
export class PinballPlanetGame extends BaseThreeGame {
  public readonly id: GameId = 'pinball-planet';
  private ball!: THREE.Mesh;
  private leftFlip!: THREE.Group;
  private rightFlip!: THREE.Group;
  private bumpers: Array<{ x: number; z: number; mesh: THREE.Mesh }> = [];
  private bx = 0;
  private bz = -2;
  private vx = 4;
  private vz = 6;
  private ballsLeft = 3;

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

    this.bumpers = [];
    const bPos: Array<[number, number, number]> = [[-2.2, -4.2, 0xfacc15], [2.2, -4.2, 0x38bdf8], [0, -1.6, 0xf43f5e]];
    bPos.forEach(([x, z, hex]) => {
      const m = new THREE.Mesh(
        new THREE.CylinderGeometry(0.9, 1.0, 0.6, 16),
        new THREE.MeshStandardMaterial({ color: hex, emissive: hex, emissiveIntensity: 0.65 }),
      );
      m.position.set(x, 0.3, z);
      this.root.add(m);
      this.bumpers.push({ x, z, mesh: m });
    });

    const mkFlipper = (dir: number) => {
      const grp = new THREE.Group();
      const arm = new THREE.Mesh(
        new THREE.BoxGeometry(2.3, 0.4, 0.45),
        new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xd97706, emissiveIntensity: 0.5 }),
      );
      arm.position.x = dir * 1.1;
      grp.add(arm);
      return grp;
    };
    this.leftFlip = mkFlipper(1);
    this.leftFlip.position.set(-2.9, 0.25, 5.8);
    this.rightFlip = mkFlipper(-1);
    this.rightFlip.position.set(2.9, 0.25, 5.8);
    this.root.add(this.leftFlip, this.rightFlip);

    this.ball = new THREE.Mesh(
      new THREE.SphereGeometry(0.35, 16, 14),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, metalness: 0.92, roughness: 0.1 }),
    );
    this.root.add(this.ball);
  }

  protected onStartRun(): void {
    this.ballsLeft = 3;
    this.launchBall();
  }

  private launchBall(): void {
    this.bx = (Math.random() - 0.5) * 3;
    this.bz = -6.2;
    this.vx = (Math.random() - 0.5) * 8;
    this.vz = 5;
  }

  public override handleKeyDown(code: string): void {
    if (code === 'Space') {
      this.vz -= 6;
      this.ctx.audio.playJump();
    }
  }

  public override handleAction(actionId: string): void {
    if (actionId === 'plunger') {
      this.vz -= 6;
      this.ctx.audio.playJump();
    }
  }

  protected onStep(dt: number): void {
    const leftUp = this.ctx.input.isHeld('KeyA') || this.ctx.input.isHeld('ArrowLeft');
    const rightUp = this.ctx.input.isHeld('KeyD') || this.ctx.input.isHeld('ArrowRight');
    this.leftFlip.rotation.y = leftUp ? 0.55 : -0.35;
    this.rightFlip.rotation.y = rightUp ? -0.55 : 0.35;

    // Gravity pulls toward +Z (bottom drain)
    this.vz += 11.5 * dt;
    this.bx += this.vx * dt;
    this.bz += this.vz * dt;

    if (this.bx > 4.65 || this.bx < -4.65) {
      this.bx = THREE.MathUtils.clamp(this.bx, -4.65, 4.65);
      this.vx *= -0.88;
    }
    if (this.bz < -7.4) {
      this.bz = -7.4;
      this.vz = Math.abs(this.vz) * 0.9;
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
        this.vx = nx * 13;
        this.vz = nz * 13;
        this.addScore(100);
        this.ctx.audio.playPickup();
        this.particles.burst(b.x, 0.7, b.z, 10, 0xfacc15, 6);
      }
    }

    // Flipper hit zone
    if (this.bz > 5.0 && this.bz < 6.5 && this.vz > 0) {
      if ((this.bx < -0.3 && leftUp) || (this.bx > 0.3 && rightUp)) {
        this.vz = -16;
        this.vx += (Math.random() - 0.5) * 7;
        this.addScore(50);
        this.ctx.audio.playJump();
      } else if (Math.abs(this.bx) > 1.2) {
        this.vz = -9;
        this.vx += this.bx < 0 ? 2 : -2;
      }
    }

    if (this.bz > 8.2) {
      this.ballsLeft--;
      if (this.ballsLeft <= 0) {
        this.triggerFinish(this.score >= 800, 'Table Finished', [
          { label: 'Final Score', value: `${this.score}` },
          { label: 'Target', value: '800' },
          { label: 'Best', value: `${Math.max(this.ctx.bestScore, this.score)}` },
        ]);
        return;
      }
      this.ctx.audio.playHurt();
      this.launchBall();
    }

    this.ball.position.set(this.bx, 0.36, this.bz);
    this.dampCamera(0, 14, 12.5, 0, 0, 0, dt, 6);
  }

  public getHudSnapshot(): HudSnapshot {
    return {
      score: this.score,
      best: Math.max(this.ctx.bestScore, this.score),
      primaryLabel: 'Score',
      primaryValue: `${this.score}`,
      secondaryLabel: 'Balls',
      secondaryValue: `${this.ballsLeft}`,
      tertiaryLabel: 'Goal',
      tertiaryValue: '800+',
      statusBanner: 'A/Left & D/Right Flippers · Space Nudge',
      actions: [{ id: 'plunger', label: 'Nudge / Launch', keyHint: 'Space', primary: true }],
    };
  }
}

// ============================================================================
// 09. Cannonball Architect — Ricochet Ballistic Puzzle
// ============================================================================
export class CannonballArchitectGame extends BaseThreeGame {
  public readonly id: GameId = 'cannonball-architect';
  private reflectors: Array<{ x: number; z: number; angle: number; mesh: THREE.Mesh }> = [];
  private targets: Array<{ x: number; z: number; hit: boolean; mesh: THREE.Mesh }> = [];
  private ball!: THREE.Mesh;
  private cannon!: THREE.Mesh;
  private bx = -8;
  private bz = 5;
  private vx = 0;
  private vz = 0;
  private aim = 0.2;
  private firing = false;
  private shots = 0;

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
    this.root.add(this.cannon);

    this.targets = [];
    [[-2, -5], [6, -5], [7, 4]].forEach(([tx, tz]) => {
      const m = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.75, 0),
        new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xdc2626, emissiveIntensity: 0.8 }),
      );
      m.position.set(tx, 0.85, tz);
      this.root.add(m);
      this.targets.push({ x: tx, z: tz, hit: false, mesh: m });
    });

    this.reflectors = [];
    this.ball = new THREE.Mesh(
      new THREE.SphereGeometry(0.38, 14, 12),
      new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xf59e0b, emissiveIntensity: 0.6 }),
    );
    this.ball.visible = false;
    this.root.add(this.ball);
  }

  protected onStartRun(): void {
    this.shots = 0;
    this.firing = false;
    this.ball.visible = false;
    this.targets.forEach((t) => {
      t.hit = false;
      t.mesh.visible = true;
    });
    this.reflectors.forEach((r) => this.root.remove(r.mesh));
    this.reflectors = [];
  }

  public override handlePointerDown(ndcX: number, ndcY: number): void {
    const pt = this.raycastFloor(ndcX, ndcY, 0);
    if (!pt || this.reflectors.length >= 4) return;
    const m = new THREE.Mesh(
      new THREE.BoxGeometry(2.8, 0.9, 0.35),
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.4 }),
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
  }

  public override handleAction(actionId: string): void {
    if (actionId === 'fire') this.fire();
    if (actionId === 'aimLeft') this.aim -= 0.15;
    if (actionId === 'aimRight') this.aim += 0.15;
  }

  private fire(): void {
    if (this.firing) return;
    this.shots++;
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
    this.targets.forEach((t) => (t.mesh.rotation.y += dt * 2.5));

    if (this.firing) {
      this.bx += this.vx * dt;
      this.bz += this.vz * dt;
      if (this.bx > 9.5 || this.bx < -9.5) this.vx *= -1;
      if (this.bz > 7.5 || this.bz < -7.5) this.vz *= -1;

      for (const r of this.reflectors) {
        if (Math.hypot(this.bx - r.x, this.bz - r.z) < 1.35) {
          const nx = -Math.sin(r.angle);
          const nz = Math.cos(r.angle);
          const res = reflectVelocity2D(this.vx, this.vz, nx, nz, 1.0);
          this.vx = res.vx;
          this.vz = res.vz;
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
        this.triggerFinish(true, 'All Targets Shattered!', [
          { label: 'Targets', value: '3/3' },
          { label: 'Shots', value: `${this.shots}` },
          { label: 'Score', value: `${this.score}` },
        ]);
        return;
      }
      if (this.bx > 9.3 && this.shots > 6) {
        this.firing = false;
        this.ball.visible = false;
      }
      if (this.elapsedRun > 0 && (Math.abs(this.bx) > 9.4 || Math.abs(this.bz) > 7.4)) {
        // allow 1 wall bounce or keep flying until timeout
      }
      if (this.ball.visible && this.shots > 0 && Math.hypot(this.vx, this.vz) < 1) {
        this.firing = false;
      }
      this.ball.position.set(this.bx, 0.5, this.bz);
    }

    this.dampCamera(0, 15, 13, 0, 0, 0, dt, 6);
  }

  public getHudSnapshot(): HudSnapshot {
    const remaining = this.targets.filter((t) => !t.hit).length;
    return {
      score: this.score,
      best: Math.max(this.ctx.bestScore, this.score),
      primaryLabel: 'Targets Left',
      primaryValue: `${remaining}`,
      secondaryLabel: 'Plates',
      secondaryValue: `${this.reflectors.length}/4`,
      tertiaryLabel: 'Shots',
      tertiaryValue: `${this.shots}`,
      statusBanner: 'Click Deck to Place Bounce Plates · Q/E Aim · Space Fire',
      actions: [
        { id: 'aimLeft', label: 'Aim Left [Q]', keyHint: 'Q' },
        { id: 'aimRight', label: 'Aim Right [E]', keyHint: 'E' },
        { id: 'fire', label: 'Fire Cannon', keyHint: 'Space', primary: true },
      ],
    };
  }
}

// ============================================================================
// 10. Balance Bistro — Tilt Platter Balance
// ============================================================================
export class BalanceBistroGame extends BaseThreeGame {
  public readonly id: GameId = 'balance-bistro';
  private trayGroup!: THREE.Group;
  private dishes: Array<{ x: number; z: number; vx: number; vz: number; mesh: THREE.Mesh }> = [];
  private tiltX = 0;
  private tiltZ = 0;
  private timeLeft = 45;
  private ordersServed = 0;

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
    this.trayGroup.add(platter);
    this.root.add(this.trayGroup);
  }

  protected onStartRun(): void {
    this.tiltX = 0;
    this.tiltZ = 0;
    this.timeLeft = 45;
    this.ordersServed = 0;
    this.dishes.forEach((d) => this.trayGroup.remove(d.mesh));
    this.dishes = [];
    this.spawnDish();
    this.spawnDish();
  }

  private spawnDish(): void {
    const colors = [0xfb923c, 0xf43f5e, 0xfacc15, 0x38bdf8];
    const m = new THREE.Mesh(
      new THREE.CylinderGeometry(0.58, 0.45, 0.55, 14),
      new THREE.MeshStandardMaterial({ color: colors[this.dishes.length % colors.length], roughness: 0.35 }),
    );
    const x = (Math.random() - 0.5) * 2.4;
    const z = (Math.random() - 0.5) * 2.4;
    m.position.set(x, 0.42, z);
    this.trayGroup.add(m);
    this.dishes.push({ x, z, vx: 0, vz: 0, mesh: m });
  }

  public override handleKeyDown(code: string): void {
    if (code === 'Space') this.serveBatch();
  }

  public override handleAction(actionId: string): void {
    if (actionId === 'serve') this.serveBatch();
  }

  private serveBatch(): void {
    if (this.dishes.length === 0) return;
    this.ordersServed += this.dishes.length;
    this.addScore(this.dishes.length * 140);
    this.ctx.audio.playWin();
    this.particles.burst(0, 1.2, 0, 14, 0xfacc15, 5);
    this.dishes.forEach((d) => this.trayGroup.remove(d.mesh));
    this.dishes = [];
    this.spawnDish();
    this.spawnDish();
  }

  protected onStep(dt: number): void {
    this.timeLeft = Math.max(0, this.timeLeft - dt);
    if (this.timeLeft <= 0) {
      this.triggerFinish(true, 'Shift Complete!', [
        { label: 'Served', value: `${this.ordersServed}` },
        { label: 'Score', value: `${this.score}` },
        { label: 'Best', value: `${Math.max(this.ctx.bestScore, this.score)}` },
      ]);
      return;
    }

    const tx = (this.ctx.input.isHeld('KeyD') || this.ctx.input.isHeld('ArrowRight') ? 1 : 0) -
      (this.ctx.input.isHeld('KeyA') || this.ctx.input.isHeld('ArrowLeft') ? 1 : 0);
    const tz = (this.ctx.input.isHeld('KeyS') || this.ctx.input.isHeld('ArrowDown') ? 1 : 0) -
      (this.ctx.input.isHeld('KeyW') || this.ctx.input.isHeld('ArrowUp') ? 1 : 0);

    // Subtle wobble perturbation + player tilt correction
    const wobbleX = Math.sin(this.elapsedRun * 1.9) * 0.14;
    const wobbleZ = Math.cos(this.elapsedRun * 1.4) * 0.14;
    this.tiltX = THREE.MathUtils.clamp(this.tiltX + (tx * 0.8 + wobbleX) * dt, -0.32, 0.32);
    this.tiltZ = THREE.MathUtils.clamp(this.tiltZ + (tz * 0.8 + wobbleZ) * dt, -0.32, 0.32);

    for (let i = this.dishes.length - 1; i >= 0; i--) {
      const d = this.dishes[i];
      d.vx += this.tiltX * 14 * dt;
      d.vz += this.tiltZ * 14 * dt;
      d.vx *= 0.96;
      d.vz *= 0.96;
      d.x += d.vx * dt;
      d.z += d.vz * dt;
      d.mesh.position.set(d.x, 0.42, d.z);
      if (Math.hypot(d.x, d.z) > 4.2) {
        this.trayGroup.remove(d.mesh);
        this.dishes.splice(i, 1);
        this.ctx.audio.playCrash(0.4);
        if (this.dishes.length === 0) {
          this.triggerFinish(false, 'Dishes Dropped!', [
            { label: 'Served', value: `${this.ordersServed}` },
            { label: 'Score', value: `${this.score}` },
            { label: 'Best', value: `${Math.max(this.ctx.bestScore, this.score)}` },
          ]);
          return;
        }
      }
    }

    this.trayGroup.rotation.z = -this.tiltX;
    this.trayGroup.rotation.x = this.tiltZ;
    this.dampCamera(0, 7.5, 9.5, 0, 0.4, 0, dt, 6);
  }

  public getHudSnapshot(): HudSnapshot {
    return {
      score: this.score,
      best: Math.max(this.ctx.bestScore, this.score),
      primaryLabel: 'Served',
      primaryValue: `${this.ordersServed}`,
      secondaryLabel: 'On Tray',
      secondaryValue: `${this.dishes.length}`,
      tertiaryLabel: 'Time',
      tertiaryValue: `${Math.ceil(this.timeLeft)}s`,
      statusBanner: 'WASD Keep Centered · Space Serve Stable Dishes',
      actions: [{ id: 'serve', label: 'Serve Order', keyHint: 'Space', primary: true }],
    };
  }
}
