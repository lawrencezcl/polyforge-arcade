import * as THREE from 'three';
import {
  buildCrashDummy,
  buildDriftCar,
  buildLowPolyTree,
  buildPetCreature,
  createContactShadowMesh,
  createGridFloorTexture,
} from '../shared/threeHelpers';
import {
  BaseThreeGame,
  buildCargoTruck,
  buildSkyscraper,
} from '../shared/threeHelpers50';
import type { GameId, HudSnapshot } from '../types';

// ============================================================================
// 01. Skyhook Courier — Grapple Swing Delivery
// ============================================================================
export class SkyhookCourierGame extends BaseThreeGame {
  public readonly id: GameId = 'skyhook-courier';
  private hero!: THREE.Group;
  private ropeLine!: THREE.Line;
  private ropeGeo!: THREE.BufferGeometry;
  private anchors: Array<{ x: number; y: number; z: number; mesh: THREE.Mesh }> = [];
  private beacon!: THREE.Mesh;
  private pos = new THREE.Vector3(-12, 8, 0);
  private vel = new THREE.Vector3(6, 0, 0);
  private hookedIdx = -1;
  private ropeLen = 6;
  private deliveries = 0;
  private timeLeft = 75;
  private beaconPos = new THREE.Vector3(14, 7, 0);

  protected setupScene(): void {
    this.setupAtmosphere(0x0f172a, 35, 110, { skyColor: 0x38bdf8, groundColor: 0x1e293b, keyPos: [16, 28, 18] });
    const floorTex = createGridFloorTexture('#0b1120', '#1e293b', '#38bdf8', this.ctx.renderer, 14);
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(120, 60),
      new THREE.MeshStandardMaterial({ map: floorTex, color: 0xffffff, roughness: 0.8 }),
    );
    floor.rotation.x = -Math.PI / 2;
    this.root.add(floor);

    // Skyline towers + grapple cranes
    const towerXs = [-16, -6, 4, 14, 24];
    towerXs.forEach((tx, idx) => {
      const h = 6 + (idx % 3) * 2.5;
      const b = buildSkyscraper(4.2, h, 4.2, 0x1e293b, idx % 2 === 0 ? 0x38bdf8 : 0xf59e0b);
      b.position.set(tx, 0, -4.5);
      this.root.add(b);
    });

    this.anchors = [];
    for (let i = 0; i < 6; i++) {
      const ax = -12 + i * 5.2;
      const ay = 13.5 + (i % 2) * 2.2;
      const mesh = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.55, 0),
        new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.8 }),
      );
      mesh.position.set(ax, ay, 0);
      this.root.add(mesh);
      this.anchors.push({ x: ax, y: ay, z: 0, mesh });
    }

    this.beacon = new THREE.Mesh(
      new THREE.CylinderGeometry(1.1, 1.3, 0.35, 16),
      new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x16a34a, emissiveIntensity: 0.9 }),
    );
    this.root.add(this.beacon);

    this.hero = buildCrashDummy(0x38bdf8);
    this.root.add(this.hero);

    this.ropeGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
    this.ropeLine = new THREE.Line(this.ropeGeo, new THREE.LineBasicMaterial({ color: 0xfef08a }));
    this.ropeLine.visible = false;
    this.root.add(this.ropeLine);
    this.placeNextBeacon();
  }

  private placeNextBeacon(): void {
    const spots = [
      new THREE.Vector3(16, 4.5, 0),
      new THREE.Vector3(-12, 4.5, 0),
      new THREE.Vector3(4, 6.5, 0),
      new THREE.Vector3(20, 7.5, 0),
    ];
    this.beaconPos.copy(spots[this.deliveries % spots.length]);
    this.beacon.position.copy(this.beaconPos);
  }

  protected onStartRun(): void {
    this.pos.set(-14, 9, 0);
    this.vel.set(5, 2, 0);
    this.hookedIdx = -1;
    this.deliveries = 0;
    this.timeLeft = 75;
    this.placeNextBeacon();
  }

  public override handleKeyDown(code: string): void {
    if (code === 'Space') this.toggleHook();
  }

  public override handlePointerDown(ndcX: number, ndcY: number): void {
    const hits = this.raycastObjects(ndcX, ndcY, this.anchors.map((a) => a.mesh));
    if (hits.length > 0) {
      const idx = this.anchors.findIndex((a) => a.mesh === hits[0].object);
      if (idx >= 0) {
        this.hookedIdx = idx;
        const a = this.anchors[idx];
        this.ropeLen = Math.max(3.2, Math.min(11, Math.hypot(this.pos.x - a.x, this.pos.y - a.y)));
        this.ctx.audio.playPickup();
        return;
      }
    }
    this.toggleHook();
  }

  public override handleAction(actionId: string): void {
    if (actionId === 'grapple') this.toggleHook();
  }

  private toggleHook(): void {
    if (this.hookedIdx >= 0) {
      this.hookedIdx = -1;
      this.vel.y += 2.2;
      this.ropeLine.visible = false;
      this.ctx.audio.playJump();
      return;
    }
    let best = -1;
    let bestD = 999;
    this.anchors.forEach((a, i) => {
      const d = Math.hypot(a.x - this.pos.x, a.y - this.pos.y);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    });
    if (best >= 0 && bestD < 15) {
      this.hookedIdx = best;
      this.ropeLen = Math.max(3.4, Math.min(10.5, bestD));
      this.ctx.audio.playPickup();
    }
  }

  protected onStep(dt: number): void {
    this.timeLeft = Math.max(0, this.timeLeft - dt);
    if (this.timeLeft <= 0) {
      this.triggerFinish(this.deliveries >= 3, this.deliveries >= 3 ? 'Route Complete' : 'Time Up', [
        { label: 'Deliveries', value: `${this.deliveries}` },
        { label: 'Score', value: `${this.score}` },
        { label: 'Best', value: `${Math.max(this.ctx.bestScore, this.score)}` },
      ]);
      return;
    }

    const ax = (this.ctx.input.isHeld('KeyD') || this.ctx.input.isHeld('ArrowRight') ? 1 : 0) -
      (this.ctx.input.isHeld('KeyA') || this.ctx.input.isHeld('ArrowLeft') ? 1 : 0);
    this.vel.x += ax * 15 * dt;
    this.vel.y -= 15.5 * dt;
    this.pos.addScaledVector(this.vel, dt);

    if (this.hookedIdx >= 0) {
      const a = this.anchors[this.hookedIdx];
      const dx = this.pos.x - a.x;
      const dy = this.pos.y - a.y;
      const dist = Math.hypot(dx, dy) || 0.001;
      if (dist > this.ropeLen) {
        const nx = dx / dist;
        const ny = dy / dist;
        this.pos.x = a.x + nx * this.ropeLen;
        this.pos.y = a.y + ny * this.ropeLen;
        const radVel = this.vel.x * nx + this.vel.y * ny;
        if (radVel > 0) {
          this.vel.x -= radVel * nx;
          this.vel.y -= radVel * ny;
        }
        this.vel.multiplyScalar(0.996);
      }
      this.ropeLine.visible = true;
      const pts = this.ropeGeo.attributes.position as THREE.BufferAttribute;
      pts.setXYZ(0, this.pos.x, this.pos.y + 1.2, 0);
      pts.setXYZ(1, a.x, a.y, 0);
      pts.needsUpdate = true;
    } else {
      this.ropeLine.visible = false;
    }

    // Ground bounce recovery
    if (this.pos.y < 0.8) {
      this.pos.y = 0.8;
      this.vel.y = Math.max(4, Math.abs(this.vel.y) * 0.55);
      this.vel.x *= 0.88;
    }
    this.pos.x = THREE.MathUtils.clamp(this.pos.x, -22, 26);

    if (this.pos.distanceTo(this.beaconPos) < 2.1) {
      this.deliveries++;
      this.addScore(250 + Math.round(this.timeLeft * 3));
      this.particles.burst(this.beaconPos.x, this.beaconPos.y + 0.5, 0, 18, 0x22c55e, 7);
      this.ctx.audio.playWin();
      this.placeNextBeacon();
      if (this.deliveries >= 6) {
        this.triggerFinish(true, 'Master Courier!', [
          { label: 'Deliveries', value: `${this.deliveries}` },
          { label: 'Time Left', value: `${Math.ceil(this.timeLeft)}s` },
          { label: 'Score', value: `${this.score}` },
        ]);
      }
    }

    this.hero.position.set(this.pos.x, this.pos.y - 0.8, 0);
    this.hero.rotation.z = THREE.MathUtils.clamp(-this.vel.x * 0.04, -0.45, 0.45);
    this.beacon.rotation.y += dt * 2;
    this.anchors.forEach((a, i) => {
      a.mesh.scale.setScalar(i === this.hookedIdx ? 1.35 : 1);
      a.mesh.rotation.y += dt * 1.5;
    });
    this.dampCamera(this.pos.x, this.pos.y + 4, 21, this.pos.x, this.pos.y + 1, 0, dt, 6);
  }

  public getHudSnapshot(): HudSnapshot {
    return {
      score: this.score,
      best: Math.max(this.ctx.bestScore, this.score),
      primaryLabel: 'Deliveries',
      primaryValue: `${this.deliveries}/6`,
      secondaryLabel: 'Time',
      secondaryValue: `${Math.ceil(this.timeLeft)}s`,
      tertiaryLabel: 'Score',
      tertiaryValue: `${this.score}`,
      statusBanner: this.hookedIdx >= 0 ? 'Swinging — Space to Release' : 'Space or Click Anchor to Grapple',
      actions: [{ id: 'grapple', label: this.hookedIdx >= 0 ? 'Release' : 'Grapple', keyHint: 'Space', primary: true }],
    };
  }
}

// ============================================================================
// 02. Hoverboard Halfpipe — Aerial Trick Combos
// ============================================================================
export class HoverboardHalfpipeGame extends BaseThreeGame {
  public readonly id: GameId = 'hoverboard-halfpipe';
  private rider!: THREE.Group;
  private xPos = 0;
  private speed = 11;
  private spin = 0;
  private flip = 0;
  private combo = 1;
  private pendingTrick = 0;
  private trickText = 'Carving';
  private timeLeft = 60;

  private halfpipeY(x: number): number {
    const r = 8.5;
    const clamped = THREE.MathUtils.clamp(x, -r, r);
    const norm = clamped / r;
    return norm * norm * 5.2;
  }

  protected setupScene(): void {
    this.setupAtmosphere(0x0b1120, 30, 95, { skyColor: 0x06b6d4, groundColor: 0x1e1b4b });
    // Build U-shaped curved halfpipe strips
    const pipeMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4, metalness: 0.35 });
    const railMat = new THREE.MeshStandardMaterial({ color: 0x06b6d4, emissive: 0x0891b2, emissiveIntensity: 0.8 });
    for (let i = -10; i < 10; i++) {
      const x1 = i * 0.85;
      const x2 = (i + 1) * 0.85;
      const y1 = this.halfpipeY(x1);
      const y2 = this.halfpipeY(x2);
      const len = Math.hypot(x2 - x1, y2 - y1);
      const seg = new THREE.Mesh(new THREE.BoxGeometry(len + 0.05, 0.25, 16), pipeMat);
      seg.position.set((x1 + x2) / 2, (y1 + y2) / 2 - 0.12, 0);
      seg.rotation.z = Math.atan2(y2 - y1, x2 - x1);
      seg.receiveShadow = true;
      this.root.add(seg);
    }
    for (const sx of [-8.5, 8.5]) {
      const coping = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 16, 10), railMat);
      coping.rotation.x = Math.PI / 2;
      coping.position.set(sx, 5.3, 0);
      this.root.add(coping);
    }

    this.rider = new THREE.Group();
    const board = new THREE.Mesh(
      new THREE.BoxGeometry(0.65, 0.12, 1.7),
      new THREE.MeshStandardMaterial({ color: 0x06b6d4, emissive: 0x0ea5e9, emissiveIntensity: 0.5, roughness: 0.25 }),
    );
    board.position.y = 0.25;
    this.rider.add(board);
    const dummy = buildCrashDummy(0x8b5cf6);
    dummy.position.y = 0.32;
    this.rider.add(dummy);
    this.root.add(this.rider);
  }

  protected onStartRun(): void {
    this.xPos = -4;
    this.speed = 11.5;
    this.spin = 0;
    this.flip = 0;
    this.combo = 1;
    this.pendingTrick = 0;
    this.trickText = 'Carving';
    this.timeLeft = 60;
  }

  public override handleKeyDown(code: string): void {
    if (code === 'Digit1') this.doTrick('360 Spin', 120);
    if (code === 'Digit2') this.doTrick('Backflip', 180);
    if (code === 'Digit3') this.doTrick('Method Grab', 150);
  }

  public override selectTool(toolId: string): void {
    if (toolId === 'spin') this.doTrick('360 Spin', 120);
    if (toolId === 'flip') this.doTrick('Backflip', 180);
    if (toolId === 'grab') this.doTrick('Method Grab', 150);
  }

  private doTrick(label: string, pts: number): void {
    const airH = Math.abs(this.xPos);
    if (airH < 6.2) return;
    this.pendingTrick += pts;
    this.combo = Math.min(8, this.combo + 1);
    this.trickText = `${label} x${this.combo}`;
    if (label.includes('Spin')) this.spin += Math.PI * 2;
    else this.flip += Math.PI * 2;
    this.ctx.audio.playJump();
    this.particles.burst(this.rider.position.x, this.rider.position.y + 1, 0, 10, 0x06b6d4, 5);
  }

  protected onStep(dt: number): void {
    this.timeLeft = Math.max(0, this.timeLeft - dt);
    if (this.timeLeft <= 0) {
      this.triggerFinish(this.score >= 1200, 'Session Complete', [
        { label: 'Trick Score', value: `${this.score}` },
        { label: 'Max Combo', value: `x${this.combo}` },
        { label: 'Best', value: `${Math.max(this.ctx.bestScore, this.score)}` },
      ]);
      return;
    }

    const pump = (this.ctx.input.isHeld('KeyW') || this.ctx.input.isHeld('ArrowUp') ? 1 : 0);
    const dir = (this.ctx.input.isHeld('KeyD') || this.ctx.input.isHeld('ArrowRight') ? 1 : 0) -
      (this.ctx.input.isHeld('KeyA') || this.ctx.input.isHeld('ArrowLeft') ? 1 : 0);

    // Simple pendulum bowl sweep
    this.xPos += this.speed * dt;
    if (this.xPos > 9.5) {
      this.xPos = 9.5;
      this.speed = -(11.5 + pump * 3.5);
    } else if (this.xPos < -9.5) {
      this.xPos = -9.5;
      this.speed = 11.5 + pump * 3.5;
    }
    this.speed += dir * 6 * dt;

    const onFloor = Math.abs(this.xPos) < 2.2;
    if (onFloor && this.pendingTrick > 0) {
      const banked = this.pendingTrick * this.combo;
      this.addScore(banked);
      this.pendingTrick = 0;
      this.trickText = `Landed +${banked}`;
      this.ctx.audio.playPickup();
      this.particles.burst(this.xPos, 0.5, 0, 14, 0xfbbf24, 6);
    }

    const y = this.halfpipeY(this.xPos) + Math.max(0, Math.abs(this.xPos) - 7.5) * 1.8;
    const zMove = Math.sin(this.elapsedRun * 1.8) * 3.5;
    this.rider.position.set(this.xPos, y, zMove);
    this.spin = THREE.MathUtils.damp(this.spin, 0, 6, dt);
    this.flip = THREE.MathUtils.damp(this.flip, 0, 6, dt);
    const slopeAngle = Math.atan2(this.xPos * 0.14, 1);
    this.rider.rotation.set(this.flip, this.spin, -slopeAngle);
    this.dampCamera(0, 8.5, 19, this.xPos * 0.35, 3.2, 0, dt, 6);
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
      statusBanner: `${this.trickText} · Hit 1/2/3 at Pipe Lip!`,
      tools: [
        { id: 'spin', label: '360 Spin', keyHint: '1', badgeText: '+120', roleHint: 'Lip Trick', active: false },
        { id: 'flip', label: 'Backflip', keyHint: '2', badgeText: '+180', roleHint: 'Air Combo', active: false },
        { id: 'grab', label: 'Method Grab', keyHint: '3', badgeText: '+150', roleHint: 'Style', active: false },
      ],
    };
  }
}

// ============================================================================
// 03. Rooftop Parkour Trials — Wallrun, Vault & Speedrun
// ============================================================================
export class RooftopParkourTrialsGame extends BaseThreeGame {
  public readonly id: GameId = 'rooftop-parkour-trials';
  private runner!: THREE.Group;
  private badges: THREE.Mesh[] = [];
  private hazards: Array<{ z: number; h: number }> = [];
  private zPos = 0;
  private xPos = 0;
  private yPos = 0;
  private vy = 0;
  private slideTimer = 0;
  private collected = 0;
  private trialTime = 0;

  protected setupScene(): void {
    this.setupAtmosphere(0x38bdf8, 40, 120, { skyColor: 0xe0f2fe, groundColor: 0x334155 });
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.75 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0xfb923c, roughness: 0.35 });
    const wallMat = new THREE.MeshStandardMaterial({ color: 0xf97316, emissive: 0x9a3412, emissiveIntensity: 0.25 });

    for (let s = 0; s < 5; s++) {
      const plat = new THREE.Mesh(new THREE.BoxGeometry(7.5, 3, 18), roofMat);
      plat.position.set(0, -1.5, -s * 21 - 7);
      plat.receiveShadow = true;
      this.root.add(plat);
      const edge = new THREE.Mesh(new THREE.BoxGeometry(7.7, 0.25, 18), trimMat);
      edge.position.set(0, 0, -s * 21 - 7);
      this.root.add(edge);
      if (s % 2 === 1) {
        const wall = new THREE.Mesh(new THREE.BoxGeometry(0.4, 3.2, 10), wallMat);
        wall.position.set(3.4, 1.6, -s * 21 - 7);
        this.root.add(wall);
      }
    }

    this.hazards = [
      { z: -12, h: 1.0 },
      { z: -32, h: 1.6 },
      { z: -53, h: 1.0 },
      { z: -74, h: 1.6 },
    ];
    this.hazards.forEach((hz) => {
      const bar = new THREE.Mesh(
        new THREE.BoxGeometry(6.8, hz.h > 1.2 ? 0.8 : 0.9, 0.8),
        new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.4 }),
      );
      bar.position.set(0, hz.h > 1.2 ? 1.85 : 0.45, hz.z);
      this.root.add(bar);
    });

    this.badges = [];
    for (let i = 0; i < 8; i++) {
      const m = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.42, 0),
        new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xeab308, emissiveIntensity: 0.8 }),
      );
      m.position.set(((i % 3) - 1) * 2, 1.3, -8 - i * 10);
      this.root.add(m);
      this.badges.push(m);
    }

    const goal = new THREE.Mesh(
      new THREE.TorusGeometry(2.2, 0.22, 10, 24),
      new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x16a34a, emissiveIntensity: 1.1 }),
    );
    goal.position.set(0, 2.2, -96);
    this.root.add(goal);

    this.runner = buildCrashDummy(0xfb923c);
    this.root.add(this.runner);
  }

  protected onStartRun(): void {
    this.zPos = 0;
    this.xPos = 0;
    this.yPos = 0;
    this.vy = 0;
    this.slideTimer = 0;
    this.collected = 0;
    this.trialTime = 0;
    this.badges.forEach((b) => (b.visible = true));
  }

  public override handleKeyDown(code: string): void {
    if ((code === 'Space' || code === 'KeyW' || code === 'ArrowUp') && this.yPos <= 0.05) {
      this.vy = 10.5;
      this.ctx.audio.playJump();
    }
    if (code === 'KeyS' || code === 'ArrowDown') {
      this.slideTimer = 0.55;
      this.ctx.audio.playDash();
    }
  }

  protected onStep(dt: number): void {
    this.trialTime += dt;
    const strafe = (this.ctx.input.isHeld('KeyD') || this.ctx.input.isHeld('ArrowRight') ? 1 : 0) -
      (this.ctx.input.isHeld('KeyA') || this.ctx.input.isHeld('ArrowLeft') ? 1 : 0);
    this.xPos = THREE.MathUtils.clamp(this.xPos + strafe * 9 * dt, -3.1, 3.1);
    this.zPos -= 12.5 * dt;

    if (this.slideTimer > 0) this.slideTimer = Math.max(0, this.slideTimer - dt);
    this.vy -= 26 * dt;
    this.yPos += this.vy * dt;

    // Platform roof check (gaps between blocks)
    const modZ = Math.abs(this.zPos % 21);
    const overGap = modZ > 16.5 && modZ < 19.5;
    if (!overGap && this.yPos < 0 && this.yPos > -1.2 && this.vy <= 0) {
      this.yPos = 0;
      this.vy = 0;
    }

    if (this.yPos < -6) {
      this.triggerFinish(false, 'Missed Roof Jump', [
        { label: 'Badges', value: `${this.collected}/8` },
        { label: 'Time', value: `${this.trialTime.toFixed(1)}s` },
        { label: 'Score', value: `${this.score}` },
      ]);
      return;
    }

    this.badges.forEach((b) => {
      if (!b.visible) return;
      b.rotation.y += dt * 3;
      if (Math.hypot(b.position.x - this.xPos, b.position.z - this.zPos) < 1.3 && Math.abs(b.position.y - (this.yPos + 1)) < 1.5) {
        b.visible = false;
        this.collected++;
        this.addScore(150);
        this.particles.burst(b.position.x, b.position.y, b.position.z, 10, 0xfacc15, 5);
        this.ctx.audio.playPickup();
      }
    });

    if (this.zPos <= -95) {
      this.addScore(Math.max(100, Math.round(600 - this.trialTime * 15)));
      this.triggerFinish(true, 'Course Cleared!', [
        { label: 'Clear Time', value: `${this.trialTime.toFixed(1)}s` },
        { label: 'Badges', value: `${this.collected}/8` },
        { label: 'Score', value: `${this.score}` },
      ]);
      return;
    }

    this.runner.position.set(this.xPos, this.yPos, this.zPos);
    this.runner.scale.y = this.slideTimer > 0 ? 0.55 : 1;
    this.dampCamera(this.xPos * 0.5, this.yPos + 4.8, this.zPos + 8.5, this.xPos * 0.3, this.yPos + 1.5, this.zPos - 8, dt, 8);
  }

  public getHudSnapshot(): HudSnapshot {
    return {
      score: this.score,
      best: Math.max(this.ctx.bestScore, this.score),
      primaryLabel: 'Distance',
      primaryValue: `${Math.min(100, Math.round((-this.zPos / 95) * 100))}%`,
      secondaryLabel: 'Badges',
      secondaryValue: `${this.collected}/8`,
      tertiaryLabel: 'Time',
      tertiaryValue: `${this.trialTime.toFixed(1)}s`,
      statusBanner: 'Jump Gaps [Space] · Slide [S]',
    };
  }
}

// ============================================================================
// 04. Creature Courier — Switchable 3 Mounts
// ============================================================================
export class CreatureCourierGame extends BaseThreeGame {
  public readonly id: GameId = 'creature-courier';
  private mountGroup!: THREE.Group;
  private mounts: Array<{ id: 'strider' | 'glider' | 'shellback'; name: string; color: number }> = [
    { id: 'strider', name: 'Strider', color: 0x4ade80 },
    { id: 'glider', name: 'Glider', color: 0x38bdf8 },
    { id: 'shellback', name: 'Shellback', color: 0xf59e0b },
  ];
  private activeMount = 0;
  private px = 0;
  private pz = 14;
  private cargoIntegrity = 100;
  private delivered = 0;
  private goalZ = -18;
  private goalX = 0;
  private goalMesh!: THREE.Mesh;

  protected setupScene(): void {
    this.setupAtmosphere(0x86efac, 35, 110, { skyColor: 0xbae6fd, groundColor: 0x365314 });
    // Three terrain zones: Meadow (z > 4), Rapid River (-6..4), Rocky Ridge (z < -6)
    const zones: Array<{ z: number; d: number; color: number }> = [
      { z: 11, d: 14, color: 0x4ade80 },
      { z: 0, d: 8, color: 0x0ea5e9 },
      { z: -12, d: 16, color: 0xd97706 },
    ];
    zones.forEach((zn) => {
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(36, 0.4, zn.d),
        new THREE.MeshStandardMaterial({ color: zn.color, roughness: 0.75 }),
      );
      m.position.set(0, -0.2, zn.z);
      m.receiveShadow = true;
      this.root.add(m);
    });
    for (let i = 0; i < 8; i++) {
      const t = buildLowPolyTree(0.9 + (i % 3) * 0.2);
      t.position.set((i % 2 === 0 ? -1 : 1) * (11 + (i % 4)), 0, 14 - i * 3.5);
      this.root.add(t);
    }

    this.goalMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(1.4, 1.4, 0.35, 16),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xeab308, emissiveIntensity: 0.8 }),
    );
    this.goalMesh.position.set(0, 0.2, this.goalZ);
    this.root.add(this.goalMesh);

    this.mountGroup = buildPetCreature(0x4ade80, 0x16a34a);
    this.mountGroup.add(createContactShadowMesh(0.75));
    this.root.add(this.mountGroup);
  }

  protected onStartRun(): void {
    this.px = 0;
    this.pz = 14;
    this.cargoIntegrity = 100;
    this.delivered = 0;
    this.activeMount = 0;
    this.goalX = 0;
    this.goalZ = -18;
    this.goalMesh.position.set(this.goalX, 0.2, this.goalZ);
  }

  public override handleKeyDown(code: string): void {
    if (code === 'Digit1') this.selectTool('strider');
    if (code === 'Digit2') this.selectTool('glider');
    if (code === 'Digit3') this.selectTool('shellback');
  }

  public override selectTool(toolId: string): void {
    const idx = this.mounts.findIndex((m) => m.id === toolId);
    if (idx >= 0) {
      this.activeMount = idx;
      this.ctx.audio.playClick();
      this.particles.burst(this.px, 0.8, this.pz, 8, this.mounts[idx].color, 4);
    }
  }

  protected onStep(dt: number): void {
    const mx = (this.ctx.input.isHeld('KeyD') || this.ctx.input.isHeld('ArrowRight') ? 1 : 0) -
      (this.ctx.input.isHeld('KeyA') || this.ctx.input.isHeld('ArrowLeft') ? 1 : 0);
    const mz = (this.ctx.input.isHeld('KeyS') || this.ctx.input.isHeld('ArrowDown') ? 1 : 0) -
      (this.ctx.input.isHeld('KeyW') || this.ctx.input.isHeld('ArrowUp') ? 1 : 0);

    // Mount suitability per zone: meadow=strider(0), river=glider(1), rock=shellback(2)
    const zoneIdx = this.pz > 4 ? 0 : this.pz > -4 ? 1 : 2;
    const match = this.activeMount === zoneIdx;
    const speed = match ? 10.5 : 4.2;
    if (!match && (mx !== 0 || mz !== 0)) {
      this.cargoIntegrity = Math.max(0, this.cargoIntegrity - dt * 11);
    }
    if (this.cargoIntegrity <= 0) {
      this.triggerFinish(false, 'Cargo Damaged', [
        { label: 'Deliveries', value: `${this.delivered}` },
        { label: 'Score', value: `${this.score}` },
        { label: 'Best', value: `${Math.max(this.ctx.bestScore, this.score)}` },
      ]);
      return;
    }

    const len = Math.hypot(mx, mz) || 1;
    if (mx !== 0 || mz !== 0) {
      this.px = THREE.MathUtils.clamp(this.px + (mx / len) * speed * dt, -14, 14);
      this.pz = THREE.MathUtils.clamp(this.pz + (mz / len) * speed * dt, -19, 17);
      this.mountGroup.rotation.y = Math.atan2(-mx, -mz);
    }

    if (Math.hypot(this.px - this.goalX, this.pz - this.goalZ) < 1.8) {
      this.delivered++;
      this.addScore(250 + Math.round(this.cargoIntegrity * 2));
      this.cargoIntegrity = Math.min(100, this.cargoIntegrity + 25);
      this.ctx.audio.playWin();
      this.particles.burst(this.goalX, 0.8, this.goalZ, 16, 0xfacc15, 6);
      if (this.delivered >= 4) {
        this.triggerFinish(true, 'All Parcels Delivered!', [
          { label: 'Deliveries', value: `${this.delivered}/4` },
          { label: 'Cargo', value: `${Math.round(this.cargoIntegrity)}%` },
          { label: 'Score', value: `${this.score}` },
        ]);
        return;
      }
      this.goalZ = this.delivered % 2 === 1 ? 15 : -17;
      this.goalX = ((this.delivered * 5) % 14) - 7;
      this.goalMesh.position.set(this.goalX, 0.2, this.goalZ);
    }

    this.mountGroup.position.set(this.px, this.activeMount === 1 ? 0.55 + Math.sin(this.elapsedRun * 6) * 0.15 : 0, this.pz);
    this.dampCamera(this.px * 0.6, 11, this.pz + 13, this.px, 0.6, this.pz - 2, dt, 6);
  }

  public getHudSnapshot(): HudSnapshot {
    const zoneNames = ['Meadow (Strider)', 'Rapids (Glider)', 'Canyon (Shellback)'];
    const zoneIdx = this.pz > 4 ? 0 : this.pz > -4 ? 1 : 2;
    return {
      score: this.score,
      best: Math.max(this.ctx.bestScore, this.score),
      primaryLabel: 'Cargo',
      primaryValue: `${Math.round(this.cargoIntegrity)}%`,
      secondaryLabel: 'Deliveries',
      secondaryValue: `${this.delivered}/4`,
      tertiaryLabel: 'Terrain',
      tertiaryValue: zoneNames[zoneIdx],
      healthPct: Math.round(this.cargoIntegrity),
      tools: [
        { id: 'strider', label: 'Strider', keyHint: '1', badgeText: 'Meadow', roleHint: 'Fast Land', active: this.activeMount === 0 },
        { id: 'glider', label: 'Glider', keyHint: '2', badgeText: 'Water', roleHint: 'Hovers', active: this.activeMount === 1 },
        { id: 'shellback', label: 'Shellback', keyHint: '3', badgeText: 'Rock', roleHint: 'Sturdy', active: this.activeMount === 2 },
      ],
    };
  }
}

// ============================================================================
// 05. Snowplow Rescue — Clear Drifts & Rescue Cars
// ============================================================================
export class SnowplowRescueGame extends BaseThreeGame {
  public readonly id: GameId = 'snowplow-rescue';
  private truck!: THREE.Group;
  private snowTiles: Array<{ x: number; z: number; cleared: boolean; mesh: THREE.Mesh }> = [];
  private cars: Array<{ x: number; z: number; rescued: boolean; mesh: THREE.Group }> = [];
  private px = 0;
  private pz = 10;
  private heading = 0;
  private fuel = 100;
  private clearedCount = 0;
  private rescuedCount = 0;

  protected setupScene(): void {
    this.setupAtmosphere(0xcbd5e1, 30, 90, { skyColor: 0xe0f2fe, groundColor: 0x64748b });
    const road = new THREE.Mesh(
      new THREE.PlaneGeometry(36, 36),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.85 }),
    );
    road.rotation.x = -Math.PI / 2;
    this.root.add(road);

    const snowMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.9 });
    this.snowTiles = [];
    for (let gx = -2; gx <= 2; gx++) {
      for (let gz = -2; gz <= 2; gz++) {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.65, 4.8), snowMat);
        mesh.position.set(gx * 5.4, 0.32, gz * 5.4);
        this.root.add(mesh);
        this.snowTiles.push({ x: gx * 5.4, z: gz * 5.4, cleared: false, mesh });
      }
    }

    this.cars = [];
    const carSpots: Array<[number, number]> = [[-10, -10], [10, -5], [-5, 5], [10, 10]];
    carSpots.forEach(([cx, cz]) => {
      const car = buildDriftCar(0xef4444);
      car.position.set(cx, 0, cz);
      this.root.add(car);
      this.cars.push({ x: cx, z: cz, rescued: false, mesh: car });
    });

    this.truck = buildCargoTruck(0x0284c7);
    this.root.add(this.truck);
  }

  protected onStartRun(): void {
    this.px = 0;
    this.pz = 12;
    this.heading = 0;
    this.fuel = 100;
    this.clearedCount = 0;
    this.rescuedCount = 0;
    this.snowTiles.forEach((s) => {
      s.cleared = false;
      s.mesh.visible = true;
      s.mesh.scale.y = 1;
    });
    this.cars.forEach((c) => {
      c.rescued = false;
      c.mesh.visible = true;
    });
  }

  protected onStep(dt: number): void {
    const steer = (this.ctx.input.isHeld('KeyA') || this.ctx.input.isHeld('ArrowLeft') ? 1 : 0) -
      (this.ctx.input.isHeld('KeyD') || this.ctx.input.isHeld('ArrowRight') ? 1 : 0);
    const drive = (this.ctx.input.isHeld('KeyW') || this.ctx.input.isHeld('ArrowUp') ? 1 : 0) -
      (this.ctx.input.isHeld('KeyS') || this.ctx.input.isHeld('ArrowDown') ? 0.6 : 0);

    this.heading += steer * 2.5 * dt;
    this.px = THREE.MathUtils.clamp(this.px - Math.sin(this.heading) * drive * 9.5 * dt, -15, 15);
    this.pz = THREE.MathUtils.clamp(this.pz - Math.cos(this.heading) * drive * 9.5 * dt, -15, 15);
    this.fuel = Math.max(0, this.fuel - (Math.abs(drive) > 0.1 ? 3.2 : 1.1) * dt);

    if (this.fuel <= 0) {
      this.triggerFinish(false, 'Out of Fuel', [
        { label: 'Rescued', value: `${this.rescuedCount}/4` },
        { label: 'Cleared', value: `${this.clearedCount}/25` },
        { label: 'Score', value: `${this.score}` },
      ]);
      return;
    }

    this.snowTiles.forEach((tile) => {
      if (!tile.cleared && Math.hypot(tile.x - this.px, tile.z - this.pz) < 3.1) {
        tile.cleared = true;
        tile.mesh.visible = false;
        this.clearedCount++;
        this.addScore(35);
        this.particles.burst(tile.x, 0.5, tile.z, 6, 0xe0f2fe, 4);
      }
    });

    this.cars.forEach((c) => {
      if (!c.rescued && Math.hypot(c.x - this.px, c.z - this.pz) < 2.6) {
        c.rescued = true;
        c.mesh.visible = false;
        this.rescuedCount++;
        this.fuel = Math.min(100, this.fuel + 18);
        this.addScore(250);
        this.ctx.audio.playWin();
        this.particles.burst(c.x, 1, c.z, 16, 0x38bdf8, 6);
      }
    });

    if (this.rescuedCount >= 4) {
      this.addScore(Math.round(this.fuel * 4));
      this.triggerFinish(true, 'Town Cleared!', [
        { label: 'Cars Rescued', value: '4/4' },
        { label: 'Snow Cleared', value: `${this.clearedCount}/25` },
        { label: 'Score', value: `${this.score}` },
      ]);
      return;
    }

    this.truck.position.set(this.px, 0, this.pz);
    this.truck.rotation.y = this.heading;
    this.dampCamera(this.px, 14, this.pz + 13, this.px, 0.5, this.pz - 2, dt, 6);
  }

  public getHudSnapshot(): HudSnapshot {
    return {
      score: this.score,
      best: Math.max(this.ctx.bestScore, this.score),
      primaryLabel: 'Rescued',
      primaryValue: `${this.rescuedCount}/4`,
      secondaryLabel: 'Cleared',
      secondaryValue: `${this.clearedCount}/25`,
      tertiaryLabel: 'Fuel',
      tertiaryValue: `${Math.ceil(this.fuel)}%`,
      energyPct: Math.round(this.fuel),
      statusBanner: 'WASD Plow Snowdrifts & Reach 4 Red Cars',
    };
  }
}
