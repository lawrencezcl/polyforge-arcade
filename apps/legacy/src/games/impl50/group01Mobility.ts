import * as THREE from 'three';
import {
  buildCrashDummy,
  buildDriftCar,
  buildLowPolyTree,
  buildPetCreature,
  createContactShadowMesh,
  createGridFloorTexture,
  disposeObject3D,
} from '../shared/threeHelpers';
import {
  BaseThreeGame,
  buildCargoTruck,
  buildSkyscraper,
} from '../shared/threeHelpers50';
import type { GameId, HudSnapshot } from '../types';

// ============================================================================
// 01. Skyhook Courier — 3-District Skyline Grapple & Drone Gauntlet
// ============================================================================
export class SkyhookCourierGame extends BaseThreeGame {
  public readonly id: GameId = 'skyhook-courier';
  private stageGroup = new THREE.Group();
  private hero!: THREE.Group;
  private ropeLine!: THREE.Line;
  private ropeGeo!: THREE.BufferGeometry;
  private anchors: Array<{ x: number; y: number; z: number; mesh: THREE.Mesh }> = [];
  private drones: Array<{ cx: number; cy: number; ampX: number; speed: number; phase: number; mesh: THREE.Group }> = [];
  private safePads: Array<{ x: number; w: number }> = [];
  private beacon!: THREE.Mesh;
  private pos = new THREE.Vector3(-12, 8, 0);
  private vel = new THREE.Vector3(6, 0, 0);
  private hookedIdx = -1;
  private ropeLen = 6;
  private district = 1;
  private deliveries = 0;
  private totalDeliveries = 0;
  private timeLeft = 70;
  private windAccel = 0;
  private hitCooldown = 0;
  private beaconPos = new THREE.Vector3(14, 7, 0);

  protected setupScene(): void {
    this.setupAtmosphere(0x0f172a, 35, 115, { skyColor: 0x38bdf8, groundColor: 0x1e293b, keyPos: [16, 28, 18] });
    const floorTex = createGridFloorTexture('#070b14', '#1e293b', '#ef4444', this.ctx.renderer, 16);
    const abyss = new THREE.Mesh(
      new THREE.PlaneGeometry(140, 70),
      new THREE.MeshStandardMaterial({ map: floorTex, color: 0xffffff, roughness: 0.9 }),
    );
    abyss.rotation.x = -Math.PI / 2;
    abyss.position.y = -4.2;
    this.root.add(abyss);

    this.root.add(this.stageGroup);

    this.beacon = new THREE.Mesh(
      new THREE.CylinderGeometry(1.15, 1.35, 0.35, 16),
      new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x16a34a, emissiveIntensity: 0.9 }),
    );
    this.root.add(this.beacon);

    this.hero = buildCrashDummy(0x38bdf8);
    this.root.add(this.hero);

    this.ropeGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
    this.ropeLine = new THREE.Line(this.ropeGeo, new THREE.LineBasicMaterial({ color: 0xfef08a }));
    this.ropeLine.visible = false;
    this.root.add(this.ropeLine);

    this.buildDistrict(1);
  }

  private buildDistrict(district: number): void {
    disposeObject3D(this.stageGroup);
    this.anchors = [];
    this.drones = [];
    this.safePads = [];

    const towerConfigs: Array<[number, number]> =
      district === 1
        ? [[-14, 5.5], [-4, 6.2], [6, 5.8], [16, 6.5]]
        : district === 2
          ? [[-15, 6.0], [-5, 7.2], [5, 5.4], [15, 7.6], [24, 6.5]]
          : [[-16, 7.0], [-6, 5.6], [4, 7.8], [14, 6.0], [24, 8.2]];

    towerConfigs.forEach(([tx, h], idx) => {
      const b = buildSkyscraper(4.4, h, 4.4, 0x1e293b, district === 3 ? 0xf43f5e : idx % 2 === 0 ? 0x38bdf8 : 0xf59e0b);
      b.position.set(tx, -3.5, -4.5);
      this.stageGroup.add(b);

      // Rooftop bounce pad (safe ground between swings, gaps in between are lethal)
      const pad = new THREE.Mesh(
        new THREE.BoxGeometry(4.6, 0.45, 3.8),
        new THREE.MeshStandardMaterial({ color: 0x0ea5e9, emissive: 0x0369a1, emissiveIntensity: 0.4 }),
      );
      pad.position.set(tx, 0.25, 0);
      this.stageGroup.add(pad);
      this.safePads.push({ x: tx, w: 2.5 });
    });

    const anchorCount = 5 + district;
    for (let i = 0; i < anchorCount; i++) {
      const ax = -13 + i * (36 / (anchorCount - 1));
      const ay = 11.5 + (i % 2) * 2.4 + (district === 3 ? Math.sin(i) * 1.1 : 0);
      const mesh = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.55, 0),
        new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.85 }),
      );
      mesh.position.set(ax, ay, 0);
      this.stageGroup.add(mesh);
      this.anchors.push({ x: ax, y: ay, z: 0, mesh });
    }

    // Security patrol drones in District 2 & 3
    const droneCount = district === 1 ? 1 : district === 2 ? 2 : 3;
    for (let d = 0; d < droneCount; d++) {
      const grp = new THREE.Group();
      const core = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.65, 0),
        new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xdc2626, emissiveIntensity: 0.85 }),
      );
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.95, 0.08, 6, 18),
        new THREE.MeshStandardMaterial({ color: 0xfca5a5, emissive: 0xef4444, emissiveIntensity: 0.6 }),
      );
      ring.rotation.x = Math.PI / 2;
      grp.add(core, ring);
      const cx = -6 + d * 10;
      const cy = 6.2 + (d % 2) * 3.0;
      grp.position.set(cx, cy, 0);
      this.stageGroup.add(grp);
      this.drones.push({ cx, cy, ampX: 3.6 + district * 0.5, speed: 1.5 + district * 0.45, phase: d * 1.9, mesh: grp });
    }

    this.windAccel = district === 1 ? 0 : district === 2 ? -2.2 : 3.2;
  }

  private placeNextBeacon(): void {
    const spots = [
      new THREE.Vector3(16, 4.2, 0),
      new THREE.Vector3(-4, 7.5, 0),
      new THREE.Vector3(6, 5.0, 0),
      new THREE.Vector3(24, 6.2, 0),
      new THREE.Vector3(-15, 5.2, 0),
    ];
    const idx = (this.district * 2 + this.deliveries) % spots.length;
    this.beaconPos.copy(spots[idx]);
    this.beacon.position.copy(this.beaconPos);
  }

  protected onStartRun(): void {
    this.district = 1;
    this.deliveries = 0;
    this.totalDeliveries = 0;
    this.timeLeft = 75;
    this.hitCooldown = 0;
    this.buildDistrict(1);
    this.pos.set(-14, 7.5, 0);
    this.vel.set(4.5, 2, 0);
    this.hookedIdx = -1;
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
        this.ropeLen = Math.max(3.0, Math.min(11.5, Math.hypot(this.pos.x - a.x, this.pos.y - a.y)));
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
      this.vel.y += 2.6;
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
    if (best >= 0 && bestD < 15.5) {
      this.hookedIdx = best;
      this.ropeLen = Math.max(3.2, Math.min(10.8, bestD));
      this.ctx.audio.playPickup();
    }
  }

  protected onStep(dt: number): void {
    this.timeLeft = Math.max(0, this.timeLeft - dt);
    this.hitCooldown = Math.max(0, this.hitCooldown - dt);
    if (this.timeLeft <= 0) {
      this.triggerFinish(false, 'Courier Shift Timed Out', [
        { label: 'District', value: `${this.district}/3` },
        { label: 'Parcels', value: `${this.totalDeliveries}/9` },
        { label: 'Score', value: `${this.score}` },
      ]);
      return;
    }

    const ax = (this.ctx.input.isHeld('KeyD') || this.ctx.input.isHeld('ArrowRight') ? 1 : 0) -
      (this.ctx.input.isHeld('KeyA') || this.ctx.input.isHeld('ArrowLeft') ? 1 : 0);
    const wind = this.windAccel * (0.7 + 0.3 * Math.sin(this.elapsedRun * 1.4));
    this.vel.x += (ax * 16 + wind) * dt;
    this.vel.y -= 16.5 * dt;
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

    // Bounce ONLY on rooftop launch pads; gaps lead to abyss crash
    const onPad = this.safePads.some((p) => Math.abs(this.pos.x - p.x) <= p.w);
    if (onPad && this.pos.y < 1.25 && this.pos.y > -0.8 && this.vel.y < 0) {
      this.pos.y = 1.25;
      this.vel.y = Math.max(6.5, Math.abs(this.vel.y) * 0.68);
      this.vel.x *= 0.9;
    }

    if (this.pos.y < -3.2) {
      this.triggerFinish(false, 'Fell Between Skyscrapers!', [
        { label: 'District', value: `${this.district}/3` },
        { label: 'Deliveries', value: `${this.totalDeliveries}/9` },
        { label: 'Score', value: `${this.score}` },
      ]);
      return;
    }
    this.pos.x = THREE.MathUtils.clamp(this.pos.x, -21, 28);

    // Drone patrols
    for (const d of this.drones) {
      const dx = d.cx + Math.sin(this.elapsedRun * d.speed + d.phase) * d.ampX;
      d.mesh.position.set(dx, d.cy + Math.cos(this.elapsedRun * 2.2 + d.phase) * 0.7, 0);
      d.mesh.rotation.y += dt * 3;
      if (this.hitCooldown <= 0 && Math.hypot(this.pos.x - dx, this.pos.y - d.mesh.position.y) < 1.45) {
        this.hitCooldown = 1.1;
        this.hookedIdx = -1;
        this.ropeLine.visible = false;
        this.vel.set(this.pos.x < dx ? -8 : 8, 5, 0);
        this.timeLeft = Math.max(0, this.timeLeft - 6);
        this.trauma = 0.65;
        this.ctx.audio.playHurt();
        this.particles.burst(dx, d.mesh.position.y, 0, 14, 0xef4444, 6);
      }
    }

    if (this.pos.distanceTo(this.beaconPos) < 2.2) {
      this.deliveries++;
      this.totalDeliveries++;
      this.addScore(280 + Math.round(this.timeLeft * 2));
      this.particles.burst(this.beaconPos.x, this.beaconPos.y + 0.5, 0, 18, 0x22c55e, 7);
      this.ctx.audio.playWin();

      if (this.deliveries >= 3) {
        if (this.district >= 3) {
          this.triggerFinish(true, 'Apex Skyline Courier!', [
            { label: 'Districts', value: '3/3' },
            { label: 'Parcels', value: '9/9' },
            { label: 'Score', value: `${this.score}` },
          ]);
          return;
        }
        this.district++;
        this.deliveries = 0;
        this.timeLeft = Math.min(85, this.timeLeft + 24);
        this.hookedIdx = -1;
        this.buildDistrict(this.district);
        this.pos.set(-14, 7.5, 0);
        this.vel.set(5, 2, 0);
      }
      this.placeNextBeacon();
    }

    this.hero.position.set(this.pos.x, this.pos.y - 0.8, 0);
    this.hero.rotation.z = THREE.MathUtils.clamp(-this.vel.x * 0.04, -0.45, 0.45);
    this.beacon.rotation.y += dt * 2.2;
    this.anchors.forEach((a, i) => {
      a.mesh.scale.setScalar(i === this.hookedIdx ? 1.38 : 1);
      a.mesh.rotation.y += dt * 1.5;
    });
    this.dampCamera(this.pos.x, Math.max(4, this.pos.y + 3.5), 22, this.pos.x, Math.max(2, this.pos.y + 1), 0, dt, 6);
  }

  public getHudSnapshot(): HudSnapshot {
    const names = ['Harbor Cranes', 'Wind Tunnel', 'Spire Gauntlet'];
    return {
      score: this.score,
      best: Math.max(this.ctx.bestScore, this.score),
      primaryLabel: `District ${this.district}/3`,
      primaryValue: `${this.deliveries}/3`,
      secondaryLabel: 'Time',
      secondaryValue: `${Math.ceil(this.timeLeft)}s`,
      tertiaryLabel: 'Zone',
      tertiaryValue: names[this.district - 1],
      statusBanner: this.district > 1 ? 'Dodge Red Drones & Gap Abyss · Space Grapple' : 'Grapple Anchors [Space] · Land on Rooftops',
      actions: [{ id: 'grapple', label: this.hookedIdx >= 0 ? 'Release' : 'Grapple', keyHint: 'Space', primary: true }],
    };
  }
}

// ============================================================================
// 02. Hoverboard Halfpipe — 3-Heat Aerial Tricks, Rings & Wipeouts
// ============================================================================
export class HoverboardHalfpipeGame extends BaseThreeGame {
  public readonly id: GameId = 'hoverboard-halfpipe';
  private rider!: THREE.Group;
  private rings: Array<{ x: number; z: number; hit: boolean; mesh: THREE.Mesh }> = [];
  private xPos = 0;
  private zPos = 0;
  private speed = 11.5;
  private spin = 0;
  private flip = 0;
  private airTrickTimer = 0;
  private combo = 1;
  private pendingTrick = 0;
  private trickText = 'Carving';
  private heat = 1;
  private heatScore = 0;
  private timeLeft = 36;
  private stumbleTimer = 0;

  private readonly heatGoals = [550, 950, 1450];

  private halfpipeY(x: number): number {
    const r = 8.5;
    const clamped = THREE.MathUtils.clamp(x, -r, r);
    const norm = clamped / r;
    return norm * norm * 5.2;
  }

  protected setupScene(): void {
    this.setupAtmosphere(0x0b1120, 30, 95, { skyColor: 0x06b6d4, groundColor: 0x1e1b4b });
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

    // Aerial multiplier rings at coping lips
    this.rings = [];
    for (const [rx, rz] of [[-7.4, -3.5], [7.4, 3.5]] as const) {
      const m = new THREE.Mesh(
        new THREE.TorusGeometry(0.95, 0.1, 8, 22),
        new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xeab308, emissiveIntensity: 0.9 }),
      );
      m.position.set(rx, 5.6, rz);
      m.rotation.y = Math.PI / 2;
      this.root.add(m);
      this.rings.push({ x: rx, z: rz, hit: false, mesh: m });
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
    this.heat = 1;
    this.heatScore = 0;
    this.startHeat(1);
  }

  private startHeat(heat: number): void {
    this.heat = heat;
    this.heatScore = 0;
    this.xPos = -4;
    this.zPos = 0;
    this.speed = 11.5 + (heat - 1) * 1.4;
    this.spin = 0;
    this.flip = 0;
    this.airTrickTimer = 0;
    this.stumbleTimer = 0;
    this.combo = 1;
    this.pendingTrick = 0;
    this.trickText = `Heat ${heat}: Carve & Hit Lip!`;
    this.timeLeft = 36;
    this.rings.forEach((r, idx) => {
      r.hit = false;
      r.z = (idx === 0 ? -1 : 1) * (2.5 + heat * 0.8);
      r.mesh.position.z = r.z;
      r.mesh.visible = true;
    });
  }

  public override handleKeyDown(code: string): void {
    if (code === 'Digit1') this.doTrick('360 Spin', 120);
    if (code === 'Digit2') this.doTrick('Backflip', 170);
    if (code === 'Digit3') this.doTrick('Method Grab', 150);
  }

  public override selectTool(toolId: string): void {
    if (toolId === 'spin') this.doTrick('360 Spin', 120);
    if (toolId === 'flip') this.doTrick('Backflip', 170);
    if (toolId === 'grab') this.doTrick('Method Grab', 150);
  }

  private doTrick(label: string, pts: number): void {
    if (this.stumbleTimer > 0) return;
    if (Math.abs(this.xPos) < 5.6) {
      // Trick started too low inside the bowl triggers messy wipeout risk
      this.airTrickTimer = 0.72;
      this.pendingTrick += Math.round(pts * 0.6);
      this.trickText = `${label} (Risky Low!)`;
    } else {
      this.airTrickTimer = 0.56;
      this.pendingTrick += pts;
      this.combo = Math.min(8, this.combo + 1);
      this.trickText = `${label} x${this.combo}`;
    }
    if (label.includes('Spin')) this.spin += Math.PI * 2;
    else this.flip += Math.PI * 2;
    this.ctx.audio.playJump();
    this.particles.burst(this.rider.position.x, this.rider.position.y + 1, this.zPos, 10, 0x06b6d4, 5);
  }

  protected onStep(dt: number): void {
    this.timeLeft = Math.max(0, this.timeLeft - dt);
    this.airTrickTimer = Math.max(0, this.airTrickTimer - dt);
    this.stumbleTimer = Math.max(0, this.stumbleTimer - dt);

    if (this.timeLeft <= 0) {
      const target = this.heatGoals[this.heat - 1];
      this.triggerFinish(false, `Missed Heat ${this.heat} Quota (${this.heatScore}/${target})`, [
        { label: 'Heat', value: `${this.heat}/3` },
        { label: 'Heat Score', value: `${this.heatScore}/${target}` },
        { label: 'Total Score', value: `${this.score}` },
      ]);
      return;
    }

    const pump = this.ctx.input.isHeld('KeyW') || this.ctx.input.isHeld('ArrowUp') ? 1 : 0;
    const steerZ = (this.ctx.input.isHeld('KeyD') || this.ctx.input.isHeld('ArrowRight') ? 1 : 0) -
      (this.ctx.input.isHeld('KeyA') || this.ctx.input.isHeld('ArrowLeft') ? 1 : 0);

    const baseSpd = (11.5 + (this.heat - 1) * 1.4 + pump * 3.8) * (this.stumbleTimer > 0 ? 0.55 : 1);
    this.xPos += this.speed * dt;
    if (this.xPos > 9.6) {
      this.xPos = 9.6;
      this.speed = -baseSpd;
    } else if (this.xPos < -9.6) {
      this.xPos = -9.6;
      this.speed = baseSpd;
    }
    this.zPos = THREE.MathUtils.clamp(this.zPos + steerZ * 7.5 * dt, -6.5, 6.5);

    // Ring pickups
    const y = this.halfpipeY(this.xPos) + Math.max(0, Math.abs(this.xPos) - 7.5) * 1.8;
    for (const r of this.rings) {
      r.mesh.rotation.x += dt * 2.5;
      if (!r.hit && Math.hypot(this.xPos - r.x, this.zPos - r.z) < 1.65 && Math.abs(y - 5.6) < 2.2) {
        r.hit = true;
        r.mesh.visible = false;
        this.combo = Math.min(9, this.combo + 1);
        this.addScore(180);
        this.heatScore += 180;
        this.trickText = `Sky Ring +180 (x${this.combo})`;
        this.ctx.audio.playPickup();
        this.particles.burst(r.x, 5.6, r.z, 14, 0xfacc15, 6);
      }
    }

    const onFloor = Math.abs(this.xPos) < 2.3;
    if (onFloor && this.pendingTrick > 0) {
      if (this.airTrickTimer > 0.08) {
        // Wipeout: hit bowl floor before completing rotation!
        this.pendingTrick = 0;
        this.combo = 1;
        this.stumbleTimer = 0.9;
        this.trickText = 'WIPEOUT! Combo Lost';
        this.trauma = 0.65;
        this.ctx.audio.playHurt();
        this.particles.burst(this.xPos, 0.5, this.zPos, 16, 0xef4444, 6);
      } else {
        const banked = this.pendingTrick * this.combo;
        this.addScore(banked);
        this.heatScore += banked;
        this.pendingTrick = 0;
        this.trickText = `Clean Landing +${banked}!`;
        this.ctx.audio.playPickup();
        this.particles.burst(this.xPos, 0.5, this.zPos, 14, 0xfbbf24, 6);

        // Respawn rings on next clean combo above 2x
        if (this.rings.every((r) => r.hit)) {
          this.rings.forEach((r) => {
            r.hit = false;
            r.mesh.visible = true;
          });
        }
      }
    }

    const target = this.heatGoals[this.heat - 1];
    if (this.heatScore >= target) {
      this.ctx.audio.playWin();
      if (this.heat >= 3) {
        this.triggerFinish(true, 'Halfpipe Grand Champion!', [
          { label: 'Heats Cleared', value: '3/3' },
          { label: 'Max Combo', value: `x${this.combo}` },
          { label: 'Score', value: `${this.score}` },
        ]);
        return;
      }
      this.startHeat(this.heat + 1);
    }

    this.rider.position.set(this.xPos, y, this.zPos);
    this.spin = THREE.MathUtils.damp(this.spin, 0, 6.5, dt);
    this.flip = THREE.MathUtils.damp(this.flip, 0, 6.5, dt);
    const slopeAngle = Math.atan2(this.xPos * 0.14, 1);
    this.rider.rotation.set(this.flip, this.spin, -slopeAngle);
    this.dampCamera(0, 8.8, 19.5, this.xPos * 0.35, 3.2, this.zPos * 0.25, dt, 6);
  }

  public getHudSnapshot(): HudSnapshot {
    const target = this.heatGoals[this.heat - 1];
    return {
      score: this.score,
      best: Math.max(this.ctx.bestScore, this.score),
      primaryLabel: `Heat ${this.heat}/3`,
      primaryValue: `${this.heatScore}/${target}`,
      secondaryLabel: 'Combo',
      secondaryValue: `x${this.combo}`,
      tertiaryLabel: 'Time',
      tertiaryValue: `${Math.ceil(this.timeLeft)}s`,
      statusBanner: `${this.trickText} · A/D Carve Rings · 1/2/3 at High Lip`,
      tools: [
        { id: 'spin', label: '360 Spin', keyHint: '1', badgeText: '+120', roleHint: 'Lip Trick', active: false },
        { id: 'flip', label: 'Backflip', keyHint: '2', badgeText: '+170', roleHint: 'Air Combo', active: false },
        { id: 'grab', label: 'Method Grab', keyHint: '3', badgeText: '+150', roleHint: 'Style', active: false },
      ],
    };
  }
}

// ============================================================================
// 03. Rooftop Parkour Trials — 3 Skyline Courses, Working Hazards & Drones
// ============================================================================
export class RooftopParkourTrialsGame extends BaseThreeGame {
  public readonly id: GameId = 'rooftop-parkour-trials';
  private stageGroup = new THREE.Group();
  private runner!: THREE.Group;
  private badges: THREE.Mesh[] = [];
  private hazards: Array<{ z: number; kind: 'hurdle' | 'laser' | 'drone'; x: number; ampX: number; speed: number; hit: boolean; mesh: THREE.Object3D }> = [];
  private roofSpans: Array<{ zMin: number; zMax: number }> = [];
  private course = 1;
  private zPos = 0;
  private xPos = 0;
  private yPos = 0;
  private vy = 0;
  private slideTimer = 0;
  private slowTimer = 0;
  private hitsLeft = 3;
  private collected = 0;
  private totalCollected = 0;
  private timeLeft = 30;
  private goalZ = -98;

  protected setupScene(): void {
    this.setupAtmosphere(0x38bdf8, 40, 125, { skyColor: 0xe0f2fe, groundColor: 0x334155 });
    this.root.add(this.stageGroup);
    this.runner = buildCrashDummy(0xfb923c);
    this.root.add(this.runner);
    this.buildCourse(1);
  }

  private buildCourse(course: number): void {
    disposeObject3D(this.stageGroup);
    this.badges = [];
    this.hazards = [];
    this.roofSpans = [];

    const roofMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.75 });
    const trimMat = new THREE.MeshStandardMaterial({ color: course === 3 ? 0xf43f5e : 0xfb923c, roughness: 0.35 });
    const wallMat = new THREE.MeshStandardMaterial({ color: 0xf97316, emissive: 0x9a3412, emissiveIntensity: 0.3 });

    const roofCount = 4 + course;
    for (let s = 0; s < roofCount; s++) {
      const len = 17 - course * 0.8;
      const cz = -s * 21 - 7;
      const plat = new THREE.Mesh(new THREE.BoxGeometry(7.6, 3, len), roofMat);
      plat.position.set(0, -1.5, cz);
      plat.receiveShadow = true;
      this.stageGroup.add(plat);
      const edge = new THREE.Mesh(new THREE.BoxGeometry(7.8, 0.25, len), trimMat);
      edge.position.set(0, 0, cz);
      this.stageGroup.add(edge);
      this.roofSpans.push({ zMin: cz - len / 2, zMax: cz + len / 2 });

      if (s % 2 === 1) {
        const wall = new THREE.Mesh(new THREE.BoxGeometry(0.4, 3.2, 9), wallMat);
        wall.position.set(s % 4 === 1 ? 3.5 : -3.5, 1.6, cz);
        this.stageGroup.add(wall);
      }

      if (s > 0 || course > 1) {
        const kind: 'hurdle' | 'laser' | 'drone' =
          course >= 2 && s % 3 === 2 ? 'drone' : s % 2 === 0 ? 'hurdle' : 'laser';
        const hzZ = cz - 1.5;
        if (kind === 'hurdle') {
          const bar = new THREE.Mesh(
            new THREE.BoxGeometry(7.0, 0.95, 0.75),
            new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0x991b1b, emissiveIntensity: 0.45 }),
          );
          bar.position.set(0, 0.48, hzZ);
          this.stageGroup.add(bar);
          this.hazards.push({ z: hzZ, kind, x: 0, ampX: 0, speed: 0, hit: false, mesh: bar });
        } else if (kind === 'laser') {
          const bar = new THREE.Mesh(
            new THREE.BoxGeometry(7.2, 0.75, 0.65),
            new THREE.MeshStandardMaterial({ color: 0xf43f5e, emissive: 0xe11d48, emissiveIntensity: 1.0 }),
          );
          bar.position.set(0, 1.65, hzZ);
          this.stageGroup.add(bar);
          this.hazards.push({ z: hzZ, kind, x: 0, ampX: 0, speed: 0, hit: false, mesh: bar });
        } else {
          const drone = new THREE.Mesh(
            new THREE.OctahedronGeometry(0.75, 0),
            new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xd97706, emissiveIntensity: 0.9 }),
          );
          drone.position.set(0, 1.15, hzZ);
          this.stageGroup.add(drone);
          this.hazards.push({ z: hzZ, kind, x: 0, ampX: 2.7, speed: 2.2 + course * 0.5, hit: false, mesh: drone });
        }
      }
    }

    this.goalZ = -(roofCount - 1) * 21 - 12;
    const goal = new THREE.Mesh(
      new THREE.TorusGeometry(2.3, 0.24, 10, 24),
      new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x16a34a, emissiveIntensity: 1.1 }),
    );
    goal.position.set(0, 2.2, this.goalZ);
    this.stageGroup.add(goal);

    const badgeTotal = 6 + course * 2;
    for (let i = 0; i < badgeTotal; i++) {
      const m = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.44, 0),
        new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xeab308, emissiveIntensity: 0.85 }),
      );
      m.position.set(((i % 3) - 1) * 2.1, 1.25, -7 - i * 11);
      this.stageGroup.add(m);
      this.badges.push(m);
    }

    this.zPos = 0;
    this.xPos = 0;
    this.yPos = 0;
    this.vy = 0;
    this.slideTimer = 0;
    this.slowTimer = 0;
    this.collected = 0;
    this.timeLeft = 24 + course * 5;
  }

  protected onStartRun(): void {
    this.course = 1;
    this.hitsLeft = 3;
    this.totalCollected = 0;
    this.buildCourse(1);
  }

  public override handleKeyDown(code: string): void {
    if ((code === 'Space' || code === 'KeyW' || code === 'ArrowUp') && this.yPos <= 0.05) {
      this.vy = 11.0;
      this.ctx.audio.playJump();
    }
    if (code === 'KeyS' || code === 'ArrowDown') {
      this.slideTimer = 0.6;
      this.ctx.audio.playDash();
    }
  }

  protected onStep(dt: number): void {
    this.timeLeft = Math.max(0, this.timeLeft - dt);
    this.slowTimer = Math.max(0, this.slowTimer - dt);
    if (this.timeLeft <= 0) {
      this.triggerFinish(false, `Course ${this.course} Par Clock Expired`, [
        { label: 'Course', value: `${this.course}/3` },
        { label: 'Badges', value: `${this.totalCollected}` },
        { label: 'Score', value: `${this.score}` },
      ]);
      return;
    }

    const strafe = (this.ctx.input.isHeld('KeyD') || this.ctx.input.isHeld('ArrowRight') ? 1 : 0) -
      (this.ctx.input.isHeld('KeyA') || this.ctx.input.isHeld('ArrowLeft') ? 1 : 0);
    this.xPos = THREE.MathUtils.clamp(this.xPos + strafe * 9.5 * dt, -3.2, 3.2);
    const runSpd = (12.5 + (this.course - 1) * 1.8) * (this.slowTimer > 0 ? 0.55 : 1);
    this.zPos -= runSpd * dt;

    if (this.slideTimer > 0) this.slideTimer = Math.max(0, this.slideTimer - dt);
    this.vy -= 26.5 * dt;
    this.yPos += this.vy * dt;

    const onRoof = this.roofSpans.some((sp) => this.zPos >= sp.zMin && this.zPos <= sp.zMax);
    if (onRoof && this.yPos < 0 && this.yPos > -1.4 && this.vy <= 0) {
      this.yPos = 0;
      this.vy = 0;
    }

    if (this.yPos < -5.8) {
      this.triggerFinish(false, 'Missed Roof Leap', [
        { label: 'Course', value: `${this.course}/3` },
        { label: 'Badges', value: `${this.totalCollected}` },
        { label: 'Score', value: `${this.score}` },
      ]);
      return;
    }

    // Active hazard collisions!
    for (const hz of this.hazards) {
      if (hz.kind === 'drone') {
        hz.x = Math.sin(this.elapsedRun * hz.speed + hz.z) * hz.ampX;
        hz.mesh.position.x = hz.x;
        hz.mesh.rotation.y += dt * 3;
      }
      if (hz.hit || Math.abs(this.zPos - hz.z) > 0.72) continue;

      let struck = false;
      if (hz.kind === 'hurdle' && this.yPos < 0.85) struck = true;
      else if (hz.kind === 'laser' && this.slideTimer <= 0 && this.yPos < 2.2) struck = true;
      else if (hz.kind === 'drone' && Math.abs(this.xPos - hz.x) < 1.05 && this.yPos < 1.8) struck = true;

      if (struck) {
        hz.hit = true;
        this.hitsLeft--;
        this.slowTimer = 1.0;
        this.trauma = 0.75;
        this.ctx.audio.playCrash(0.5);
        this.particles.burst(this.xPos, this.yPos + 1, this.zPos, 16, 0xef4444, 6);
        if (this.hitsLeft <= 0) {
          this.triggerFinish(false, 'Runner Down — Too Many Hits!', [
            { label: 'Course', value: `${this.course}/3` },
            { label: 'Badges', value: `${this.totalCollected}` },
            { label: 'Score', value: `${this.score}` },
          ]);
          return;
        }
      }
    }

    this.badges.forEach((b) => {
      if (!b.visible) return;
      b.rotation.y += dt * 3;
      if (Math.hypot(b.position.x - this.xPos, b.position.z - this.zPos) < 1.35 && Math.abs(b.position.y - (this.yPos + 1)) < 1.6) {
        b.visible = false;
        this.collected++;
        this.totalCollected++;
        this.addScore(150);
        this.particles.burst(b.position.x, b.position.y, b.position.z, 10, 0xfacc15, 5);
        this.ctx.audio.playPickup();
      }
    });

    if (this.zPos <= this.goalZ) {
      this.addScore(350 + Math.round(this.timeLeft * 20));
      this.ctx.audio.playWin();
      if (this.course >= 3) {
        this.triggerFinish(true, 'Master Rooftop Freerunner!', [
          { label: 'Courses', value: '3/3' },
          { label: 'Badges', value: `${this.totalCollected}` },
          { label: 'Score', value: `${this.score}` },
        ]);
        return;
      }
      this.course++;
      this.hitsLeft = Math.min(3, this.hitsLeft + 1);
      this.buildCourse(this.course);
      return;
    }

    this.runner.position.set(this.xPos, this.yPos, this.zPos);
    this.runner.scale.y = this.slideTimer > 0 ? 0.52 : 1;
    this.dampCamera(this.xPos * 0.5, this.yPos + 4.8, this.zPos + 8.8, this.xPos * 0.3, this.yPos + 1.5, this.zPos - 8, dt, 8);
  }

  public getHudSnapshot(): HudSnapshot {
    const pct = Math.min(100, Math.max(0, Math.round((-this.zPos / Math.abs(this.goalZ)) * 100)));
    return {
      score: this.score,
      best: Math.max(this.ctx.bestScore, this.score),
      primaryLabel: `Course ${this.course}/3`,
      primaryValue: `${pct}%`,
      secondaryLabel: 'Shields',
      secondaryValue: `${this.hitsLeft}/3`,
      tertiaryLabel: 'Clock',
      tertiaryValue: `${this.timeLeft.toFixed(1)}s`,
      healthPct: Math.round((this.hitsLeft / 3) * 100),
      statusBanner: 'Jump Hurdles [Space] · Slide Lasers [S] · Dodge Drones [A/D]',
    };
  }
}

// ============================================================================
// 04. Creature Courier — 3 Routes, Rockslides, Predators & Strict Cargo Drain
// ============================================================================
export class CreatureCourierGame extends BaseThreeGame {
  public readonly id: GameId = 'creature-courier';
  private mountGroup!: THREE.Group;
  private hazards: Array<{ x: number; z: number; vx: number; vz: number; minX: number; maxX: number; mesh: THREE.Mesh }> = [];
  private mounts: Array<{ id: 'strider' | 'glider' | 'shellback'; name: string; color: number }> = [
    { id: 'strider', name: 'Strider', color: 0x4ade80 },
    { id: 'glider', name: 'Glider', color: 0x38bdf8 },
    { id: 'shellback', name: 'Shellback', color: 0xf59e0b },
  ];
  private activeMount = 0;
  private route = 1;
  private px = 0;
  private pz = 14;
  private cargoIntegrity = 100;
  private delivered = 0;
  private totalDelivered = 0;
  private timeLeft = 45;
  private hitCd = 0;
  private goalZ = -17;
  private goalX = 0;
  private goalMesh!: THREE.Mesh;

  protected setupScene(): void {
    this.setupAtmosphere(0x86efac, 35, 110, { skyColor: 0xbae6fd, groundColor: 0x365314 });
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
      t.position.set((i % 2 === 0 ? -1 : 1) * (11.5 + (i % 3)), 0, 14 - i * 3.5);
      this.root.add(t);
    }

    this.goalMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(1.4, 1.4, 0.35, 16),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xeab308, emissiveIntensity: 0.8 }),
    );
    this.root.add(this.goalMesh);

    this.mountGroup = buildPetCreature(0x4ade80, 0x16a34a);
    this.mountGroup.add(createContactShadowMesh(0.75));
    this.root.add(this.mountGroup);
  }

  private setupRoute(route: number): void {
    this.hazards.forEach((h) => {
      this.root.remove(h.mesh);
      h.mesh.geometry.dispose();
    });
    this.hazards = [];
    this.route = route;
    this.delivered = 0;
    this.px = 0;
    this.pz = 14;
    this.goalX = (route - 2) * 4;
    this.goalZ = -17;
    this.goalMesh.position.set(this.goalX, 0.2, this.goalZ);
    this.timeLeft = 48 - route * 4;

    const count = 2 + route;
    for (let i = 0; i < count; i++) {
      const inRiver = i % 2 === 0;
      const z = inRiver ? -2 + (i % 3) * 1.5 : -10 - (i % 3) * 2.2;
      const m = new THREE.Mesh(
        new THREE.DodecahedronGeometry(0.85, 0),
        new THREE.MeshStandardMaterial({ color: inRiver ? 0xf43f5e : 0x78350f, roughness: 0.7 }),
      );
      m.position.set(-8 + i * 4, 0.8, z);
      this.root.add(m);
      this.hazards.push({
        x: m.position.x,
        z,
        vx: (inRiver ? 1 : -1) * (4.2 + route * 1.3),
        vz: 0,
        minX: -11,
        maxX: 11,
        mesh: m,
      });
    }
  }

  protected onStartRun(): void {
    this.cargoIntegrity = 100;
    this.totalDelivered = 0;
    this.activeMount = 0;
    this.hitCd = 0;
    this.setupRoute(1);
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
    this.timeLeft = Math.max(0, this.timeLeft - dt);
    this.hitCd = Math.max(0, this.hitCd - dt);
    if (this.timeLeft <= 0) {
      this.triggerFinish(false, `Route ${this.route} Clock Expired`, [
        { label: 'Route', value: `${this.route}/3` },
        { label: 'Deliveries', value: `${this.totalDelivered}/6` },
        { label: 'Score', value: `${this.score}` },
      ]);
      return;
    }

    const mx = (this.ctx.input.isHeld('KeyD') || this.ctx.input.isHeld('ArrowRight') ? 1 : 0) -
      (this.ctx.input.isHeld('KeyA') || this.ctx.input.isHeld('ArrowLeft') ? 1 : 0);
    const mz = (this.ctx.input.isHeld('KeyS') || this.ctx.input.isHeld('ArrowDown') ? 1 : 0) -
      (this.ctx.input.isHeld('KeyW') || this.ctx.input.isHeld('ArrowUp') ? 1 : 0);

    const zoneIdx = this.pz > 4 ? 0 : this.pz > -4 ? 1 : 2;
    const match = this.activeMount === zoneIdx;
    const speed = match ? 10.5 : 3.4;
    if (!match && (mx !== 0 || mz !== 0)) {
      this.cargoIntegrity = Math.max(0, this.cargoIntegrity - dt * 32);
    }

    for (const h of this.hazards) {
      h.x += h.vx * dt;
      if (h.x > h.maxX || h.x < h.minX) h.vx *= -1;
      h.mesh.position.x = h.x;
      h.mesh.rotation.z -= h.vx * dt * 0.6;
      if (this.hitCd <= 0 && Math.hypot(this.px - h.x, this.pz - h.z) < 1.35) {
        this.hitCd = 0.85;
        this.cargoIntegrity = Math.max(0, this.cargoIntegrity - 22);
        this.trauma = 0.6;
        this.ctx.audio.playHurt();
        this.particles.burst(this.px, 0.9, this.pz, 14, 0xef4444, 6);
      }
    }

    if (this.cargoIntegrity <= 0) {
      this.triggerFinish(false, 'Cargo Shattered!', [
        { label: 'Route', value: `${this.route}/3` },
        { label: 'Deliveries', value: `${this.totalDelivered}/6` },
        { label: 'Score', value: `${this.score}` },
      ]);
      return;
    }

    const len = Math.hypot(mx, mz) || 1;
    if (mx !== 0 || mz !== 0) {
      this.px = THREE.MathUtils.clamp(this.px + (mx / len) * speed * dt, -13.5, 13.5);
      this.pz = THREE.MathUtils.clamp(this.pz + (mz / len) * speed * dt, -18.5, 16.5);
      this.mountGroup.rotation.y = Math.atan2(-mx, -mz);
    }

    if (Math.hypot(this.px - this.goalX, this.pz - this.goalZ) < 1.85) {
      this.delivered++;
      this.totalDelivered++;
      this.addScore(280 + Math.round(this.cargoIntegrity * 2));
      this.cargoIntegrity = Math.min(100, this.cargoIntegrity + 18);
      this.ctx.audio.playWin();
      this.particles.burst(this.goalX, 0.8, this.goalZ, 16, 0xfacc15, 6);
      if (this.delivered >= 2) {
        if (this.route >= 3) {
          this.triggerFinish(true, 'Grand Biome Courier!', [
            { label: 'Routes', value: '3/3' },
            { label: 'Cargo', value: `${Math.round(this.cargoIntegrity)}%` },
            { label: 'Score', value: `${this.score}` },
          ]);
          return;
        }
        this.setupRoute(this.route + 1);
      } else {
        this.goalZ = 15;
        this.goalX = (this.route - 1.5) * -5;
        this.goalMesh.position.set(this.goalX, 0.2, this.goalZ);
      }
    }

    this.mountGroup.position.set(this.px, this.activeMount === 1 ? 0.55 + Math.sin(this.elapsedRun * 6) * 0.15 : 0, this.pz);
    this.dampCamera(this.px * 0.6, 11.5, this.pz + 13.5, this.px, 0.6, this.pz - 2, dt, 6);
  }

  public getHudSnapshot(): HudSnapshot {
    const zoneNames = ['Meadow (1:Strider)', 'Rapids (2:Glider)', 'Canyon (3:Shellback)'];
    const zoneIdx = this.pz > 4 ? 0 : this.pz > -4 ? 1 : 2;
    return {
      score: this.score,
      best: Math.max(this.ctx.bestScore, this.score),
      primaryLabel: `Route ${this.route}/3`,
      primaryValue: `${this.delivered}/2 · Cargo ${Math.round(this.cargoIntegrity)}%`,
      secondaryLabel: 'Time',
      secondaryValue: `${Math.ceil(this.timeLeft)}s`,
      tertiaryLabel: 'Terrain',
      tertiaryValue: zoneNames[zoneIdx],
      healthPct: Math.round(this.cargoIntegrity),
      statusBanner: 'Match Mount [1-3] to Terrain & Dodge Rolling Hazards!',
      tools: [
        { id: 'strider', label: 'Strider', keyHint: '1', badgeText: 'Meadow', roleHint: 'Fast Land', active: this.activeMount === 0 },
        { id: 'glider', label: 'Glider', keyHint: '2', badgeText: 'Water', roleHint: 'Hovers', active: this.activeMount === 1 },
        { id: 'shellback', label: 'Shellback', keyHint: '3', badgeText: 'Rock', roleHint: 'Sturdy', active: this.activeMount === 2 },
      ],
    };
  }
}

// ============================================================================
// 05. Snowplow Rescue — 3 Sectors, Black Ice & Avalanche Boulders
// ============================================================================
export class SnowplowRescueGame extends BaseThreeGame {
  public readonly id: GameId = 'snowplow-rescue';
  private stageGroup = new THREE.Group();
  private truck!: THREE.Group;
  private snowTiles: Array<{ x: number; z: number; cleared: boolean; mesh: THREE.Mesh }> = [];
  private icePatches: Array<{ x: number; z: number }> = [];
  private cars: Array<{ x: number; z: number; rescued: boolean; mesh: THREE.Group }> = [];
  private boulderWarn!: THREE.Mesh;
  private boulderMesh!: THREE.Mesh;
  private boulderState: { x: number; z: number; timer: number; phase: 'idle' | 'warn' | 'fall' } = { x: 0, z: 0, timer: 2.5, phase: 'idle' };
  private sector = 1;
  private px = 0;
  private pz = 12;
  private vx = 0;
  private vz = 0;
  private heading = 0;
  private fuel = 100;
  private clearedCount = 0;
  private rescuedCount = 0;
  private targetCars = 4;

  protected setupScene(): void {
    this.setupAtmosphere(0xcbd5e1, 28, 90, { skyColor: 0xe0f2fe, groundColor: 0x64748b });
    const road = new THREE.Mesh(
      new THREE.PlaneGeometry(38, 38),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.85 }),
    );
    road.rotation.x = -Math.PI / 2;
    this.root.add(road);

    this.root.add(this.stageGroup);

    this.boulderWarn = new THREE.Mesh(
      new THREE.RingGeometry(1.5, 2.2, 24),
      new THREE.MeshBasicMaterial({ color: 0xef4444, side: THREE.DoubleSide }),
    );
    this.boulderWarn.rotation.x = -Math.PI / 2;
    this.boulderWarn.position.y = 0.08;
    this.boulderWarn.visible = false;
    this.boulderMesh = new THREE.Mesh(
      new THREE.DodecahedronGeometry(1.4, 0),
      new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.9 }),
    );
    this.boulderMesh.visible = false;
    this.root.add(this.boulderWarn, this.boulderMesh);

    this.truck = buildCargoTruck(0x0284c7);
    this.root.add(this.truck);
    this.buildSector(1);
  }

  private buildSector(sector: number): void {
    disposeObject3D(this.stageGroup);
    this.snowTiles = [];
    this.icePatches = [];
    this.cars = [];
    this.sector = sector;
    this.targetCars = 3 + sector;
    this.clearedCount = 0;
    this.rescuedCount = 0;
    this.px = 0;
    this.pz = 12;
    this.vx = 0;
    this.vz = 0;
    this.heading = 0;

    const snowMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.9 });
    for (let gx = -2; gx <= 2; gx++) {
      for (let gz = -2; gz <= 2; gz++) {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.72, 4.8), snowMat);
        mesh.position.set(gx * 5.4, 0.36, gz * 5.4);
        this.stageGroup.add(mesh);
        this.snowTiles.push({ x: gx * 5.4, z: gz * 5.4, cleared: false, mesh });
      }
    }

    // Black ice patches
    const iceMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.1, metalness: 0.4, transparent: true, opacity: 0.65 });
    const iceSpots: Array<[number, number]> = sector === 1 ? [[0, 0]] : sector === 2 ? [[-5.4, 0], [5.4, -5.4]] : [[-5.4, 5.4], [5.4, -5.4], [0, -5.4]];
    iceSpots.forEach(([ix, iz]) => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.6, 0.06, 18), iceMat);
      m.position.set(ix, 0.04, iz);
      this.stageGroup.add(m);
      this.icePatches.push({ x: ix, z: iz });
    });

    const carSpots: Array<[number, number]> = [
      [-10.5, -10.5],
      [10.5, -5.4],
      [-5.4, 5.4],
      [10.5, 10.5],
      [0, -10.8],
      [-10.8, 0],
    ];
    carSpots.slice(0, this.targetCars).forEach(([cx, cz]) => {
      const car = buildDriftCar(0xef4444);
      car.position.set(cx, 0, cz);
      this.stageGroup.add(car);
      this.cars.push({ x: cx, z: cz, rescued: false, mesh: car });
    });
  }

  protected onStartRun(): void {
    this.fuel = 100;
    this.boulderState = { x: 0, z: 0, timer: 3.0, phase: 'idle' };
    this.boulderWarn.visible = false;
    this.boulderMesh.visible = false;
    this.buildSector(1);
  }

  protected onStep(dt: number): void {
    const steer = (this.ctx.input.isHeld('KeyA') || this.ctx.input.isHeld('ArrowLeft') ? 1 : 0) -
      (this.ctx.input.isHeld('KeyD') || this.ctx.input.isHeld('ArrowRight') ? 1 : 0);
    const drive = (this.ctx.input.isHeld('KeyW') || this.ctx.input.isHeld('ArrowUp') ? 1 : 0) -
      (this.ctx.input.isHeld('KeyS') || this.ctx.input.isHeld('ArrowDown') ? 0.65 : 0);

    const onIce = this.icePatches.some((p) => Math.hypot(this.px - p.x, this.pz - p.z) < 2.6);
    this.heading += steer * (onIce ? 1.3 : 2.6) * dt;
    const targetVx = -Math.sin(this.heading) * drive * 10.0;
    const targetVz = -Math.cos(this.heading) * drive * 10.0;
    const grip = onIce ? 1.4 : 8.5;
    this.vx = THREE.MathUtils.lerp(this.vx, targetVx, 1 - Math.exp(-grip * dt));
    this.vz = THREE.MathUtils.lerp(this.vz, targetVz, 1 - Math.exp(-grip * dt));

    this.px = THREE.MathUtils.clamp(this.px + this.vx * dt, -15, 15);
    this.pz = THREE.MathUtils.clamp(this.pz + this.vz * dt, -15, 15);
    this.fuel = Math.max(0, this.fuel - (Math.abs(drive) > 0.1 ? 3.8 + this.sector * 0.45 : 1.4) * dt);

    // Avalanche boulder cycle
    this.boulderState.timer -= dt;
    if (this.boulderState.phase === 'idle' && this.boulderState.timer <= 0) {
      this.boulderState = { x: this.px + (Math.random() - 0.5) * 4, z: this.pz + (Math.random() - 0.5) * 4, timer: Math.max(1.2, 2.0 - this.sector * 0.25), phase: 'warn' };
      this.boulderWarn.position.set(this.boulderState.x, 0.08, this.boulderState.z);
      this.boulderWarn.visible = true;
      this.boulderMesh.position.set(this.boulderState.x, 12, this.boulderState.z);
      this.boulderMesh.visible = true;
    } else if (this.boulderState.phase === 'warn') {
      this.boulderMesh.position.y = Math.max(1.2, this.boulderState.timer * 7);
      this.boulderWarn.scale.setScalar(1 + Math.sin(this.elapsedRun * 14) * 0.12);
      if (this.boulderState.timer <= 0) {
        this.boulderWarn.visible = false;
        this.boulderMesh.visible = false;
        this.particles.burst(this.boulderState.x, 1, this.boulderState.z, 18, 0xf8fafc, 7);
        if (Math.hypot(this.px - this.boulderState.x, this.pz - this.boulderState.z) < 2.6) {
          this.fuel = Math.max(0, this.fuel - 22);
          this.trauma = 0.7;
          this.ctx.audio.playCrash(0.6);
        }
        this.boulderState = { x: 0, z: 0, timer: Math.max(1.6, 3.6 - this.sector * 0.6), phase: 'idle' };
      }
    }

    if (this.fuel <= 0) {
      this.triggerFinish(false, 'Out of Fuel in Blizzard', [
        { label: 'Sector', value: `${this.sector}/3` },
        { label: 'Rescued', value: `${this.rescuedCount}/${this.targetCars}` },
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

    if (this.rescuedCount >= this.targetCars) {
      this.addScore(Math.round(this.fuel * 3));
      if (this.sector >= 3) {
        this.triggerFinish(true, 'All Alpine Sectors Cleared!', [
          { label: 'Sectors', value: '3/3' },
          { label: 'Fuel Left', value: `${Math.ceil(this.fuel)}%` },
          { label: 'Score', value: `${this.score}` },
        ]);
        return;
      }
      this.fuel = Math.min(100, this.fuel + 35);
      this.buildSector(this.sector + 1);
      return;
    }

    this.truck.position.set(this.px, 0, this.pz);
    this.truck.rotation.y = this.heading;
    this.dampCamera(this.px, 14.5, this.pz + 13.5, this.px, 0.5, this.pz - 2, dt, 6);
  }

  public getHudSnapshot(): HudSnapshot {
    return {
      score: this.score,
      best: Math.max(this.ctx.bestScore, this.score),
      primaryLabel: `Sector ${this.sector}/3`,
      primaryValue: `${this.rescuedCount}/${this.targetCars} Cars`,
      secondaryLabel: 'Snow Cleared',
      secondaryValue: `${this.clearedCount}/25`,
      tertiaryLabel: 'Fuel',
      tertiaryValue: `${Math.ceil(this.fuel)}%`,
      energyPct: Math.round(this.fuel),
      statusBanner: this.boulderState.phase === 'warn' ? 'AVALANCHE WARNING — Clear Red Zone!' : 'WASD Plow Snow & Avoid Black Ice + Falling Boulders',
    };
  }
}
