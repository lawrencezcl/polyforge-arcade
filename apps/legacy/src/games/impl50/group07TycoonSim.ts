import * as THREE from 'three';
import { createGridFloorTexture, disposeObject3D } from '../shared/threeHelpers';
import { evaluatePowerGridBalance } from '../shared/rules50';
import { BaseThreeGame, buildSkyscraper } from '../shared/threeHelpers50';
import type { GameId, HudSnapshot } from '../types';

// ============================================================================
// 31. Kitchen Rush 3D — 3 Courses, Dynamic Recipes & Grill Burn Timer
// ============================================================================
export class KitchenRush3DGame extends BaseThreeGame {
  public readonly id: GameId = 'kitchen-rush-3d';
  private stations: Array<{ id: string; color: number; mesh: THREE.Mesh }> = [];
  private course = 1;
  private servedInCourse = 0;
  private totalServed = 0;
  private ruined = 0;
  private stepIdx = 0;
  private currentRecipeName = 'Steak';
  private currentSteps: number[] = [0, 1, 2, 3];
  private burnTimer = 0;
  private timeLeft = 75;

  private readonly courseTargets = [3, 4, 5];
  private readonly recipeBook: Array<{ name: string; steps: number[] }> = [
    { name: 'Salad', steps: [0, 2, 3] },
    { name: 'Steak', steps: [0, 1, 2, 3] },
    { name: 'Double Sear', steps: [0, 1, 1, 2, 3] },
  ];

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
    this.course = 1;
    this.servedInCourse = 0;
    this.totalServed = 0;
    this.ruined = 0;
    this.timeLeft = 75;
    this.nextTicket();
  }

  private nextTicket(): void {
    const poolIdx = this.course === 1 ? (this.totalServed % 2) : (this.totalServed % this.recipeBook.length);
    const rec = this.recipeBook[poolIdx];
    this.currentRecipeName = rec.name;
    this.currentSteps = [...rec.steps];
    this.stepIdx = 0;
    this.burnTimer = 0;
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
    const expected = this.currentSteps[this.stepIdx];
    if (idx === expected) {
      this.particles.burst(this.stations[idx].mesh.position.x, 1.6, 0, 10, this.stations[idx].color, 5);
      this.ctx.audio.playClick();
      this.stepIdx++;
      // Start grill timer whenever the next or previous step involved the grill
      if (idx === 1) {
        this.burnTimer = Math.max(2.6, 4.4 - this.course * 0.6);
      } else if (idx === 2) {
        this.burnTimer = 0;
      }

      if (this.stepIdx >= this.currentSteps.length) {
        this.servedInCourse++;
        this.totalServed++;
        this.addScore(180 + this.course * 50);
        this.ctx.audio.playWin();
        const target = this.courseTargets[this.course - 1];
        if (this.servedInCourse >= target) {
          if (this.course < 3) {
            this.course++;
            this.servedInCourse = 0;
            this.timeLeft = Math.min(75, this.timeLeft + 16);
            this.addScore(300);
          } else {
            this.triggerFinish(true, '5-Star Dinner Rush!', [
              { label: 'Courses', value: '3/3' },
              { label: 'Dishes', value: `${this.totalServed}` },
              { label: 'Ruined', value: `${this.ruined}/3` },
            ]);
            return;
          }
        }
        this.nextTicket();
      }
    } else {
      this.ruined++;
      this.trauma = 0.4;
      this.ctx.audio.playHurt();
      if (this.ruined >= 3) {
        this.triggerFinish(false, 'Too Many Ruined Orders!', [
          { label: 'Course', value: `${this.course}/3` },
          { label: 'Served', value: `${this.totalServed}` },
          { label: 'Score', value: `${this.score}` },
        ]);
        return;
      }
      this.nextTicket();
    }
  }

  protected onStep(rawDt: number): void {
    const dt = Math.min(rawDt, 0.05);
    this.timeLeft = Math.max(0, this.timeLeft - dt);
    if (this.timeLeft <= 0) {
      this.triggerFinish(false, 'Service Timed Out!', [
        { label: 'Course', value: `${this.course}/3` },
        { label: 'Served', value: `${this.totalServed}` },
        { label: 'Score', value: `${this.score}` },
      ]);
      return;
    }

    if (this.burnTimer > 0) {
      this.burnTimer -= dt;
      if (this.burnTimer <= 0) {
        this.ruined++;
        this.trauma = 0.5;
        this.particles.burst(-1.5, 1.8, 0, 14, 0xef4444, 6);
        this.ctx.audio.playHurt();
        if (this.ruined >= 3) {
          this.triggerFinish(false, 'Dish Burned on Grill!', [
            { label: 'Course', value: `${this.course}/3` },
            { label: 'Served', value: `${this.totalServed}` },
            { label: 'Score', value: `${this.score}` },
          ]);
          return;
        }
        this.nextTicket();
      }
    }

    const expected = this.currentSteps[this.stepIdx];
    this.stations.forEach((s, i) => {
      s.mesh.scale.y = i === expected ? 1.16 + Math.sin(this.elapsedRun * 8) * 0.08 : 1;
    });
    this.dampCamera(0, 8.5, 11, 0, 0.8, 0, dt, 6);
  }

  public getHudSnapshot(): HudSnapshot {
    const names = ['1:Prep', '2:Grill', '3:Plate', '4:Serve'];
    const target = this.courseTargets[this.course - 1];
    const seq = this.currentSteps.map((s) => s + 1).join('-');
    const expected = this.currentSteps[this.stepIdx];
    return {
      score: this.score,
      best: Math.max(this.ctx.bestScore, this.score),
      primaryLabel: `Course ${this.course}/3`,
      primaryValue: `${this.servedInCourse}/${target}`,
      secondaryLabel: this.currentRecipeName,
      secondaryValue: `[${seq}] -> ${names[expected]}`,
      tertiaryLabel: this.burnTimer > 0 ? 'Grill Heat!' : 'Ruined',
      tertiaryValue: this.burnTimer > 0 ? `${this.burnTimer.toFixed(1)}s` : `${this.ruined}/3`,
      statusBanner: `Follow Ticket Order [${seq}] · Move Off Grill Before It Burns!`,
      tools: [
        { id: 'prep', label: 'Prep', keyHint: '1', badgeText: 'Cut', roleHint: 'Step 1', active: expected === 0 },
        { id: 'grill', label: 'Grill', keyHint: '2', badgeText: this.burnTimer > 0 ? `${this.burnTimer.toFixed(1)}s` : 'Sear', roleHint: 'Hot!', active: expected === 1 },
        { id: 'plate', label: 'Plate', keyHint: '3', badgeText: 'Garnish', roleHint: 'Cool', active: expected === 2 },
        { id: 'serve', label: 'Serve', keyHint: '4', badgeText: 'Bell', roleHint: 'Finish', active: expected === 3 },
      ],
    };
  }
}

// ============================================================================
// 32. Mall Manager Mini — 3 Quarters, Synergy Combos & Rent Upkeep
// ============================================================================
export class MallManagerMiniGame extends BaseThreeGame {
  public readonly id: GameId = 'mall-manager-mini';
  private plots: Array<{ gx: number; gz: number; built: 'cafe' | 'arcade' | 'books' | null; mesh: THREE.Mesh }> = [];
  private selectedShop: 'cafe' | 'arcade' | 'books' = 'cafe';
  private quarter = 1;
  private coins = 120;
  private shoppers = 0;
  private rentTimer = 11;
  private quarterTimer = 30;
  private readonly quarterGoals = [4, 8, 12];
  private readonly quarterRents = [45, 75, 110];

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
        this.plots.push({ gx, gz, built: null, mesh: p });
      }
    }
  }

  protected onStartRun(): void {
    this.quarter = 1;
    this.coins = 115;
    this.shoppers = 0;
    this.rentTimer = 11;
    this.quarterTimer = 32;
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
    const cost = this.selectedShop === 'cafe' ? 35 : this.selectedShop === 'arcade' ? 55 : 45;
    if (this.coins < cost) {
      this.ctx.audio.playHurt();
      return;
    }

    this.coins -= cost;
    plot.built = this.selectedShop;
    plot.mesh.scale.y = 5.5;
    const hex = this.selectedShop === 'cafe' ? 0xf59e0b : this.selectedShop === 'arcade' ? 0xf472b6 : 0x38bdf8;
    (plot.mesh.material as THREE.MeshStandardMaterial).color.setHex(hex);

    // Check adjacency synergy (different shop types orthogonal neighbors!)
    let synergyHits = 0;
    for (const other of this.plots) {
      if (!other.built || other === plot) continue;
      if (Math.abs(other.gx - plot.gx) + Math.abs(other.gz - plot.gz) === 1 && other.built !== plot.built) {
        synergyHits++;
      }
    }
    const bonusCoins = synergyHits * 25;
    this.coins += bonusCoins;
    this.shoppers += 15 + synergyHits * 10;
    this.addScore(180 + synergyHits * 120);
    this.ctx.audio.playPickup();
    this.particles.burst(plot.mesh.position.x, 1.5, plot.mesh.position.z, 12 + synergyHits * 6, synergyHits > 0 ? 0xfacc15 : hex, 5);

    const builtCount = this.plots.filter((p) => p.built).length;
    const target = this.quarterGoals[this.quarter - 1];
    if (builtCount >= target) {
      if (this.quarter < 3) {
        this.quarter++;
        this.quarterTimer = 32;
        this.addScore(350);
        this.ctx.audio.playWin();
      } else {
        this.triggerFinish(true, 'Grand Atrium Empire!', [
          { label: 'Quarters', value: '3/3' },
          { label: 'Shops Built', value: `${builtCount}` },
          { label: 'Shoppers', value: `${this.shoppers}` },
        ]);
      }
    }
  }

  protected onStep(rawDt: number): void {
    const dt = Math.min(rawDt, 0.05);
    let incomePerSec = 0;
    for (const p of this.plots) {
      if (!p.built) continue;
      incomePerSec += p.built === 'arcade' ? 6.2 : p.built === 'books' ? 5.0 : 4.2;
    }
    this.coins += incomePerSec * dt;

    this.rentTimer -= dt;
    if (this.rentTimer <= 0) {
      this.rentTimer = 11;
      const rent = this.quarterRents[this.quarter - 1];
      this.coins -= rent;
      if (this.coins < 0) {
        this.triggerFinish(false, 'Mall Bankrupt!', [
          { label: 'Quarter', value: `${this.quarter}/3` },
          { label: 'Shoppers', value: `${this.shoppers}` },
          { label: 'Score', value: `${this.score}` },
        ]);
        return;
      }
      this.ctx.audio.playClick();
    }

    this.quarterTimer -= dt;
    if (this.quarterTimer <= 0) {
      this.triggerFinish(false, 'Quarter Deadline Missed!', [
        { label: 'Quarter', value: `${this.quarter}/3` },
        { label: 'Shops', value: `${this.plots.filter((p) => p.built).length}` },
        { label: 'Score', value: `${this.score}` },
      ]);
      return;
    }

    this.dampCamera(0, 13, 12, 0, 0, 0, dt, 6);
  }

  public getHudSnapshot(): HudSnapshot {
    const built = this.plots.filter((p) => p.built).length;
    const goal = this.quarterGoals[this.quarter - 1];
    const rent = this.quarterRents[this.quarter - 1];
    return {
      score: this.score,
      best: Math.max(this.ctx.bestScore, this.score),
      primaryLabel: `Q${this.quarter}/3 Shops`,
      primaryValue: `${built}/${goal}`,
      secondaryLabel: 'Treasury',
      secondaryValue: `$${Math.floor(this.coins)} (Rent -$${rent} in ${Math.ceil(this.rentTimer)}s)`,
      tertiaryLabel: 'Deadline',
      tertiaryValue: `${Math.ceil(this.quarterTimer)}s`,
      statusBanner: 'Mix Neighboring Shop Types for +$25 Synergy Bonus · Pay Rent Every 11s!',
      tools: [
        { id: 'cafe', label: 'Cafe', keyHint: '1', badgeText: '$35', roleHint: 'Synergy', active: this.selectedShop === 'cafe' },
        { id: 'arcade', label: 'Arcade', keyHint: '2', badgeText: '$55', roleHint: 'High Yield', active: this.selectedShop === 'arcade' },
        { id: 'books', label: 'Bookstore', keyHint: '3', badgeText: '$45', roleHint: 'Balanced', active: this.selectedShop === 'books' },
      ],
    };
  }
}

// ============================================================================
// 33. Theme Park Queue — 3 Peak Waves & Mechanical Breakdowns
// ============================================================================
export class ThemeParkQueueGame extends BaseThreeGame {
  public readonly id: GameId = 'theme-park-queue';
  private ferris!: THREE.Mesh;
  private rides: Array<{ queue: number; broken: boolean; arrivalRate: number; mesh: THREE.Mesh }> = [];
  private wave = 1;
  private satisfaction = 88;
  private servedInWave = 0;
  private totalServed = 0;
  private breakdownTimer = 7.0;
  private readonly waveTargets = [20, 30, 40];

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
      this.rides.push({ queue: 5, broken: false, arrivalRate: 1.0, mesh: m });
    });
  }

  protected onStartRun(): void {
    this.wave = 1;
    this.satisfaction = 88;
    this.servedInWave = 0;
    this.totalServed = 0;
    this.breakdownTimer = 6.5;
    this.setupWave(1);
  }

  private setupWave(w: number): void {
    this.servedInWave = 0;
    const baseColors = [0xf43f5e, 0xfbbf24, 0x38bdf8];
    this.rides.forEach((r, i) => {
      r.queue = 4 + i * 2;
      r.broken = false;
      r.arrivalRate = 0.85 + w * 0.38 + (i === w % 3 ? 0.45 : 0);
      (r.mesh.material as THREE.MeshStandardMaterial).color.setHex(baseColors[i]);
      (r.mesh.material as THREE.MeshStandardMaterial).emissive.setHex(0x000000);
    });
  }

  public override handleKeyDown(code: string): void {
    if (code === 'Digit1') this.dispatchRide(0);
    if (code === 'Digit2') this.dispatchRide(1);
    if (code === 'Digit3') this.dispatchRide(2);
    if (code === 'Space' || code === 'KeyR') this.repairAll();
  }

  public override selectTool(toolId: string): void {
    if (toolId === 'repair') {
      this.repairAll();
      return;
    }
    const idx = Number(toolId.replace('r', ''));
    if (!Number.isNaN(idx)) this.dispatchRide(idx);
  }

  public override handleAction(actionId: string): void {
    if (actionId === 'repair') this.repairAll();
  }

  public override handlePointerDown(ndcX: number, ndcY: number): void {
    const hits = this.raycastObjects(ndcX, ndcY, this.rides.map((r) => r.mesh));
    if (hits.length === 0) return;
    const idx = this.rides.findIndex((r) => r.mesh === hits[0].object);
    if (idx >= 0) this.dispatchRide(idx);
  }

  private repairAll(): void {
    let fixed = 0;
    const baseColors = [0xf43f5e, 0xfbbf24, 0x38bdf8];
    this.rides.forEach((r, i) => {
      if (r.broken) {
        r.broken = false;
        fixed++;
        (r.mesh.material as THREE.MeshStandardMaterial).color.setHex(baseColors[i]);
        (r.mesh.material as THREE.MeshStandardMaterial).emissive.setHex(0x000000);
        this.particles.burst(r.mesh.position.x, 2.5, r.mesh.position.z, 12, 0x22c55e, 5);
      }
    });
    if (fixed > 0) {
      this.addScore(fixed * 75);
      this.ctx.audio.playPickup();
    }
  }

  private dispatchRide(idx: number): void {
    const r = this.rides[idx];
    if (!r) return;
    if (r.broken) {
      const baseColors = [0xf43f5e, 0xfbbf24, 0x38bdf8];
      r.broken = false;
      (r.mesh.material as THREE.MeshStandardMaterial).color.setHex(baseColors[idx]);
      (r.mesh.material as THREE.MeshStandardMaterial).emissive.setHex(0x000000);
      this.ctx.audio.playPickup();
      return;
    }
    if (r.queue < 1) return;
    const cleared = Math.min(Math.floor(r.queue), 5);
    r.queue -= cleared;
    this.servedInWave += cleared;
    this.totalServed += cleared;
    this.satisfaction = Math.min(100, this.satisfaction + 3.5);
    this.addScore(cleared * 35);
    this.ctx.audio.playPickup();
    this.particles.burst(r.mesh.position.x, 2.4, r.mesh.position.z, 10, 0xfacc15, 5);

    const target = this.waveTargets[this.wave - 1];
    if (this.servedInWave >= target) {
      if (this.wave < 3) {
        this.wave++;
        this.addScore(350);
        this.setupWave(this.wave);
        this.ctx.audio.playWin();
      } else {
        this.triggerFinish(true, 'Theme Park Legend!', [
          { label: 'Peak Waves', value: '3/3' },
          { label: 'Guests Served', value: `${this.totalServed}` },
          { label: 'Happiness', value: `${Math.round(this.satisfaction)}%` },
        ]);
      }
    }
  }

  protected onStep(rawDt: number): void {
    const dt = Math.min(rawDt, 0.05);
    this.ferris.rotation.z += dt * (0.9 + this.wave * 0.35);

    if (this.wave >= 2) {
      this.breakdownTimer -= dt;
      if (this.breakdownTimer <= 0) {
        this.breakdownTimer = Math.max(4.5, 8.5 - this.wave);
        const working = this.rides.filter((r) => !r.broken);
        if (working.length > 0) {
          const pick = working[Math.floor(Math.random() * working.length)];
          pick.broken = true;
          (pick.mesh.material as THREE.MeshStandardMaterial).color.setHex(0xef4444);
          (pick.mesh.material as THREE.MeshStandardMaterial).emissive.setHex(0xdc2626);
          this.ctx.audio.playHurt();
        }
      }
    }

    for (const r of this.rides) {
      r.queue = Math.min(22, r.queue + dt * r.arrivalRate);
      r.mesh.scale.y = 0.65 + r.queue * 0.085;
      if (r.queue > 12) this.satisfaction -= dt * (2.5 + this.wave);
      if (r.broken) this.satisfaction -= dt * 3.0;
    }

    if (this.satisfaction <= 0) {
      this.triggerFinish(false, 'Guests Walked Out!', [
        { label: 'Wave', value: `${this.wave}/3` },
        { label: 'Served', value: `${this.totalServed}` },
        { label: 'Score', value: `${this.score}` },
      ]);
      return;
    }
    this.dampCamera(0, 10.5, 13.5, 0, 1.5, 0, dt, 6);
  }

  public getHudSnapshot(): HudSnapshot {
    const target = this.waveTargets[this.wave - 1];
    return {
      score: this.score,
      best: Math.max(this.ctx.bestScore, this.score),
      primaryLabel: `Wave ${this.wave}/3`,
      primaryValue: `${this.servedInWave}/${target}`,
      secondaryLabel: 'Happiness',
      secondaryValue: `${Math.round(this.satisfaction)}%`,
      healthPct: Math.round(this.satisfaction),
      statusBanner: '1-3 Dispatch Rides · Space/R or Click Broken Red Rides to Repair!',
      tools: this.rides.map((r, i) => ({
        id: `r${i}`,
        label: ['Coaster', 'Carousel', 'Drop Tower'][i],
        keyHint: `${i + 1}`,
        badgeText: r.broken ? 'BROKEN' : `Q:${Math.floor(r.queue)}`,
        roleHint: r.broken ? 'Click Fix' : 'Dispatch',
        active: r.broken || r.queue >= 10,
      })),
      actions: [{ id: 'repair', label: 'Repair All Rides', keyHint: 'Space', primary: true }],
    };
  }
}

// ============================================================================
// 34. City Waterworks — 3 Multi-Row Aqueduct Grid Puzzles (Real BFS Flow)
// ============================================================================
export class CityWaterworksGame extends BaseThreeGame {
  public readonly id: GameId = 'city-waterworks';
  private stageGroup = new THREE.Group();
  private cells: Array<{
    gx: number;
    gz: number;
    kind: 'straight' | 'corner' | 'blocker';
    rot: number;
    flowLit: boolean;
    group: THREE.Group;
  }> = [];
  private level = 1;
  private cols = 3;
  private rows = 3;
  private startRow = 1;
  private endRow = 1;
  private flowConnected = false;
  private flowPct = 0;
  private overflowTimer = 32;

  private readonly levelConfigs: Array<{
    cols: number;
    rows: number;
    startRow: number;
    endRow: number;
    time: number;
    layout: Array<{ gx: number; gz: number; kind: 'straight' | 'corner' | 'blocker'; rot: number }>;
  }> = [
    {
      cols: 3,
      rows: 3,
      startRow: 0,
      endRow: 2,
      time: 32,
      layout: [
        { gx: 0, gz: 0, kind: 'straight', rot: 1 },
        { gx: 1, gz: 0, kind: 'corner', rot: 0 }, // needs 2 (S-W)
        { gx: 2, gz: 0, kind: 'blocker', rot: 0 },
        { gx: 0, gz: 1, kind: 'blocker', rot: 0 },
        { gx: 1, gz: 1, kind: 'straight', rot: 0 }, // needs 1 (N-S)
        { gx: 2, gz: 1, kind: 'blocker', rot: 0 },
        { gx: 0, gz: 2, kind: 'blocker', rot: 0 },
        { gx: 1, gz: 2, kind: 'corner', rot: 2 }, // needs 0 (N-E)
        { gx: 2, gz: 2, kind: 'straight', rot: 1 },
      ],
    },
    {
      cols: 4,
      rows: 3,
      startRow: 2,
      endRow: 0,
      time: 34,
      layout: [
        { gx: 0, gz: 0, kind: 'blocker', rot: 0 },
        { gx: 1, gz: 0, kind: 'corner', rot: 3 }, // needs 1 (E-S)
        { gx: 2, gz: 0, kind: 'straight', rot: 1 },
        { gx: 3, gz: 0, kind: 'straight', rot: 1 },
        { gx: 0, gz: 1, kind: 'blocker', rot: 0 },
        { gx: 1, gz: 1, kind: 'straight', rot: 0 }, // needs 1 (N-S)
        { gx: 2, gz: 1, kind: 'blocker', rot: 0 },
        { gx: 3, gz: 1, kind: 'blocker', rot: 0 },
        { gx: 0, gz: 2, kind: 'straight', rot: 1 },
        { gx: 1, gz: 2, kind: 'corner', rot: 1 }, // needs 3 (W-N)
        { gx: 2, gz: 2, kind: 'blocker', rot: 0 },
        { gx: 3, gz: 2, kind: 'blocker', rot: 0 },
      ],
    },
    {
      cols: 4,
      rows: 4,
      startRow: 0,
      endRow: 3,
      time: 36,
      layout: [
        { gx: 0, gz: 0, kind: 'straight', rot: 1 },
        { gx: 1, gz: 0, kind: 'corner', rot: 0 }, // needs 2 (S-W)
        { gx: 2, gz: 0, kind: 'blocker', rot: 0 },
        { gx: 3, gz: 0, kind: 'blocker', rot: 0 },
        { gx: 0, gz: 1, kind: 'blocker', rot: 0 },
        { gx: 1, gz: 1, kind: 'corner', rot: 2 }, // needs 0 (N-E)
        { gx: 2, gz: 1, kind: 'corner', rot: 3 }, // needs 2 (S-W)
        { gx: 3, gz: 1, kind: 'blocker', rot: 0 },
        { gx: 0, gz: 2, kind: 'blocker', rot: 0 },
        { gx: 1, gz: 2, kind: 'blocker', rot: 0 },
        { gx: 2, gz: 2, kind: 'straight', rot: 0 }, // needs 1 (N-S)
        { gx: 3, gz: 2, kind: 'blocker', rot: 0 },
        { gx: 0, gz: 3, kind: 'blocker', rot: 0 },
        { gx: 1, gz: 3, kind: 'blocker', rot: 0 },
        { gx: 2, gz: 3, kind: 'corner', rot: 2 }, // needs 0 (N-E)
        { gx: 3, gz: 3, kind: 'straight', rot: 1 },
      ],
    },
  ];

  protected setupScene(): void {
    this.setupAtmosphere(0x0b1120, 26, 80, { skyColor: 0x0ea5e9, groundColor: 0x1e293b });
    this.stageGroup = new THREE.Group();
    this.root.add(this.stageGroup);
  }

  protected onStartRun(): void {
    this.level = 1;
    this.loadLevel(1);
  }

  private loadLevel(lvl: number): void {
    disposeObject3D(this.stageGroup);
    this.cells = [];
    this.level = lvl;
    const cfg = this.levelConfigs[lvl - 1];
    this.cols = cfg.cols;
    this.rows = cfg.rows;
    this.startRow = cfg.startRow;
    this.endRow = cfg.endRow;
    this.overflowTimer = cfg.time;

    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(20, 18),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.75 }),
    );
    floor.rotation.x = -Math.PI / 2;
    this.stageGroup.add(floor);

    const spacing = 2.6;
    const ox = -((this.cols - 1) * spacing) / 2;
    const oz = -((this.rows - 1) * spacing) / 2;

    // West Reservoir & East Water Tower
    const resMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.95, 1.05, 1.4, 14),
      new THREE.MeshStandardMaterial({ color: 0x06b6d4, emissive: 0x0891b2, emissiveIntensity: 0.6 }),
    );
    resMesh.position.set(ox - spacing, 0.7, oz + this.startRow * spacing);
    this.stageGroup.add(resMesh);

    const towerMesh = new THREE.Mesh(
      new THREE.BoxGeometry(1.7, 2.0, 1.7),
      new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x16a34a, emissiveIntensity: 0.5 }),
    );
    towerMesh.position.set(ox + this.cols * spacing, 1.0, oz + this.endRow * spacing);
    this.stageGroup.add(towerMesh);

    for (const spec of cfg.layout) {
      const grp = new THREE.Group();
      grp.position.set(ox + spec.gx * spacing, 0.3, oz + spec.gz * spacing);

      const tile = new THREE.Mesh(
        new THREE.BoxGeometry(2.3, 0.25, 2.3),
        new THREE.MeshStandardMaterial({ color: spec.kind === 'blocker' ? 0x0f172a : 0x334155, roughness: 0.6 }),
      );
      grp.add(tile);

      if (spec.kind === 'blocker') {
        const rock = new THREE.Mesh(
          new THREE.DodecahedronGeometry(0.75, 0),
          new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.9, flatShading: true }),
        );
        rock.position.y = 0.5;
        grp.add(rock);
      } else {
        const pipeMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.35 });
        const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.36, 10), pipeMat);
        hub.position.y = 0.3;
        grp.add(hub);

        if (spec.kind === 'straight') {
          const bar = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.32, 0.48), pipeMat);
          bar.position.y = 0.3;
          grp.add(bar);
        } else {
          // Corner: North (-Z) & East (+X) at rot=0
          const north = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.32, 1.15), pipeMat);
          north.position.set(0, 0.3, -0.55);
          const east = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.32, 0.48), pipeMat);
          east.position.set(0.55, 0.3, 0);
          grp.add(north, east);
        }
        grp.rotation.y = -spec.rot * (Math.PI / 2);
      }

      this.stageGroup.add(grp);
      this.cells.push({
        gx: spec.gx,
        gz: spec.gz,
        kind: spec.kind,
        rot: spec.rot,
        flowLit: false,
        group: grp,
      });
    }

    this.recomputeFlow();
  }

  private openPorts(kind: 'straight' | 'corner' | 'blocker', rot: number): [boolean, boolean, boolean, boolean] {
    if (kind === 'blocker') return [false, false, false, false];
    const r = ((rot % 4) + 4) % 4;
    // [N, E, S, W]
    const base: [boolean, boolean, boolean, boolean] = kind === 'straight'
      ? [false, true, false, true]
      : [true, true, false, false];
    return [
      base[(4 - r) % 4],
      base[(5 - r) % 4],
      base[(6 - r) % 4],
      base[(7 - r) % 4],
    ];
  }

  private recomputeFlow(): void {
    this.cells.forEach((c) => (c.flowLit = false));
    const entry = this.cells.find((c) => c.gx === 0 && c.gz === this.startRow);
    let reachedCount = 0;
    this.flowConnected = false;

    if (entry && this.openPorts(entry.kind, entry.rot)[3]) {
      const queue = [entry];
      entry.flowLit = true;
      const dirs: Array<[number, number, number, number]> = [
        [0, -1, 0, 2],
        [1, 0, 1, 3],
        [0, 1, 2, 0],
        [-1, 0, 3, 1],
      ];
      while (queue.length > 0) {
        const cur = queue.shift()!;
        reachedCount++;
        const ports = this.openPorts(cur.kind, cur.rot);
        if (cur.gx === this.cols - 1 && cur.gz === this.endRow && ports[1]) {
          this.flowConnected = true;
        }
        for (const [dx, dz, md, od] of dirs) {
          if (!ports[md]) continue;
          const nb = this.cells.find((c) => c.gx === cur.gx + dx && c.gz === cur.gz + dz);
          if (!nb || nb.flowLit) continue;
          if (this.openPorts(nb.kind, nb.rot)[od]) {
            nb.flowLit = true;
            queue.push(nb);
          }
        }
      }
    }

    const totalPipe = Math.max(1, this.cells.filter((c) => c.kind !== 'blocker').length);
    this.flowPct = this.flowConnected ? 100 : Math.min(90, Math.round((reachedCount / totalPipe) * 100));

    this.cells.forEach((c) => {
      if (c.kind === 'blocker') return;
      for (let i = 1; i < c.group.children.length; i++) {
        const mat = (c.group.children[i] as THREE.Mesh).material as THREE.MeshStandardMaterial;
        mat.color.setHex(c.flowLit ? 0x38bdf8 : 0x64748b);
        mat.emissive.setHex(c.flowLit ? 0x0284c7 : 0x000000);
        mat.emissiveIntensity = c.flowLit ? 0.65 : 0;
      }
    });
  }

  public override handlePointerDown(ndcX: number, ndcY: number): void {
    const pickMeshes = this.cells.filter((c) => c.kind !== 'blocker').map((c) => c.group);
    const hits = this.raycastObjects(ndcX, ndcY, pickMeshes);
    if (hits.length === 0) return;
    let obj: THREE.Object3D | null = hits[0].object;
    while (obj && obj.parent !== this.stageGroup) obj = obj.parent;
    const cell = this.cells.find((c) => c.group === obj);
    if (!cell || cell.kind === 'blocker') return;
    cell.rot = (cell.rot + 1) % 4;
    this.ctx.audio.playClick();
    this.recomputeFlow();
  }

  public override handleKeyDown(code: string): void {
    if (code === 'Space') this.boostPump();
  }

  public override handleAction(actionId: string): void {
    if (actionId === 'pump') this.boostPump();
  }

  private boostPump(): void {
    if (this.flowConnected) {
      this.addScore(400 + Math.round(this.overflowTimer * 10));
      this.ctx.audio.playWin();
      this.particles.burst(0, 1.5, 0, 18, 0x38bdf8, 6);
      if (this.level < 3) {
        this.loadLevel(this.level + 1);
      } else {
        this.triggerFinish(true, 'Aqueduct Grid Pressurized!', [
          { label: 'Networks', value: '3/3' },
          { label: 'Pressure', value: '100%' },
          { label: 'Score', value: `${this.score}` },
        ]);
      }
    } else {
      this.overflowTimer = Math.max(1, this.overflowTimer - 2.5);
      this.trauma = 0.35;
      this.ctx.audio.playHurt();
    }
  }

  protected onStep(rawDt: number): void {
    const dt = Math.min(rawDt, 0.05);
    this.overflowTimer = Math.max(0, this.overflowTimer - dt);
    if (this.overflowTimer <= 0) {
      this.triggerFinish(false, 'Reservoir Overflowed!', [
        { label: 'Network', value: `${this.level}/3` },
        { label: 'Score', value: `${this.score}` },
        { label: 'Best', value: `${Math.max(this.ctx.bestScore, this.score)}` },
      ]);
      return;
    }

    this.cells.forEach((c) => {
      if (c.kind !== 'blocker') {
        const targetY = -c.rot * (Math.PI / 2);
        c.group.rotation.y = THREE.MathUtils.damp(c.group.rotation.y, targetY, 12, dt);
      }
    });
    this.dampCamera(0, 12.5, 10.5, 0, 0, 0, dt, 6);
  }

  public getHudSnapshot(): HudSnapshot {
    return {
      score: this.score,
      best: Math.max(this.ctx.bestScore, this.score),
      primaryLabel: `Grid ${this.level}/3`,
      primaryValue: this.flowConnected ? 'Linked!' : `${this.flowPct}%`,
      secondaryLabel: 'Overflow',
      secondaryValue: `${Math.ceil(this.overflowTimer)}s`,
      energyPct: this.flowPct,
      statusBanner: 'Click Pipes to Route Blue Water from Left Tank to Right Green Tower · Space Open Valve!',
      actions: [{ id: 'pump', label: 'Open Main Valve', keyHint: 'Space', primary: true }],
    };
  }
}

// ============================================================================
// 35. Power Grid Panic — 3 Shifts, Thunderstorm Generator Outages & Battery Discharge
// ============================================================================
export class PowerGridPanicGame extends BaseThreeGame {
  public readonly id: GameId = 'power-grid-panic';
  private towers: THREE.Group[] = [];
  private generators = [true, true, false, false];
  private genOutput = [40, 45, 55, 35];
  private tripCooldowns = [0, 0, 0, 0];
  private shift = 1;
  private demand = 85;
  private battery = 65;
  private dischargeBoost = 0;
  private stabilitySec = 0;
  private strikeTimer = 6.5;

  private readonly shiftConfigs = [
    { name: 'Morning Surge', goalSec: 15, baseLoad: 90, amp: 35, freq: 0.65 },
    { name: 'Heatwave Peak', goalSec: 18, baseLoad: 110, amp: 48, freq: 0.85 },
    { name: 'Thunderstorm', goalSec: 20, baseLoad: 118, amp: 52, freq: 0.95 },
  ];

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
    this.shift = 1;
    this.generators = [true, true, false, false];
    this.tripCooldowns = [0, 0, 0, 0];
    this.demand = 90;
    this.battery = 65;
    this.dischargeBoost = 0;
    this.stabilitySec = 0;
    this.strikeTimer = 6.0;
  }

  public override handleKeyDown(code: string): void {
    if (code >= 'Digit1' && code <= 'Digit4') this.toggleGen(Number(code.replace('Digit', '')) - 1);
    if (code === 'Space') this.triggerBatteryDischarge();
  }

  public override selectTool(toolId: string): void {
    const idx = Number(toolId.replace('g', ''));
    if (!Number.isNaN(idx)) this.toggleGen(idx);
  }

  public override handleAction(actionId: string): void {
    if (actionId === 'discharge') this.triggerBatteryDischarge();
  }

  private toggleGen(idx: number): void {
    if (idx < 0 || idx >= this.generators.length || this.tripCooldowns[idx] > 0) {
      this.ctx.audio.playHurt();
      return;
    }
    this.generators[idx] = !this.generators[idx];
    this.ctx.audio.playClick();
  }

  private triggerBatteryDischarge(): void {
    if (this.battery < 20 || this.dischargeBoost > 0.2) {
      this.ctx.audio.playHurt();
      return;
    }
    this.battery = Math.max(0, this.battery - 20);
    this.dischargeBoost = 3.0;
    this.ctx.audio.playDash();
    this.particles.burst(0, 3, -2, 18, 0x38bdf8, 6);
  }

  protected onStep(rawDt: number): void {
    const dt = Math.min(rawDt, 0.05);
    const cfg = this.shiftConfigs[this.shift - 1];

    for (let i = 0; i < 4; i++) {
      if (this.tripCooldowns[i] > 0) this.tripCooldowns[i] = Math.max(0, this.tripCooldowns[i] - dt);
    }

    if (this.dischargeBoost > 0) {
      this.dischargeBoost = Math.max(0, this.dischargeBoost - dt);
    }

    if (this.shift >= 2) {
      this.strikeTimer -= dt;
      if (this.strikeTimer <= 0) {
        this.strikeTimer = this.shift === 3 ? 5.2 : 7.5;
        const onlineIndices = [0, 1, 2, 3].filter((i) => this.generators[i] && this.tripCooldowns[i] <= 0);
        if (onlineIndices.length > 0) {
          const hitIdx = onlineIndices[Math.floor(Math.random() * onlineIndices.length)];
          this.generators[hitIdx] = false;
          this.tripCooldowns[hitIdx] = 3.5;
          this.trauma = 0.45;
          this.particles.burst(-6 + hitIdx * 4, 6, -2.5, 16, 0xef4444, 6);
          this.ctx.audio.playHurt();
        }
      }
    }

    this.demand = cfg.baseLoad + Math.sin(this.elapsedRun * cfg.freq) * cfg.amp;
    const rawSupply = this.generators.reduce((s, on, i) => s + (on ? this.genOutput[i] : 0), 0);
    const effectiveSupply = rawSupply + (this.dischargeBoost > 0 ? 35 : 0);
    const res = evaluatePowerGridBalance(effectiveSupply, this.demand, this.battery);
    this.battery = res.nextBattery;

    if (res.stable) {
      this.stabilitySec += dt;
      this.addScore(dt * 42);
      if (this.stabilitySec >= cfg.goalSec) {
        if (this.shift < 3) {
          this.shift++;
          this.stabilitySec = 0;
          this.battery = Math.min(100, this.battery + 30);
          this.addScore(350);
          this.ctx.audio.playWin();
        } else {
          this.triggerFinish(true, 'City Grid Stabilized!', [
            { label: 'Shifts', value: '3/3' },
            { label: 'Battery', value: `${Math.round(this.battery)}%` },
            { label: 'Score', value: `${this.score}` },
          ]);
          return;
        }
      }
    } else if (res.deficit > 22 || res.overload > 40) {
      this.triggerFinish(false, res.deficit > 0 ? 'City Blackout!' : 'Grid Overload!', [
        { label: 'Shift', value: `${this.shift}/3` },
        { label: 'Stability', value: `${this.stabilitySec.toFixed(1)}s` },
        { label: 'Score', value: `${this.score}` },
      ]);
      return;
    }

    this.dampCamera(0, 10, 14, 0, 2.5, -2, dt, 6);
  }

  public getHudSnapshot(): HudSnapshot {
    const cfg = this.shiftConfigs[this.shift - 1];
    const rawSupply = this.generators.reduce((s, on, i) => s + (on ? this.genOutput[i] : 0), 0);
    const supply = rawSupply + (this.dischargeBoost > 0 ? 35 : 0);
    return {
      score: this.score,
      best: Math.max(this.ctx.bestScore, this.score),
      primaryLabel: `Shift ${this.shift}/3 (${cfg.name})`,
      primaryValue: `${this.stabilitySec.toFixed(0)}/${cfg.goalSec}s`,
      secondaryLabel: 'Supply / Load',
      secondaryValue: `${supply} / ${Math.round(this.demand)}MW`,
      energyPct: Math.round(this.battery),
      statusBanner: '1-4 Toggle Generators · Space Discharge Battery (+35MW) · Watch Lightning Trips!',
      tools: ['Solar', 'Hydro', 'Turbine', 'Wind'].map((label, i) => ({
        id: `g${i}`,
        label,
        keyHint: `${i + 1}`,
        badgeText: this.tripCooldowns[i] > 0 ? `TRIP ${this.tripCooldowns[i].toFixed(0)}s` : `${this.genOutput[i]}MW`,
        roleHint: this.tripCooldowns[i] > 0 ? 'Offline' : this.generators[i] ? 'Online' : 'Standby',
        active: this.generators[i],
        disabled: this.tripCooldowns[i] > 0,
      })),
      actions: [{ id: 'discharge', label: 'Discharge +35MW', keyHint: 'Space', primary: true, disabled: this.battery < 20 }],
    };
  }
}
