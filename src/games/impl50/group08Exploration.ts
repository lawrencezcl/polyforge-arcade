import * as THREE from 'three';
import { BaseThreeGame, buildCrystalCluster, buildRocketShip, buildSafariAnimal } from '../shared/threeHelpers50';
import type { GameId, HudSnapshot } from '../types';

// ============================================================================
// 36. Orbit Salvagers — Newtonian Asteroid Mining
// ============================================================================
export class OrbitSalvagersGame extends BaseThreeGame {
  public readonly id: GameId = 'orbit-salvagers';
  private ship!: THREE.Group;
  private scraps: Array<{ x: number; z: number; taken: boolean; mesh: THREE.Mesh }> = [];
  private px = 0;
  private pz = 8;
  private vx = 0;
  private vz = 0;
  private angle = 0;
  private fuel = 100;
  private cargo = 0;

  protected setupScene(): void {
    this.setupAtmosphere(0x030712, 35, 110, { skyColor: 0x60a5fa, groundColor: 0x0f172a });
    const dock = new THREE.Mesh(
      new THREE.TorusGeometry(2.2, 0.25, 10, 24),
      new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x16a34a, emissiveIntensity: 0.8 }),
    );
    dock.rotation.x = Math.PI / 2;
    dock.position.set(0, 0, 10);
    this.root.add(dock);

    this.scraps = [];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const sx = Math.cos(a) * 9;
      const sz = Math.sin(a) * 8 - 2;
      const m = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.65, 0),
        new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xd97706, emissiveIntensity: 0.5, metalness: 0.7 }),
      );
      m.position.set(sx, 0.5, sz);
      this.root.add(m);
      this.scraps.push({ x: sx, z: sz, taken: false, mesh: m });
    }

    this.ship = buildRocketShip(0x60a5fa);
    this.root.add(this.ship);
  }

  protected onStartRun(): void {
    this.px = 0;
    this.pz = 10;
    this.vx = 0;
    this.vz = 0;
    this.angle = 0;
    this.fuel = 100;
    this.cargo = 0;
    this.scraps.forEach((s) => {
      s.taken = false;
      s.mesh.visible = true;
    });
  }

  protected onStep(dt: number): void {
    const rot = (this.ctx.input.isHeld('KeyA') || this.ctx.input.isHeld('ArrowLeft') ? 1 : 0) -
      (this.ctx.input.isHeld('KeyD') || this.ctx.input.isHeld('ArrowRight') ? 1 : 0);
    const thrust = this.ctx.input.isHeld('KeyW') || this.ctx.input.isHeld('ArrowUp') ? 1 : 0;
    const brake = this.ctx.input.isHeld('KeyS') || this.ctx.input.isHeld('ArrowDown') ? 1 : 0;

    this.angle += rot * 2.8 * dt;
    if (thrust && this.fuel > 0) {
      this.vx -= Math.sin(this.angle) * 11 * dt;
      this.vz -= Math.cos(this.angle) * 11 * dt;
      this.fuel = Math.max(0, this.fuel - 5 * dt);
    }
    if (brake) {
      this.vx *= 1 - dt * 2.5;
      this.vz *= 1 - dt * 2.5;
    }

    this.px = THREE.MathUtils.clamp(this.px + this.vx * dt, -15, 15);
    this.pz = THREE.MathUtils.clamp(this.pz + this.vz * dt, -15, 15);

    this.scraps.forEach((s) => {
      s.mesh.rotation.y += dt * 2;
      if (!s.taken && Math.hypot(s.x - this.px, s.z - this.pz) < 1.6) {
        s.taken = true;
        s.mesh.visible = false;
        this.cargo++;
        this.addScore(180);
        this.ctx.audio.playPickup();
        this.particles.burst(s.x, 0.5, s.z, 12, 0xfacc15, 5);
      }
    });

    if (this.cargo >= 6 && Math.hypot(this.px, this.pz - 10) < 2.5) {
      this.addScore(Math.round(this.fuel * 4));
      this.triggerFinish(true, 'All Scrap Banked!', [
        { label: 'Scrap Pods', value: '6/6' },
        { label: 'Fuel Left', value: `${Math.ceil(this.fuel)}%` },
        { label: 'Score', value: `${this.score}` },
      ]);
      return;
    }
    if (this.fuel <= 0 && Math.hypot(this.vx, this.vz) < 0.2) {
      this.triggerFinish(false, 'Out of Thruster Fuel', [
        { label: 'Scrap', value: `${this.cargo}/6` },
        { label: 'Score', value: `${this.score}` },
        { label: 'Best', value: `${Math.max(this.ctx.bestScore, this.score)}` },
      ]);
      return;
    }

    this.ship.position.set(this.px, 0, this.pz);
    this.ship.rotation.y = this.angle;
    this.dampCamera(this.px * 0.5, 15, this.pz + 13, this.px, 0, this.pz, dt, 6);
  }

  public getHudSnapshot(): HudSnapshot {
    return {
      score: this.score,
      best: Math.max(this.ctx.bestScore, this.score),
      primaryLabel: 'Scrap',
      primaryValue: `${this.cargo}/6`,
      secondaryLabel: 'Fuel',
      secondaryValue: `${Math.ceil(this.fuel)}%`,
      energyPct: Math.round(this.fuel),
      statusBanner: this.cargo >= 6 ? 'Return to Green Dock Ring!' : 'W Thrust · A/D Rotate · S Brake · Collect 6 Yellow Pods',
    };
  }
}

// ============================================================================
// 37. Dino Dig Site — Stratified Fossil Excavation
// ============================================================================
export class DinoDigSiteGame extends BaseThreeGame {
  public readonly id: GameId = 'dino-dig-site';
  private cells: Array<{ layer: number; hasBone: boolean; unearthed: boolean; mesh: THREE.Mesh }> = [];
  private tool: 'scan' | 'pick' | 'brush' = 'pick';
  private bonesFound = 0;

  protected setupScene(): void {
    this.setupAtmosphere(0x451a03, 24, 75, { skyColor: 0xfde68a, groundColor: 0x78350f });
    this.cells = [];
    for (let gx = -2; gx <= 2; gx++) {
      for (let gz = -2; gz <= 2; gz++) {
        const m = new THREE.Mesh(
          new THREE.BoxGeometry(2.1, 0.8, 2.1),
          new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.9 }),
        );
        m.position.set(gx * 2.3, 0.4, gz * 2.3);
        this.root.add(m);
        this.cells.push({ layer: 2, hasBone: (gx + gz + 4) % 4 === 0, unearthed: false, mesh: m });
      }
    }
  }

  protected onStartRun(): void {
    this.bonesFound = 0;
    this.tool = 'pick';
    this.cells.forEach((c) => {
      c.layer = 2;
      c.unearthed = false;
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
    if (!cell || cell.unearthed) return;
    if (this.tool === 'scan') {
      (cell.mesh.material as THREE.MeshStandardMaterial).color.setHex(cell.hasBone ? 0x38bdf8 : 0x78350f);
      this.ctx.audio.playClick();
      return;
    }
    cell.layer = Math.max(0, cell.layer - 1);
    cell.mesh.scale.y = Math.max(0.25, cell.layer * 0.45);
    this.particles.burst(cell.mesh.position.x, 0.8, cell.mesh.position.z, 8, 0xd97706, 4);
    this.ctx.audio.playClick();
    if (cell.layer === 0 && cell.hasBone) {
      cell.unearthed = true;
      (cell.mesh.material as THREE.MeshStandardMaterial).color.setHex(0xfef3c7);
      this.bonesFound++;
      this.addScore(200);
      this.ctx.audio.playWin();
      if (this.bonesFound >= 5) {
        this.triggerFinish(true, 'Skeleton Complete!', [
          { label: 'Fossils', value: '5/5' },
          { label: 'Score', value: `${this.score}` },
          { label: 'Best', value: `${Math.max(this.ctx.bestScore, this.score)}` },
        ]);
      }
    }
  }

  protected onStep(dt: number): void {
    this.dampCamera(0, 12, 11, 0, 0, 0, dt, 6);
  }

  public getHudSnapshot(): HudSnapshot {
    return {
      score: this.score,
      best: Math.max(this.ctx.bestScore, this.score),
      primaryLabel: 'Fossils',
      primaryValue: `${this.bonesFound}/5`,
      secondaryLabel: 'Tool',
      secondaryValue: this.tool.toUpperCase(),
      statusBanner: '1 Radar Scan (Blue = Fossil) · 2 Pick / 3 Brush to Unearth 5 Bones',
      tools: [
        { id: 'scan', label: 'Radar Scan', keyHint: '1', badgeText: 'Detect', roleHint: 'Highlight', active: this.tool === 'scan' },
        { id: 'pick', label: 'Pickaxe', keyHint: '2', badgeText: 'Dig', roleHint: 'Clear Rock', active: this.tool === 'pick' },
        { id: 'brush', label: 'Soft Brush', keyHint: '3', badgeText: 'Clean', roleHint: 'Expose Bone', active: this.tool === 'brush' },
      ],
    };
  }
}

// ============================================================================
// 38. Crystal Cavern Miner — Gems, Battery & Camp Lift
// ============================================================================
export class CrystalCavernMinerGame extends BaseThreeGame {
  public readonly id: GameId = 'crystal-cavern-miner';
  private miner!: THREE.Mesh;
  private crystals: Array<{ mined: boolean; mesh: THREE.Group }> = [];
  private px = 0;
  private pz = 8;
  private battery = 100;
  private minedCount = 0;

  protected setupScene(): void {
    this.setupAtmosphere(0x090d16, 16, 46, { skyColor: 0xc084fc, groundColor: 0x0f172a });
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(24, 24),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.9 }),
    );
    floor.rotation.x = -Math.PI / 2;
    this.root.add(floor);

    const camp = new THREE.Mesh(
      new THREE.CylinderGeometry(1.4, 1.4, 0.25, 16),
      new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x16a34a, emissiveIntensity: 0.7 }),
    );
    camp.position.set(0, 0.14, 9);
    this.root.add(camp);

    this.crystals = [];
    [[-6, 2], [6, 1], [-5, -5], [5, -6], [0, -8]].forEach(([cx, cz]) => {
      const grp = buildCrystalCluster(0xc084fc);
      grp.position.set(cx, 0, cz);
      this.root.add(grp);
      this.crystals.push({ mined: false, mesh: grp });
    });

    this.miner = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.42, 0.7, 6, 10),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.4 }),
    );
    this.miner.position.set(0, 0.8, 9);
    this.root.add(this.miner);
  }

  protected onStartRun(): void {
    this.px = 0;
    this.pz = 9;
    this.battery = 100;
    this.minedCount = 0;
    this.crystals.forEach((c) => {
      c.mined = false;
      c.mesh.visible = true;
    });
  }

  protected onStep(dt: number): void {
    const mx = (this.ctx.input.isHeld('KeyD') || this.ctx.input.isHeld('ArrowRight') ? 1 : 0) -
      (this.ctx.input.isHeld('KeyA') || this.ctx.input.isHeld('ArrowLeft') ? 1 : 0);
    const mz = (this.ctx.input.isHeld('KeyS') || this.ctx.input.isHeld('ArrowDown') ? 1 : 0) -
      (this.ctx.input.isHeld('KeyW') || this.ctx.input.isHeld('ArrowUp') ? 1 : 0);
    this.px = THREE.MathUtils.clamp(this.px + mx * 7.5 * dt, -10.5, 10.5);
    this.pz = THREE.MathUtils.clamp(this.pz + mz * 7.5 * dt, -10.5, 10.5);

    const atCamp = Math.hypot(this.px, this.pz - 9) < 1.7;
    this.battery = atCamp ? Math.min(100, this.battery + 35 * dt) : Math.max(0, this.battery - 4.2 * dt);

    if (this.battery <= 0) {
      this.triggerFinish(false, 'Headlamp Drained!', [
        { label: 'Crystals', value: `${this.minedCount}/5` },
        { label: 'Score', value: `${this.score}` },
        { label: 'Best', value: `${Math.max(this.ctx.bestScore, this.score)}` },
      ]);
      return;
    }

    this.crystals.forEach((c) => {
      if (!c.mined && Math.hypot(c.mesh.position.x - this.px, c.mesh.position.z - this.pz) < 1.5) {
        c.mined = true;
        c.mesh.visible = false;
        this.minedCount++;
        this.addScore(220);
        this.ctx.audio.playPickup();
        this.particles.burst(c.mesh.position.x, 1, c.mesh.position.z, 14, 0xc084fc, 5);
      }
    });

    if (this.minedCount >= 5 && atCamp) {
      this.addScore(Math.round(this.battery * 3));
      this.triggerFinish(true, 'Haul Secured!', [
        { label: 'Crystals', value: '5/5' },
        { label: 'Battery', value: `${Math.ceil(this.battery)}%` },
        { label: 'Score', value: `${this.score}` },
      ]);
      return;
    }

    this.miner.position.set(this.px, 0.8, this.pz);
    this.dampCamera(this.px * 0.5, 11, this.pz + 11, this.px, 0.5, this.pz, dt, 6);
  }

  public getHudSnapshot(): HudSnapshot {
    return {
      score: this.score,
      best: Math.max(this.ctx.bestScore, this.score),
      primaryLabel: 'Crystals',
      primaryValue: `${this.minedCount}/5`,
      secondaryLabel: 'Lamp',
      secondaryValue: `${Math.ceil(this.battery)}%`,
      energyPct: Math.round(this.battery),
      statusBanner: this.minedCount >= 5 ? 'Return to Green Lift Camp!' : 'WASD Mine 5 Purple Clusters · Recharge at Green Lift',
    };
  }
}

// ============================================================================
// 39. Wildlife Photo Safari — Frame & Photograph Animals
// ============================================================================
export class WildlifePhotoSafariGame extends BaseThreeGame {
  public readonly id: GameId = 'wildlife-photo-safari';
  private animals: Array<{ kind: 'giraffe' | 'lion' | 'elephant'; shot: boolean; group: THREE.Group }> = [];
  private camX = 0;
  private camZ = 6;
  private photosLeft = 6;
  private snapped = 0;

  protected setupScene(): void {
    this.setupAtmosphere(0xfde68a, 30, 95, { skyColor: 0xfef9c3, groundColor: 0x65a30d });
    const savanna = new THREE.Mesh(
      new THREE.PlaneGeometry(34, 34),
      new THREE.MeshStandardMaterial({ color: 0x84cc16, roughness: 0.85 }),
    );
    savanna.rotation.x = -Math.PI / 2;
    this.root.add(savanna);

    this.animals = [];
    (['giraffe', 'lion', 'elephant'] as const).forEach((kind, i) => {
      const grp = buildSafariAnimal(kind);
      grp.position.set((i - 1) * 6.5, 0, -3);
      this.root.add(grp);
      this.animals.push({ kind, shot: false, group: grp });
    });
  }

  protected onStartRun(): void {
    this.camX = 0;
    this.camZ = 6;
    this.photosLeft = 6;
    this.snapped = 0;
    this.animals.forEach((a) => (a.shot = false));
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
    let bestAnimal: { kind: string; shot: boolean; group: THREE.Group } | null = null;
    let bestD = 999;
    for (const a of this.animals) {
      const d = Math.hypot(a.group.position.x - this.camX, a.group.position.z - (this.camZ - 7));
      if (d < bestD) {
        bestD = d;
        bestAnimal = a;
      }
    }
    if (bestAnimal && bestD < 4.5 && !bestAnimal.shot) {
      bestAnimal.shot = true;
      this.snapped++;
      this.addScore(Math.round(350 - bestD * 40));
      this.ctx.audio.playWin();
      this.particles.burst(bestAnimal.group.position.x, 1.5, bestAnimal.group.position.z, 14, 0xfacc15, 5);
      if (this.snapped >= 3) {
        this.triggerFinish(true, 'Portfolio Complete!', [
          { label: 'Species', value: '3/3' },
          { label: 'Film Left', value: `${this.photosLeft}` },
          { label: 'Score', value: `${this.score}` },
        ]);
      }
    } else if (this.photosLeft <= 0) {
      this.triggerFinish(this.snapped >= 2, 'Out of Film!', [
        { label: 'Captured', value: `${this.snapped}/3` },
        { label: 'Score', value: `${this.score}` },
        { label: 'Best', value: `${Math.max(this.ctx.bestScore, this.score)}` },
      ]);
    }
  }

  protected onStep(dt: number): void {
    const mx = (this.ctx.input.isHeld('KeyD') || this.ctx.input.isHeld('ArrowRight') ? 1 : 0) -
      (this.ctx.input.isHeld('KeyA') || this.ctx.input.isHeld('ArrowLeft') ? 1 : 0);
    const mz = (this.ctx.input.isHeld('KeyS') || this.ctx.input.isHeld('ArrowDown') ? 1 : 0) -
      (this.ctx.input.isHeld('KeyW') || this.ctx.input.isHeld('ArrowUp') ? 1 : 0);
    this.camX = THREE.MathUtils.clamp(this.camX + mx * 8 * dt, -10, 10);
    this.camZ = THREE.MathUtils.clamp(this.camZ + mz * 8 * dt, 0, 12);

    this.animals.forEach((a, i) => {
      a.group.position.x = (i - 1) * 6.5 + Math.sin(this.elapsedRun * 0.9 + i) * 2.2;
      a.group.rotation.y = Math.cos(this.elapsedRun * 0.9 + i) > 0 ? -Math.PI / 2 : Math.PI / 2;
    });
    this.dampCamera(this.camX, 3.2, this.camZ, this.camX, 1.2, this.camZ - 8, dt, 7);
  }

  public getHudSnapshot(): HudSnapshot {
    return {
      score: this.score,
      best: Math.max(this.ctx.bestScore, this.score),
      primaryLabel: 'Captured',
      primaryValue: `${this.snapped}/3`,
      secondaryLabel: 'Film',
      secondaryValue: `${this.photosLeft}`,
      statusBanner: 'WASD Aim Jeep · Space Snap Giraffe, Lion & Elephant',
      actions: [{ id: 'snap', label: 'Snap Photo', keyHint: 'Space', primary: true }],
    };
  }
}

// ============================================================================
// 40. Fossil Sorter — Rotate & Snap Museum Bones
// ============================================================================
export class FossilSorterGame extends BaseThreeGame {
  public readonly id: GameId = 'fossil-sorter';
  private pieces: Array<{ rot: number; placed: boolean; mesh: THREE.Mesh }> = [];
  private selectedIdx = 0;

  protected setupScene(): void {
    this.setupAtmosphere(0x1c1917, 22, 65, { skyColor: 0xfbbf24, groundColor: 0x292524 });
    const table = new THREE.Mesh(
      new THREE.BoxGeometry(14, 0.4, 10),
      new THREE.MeshStandardMaterial({ color: 0x44403c, roughness: 0.7 }),
    );
    table.position.y = -0.2;
    this.root.add(table);

    this.pieces = [];
    for (let i = 0; i < 4; i++) {
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(2.2, 0.35, 0.8),
        new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.45 }),
      );
      m.position.set(-3.6 + i * 2.4, 0.25, 0);
      this.root.add(m);
      this.pieces.push({ rot: (i + 1) * (Math.PI / 2), placed: false, mesh: m });
    }
  }

  protected onStartRun(): void {
    this.selectedIdx = 0;
    this.pieces.forEach((p, i) => {
      p.rot = ((i + 1) % 2) * (Math.PI / 2);
      p.placed = Math.abs(p.rot) < 0.05;
      p.mesh.rotation.y = p.rot;
    });
  }

  public override handlePointerDown(ndcX: number, ndcY: number): void {
    const hits = this.raycastObjects(ndcX, ndcY, this.pieces.map((p) => p.mesh));
    if (hits.length === 0) return;
    const idx = this.pieces.findIndex((p) => p.mesh === hits[0].object);
    if (idx >= 0) this.rotatePiece(idx);
  }

  public override handleKeyDown(code: string): void {
    if (code >= 'Digit1' && code <= 'Digit4') this.rotatePiece(Number(code.replace('Digit', '')) - 1);
    if (code === 'KeyR') this.rotatePiece(this.selectedIdx);
  }

  public override selectTool(toolId: string): void {
    const idx = Number(toolId.replace('b', ''));
    if (!Number.isNaN(idx)) this.rotatePiece(idx);
  }

  private rotatePiece(idx: number): void {
    const p = this.pieces[idx];
    if (!p) return;
    this.selectedIdx = idx;
    p.rot = (p.rot + Math.PI / 2) % Math.PI;
    p.placed = Math.abs(p.rot) < 0.05;
    this.ctx.audio.playClick();
    if (this.pieces.every((pc) => pc.placed)) {
      this.addScore(500);
      this.triggerFinish(true, 'Fossil Restored!', [
        { label: 'Fragments', value: '4/4' },
        { label: 'Time', value: `${this.elapsedRun.toFixed(1)}s` },
        { label: 'Score', value: `${this.score}` },
      ]);
    }
  }

  protected onStep(dt: number): void {
    this.pieces.forEach((p) => {
      p.mesh.rotation.y = THREE.MathUtils.damp(p.mesh.rotation.y, p.rot, 10, dt);
      (p.mesh.material as THREE.MeshStandardMaterial).color.setHex(p.placed ? 0xfacc15 : 0xfef3c7);
    });
    this.dampCamera(0, 10, 9, 0, 0, 0, dt, 6);
  }

  public getHudSnapshot(): HudSnapshot {
    const done = this.pieces.filter((p) => p.placed).length;
    return {
      score: this.score,
      best: Math.max(this.ctx.bestScore, this.score),
      primaryLabel: 'Aligned',
      primaryValue: `${done}/4`,
      secondaryLabel: 'Specimen',
      secondaryValue: 'Velociraptor',
      statusBanner: 'Click or 1-4 Rotate All 4 Bones Into Horizontal Alignment',
      tools: this.pieces.map((p, i) => ({
        id: `b${i}`,
        label: `Bone ${i + 1}`,
        keyHint: `${i + 1}`,
        badgeText: p.placed ? 'Locked' : 'Rotate',
        roleHint: '90° Turn',
        active: p.placed,
      })),
    };
  }
}
