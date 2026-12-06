import * as THREE from 'three';
import { disposeObject3D } from '../shared/threeHelpers';
import { BaseThreeGame, buildCrystalCluster, buildRocketShip, buildSafariAnimal } from '../shared/threeHelpers50';
import type { GameId, HudSnapshot } from '../types';

// ============================================================================
// 36. Orbit Salvagers — 3 Sectors, Orbiting Asteroids & Black Hole Gravity Pull
// ============================================================================
export class OrbitSalvagersGame extends BaseThreeGame {
  public readonly id: GameId = 'orbit-salvagers';
  private stageGroup = new THREE.Group();
  private ship!: THREE.Group;
  private scraps: Array<{ x: number; z: number; taken: boolean; mesh: THREE.Mesh }> = [];
  private asteroids: Array<{ angle: number; radius: number; speed: number; mesh: THREE.Mesh }> = [];
  private sector = 1;
  private sectorTarget = 4;
  private px = 0;
  private pz = 10;
  private vx = 0;
  private vz = 0;
  private angle = 0;
  private fuel = 100;
  private cargo = 0;
  private totalScrap = 0;
  private hitCooldown = 0;

  protected setupScene(): void {
    this.setupAtmosphere(0x030712, 35, 110, { skyColor: 0x60a5fa, groundColor: 0x0f172a });
    this.stageGroup = new THREE.Group();
    this.root.add(this.stageGroup);

    const dock = new THREE.Mesh(
      new THREE.TorusGeometry(2.2, 0.25, 10, 24),
      new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x16a34a, emissiveIntensity: 0.8 }),
    );
    dock.rotation.x = Math.PI / 2;
    dock.position.set(0, 0, 10.5);
    this.root.add(dock);

    this.ship = buildRocketShip(0x60a5fa);
    this.root.add(this.ship);
  }

  protected onStartRun(): void {
    this.sector = 1;
    this.totalScrap = 0;
    this.fuel = 100;
    this.loadSector(1);
  }

  private loadSector(sec: number): void {
    disposeObject3D(this.stageGroup);
    this.scraps = [];
    this.asteroids = [];
    this.sector = sec;
    this.sectorTarget = sec === 1 ? 4 : sec === 2 ? 5 : 6;
    this.px = 0;
    this.pz = 10.5;
    this.vx = 0;
    this.vz = 0;
    this.angle = 0;
    this.cargo = 0;
    this.hitCooldown = 0;

    if (sec === 3) {
      const hole = new THREE.Mesh(
        new THREE.SphereGeometry(1.5, 16, 12),
        new THREE.MeshStandardMaterial({ color: 0x090d16, emissive: 0x7c3aed, emissiveIntensity: 0.9 }),
      );
      hole.position.set(0, 0.4, -1);
      this.stageGroup.add(hole);
    }

    for (let i = 0; i < this.sectorTarget; i++) {
      const a = (i / this.sectorTarget) * Math.PI * 2 + sec * 0.4;
      const sx = Math.cos(a) * (7.5 + (i % 2) * 2.5);
      const sz = Math.sin(a) * 7.5 - 1.5;
      const m = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.65, 0),
        new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xd97706, emissiveIntensity: 0.55, metalness: 0.7 }),
      );
      m.position.set(sx, 0.5, sz);
      this.stageGroup.add(m);
      this.scraps.push({ x: sx, z: sz, taken: false, mesh: m });
    }

    const astCount = sec === 1 ? 2 : sec === 2 ? 4 : 5;
    for (let i = 0; i < astCount; i++) {
      const m = new THREE.Mesh(
        new THREE.DodecahedronGeometry(0.95, 0),
        new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.85, flatShading: true }),
      );
      const rad = 4.2 + i * 1.9;
      this.stageGroup.add(m);
      this.asteroids.push({ angle: i * 1.5, radius: rad, speed: (i % 2 === 0 ? 1 : -1) * (0.7 + sec * 0.25), mesh: m });
    }
  }

  protected onStep(rawDt: number): void {
    const dt = Math.min(rawDt, 0.05);
    if (this.hitCooldown > 0) this.hitCooldown = Math.max(0, this.hitCooldown - dt);

    const rot = (this.ctx.input.isHeld('KeyA') || this.ctx.input.isHeld('ArrowLeft') ? 1 : 0) -
      (this.ctx.input.isHeld('KeyD') || this.ctx.input.isHeld('ArrowRight') ? 1 : 0);
    const thrust = this.ctx.input.isHeld('KeyW') || this.ctx.input.isHeld('ArrowUp') ? 1 : 0;
    const brake = this.ctx.input.isHeld('KeyS') || this.ctx.input.isHeld('ArrowDown') ? 1 : 0;

    this.angle += rot * 3.0 * dt;
    if (thrust && this.fuel > 0) {
      this.vx -= Math.sin(this.angle) * 12 * dt;
      this.vz -= Math.cos(this.angle) * 12 * dt;
      this.fuel = Math.max(0, this.fuel - 5.2 * dt);
    }
    if (brake) {
      this.vx *= 1 - dt * 2.8;
      this.vz *= 1 - dt * 2.8;
    }

    // Black hole pull in Sector 3
    if (this.sector === 3) {
      const dx = 0 - this.px;
      const dz = -1 - this.pz;
      const d = Math.hypot(dx, dz);
      if (d < 1.6) {
        this.triggerFinish(false, 'Pulled Into Singularity!', [
          { label: 'Sector', value: '3/3' },
          { label: 'Scrap Banked', value: `${this.totalScrap}` },
          { label: 'Score', value: `${this.score}` },
        ]);
        return;
      }
      if (d > 0.5) {
        const pull = 18 / (d * d + 6);
        this.vx += (dx / d) * pull * dt;
        this.vz += (dz / d) * pull * dt;
      }
    }

    this.px = THREE.MathUtils.clamp(this.px + this.vx * dt, -15, 15);
    this.pz = THREE.MathUtils.clamp(this.pz + this.vz * dt, -15, 15);

    this.asteroids.forEach((a) => {
      a.angle += a.speed * dt;
      const ax = Math.cos(a.angle) * a.radius;
      const az = Math.sin(a.angle) * a.radius - 1.0;
      a.mesh.position.set(ax, 0.5, az);
      a.mesh.rotation.y += dt * 1.5;
      if (this.hitCooldown <= 0 && Math.hypot(ax - this.px, az - this.pz) < 1.45) {
        this.hitCooldown = 0.7;
        this.fuel = Math.max(0, this.fuel - 16);
        this.vx = -this.vx * 0.7 + (this.px - ax) * 2.2;
        this.vz = -this.vz * 0.7 + (this.pz - az) * 2.2;
        this.trauma = 0.65;
        this.particles.burst(this.px, 0.6, this.pz, 14, 0xef4444, 6);
        this.ctx.audio.playHurt();
      }
    });

    this.scraps.forEach((s) => {
      s.mesh.rotation.y += dt * 2.2;
      if (!s.taken && Math.hypot(s.x - this.px, s.z - this.pz) < 1.55) {
        s.taken = true;
        s.mesh.visible = false;
        this.cargo++;
        this.totalScrap++;
        this.addScore(180 + this.sector * 40);
        this.ctx.audio.playPickup();
        this.particles.burst(s.x, 0.5, s.z, 12, 0xfacc15, 5);
      }
    });

    if (this.cargo >= this.sectorTarget && Math.hypot(this.px, this.pz - 10.5) < 2.5) {
      if (this.sector < 3) {
        this.fuel = Math.min(100, this.fuel + 35);
        this.addScore(350);
        this.ctx.audio.playWin();
        this.loadSector(this.sector + 1);
        return;
      } else {
        this.addScore(Math.round(this.fuel * 5));
        this.triggerFinish(true, 'All Sectors Salvaged!', [
          { label: 'Sectors', value: '3/3' },
          { label: 'Scrap Banked', value: `${this.totalScrap}` },
          { label: 'Fuel Left', value: `${Math.ceil(this.fuel)}%` },
        ]);
        return;
      }
    }

    if (this.fuel <= 0 && Math.hypot(this.vx, this.vz) < 0.35) {
      this.triggerFinish(false, 'Stranded Without Fuel!', [
        { label: 'Sector', value: `${this.sector}/3` },
        { label: 'Scrap', value: `${this.totalScrap}` },
        { label: 'Score', value: `${this.score}` },
      ]);
      return;
    }

    this.ship.position.set(this.px, 0, this.pz);
    this.ship.rotation.y = this.angle;
    this.dampCamera(this.px * 0.45, 16, this.pz + 13, this.px, 0, this.pz, dt, 6);
  }

  public getHudSnapshot(): HudSnapshot {
    return {
      score: this.score,
      best: Math.max(this.ctx.bestScore, this.score),
      primaryLabel: `Sector ${this.sector}/3`,
      primaryValue: `${this.cargo}/${this.sectorTarget}`,
      secondaryLabel: 'Fuel',
      secondaryValue: `${Math.ceil(this.fuel)}%`,
      energyPct: Math.round(this.fuel),
      statusBanner:
        this.cargo >= this.sectorTarget
          ? 'Return to Green Dock Ring to Deliver Cargo!'
          : 'WASD Thrust & Steer · Dodge Red Asteroids · Black Hole Pull in Sector 3!',
    };
  }
}

// ============================================================================
// 37. Dino Dig Site — 3 Seeded Sites, Delicate Brush Rule & Finite Stamina
// ============================================================================
export class DinoDigSiteGame extends BaseThreeGame {
  public readonly id: GameId = 'dino-dig-site';
  private cells: Array<{ gx: number; gz: number; layer: number; hasBone: boolean; unearthed: boolean; shattered: boolean; mesh: THREE.Mesh }> = [];
  private tool: 'scan' | 'pick' | 'brush' = 'scan';
  private site = 1;
  private bonesFound = 0;
  private siteTarget = 4;
  private shattered = 0;
  private stamina = 24;

  protected setupScene(): void {
    this.setupAtmosphere(0x451a03, 24, 75, { skyColor: 0xfde68a, groundColor: 0x78350f });
    this.cells = [];
    for (let gx = -2; gx <= 2; gx++) {
      for (let gz = -2; gz <= 2; gz++) {
        const m = new THREE.Mesh(
          new THREE.BoxGeometry(2.1, 0.9, 2.1),
          new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.9 }),
        );
        m.position.set(gx * 2.3, 0.45, gz * 2.3);
        this.root.add(m);
        this.cells.push({ gx, gz, layer: 2, hasBone: false, unearthed: false, shattered: false, mesh: m });
      }
    }
  }

  protected onStartRun(): void {
    this.site = 1;
    this.shattered = 0;
    this.loadSite(1);
  }

  private loadSite(s: number): void {
    this.site = s;
    this.bonesFound = 0;
    this.siteTarget = s === 1 ? 4 : s === 2 ? 5 : 6;
    this.stamina = s === 1 ? 22 : s === 2 ? 25 : 27;
    this.tool = 'scan';

    // Deterministic seeded fossil shuffle
    let seed = ((this.ctx.dailySeed ?? 2026) + s * 7919) >>> 0;
    const indices = this.cells.map((_, i) => i);
    for (let i = indices.length - 1; i > 0; i--) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const j = seed % (i + 1);
      [indices[i], indices[j]] = [indices[j], indices[i]];
    }
    const boneSet = new Set(indices.slice(0, this.siteTarget));

    this.cells.forEach((c, idx) => {
      c.layer = 2;
      c.hasBone = boneSet.has(idx);
      c.unearthed = false;
      c.shattered = false;
      c.mesh.scale.y = 1;
      (c.mesh.material as THREE.MeshStandardMaterial).color.setHex(0xb45309);
    });
  }

  public override handleKeyDown(code: string): void {
    if (code === 'Digit1') this.tool = 'scan';
    if (code === 'Digit2') this.tool = 'pick';
    if (code === 'Digit3') this.tool = 'brush';
  }

  public override selectTool(toolId: string): void {
    if (toolId === 'scan' || toolId === 'pick' || toolId === 'brush') this.tool = toolId;
  }

  public override handlePointerDown(ndcX: number, ndcY: number): void {
    const hits = this.raycastObjects(ndcX, ndcY, this.cells.map((c) => c.mesh));
    if (hits.length === 0) return;
    const cell = this.cells.find((c) => c.mesh === hits[0].object);
    if (!cell || cell.unearthed || cell.shattered) return;

    if (this.stamina <= 0) {
      this.ctx.audio.playHurt();
      return;
    }

    if (this.tool === 'scan') {
      this.stamina--;
      (cell.mesh.material as THREE.MeshStandardMaterial).color.setHex(cell.hasBone ? 0x38bdf8 : 0x78350f);
      this.ctx.audio.playClick();
    } else if (this.tool === 'pick') {
      if (cell.layer === 2) {
        this.stamina--;
        cell.layer = 1;
        cell.mesh.scale.y = 0.55;
        (cell.mesh.material as THREE.MeshStandardMaterial).color.setHex(cell.hasBone ? 0x60a5fa : 0x92400e);
        this.particles.burst(cell.mesh.position.x, 0.8, cell.mesh.position.z, 8, 0xd97706, 4);
        this.ctx.audio.playClick();
      } else if (cell.layer === 1) {
        this.stamina--;
        if (cell.hasBone) {
          // Pickaxe on fragile Layer 1 shatters the bone!
          cell.shattered = true;
          cell.layer = 0;
          cell.mesh.scale.y = 0.2;
          (cell.mesh.material as THREE.MeshStandardMaterial).color.setHex(0xef4444);
          this.shattered++;
          this.trauma = 0.55;
          this.ctx.audio.playHurt();
          this.triggerFinish(false, 'Fossil Shattered by Pickaxe!', [
            { label: 'Site', value: `${this.site}/3` },
            { label: 'Tip', value: 'Use Soft Brush [3] on Layer 1' },
            { label: 'Score', value: `${this.score}` },
          ]);
          return;
        } else {
          cell.layer = 0;
          cell.mesh.scale.y = 0.25;
          (cell.mesh.material as THREE.MeshStandardMaterial).color.setHex(0x57534e);
          this.ctx.audio.playClick();
        }
      }
    } else if (this.tool === 'brush') {
      if (cell.layer === 2) {
        // Hard rock resists brush
        this.ctx.audio.playHurt();
        return;
      }
      if (cell.layer === 1) {
        this.stamina--;
        cell.layer = 0;
        cell.mesh.scale.y = 0.35;
        if (cell.hasBone) {
          cell.unearthed = true;
          (cell.mesh.material as THREE.MeshStandardMaterial).color.setHex(0xfef3c7);
          this.bonesFound++;
          this.addScore(240 + this.site * 50);
          this.ctx.audio.playWin();
          this.particles.burst(cell.mesh.position.x, 0.9, cell.mesh.position.z, 12, 0xfacc15, 5);
          if (this.bonesFound >= this.siteTarget) {
            if (this.site < 3) {
              this.addScore(this.stamina * 20);
              this.loadSite(this.site + 1);
            } else {
              this.triggerFinish(true, 'Museum Collection Complete!', [
                { label: 'Dig Sites', value: '3/3' },
                { label: 'Stamina Left', value: `${this.stamina}` },
                { label: 'Score', value: `${this.score}` },
              ]);
            }
            return;
          }
        } else {
          (cell.mesh.material as THREE.MeshStandardMaterial).color.setHex(0x57534e);
          this.ctx.audio.playClick();
        }
      }
    }

    const remainingBones = this.siteTarget - this.bonesFound;
    if (this.stamina < remainingBones && remainingBones > 0) {
      this.triggerFinish(false, 'Crew Exhausted!', [
        { label: 'Site', value: `${this.site}/3` },
        { label: 'Fossils', value: `${this.bonesFound}/${this.siteTarget}` },
        { label: 'Score', value: `${this.score}` },
      ]);
    }
  }

  protected onStep(dt: number): void {
    this.dampCamera(0, 12, 11, 0, 0, 0, dt, 6);
  }

  public getHudSnapshot(): HudSnapshot {
    return {
      score: this.score,
      best: Math.max(this.ctx.bestScore, this.score),
      primaryLabel: `Site ${this.site}/3`,
      primaryValue: `${this.bonesFound}/${this.siteTarget}`,
      secondaryLabel: 'Stamina',
      secondaryValue: `${this.stamina}`,
      statusBanner: '1 Scan (Blue=Bone) · 2 Pickaxe Breaks Rock (Layer 2) · 3 Soft Brush Exposes Bone!',
      tools: [
        { id: 'scan', label: 'Radar Scan', keyHint: '1', badgeText: '1 Stam', roleHint: 'Find Bone', active: this.tool === 'scan' },
        { id: 'pick', label: 'Pickaxe', keyHint: '2', badgeText: 'Layer 2', roleHint: 'Do Not Shatter!', active: this.tool === 'pick' },
        { id: 'brush', label: 'Soft Brush', keyHint: '3', badgeText: 'Layer 1', roleHint: 'Safe Expose', active: this.tool === 'brush' },
      ],
    };
  }
}

// ============================================================================
// 38. Crystal Cavern Miner — 3 Depths, Maze Pillars & Shadow Bats
// ============================================================================
export class CrystalCavernMinerGame extends BaseThreeGame {
  public readonly id: GameId = 'crystal-cavern-miner';
  private stageGroup = new THREE.Group();
  private miner!: THREE.Mesh;
  private crystals: Array<{ mined: boolean; mesh: THREE.Group }> = [];
  private pillars: Array<{ x: number; z: number; r: number }> = [];
  private bats: Array<{ x: number; z: number; vx: number; vz: number; mesh: THREE.Mesh }> = [];
  private depth = 1;
  private px = 0;
  private pz = 9;
  private battery = 100;
  private minedCount = 0;
  private depthTarget = 4;
  private totalMined = 0;
  private hitCooldown = 0;

  protected setupScene(): void {
    this.setupAtmosphere(0x090d16, 16, 46, { skyColor: 0xc084fc, groundColor: 0x0f172a });
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(24, 24),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.9 }),
    );
    floor.rotation.x = -Math.PI / 2;
    this.root.add(floor);

    const camp = new THREE.Mesh(
      new THREE.CylinderGeometry(1.5, 1.5, 0.25, 16),
      new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x16a34a, emissiveIntensity: 0.75 }),
    );
    camp.position.set(0, 0.14, 9);
    this.root.add(camp);

    this.stageGroup = new THREE.Group();
    this.root.add(this.stageGroup);

    this.miner = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.42, 0.7, 6, 10),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.4 }),
    );
    this.miner.position.set(0, 0.8, 9);
    this.root.add(this.miner);
  }

  protected onStartRun(): void {
    this.depth = 1;
    this.totalMined = 0;
    this.battery = 100;
    this.loadDepth(1);
  }

  private loadDepth(d: number): void {
    disposeObject3D(this.stageGroup);
    this.crystals = [];
    this.pillars = [];
    this.bats = [];
    this.depth = d;
    this.depthTarget = d === 1 ? 4 : d === 2 ? 5 : 6;
    this.minedCount = 0;
    this.px = 0;
    this.pz = 9;
    this.hitCooldown = 0;

    const coords: Array<[number, number]> = [
      [-6.5, 3],
      [6.5, 2],
      [-6, -5],
      [6, -6],
      [0, -8.5],
      [-2.5, -1.5],
    ];
    for (let i = 0; i < this.depthTarget; i++) {
      const [cx, cz] = coords[i];
      const grp = buildCrystalCluster(0xc084fc);
      grp.position.set(cx, 0, cz);
      this.stageGroup.add(grp);
      this.crystals.push({ mined: false, mesh: grp });
    }

    const pillarCoords: Array<[number, number]> = [
      [-3.2, 4.2],
      [3.2, 4.2],
      [0, -2.5],
      [-4.2, -2],
      [4.2, -2.5],
    ];
    for (let i = 0; i < d + 2; i++) {
      const [px, pz] = pillarCoords[i];
      const pil = new THREE.Mesh(
        new THREE.CylinderGeometry(1.05, 1.25, 3.2, 8),
        new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.9, flatShading: true }),
      );
      pil.position.set(px, 1.6, pz);
      this.stageGroup.add(pil);
      this.pillars.push({ x: px, z: pz, r: 1.45 });
    }

    const batCount = d + 1;
    for (let i = 0; i < batCount; i++) {
      const bm = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.55, 0),
        new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xb91c1c, emissiveIntensity: 0.8 }),
      );
      const bz = -5 + i * 3.8;
      bm.position.set(-7, 1.0, bz);
      this.stageGroup.add(bm);
      this.bats.push({ x: -7, z: bz, vx: (i % 2 === 0 ? 1 : -1) * (4.2 + d * 1.1), vz: 0, mesh: bm });
    }
  }

  protected onStep(rawDt: number): void {
    const dt = Math.min(rawDt, 0.05);
    if (this.hitCooldown > 0) this.hitCooldown = Math.max(0, this.hitCooldown - dt);

    const mx = (this.ctx.input.isHeld('KeyD') || this.ctx.input.isHeld('ArrowRight') ? 1 : 0) -
      (this.ctx.input.isHeld('KeyA') || this.ctx.input.isHeld('ArrowLeft') ? 1 : 0);
    const mz = (this.ctx.input.isHeld('KeyS') || this.ctx.input.isHeld('ArrowDown') ? 1 : 0) -
      (this.ctx.input.isHeld('KeyW') || this.ctx.input.isHeld('ArrowUp') ? 1 : 0);
    this.px = THREE.MathUtils.clamp(this.px + mx * 7.6 * dt, -10.5, 10.5);
    this.pz = THREE.MathUtils.clamp(this.pz + mz * 7.6 * dt, -10.5, 10.5);

    for (const p of this.pillars) {
      const dx = this.px - p.x;
      const dz = this.pz - p.z;
      const dist = Math.hypot(dx, dz);
      if (dist < p.r && dist > 0.001) {
        this.px = p.x + (dx / dist) * p.r;
        this.pz = p.z + (dz / dist) * p.r;
      }
    }

    const atCamp = Math.hypot(this.px, this.pz - 9) < 1.8;
    const drain = 3.8 + this.depth * 0.9;
    this.battery = atCamp ? Math.min(100, this.battery + 35 * dt) : Math.max(0, this.battery - drain * dt);

    this.bats.forEach((b) => {
      b.x += b.vx * dt;
      if (b.x > 8.5 || b.x < -8.5) b.vx *= -1;
      b.mesh.position.set(b.x, 1.0 + Math.sin(this.elapsedRun * 7 + b.z) * 0.25, b.z);
      b.mesh.rotation.y += dt * 4;
      if (this.hitCooldown <= 0 && Math.hypot(b.x - this.px, b.z - this.pz) < 1.1) {
        this.hitCooldown = 0.8;
        this.battery = Math.max(0, this.battery - 18);
        this.trauma = 0.5;
        this.ctx.audio.playHurt();
        this.particles.burst(this.px, 1, this.pz, 12, 0xef4444, 5);
      }
    });

    if (this.battery <= 0) {
      this.triggerFinish(false, 'Headlamp Drained in the Dark!', [
        { label: 'Depth', value: `${this.depth}/3` },
        { label: 'Crystals', value: `${this.totalMined}` },
        { label: 'Score', value: `${this.score}` },
      ]);
      return;
    }

    this.crystals.forEach((c) => {
      if (!c.mined && Math.hypot(c.mesh.position.x - this.px, c.mesh.position.z - this.pz) < 1.55) {
        c.mined = true;
        c.mesh.visible = false;
        this.minedCount++;
        this.totalMined++;
        this.addScore(200 + this.depth * 50);
        this.ctx.audio.playPickup();
        this.particles.burst(c.mesh.position.x, 1, c.mesh.position.z, 14, 0xc084fc, 5);
      }
    });

    if (this.minedCount >= this.depthTarget && atCamp) {
      if (this.depth < 3) {
        this.addScore(320);
        this.ctx.audio.playWin();
        this.loadDepth(this.depth + 1);
        return;
      } else {
        this.addScore(Math.round(this.battery * 4));
        this.triggerFinish(true, 'Deep Core Escaped!', [
          { label: 'Depths Cleared', value: '3/3' },
          { label: 'Crystals', value: `${this.totalMined}` },
          { label: 'Battery', value: `${Math.ceil(this.battery)}%` },
        ]);
        return;
      }
    }

    this.miner.position.set(this.px, 0.8, this.pz);
    this.dampCamera(this.px * 0.5, 11.5, this.pz + 11, this.px, 0.5, this.pz, dt, 6);
  }

  public getHudSnapshot(): HudSnapshot {
    return {
      score: this.score,
      best: Math.max(this.ctx.bestScore, this.score),
      primaryLabel: `Depth ${this.depth}/3`,
      primaryValue: `${this.minedCount}/${this.depthTarget}`,
      secondaryLabel: 'Lamp',
      secondaryValue: `${Math.ceil(this.battery)}%`,
      energyPct: Math.round(this.battery),
      statusBanner:
        this.minedCount >= this.depthTarget
          ? 'Return to Green Lift Camp to Descend!'
          : 'WASD Mine Crystals · Dodge Red Shadow Bats (-18% Lamp) · Recharge at Lift!',
    };
  }
}

// ============================================================================
// 39. Wildlife Photo Safari — 3 Expeditions, Skittish Wildlife & Boulders
// ============================================================================
export class WildlifePhotoSafariGame extends BaseThreeGame {
  public readonly id: GameId = 'wildlife-photo-safari';
  private stageGroup = new THREE.Group();
  private animals: Array<{ kind: 'giraffe' | 'lion' | 'elephant'; shot: boolean; baseX: number; baseZ: number; fleeTimer: number; group: THREE.Group }> = [];
  private boulders: Array<{ x: number; z: number; r: number }> = [];
  private expedition = 1;
  private camX = 0;
  private camZ = 8;
  private photosLeft = 5;
  private snapped = 0;
  private totalSnapped = 0;

  protected setupScene(): void {
    this.setupAtmosphere(0xfde68a, 30, 95, { skyColor: 0xfef9c3, groundColor: 0x65a30d });
    const savanna = new THREE.Mesh(
      new THREE.PlaneGeometry(36, 36),
      new THREE.MeshStandardMaterial({ color: 0x84cc16, roughness: 0.85 }),
    );
    savanna.rotation.x = -Math.PI / 2;
    this.root.add(savanna);

    this.stageGroup = new THREE.Group();
    this.root.add(this.stageGroup);
  }

  protected onStartRun(): void {
    this.expedition = 1;
    this.totalSnapped = 0;
    this.loadExpedition(1);
  }

  private loadExpedition(exp: number): void {
    disposeObject3D(this.stageGroup);
    this.animals = [];
    this.boulders = [];
    this.expedition = exp;
    this.camX = 0;
    this.camZ = 8;
    this.snapped = 0;
    this.photosLeft = exp === 1 ? 5 : exp === 2 ? 6 : 7;

    const specs: Array<['giraffe' | 'lion' | 'elephant', number, number]> = [
      ['giraffe', -6.5, -2.5],
      ['lion', 0, -4.5],
      ['elephant', 6.5, -2.5],
      ['giraffe', -5, -8.5],
      ['lion', 5, -8.5],
    ];
    const count = exp === 1 ? 3 : exp === 2 ? 4 : 5;
    for (let i = 0; i < count; i++) {
      const [kind, bx, bz] = specs[i];
      const grp = buildSafariAnimal(kind);
      grp.position.set(bx, 0, bz);
      this.stageGroup.add(grp);
      this.animals.push({ kind, shot: false, baseX: bx, baseZ: bz, fleeTimer: 0, group: grp });
    }

    const boulderCoords: Array<[number, number]> = [
      [-3, 1.5],
      [3.5, 0.5],
      [0, -1.5],
    ];
    for (let i = 0; i < (exp >= 2 ? 3 : 1); i++) {
      const [rx, rz] = boulderCoords[i];
      const rock = new THREE.Mesh(
        new THREE.DodecahedronGeometry(1.1, 0),
        new THREE.MeshStandardMaterial({ color: 0x78716c, roughness: 0.9, flatShading: true }),
      );
      rock.position.set(rx, 0.7, rz);
      this.stageGroup.add(rock);
      this.boulders.push({ x: rx, z: rz, r: 1.5 });
    }
  }

  public override handleKeyDown(code: string): void {
    if (code === 'Space') this.takePhoto();
  }

  public override handleAction(actionId: string): void {
    if (actionId === 'snap') this.takePhoto();
  }

  private takePhoto(): void {
    if (this.photosLeft <= 0) return;
    this.photosLeft--;
    this.ctx.audio.playClick();

    let bestAnimal: (typeof this.animals)[number] | null = null;
    let bestD = 999;
    const focusZ = this.camZ - 6.5;
    for (const a of this.animals) {
      const d = Math.hypot(a.group.position.x - this.camX, a.group.position.z - focusZ);
      if (d < bestD) {
        bestD = d;
        bestAnimal = a;
      }
    }

    if (bestAnimal && bestD < 3.6 && !bestAnimal.shot) {
      bestAnimal.shot = true;
      this.snapped++;
      this.totalSnapped++;
      this.addScore(Math.round(320 - bestD * 45));
      this.ctx.audio.playWin();
      this.particles.burst(bestAnimal.group.position.x, 1.5, bestAnimal.group.position.z, 14, 0xfacc15, 5);
      if (this.snapped >= this.animals.length) {
        if (this.expedition < 3) {
          this.addScore(300 + this.photosLeft * 60);
          this.loadExpedition(this.expedition + 1);
          return;
        } else {
          this.triggerFinish(true, 'National Reserve Portfolio Complete!', [
            { label: 'Expeditions', value: '3/3' },
            { label: 'Photos Taken', value: `${this.totalSnapped}` },
            { label: 'Score', value: `${this.score}` },
          ]);
          return;
        }
      }
    } else {
      // Bad snap spooks nearby animals
      this.animals.forEach((a) => {
        if (!a.shot) a.fleeTimer = 2.0;
      });
      this.ctx.audio.playHurt();
    }

    if (this.photosLeft <= 0 && this.snapped < this.animals.length) {
      this.triggerFinish(false, 'Out of Film!', [
        { label: 'Expedition', value: `${this.expedition}/3` },
        { label: 'Captured', value: `${this.snapped}/${this.animals.length}` },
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
    this.camX = THREE.MathUtils.clamp(this.camX + mx * 8.2 * dt, -11, 11);
    this.camZ = THREE.MathUtils.clamp(this.camZ + mz * 8.2 * dt, -3, 12);

    for (const b of this.boulders) {
      const dx = this.camX - b.x;
      const dz = this.camZ - b.z;
      const d = Math.hypot(dx, dz);
      if (d < b.r && d > 0.001) {
        this.camX = b.x + (dx / d) * b.r;
        this.camZ = b.z + (dz / d) * b.r;
      }
    }

    this.animals.forEach((a, i) => {
      if (a.fleeTimer > 0) a.fleeTimer = Math.max(0, a.fleeTimer - dt);
      const speedMult = a.fleeTimer > 0 ? 2.4 : 0.9 + this.expedition * 0.25;
      const sway = Math.sin(this.elapsedRun * speedMult + i * 1.4) * (a.fleeTimer > 0 ? 4.2 : 2.5);
      a.group.position.x = a.baseX + sway;
      a.group.position.z = a.baseZ + (a.fleeTimer > 0 ? -1.8 : 0);
      a.group.rotation.y = Math.cos(this.elapsedRun * speedMult + i * 1.4) > 0 ? -Math.PI / 2 : Math.PI / 2;
    });

    this.dampCamera(this.camX, 3.2, this.camZ, this.camX, 1.2, this.camZ - 7.5, dt, 7);
  }

  public getHudSnapshot(): HudSnapshot {
    return {
      score: this.score,
      best: Math.max(this.ctx.bestScore, this.score),
      primaryLabel: `Safari ${this.expedition}/3`,
      primaryValue: `${this.snapped}/${this.animals.length}`,
      secondaryLabel: 'Film Left',
      secondaryValue: `${this.photosLeft}`,
      statusBanner: 'WASD Steer Jeep Around Boulders · Space Snap Before Film Runs Out!',
      actions: [{ id: 'snap', label: 'Snap Photo', keyHint: 'Space', primary: true }],
    };
  }
}

// ============================================================================
// 40. Fossil Sorter — 3 Museum Specimens, Asymmetric 4-Way Bone Rotation & Timer
// ============================================================================
export class FossilSorterGame extends BaseThreeGame {
  public readonly id: GameId = 'fossil-sorter';
  private stageGroup = new THREE.Group();
  private pieces: Array<{ rotIdx: number; placed: boolean; group: THREE.Group; mainMat: THREE.MeshStandardMaterial }> = [];
  private specimen = 1;
  private selectedIdx = 0;
  private timeLeft = 36;
  private readonly specimenSpecs = [
    { name: 'Velociraptor', count: 4, time: 36 },
    { name: 'Triceratops', count: 6, time: 40 },
    { name: 'T-Rex Skull', count: 8, time: 44 },
  ];

  protected setupScene(): void {
    this.setupAtmosphere(0x1c1917, 22, 65, { skyColor: 0xfbbf24, groundColor: 0x292524 });
    const table = new THREE.Mesh(
      new THREE.BoxGeometry(16, 0.4, 11),
      new THREE.MeshStandardMaterial({ color: 0x44403c, roughness: 0.7 }),
    );
    table.position.y = -0.2;
    this.root.add(table);

    this.stageGroup = new THREE.Group();
    this.root.add(this.stageGroup);
  }

  protected onStartRun(): void {
    this.specimen = 1;
    this.loadSpecimen(1);
  }

  private loadSpecimen(specIdx: number): void {
    disposeObject3D(this.stageGroup);
    this.pieces = [];
    this.specimen = specIdx;
    this.selectedIdx = 0;
    const cfg = this.specimenSpecs[specIdx - 1];
    this.timeLeft = cfg.time;

    const cols = cfg.count <= 4 ? 4 : cfg.count === 6 ? 3 : 4;
    const rows = Math.ceil(cfg.count / cols);
    const sx = 3.0;
    const sz = 2.8;
    const ox = -((cols - 1) * sx) / 2;
    const oz = -((rows - 1) * sz) / 2;

    for (let i = 0; i < cfg.count; i++) {
      const gx = i % cols;
      const gz = Math.floor(i / cols);
      const grp = new THREE.Group();
      grp.position.set(ox + gx * sx, 0.25, oz + gz * sz);

      const mat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.45 });
      const spine = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.32, 0.55), mat);
      // Asymmetric rib spur pointing North (-Z) when aligned (rotIdx === 0)
      const spur = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.34, 0.65), mat);
      spur.position.set(0.4, 0, -0.5);
      const notch = new THREE.Mesh(
        new THREE.SphereGeometry(0.18, 8, 8),
        new THREE.MeshStandardMaterial({ color: 0xf97316, emissive: 0xea580c, emissiveIntensity: 0.5 }),
      );
      notch.position.set(0.4, 0.2, -0.75);
      grp.add(spine, spur, notch);

      // Socket silhouette hint under piece pointing North-East (0 deg)
      const targetMarker = new THREE.Mesh(
        new THREE.BoxGeometry(0.24, 0.08, 0.4),
        new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x16a34a, emissiveIntensity: 0.6 }),
      );
      targetMarker.position.set(ox + gx * sx + 0.4, 0.04, oz + gz * sz - 1.05);
      this.stageGroup.add(targetMarker);

      const rotIdx = ((i + specIdx) % 3) + 1; // guaranteed 1..3 (never already 0)
      grp.rotation.y = -rotIdx * (Math.PI / 2);
      this.stageGroup.add(grp);
      this.pieces.push({ rotIdx, placed: false, group: grp, mainMat: mat });
    }
  }

  public override handlePointerDown(ndcX: number, ndcY: number): void {
    const hits = this.raycastObjects(ndcX, ndcY, this.pieces.map((p) => p.group));
    if (hits.length === 0) return;
    let obj: THREE.Object3D | null = hits[0].object;
    while (obj && obj.parent !== this.stageGroup) obj = obj.parent;
    const idx = this.pieces.findIndex((p) => p.group === obj);
    if (idx >= 0) this.rotatePiece(idx);
  }

  public override handleKeyDown(code: string): void {
    if (code >= 'Digit1' && code <= 'Digit8') {
      const idx = Number(code.replace('Digit', '')) - 1;
      if (idx < this.pieces.length) this.rotatePiece(idx);
    }
    if (code === 'KeyR' || code === 'Space') this.rotatePiece(this.selectedIdx);
  }

  public override selectTool(toolId: string): void {
    const idx = Number(toolId.replace('b', ''));
    if (!Number.isNaN(idx)) this.rotatePiece(idx);
  }

  private rotatePiece(idx: number): void {
    const p = this.pieces[idx];
    if (!p) return;
    this.selectedIdx = idx;
    p.rotIdx = (p.rotIdx + 1) % 4;
    p.placed = p.rotIdx === 0;
    this.ctx.audio.playClick();
    if (p.placed) {
      this.addScore(80);
      this.particles.burst(p.group.position.x, 0.6, p.group.position.z, 8, 0xfacc15, 4);
    }

    if (this.pieces.every((pc) => pc.placed)) {
      this.addScore(350 + Math.round(this.timeLeft * 12));
      this.ctx.audio.playWin();
      if (this.specimen < 3) {
        this.loadSpecimen(this.specimen + 1);
      } else {
        this.triggerFinish(true, 'Museum Wing Restored!', [
          { label: 'Specimens', value: '3/3' },
          { label: 'Time Left', value: `${Math.ceil(this.timeLeft)}s` },
          { label: 'Score', value: `${this.score}` },
        ]);
      }
    }
  }

  protected onStep(rawDt: number): void {
    const dt = Math.min(rawDt, 0.05);
    this.timeLeft = Math.max(0, this.timeLeft - dt);
    if (this.timeLeft <= 0) {
      this.triggerFinish(false, 'Exhibition Deadline Missed!', [
        { label: 'Specimen', value: `${this.specimen}/3` },
        { label: 'Aligned', value: `${this.pieces.filter((p) => p.placed).length}/${this.pieces.length}` },
        { label: 'Score', value: `${this.score}` },
      ]);
      return;
    }

    this.pieces.forEach((p) => {
      const targetAngle = -p.rotIdx * (Math.PI / 2);
      p.group.rotation.y = THREE.MathUtils.damp(p.group.rotation.y, targetAngle, 12, dt);
      p.mainMat.color.setHex(p.placed ? 0xfacc15 : 0xfef3c7);
    });
    this.dampCamera(0, 11.5, 9.5, 0, 0, 0, dt, 6);
  }

  public getHudSnapshot(): HudSnapshot {
    const done = this.pieces.filter((p) => p.placed).length;
    const cfg = this.specimenSpecs[this.specimen - 1];
    return {
      score: this.score,
      best: Math.max(this.ctx.bestScore, this.score),
      primaryLabel: `${cfg.name} (${this.specimen}/3)`,
      primaryValue: `${done}/${this.pieces.length}`,
      secondaryLabel: 'Timer',
      secondaryValue: `${Math.ceil(this.timeLeft)}s`,
      statusBanner: 'Click or 1-8 Rotate L-Shaped Bones 90° Until Orange Tip Aligns With Green Marker!',
      tools: this.pieces.map((p, i) => ({
        id: `b${i}`,
        label: `Bone ${i + 1}`,
        keyHint: `${i + 1}`,
        badgeText: p.placed ? 'Locked' : `${p.rotIdx * 90}°`,
        roleHint: 'Turn 90°',
        active: p.placed,
      })),
    };
  }
}
