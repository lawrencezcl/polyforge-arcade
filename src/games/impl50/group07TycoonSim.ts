import * as THREE from 'three';
import { createGridFloorTexture } from '../shared/threeHelpers';
import { evaluatePowerGridBalance } from '../shared/rules50';
import { BaseThreeGame, buildSkyscraper } from '../shared/threeHelpers50';
import type { GameId, HudSnapshot } from '../types';

// ============================================================================
// 31. Kitchen Rush 3D — Parallel Cooking Stations
// ============================================================================
export class KitchenRush3DGame extends BaseThreeGame {
  public readonly id: GameId = 'kitchen-rush-3d';
  private stations: Array<{ id: string; color: number; mesh: THREE.Mesh }> = [];
  private stepIdx = 0; // 0:Prep -> 1:Grill -> 2:Plate -> 3:Serve
  private served = 0;
  private timeLeft = 60;

  protected setupScene(): void {
    this.setupAtmosphere(0x1f1419, 22, 70, { skyColor: 0xfb7185, groundColor: 0x1e293b });
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(18, 12),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.7 }),
    );
    floor.rotation.x = -Math.PI / 2;
    this.root.add(floor);

    this.stations = [];
    const defs: Array<[string, number, number]> = [
      ['prep', -4.5, 0x22c55e],
      ['grill', -1.5, 0xf97316],
      ['plate', 1.5, 0x38bdf8],
      ['serve', 4.5, 0xfacc15],
    ];
    defs.forEach(([id, x, col]) => {
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(2.2, 1.3, 2.2),
        new THREE.MeshStandardMaterial({ color: col, roughness: 0.4 }),
      );
      m.position.set(x, 0.65, 0);
      this.root.add(m);
      this.stations.push({ id, color: col, mesh: m });
    });
  }

  protected onStartRun(): void {
    this.stepIdx = 0;
    this.served = 0;
    this.timeLeft = 60;
  }

  public override handleKeyDown(code: string): void {
    if (code === 'Digit1') this.hitStation(0);
    if (code === 'Digit2') this.hitStation(1);
    if (code === 'Digit3') this.hitStation(2);
    if (code === 'Digit4') this.hitStation(3);
  }

  public override selectTool(toolId: string): void {
    const idx = this.stations.findIndex((s) => s.id === toolId);
    if (idx >= 0) this.hitStation(idx);
  }

  public override handlePointerDown(ndcX: number, ndcY: number): void {
    const hits = this.raycastObjects(ndcX, ndcY, this.stations.map((s) => s.mesh));
    if (hits.length === 0) return;
    const idx = this.stations.findIndex((s) => s.mesh === hits[0].object);
    if (idx >= 0) this.hitStation(idx);
  }

  private hitStation(idx: number): void {
    if (idx === this.stepIdx) {
      this.particles.burst(this.stations[idx].mesh.position.x, 1.6, 0, 10, this.stations[idx].color, 5);
      this.ctx.audio.playClick();
      this.stepIdx++;
      if (this.stepIdx >= 4) {
        this.stepIdx = 0;
        this.served++;
        this.addScore(200);
        this.ctx.audio.playWin();
        if (this.served >= 6) {
          this.triggerFinish(true, '5-Star Service!', [
            { label: 'Dishes', value: '6/6' },
            { label: 'Time Left', value: `${Math.ceil(this.timeLeft)}s` },
            { label: 'Score', value: `${this.score}` },
          ]);
        }
      }
    } else {
      this.ctx.audio.playHurt();
    }
  }

  protected onStep(dt: number): void {
    this.timeLeft = Math.max(0, this.timeLeft - dt);
    if (this.timeLeft <= 0) {
      this.triggerFinish(this.served >= 4, 'Kitchen Closed', [
        { label: 'Served', value: `${this.served}/6` },
        { label: 'Score', value: `${this.score}` },
        { label: 'Best', value: `${Math.max(this.ctx.bestScore, this.score)}` },
      ]);
      return;
    }
    this.stations.forEach((s, i) => {
      s.mesh.scale.y = i === this.stepIdx ? 1.15 + Math.sin(this.elapsedRun * 7) * 0.08 : 1;
    });
    this.dampCamera(0, 8.5, 11, 0, 0.8, 0, dt, 6);
  }

  public getHudSnapshot(): HudSnapshot {
    const names = ['1: Prep', '2: Grill', '3: Plate', '4: Serve'];
    return {
      score: this.score,
      best: Math.max(this.ctx.bestScore, this.score),
      primaryLabel: 'Orders',
      primaryValue: `${this.served}/6`,
      secondaryLabel: 'Next Step',
      secondaryValue: names[this.stepIdx],
      tertiaryLabel: 'Time',
      tertiaryValue: `${Math.ceil(this.timeLeft)}s`,
      statusBanner: 'Tap Stations in Order: Prep [1] -> Grill [2] -> Plate [3] -> Serve [4]',
      tools: [
        { id: 'prep', label: 'Prep', keyHint: '1', badgeText: 'Cut', roleHint: 'Step 1', active: this.stepIdx === 0 },
        { id: 'grill', label: 'Grill', keyHint: '2', badgeText: 'Sear', roleHint: 'Step 2', active: this.stepIdx === 1 },
        { id: 'plate', label: 'Plate', keyHint: '3', badgeText: 'Garnish', roleHint: 'Step 3', active: this.stepIdx === 2 },
        { id: 'serve', label: 'Serve', keyHint: '4', badgeText: 'Bell', roleHint: 'Step 4', active: this.stepIdx === 3 },
      ],
    };
  }
}

// ============================================================================
// 32. Mall Manager Mini — Atrium Shop Placement
// ============================================================================
export class MallManagerMiniGame extends BaseThreeGame {
  public readonly id: GameId = 'mall-manager-mini';
  private plots: Array<{ built: string | null; mesh: THREE.Mesh }> = [];
  private selectedShop: 'cafe' | 'arcade' | 'books' = 'cafe';
  private coins = 120;
  private shoppers = 0;

  protected setupScene(): void {
    this.setupAtmosphere(0x1e1b4b, 26, 80, { skyColor: 0xf472b6, groundColor: 0x0f172a });
    const tex = createGridFloorTexture('#111827', '#334155', '#f472b6', this.ctx.renderer, 6);
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(18, 14),
      new THREE.MeshStandardMaterial({ map: tex, color: 0xffffff, roughness: 0.7 }),
    );
    floor.rotation.x = -Math.PI / 2;
    this.root.add(floor);

    this.plots = [];
    for (let gx = -2; gx <= 2; gx++) {
      for (let gz = -1; gz <= 1; gz++) {
        const p = new THREE.Mesh(
          new THREE.BoxGeometry(2.4, 0.25, 2.4),
          new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.6 }),
        );
        p.position.set(gx * 3.1, 0.12, gz * 3.4);
        this.root.add(p);
        this.plots.push({ built: null, mesh: p });
      }
    }
  }

  protected onStartRun(): void {
    this.coins = 120;
    this.shoppers = 0;
    this.selectedShop = 'cafe';
    this.plots.forEach((p) => {
      p.built = null;
      p.mesh.scale.y = 1;
      (p.mesh.material as THREE.MeshStandardMaterial).color.setHex(0x334155);
    });
  }

  public override handleKeyDown(code: string): void {
    if (code === 'Digit1') this.selectedShop = 'cafe';
    if (code === 'Digit2') this.selectedShop = 'arcade';
    if (code === 'Digit3') this.selectedShop = 'books';
  }

  public override selectTool(toolId: string): void {
    if (toolId === 'cafe' || toolId === 'arcade' || toolId === 'books') this.selectedShop = toolId;
  }

  public override handlePointerDown(ndcX: number, ndcY: number): void {
    const hits = this.raycastObjects(ndcX, ndcY, this.plots.map((p) => p.mesh));
    if (hits.length === 0) return;
    const plot = this.plots.find((p) => p.mesh === hits[0].object);
    if (!plot || plot.built) return;
    const cost = this.selectedShop === 'cafe' ? 30 : this.selectedShop === 'arcade' ? 50 : 40;
    if (this.coins < cost) return;
    this.coins -= cost;
    plot.built = this.selectedShop;
    plot.mesh.scale.y = 6;
    const hex = this.selectedShop === 'cafe' ? 0xf59e0b : this.selectedShop === 'arcade' ? 0xf472b6 : 0x38bdf8;
    (plot.mesh.material as THREE.MeshStandardMaterial).color.setHex(hex);
    this.shoppers += 15;
    this.addScore(180);
    this.ctx.audio.playPickup();
    this.particles.burst(plot.mesh.position.x, 1.5, plot.mesh.position.z, 12, hex, 5);

    if (this.plots.filter((p) => p.built).length >= 7) {
      this.triggerFinish(true, 'Booming Atrium!', [
        { label: 'Shops Built', value: '7' },
        { label: 'Shoppers', value: `${this.shoppers}` },
        { label: 'Score', value: `${this.score}` },
      ]);
    }
  }

  protected onStep(dt: number): void {
    const shops = this.plots.filter((p) => p.built).length;
    this.coins += shops * 3.5 * dt;
    this.dampCamera(0, 13, 12, 0, 0, 0, dt, 6);
  }

  public getHudSnapshot(): HudSnapshot {
    return {
      score: this.score,
      best: Math.max(this.ctx.bestScore, this.score),
      primaryLabel: 'Coins',
      primaryValue: `$${Math.floor(this.coins)}`,
      secondaryLabel: 'Shops',
      secondaryValue: `${this.plots.filter((p) => p.built).length}/7`,
      statusBanner: '1-3 Pick Shop · Click Mall Plots to Build & Attract Crowd',
      tools: [
        { id: 'cafe', label: 'Cafe', keyHint: '1', badgeText: '$30', roleHint: 'Steady', active: this.selectedShop === 'cafe' },
        { id: 'arcade', label: 'Arcade', keyHint: '2', badgeText: '$50', roleHint: 'High Yield', active: this.selectedShop === 'arcade' },
        { id: 'books', label: 'Bookstore', keyHint: '3', badgeText: '$40', roleHint: 'Balanced', active: this.selectedShop === 'books' },
      ],
    };
  }
}

// ============================================================================
// 33. Theme Park Queue — Coaster Queue Optimization
// ============================================================================
export class ThemeParkQueueGame extends BaseThreeGame {
  public readonly id: GameId = 'theme-park-queue';
  private ferris!: THREE.Mesh;
  private rides: Array<{ queue: number; speed: number; mesh: THREE.Mesh }> = [];
  private satisfaction = 85;
  private guestsServed = 0;

  protected setupScene(): void {
    this.setupAtmosphere(0x0ea5e9, 30, 95, { skyColor: 0xe0f2fe, groundColor: 0x166534 });
    const plaza = new THREE.Mesh(
      new THREE.PlaneGeometry(26, 20),
      new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.85 }),
    );
    plaza.rotation.x = -Math.PI / 2;
    this.root.add(plaza);

    this.ferris = new THREE.Mesh(
      new THREE.TorusGeometry(3.2, 0.25, 10, 24),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xeab308, emissiveIntensity: 0.35 }),
    );
    this.ferris.position.set(0, 4, -5);
    this.root.add(this.ferris);

    this.rides = [];
    [[-5.5, 0xf43f5e], [0, 0xfbbf24], [5.5, 0x38bdf8]].forEach(([rx, hex]) => {
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(3.2, 2.2, 3.2),
        new THREE.MeshStandardMaterial({ color: hex }),
      );
      m.position.set(rx, 1.1, 1);
      this.root.add(m);
      this.rides.push({ queue: 6, speed: 1, mesh: m });
    });
  }

  protected onStartRun(): void {
    this.satisfaction = 85;
    this.guestsServed = 0;
    this.rides.forEach((r) => {
      r.queue = 6;
      r.speed = 1;
    });
  }

  public override handleKeyDown(code: string): void {
    if (code === 'Digit1') this.dispatchRide(0);
    if (code === 'Digit2') this.dispatchRide(1);
    if (code === 'Digit3') this.dispatchRide(2);
  }

  public override selectTool(toolId: string): void {
    const idx = Number(toolId.replace('r', ''));
    if (!Number.isNaN(idx)) this.dispatchRide(idx);
  }

  public override handlePointerDown(ndcX: number, ndcY: number): void {
    const hits = this.raycastObjects(ndcX, ndcY, this.rides.map((r) => r.mesh));
    if (hits.length === 0) return;
    const idx = this.rides.findIndex((r) => r.mesh === hits[0].object);
    if (idx >= 0) this.dispatchRide(idx);
  }

  private dispatchRide(idx: number): void {
    const r = this.rides[idx];
    if (!r || r.queue <= 0) return;
    const cleared = Math.min(r.queue, 4);
    r.queue -= cleared;
    this.guestsServed += cleared;
    this.satisfaction = Math.min(100, this.satisfaction + 4);
    this.addScore(cleared * 35);
    this.ctx.audio.playPickup();
    this.particles.burst(r.mesh.position.x, 2.4, r.mesh.position.z, 10, 0xfacc15, 5);
    if (this.guestsServed >= 40) {
      this.triggerFinish(true, 'Park Rated 5 Stars!', [
        { label: 'Guests Served', value: `${this.guestsServed}` },
        { label: 'Happiness', value: `${Math.round(this.satisfaction)}%` },
        { label: 'Score', value: `${this.score}` },
      ]);
    }
  }

  protected onStep(dt: number): void {
    this.ferris.rotation.z += dt * 0.9;
    this.rides.forEach((r) => {
      r.queue = Math.min(20, r.queue + dt * 1.15);
      r.mesh.scale.y = 0.7 + r.queue * 0.08;
      if (r.queue > 14) this.satisfaction -= dt * 3;
    });
    if (this.satisfaction <= 0) {
      this.triggerFinish(false, 'Queues Overflowed!', [
        { label: 'Served', value: `${this.guestsServed}` },
        { label: 'Score', value: `${this.score}` },
        { label: 'Best', value: `${Math.max(this.ctx.bestScore, this.score)}` },
      ]);
      return;
    }
    this.dampCamera(0, 10, 13, 0, 1.5, 0, dt, 6);
  }

  public getHudSnapshot(): HudSnapshot {
    return {
      score: this.score,
      best: Math.max(this.ctx.bestScore, this.score),
      primaryLabel: 'Served',
      primaryValue: `${this.guestsServed}/40`,
      secondaryLabel: 'Happiness',
      secondaryValue: `${Math.round(this.satisfaction)}%`,
      healthPct: Math.round(this.satisfaction),
      statusBanner: 'Click Rides or 1-3 to Dispatch Batches & Shrink Queues',
      tools: this.rides.map((r, i) => ({
        id: `r${i}`,
        label: ['Coaster', 'Carousel', 'Drop Tower'][i],
        keyHint: `${i + 1}`,
        badgeText: `Q:${Math.floor(r.queue)}`,
        roleHint: 'Dispatch 4',
        active: r.queue >= 8,
      })),
    };
  }
}

// ============================================================================
// 34. City Waterworks — Pipe Pressure & Aqueduct Network
// ============================================================================
export class CityWaterworksGame extends BaseThreeGame {
  public readonly id: GameId = 'city-waterworks';
  private pipes: Array<{ rot: number; target: number; mesh: THREE.Mesh }> = [];
  private pressure = 0;

  protected setupScene(): void {
    this.setupAtmosphere(0x0b1120, 24, 75, { skyColor: 0x0ea5e9, groundColor: 0x1e293b });
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(18, 14),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.7 }),
    );
    ground.rotation.x = -Math.PI / 2;
    this.root.add(ground);

    this.pipes = [];
    for (let i = 0; i < 4; i++) {
      const m = new THREE.Mesh(
        new THREE.CylinderGeometry(0.4, 0.4, 2.8, 12),
        new THREE.MeshStandardMaterial({ color: 0x38bdf8 }),
      );
      m.rotation.z = Math.PI / 2;
      m.position.set(-4.5 + i * 3, 0.6, 0);
      this.root.add(m);
      this.pipes.push({ rot: i % 2 === 0 ? Math.PI / 2 : 0, target: 0, mesh: m });
    }
  }

  protected onStartRun(): void {
    this.pressure = 0;
    this.pipes.forEach((p, i) => {
      p.rot = ((i + 1) % 2) * (Math.PI / 2);
      p.mesh.rotation.y = p.rot;
    });
  }

  public override handlePointerDown(ndcX: number, ndcY: number): void {
    const hits = this.raycastObjects(ndcX, ndcY, this.pipes.map((p) => p.mesh));
    if (hits.length === 0) return;
    const idx = this.pipes.findIndex((p) => p.mesh === hits[0].object);
    if (idx >= 0) this.rotatePipe(idx);
  }

  public override handleKeyDown(code: string): void {
    if (code >= 'Digit1' && code <= 'Digit4') this.rotatePipe(Number(code.replace('Digit', '')) - 1);
    if (code === 'Space') this.boostPump();
  }

  public override selectTool(toolId: string): void {
    const idx = Number(toolId.replace('p', ''));
    if (!Number.isNaN(idx)) this.rotatePipe(idx);
  }

  public override handleAction(actionId: string): void {
    if (actionId === 'pump') this.boostPump();
  }

  private rotatePipe(idx: number): void {
    const p = this.pipes[idx];
    if (!p) return;
    p.rot = (p.rot + Math.PI / 2) % Math.PI;
    this.ctx.audio.playClick();
  }

  private boostPump(): void {
    if (this.pipes.every((p) => Math.abs(p.rot) < 0.05)) {
      this.pressure = 100;
      this.addScore(550);
      this.triggerFinish(true, 'City Pressurized!', [
        { label: 'Flow', value: '100%' },
        { label: 'Pipes', value: '4/4' },
        { label: 'Score', value: `${this.score}` },
      ]);
    } else {
      this.ctx.audio.playHurt();
    }
  }

  protected onStep(dt: number): void {
    this.pipes.forEach((p) => {
      p.mesh.rotation.y = THREE.MathUtils.damp(p.mesh.rotation.y, p.rot, 10, dt);
    });
    this.pressure = Math.round((this.pipes.filter((p) => Math.abs(p.rot) < 0.05).length / 4) * 100);
    this.dampCamera(0, 10, 10, 0, 0, 0, dt, 6);
  }

  public getHudSnapshot(): HudSnapshot {
    return {
      score: this.score,
      best: Math.max(this.ctx.bestScore, this.score),
      primaryLabel: 'Line Flow',
      primaryValue: `${this.pressure}%`,
      secondaryLabel: 'Status',
      secondaryValue: this.pressure === 100 ? 'Ready' : 'Blocked',
      energyPct: this.pressure,
      statusBanner: '1-4 or Click Pipes to Align Aqueduct · Space Boost Pump',
      tools: this.pipes.map((p, i) => ({
        id: `p${i}`,
        label: `Pipe ${i + 1}`,
        keyHint: `${i + 1}`,
        badgeText: Math.abs(p.rot) < 0.05 ? 'Open' : 'Turned',
        roleHint: 'Rotate 90°',
        active: Math.abs(p.rot) < 0.05,
      })),
      actions: [{ id: 'pump', label: 'Open Main Valve', keyHint: 'Space', primary: true }],
    };
  }
}

// ============================================================================
// 35. Power Grid Panic — Generator & Skyline Load Balancer
// ============================================================================
export class PowerGridPanicGame extends BaseThreeGame {
  public readonly id: GameId = 'power-grid-panic';
  private towers: THREE.Group[] = [];
  private generators = [true, true, false, false]; // Solar(35), Hydro(40), Gas(45), Wind(30)
  private genOutput = [35, 40, 45, 30];
  private demand = 75;
  private battery = 60;
  private stabilitySec = 0;

  protected setupScene(): void {
    this.setupAtmosphere(0x090d16, 26, 85, { skyColor: 0xfacc15, groundColor: 0x020617 });
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(24, 18),
      new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.8 }),
    );
    floor.rotation.x = -Math.PI / 2;
    this.root.add(floor);

    this.towers = [];
    [-6, -2, 2, 6].forEach((tx, idx) => {
      const b = buildSkyscraper(2.4, 5 + idx * 1.4, 2.4, 0x1e293b, 0xfacc15);
      b.position.set(tx, 0, -2.5);
      this.root.add(b);
      this.towers.push(b);
    });
  }

  protected onStartRun(): void {
    this.generators = [true, true, false, false];
    this.demand = 75;
    this.battery = 60;
    this.stabilitySec = 0;
  }

  public override handleKeyDown(code: string): void {
    if (code >= 'Digit1' && code <= 'Digit4') this.toggleGen(Number(code.replace('Digit', '')) - 1);
  }

  public override selectTool(toolId: string): void {
    const idx = Number(toolId.replace('g', ''));
    if (!Number.isNaN(idx)) this.toggleGen(idx);
  }

  private toggleGen(idx: number): void {
    if (idx < 0 || idx >= this.generators.length) return;
    this.generators[idx] = !this.generators[idx];
    this.ctx.audio.playClick();
  }

  protected onStep(dt: number): void {
    this.demand = 85 + Math.sin(this.elapsedRun * 0.65) * 45;
    const supply = this.generators.reduce((s, on, i) => s + (on ? this.genOutput[i] : 0), 0);
    const res = evaluatePowerGridBalance(supply, this.demand, this.battery);
    this.battery = res.nextBattery;

    if (res.stable) {
      this.stabilitySec += dt;
      this.addScore(dt * 35);
      if (this.stabilitySec >= 25) {
        this.triggerFinish(true, 'Grid Stabilized!', [
          { label: 'Duration', value: '25s' },
          { label: 'Battery', value: `${Math.round(this.battery)}%` },
          { label: 'Score', value: `${this.score}` },
        ]);
        return;
      }
    } else if (res.deficit > 25 || res.overload > 45) {
      this.triggerFinish(false, res.deficit > 0 ? 'City Blackout!' : 'Grid Overload!', [
        { label: 'Survived', value: `${this.stabilitySec.toFixed(1)}s` },
        { label: 'Score', value: `${this.score}` },
        { label: 'Best', value: `${Math.max(this.ctx.bestScore, this.score)}` },
      ]);
      return;
    }

    this.dampCamera(0, 10, 14, 0, 2.5, -2, dt, 6);
  }

  public getHudSnapshot(): HudSnapshot {
    const supply = this.generators.reduce((s, on, i) => s + (on ? this.genOutput[i] : 0), 0);
    return {
      score: this.score,
      best: Math.max(this.ctx.bestScore, this.score),
      primaryLabel: 'Supply / Load',
      primaryValue: `${supply} / ${Math.round(this.demand)}MW`,
      secondaryLabel: 'Stability',
      secondaryValue: `${this.stabilitySec.toFixed(0)}/25s`,
      energyPct: Math.round(this.battery),
      statusBanner: '1-4 Toggle Generators to Match City Demand Curve',
      tools: ['Solar', 'Hydro', 'Turbine', 'Wind'].map((label, i) => ({
        id: `g${i}`,
        label,
        keyHint: `${i + 1}`,
        badgeText: `${this.genOutput[i]}MW`,
        roleHint: this.generators[i] ? 'Online' : 'Offline',
        active: this.generators[i],
      })),
    };
  }
}
