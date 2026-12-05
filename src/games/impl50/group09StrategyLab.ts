import * as THREE from 'three';
import { createGridFloorTexture } from '../shared/threeHelpers';
import { type ReagentKind, resolvePotionRecipe } from '../shared/rules50';
import { BaseThreeGame, buildBotWorker } from '../shared/threeHelpers50';
import type { GameId, HudSnapshot } from '../types';

// ============================================================================
// 41. Ant Colony Architect — Pheromone Trails & Sugar Harvest
// ============================================================================
export class AntColonyArchitectGame extends BaseThreeGame {
  public readonly id: GameId = 'ant-colony-architect';
  private ants: THREE.Mesh[] = [];
  private sugar = 0;
  private beaconMesh!: THREE.Mesh;
  private beaconPos = new THREE.Vector3(5, 0.3, -4);
  private mode: 'forage' | 'guard' = 'forage';

  protected setupScene(): void {
    this.setupAtmosphere(0x14532d, 26, 80, { skyColor: 0x86efac, groundColor: 0x365314 });
    const meadow = new THREE.Mesh(
      new THREE.PlaneGeometry(24, 20),
      new THREE.MeshStandardMaterial({ color: 0x3f6212, roughness: 0.9 }),
    );
    meadow.rotation.x = -Math.PI / 2;
    this.root.add(meadow);

    const nest = new THREE.Mesh(
      new THREE.ConeGeometry(2.2, 1.4, 14),
      new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.85 }),
    );
    nest.position.set(-6, 0.7, 4);
    this.root.add(nest);

    const sugarMound = new THREE.Mesh(
      new THREE.DodecahedronGeometry(1.4, 0),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, emissive: 0xe0f2fe, emissiveIntensity: 0.35 }),
    );
    sugarMound.position.set(6, 0.8, -4);
    this.root.add(sugarMound);

    this.beaconMesh = new THREE.Mesh(
      new THREE.TorusGeometry(1.1, 0.14, 8, 20),
      new THREE.MeshStandardMaterial({ color: 0xf97316, emissive: 0xea580c, emissiveIntensity: 0.7 }),
    );
    this.beaconMesh.rotation.x = Math.PI / 2;
    this.beaconMesh.position.set(0, 0.15, 0);
    this.root.add(this.beaconMesh);

    this.ants = [];
    for (let i = 0; i < 8; i++) {
      const ant = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.18, 0.35, 4, 8),
        new THREE.MeshStandardMaterial({ color: 0x1c1917 }),
      );
      ant.rotation.x = Math.PI / 2;
      ant.position.set(-6 + i * 0.4, 0.25, 4);
      this.root.add(ant);
      this.ants.push(ant);
    }
  }

  protected onStartRun(): void {
    this.sugar = 0;
    this.mode = 'forage';
    this.beaconPos.set(0, 0.15, 0);
    this.beaconMesh.position.copy(this.beaconPos);
  }

  public override handlePointerDown(ndcX: number, ndcY: number): void {
    const pt = this.raycastFloor(ndcX, ndcY, 0);
    if (!pt) return;
    this.beaconPos.set(THREE.MathUtils.clamp(pt.x, -8, 8), 0.15, THREE.MathUtils.clamp(pt.z, -7, 7));
    this.beaconMesh.position.copy(this.beaconPos);
    this.ctx.audio.playClick();
  }

  public override handleKeyDown(code: string): void {
    if (code === 'Digit1') this.mode = 'forage';
    if (code === 'Digit2') this.mode = 'guard';
  }

  public override selectTool(toolId: string): void {
    if (toolId === 'forage' || toolId === 'guard') this.mode = toolId;
  }

  protected onStep(dt: number): void {
    const distToSugar = Math.hypot(this.beaconPos.x - 6, this.beaconPos.z + 4);
    const rate = distToSugar < 4 ? 12 : 4;
    this.sugar += dt * rate;
    this.addScore(dt * rate * 5);

    this.ants.forEach((a, i) => {
      const t = ((this.elapsedRun * 0.45 + i * 0.12) % 2);
      const prog = t <= 1 ? t : 2 - t;
      a.position.x = THREE.MathUtils.lerp(-6, this.beaconPos.x, prog);
      a.position.z = THREE.MathUtils.lerp(4, this.beaconPos.z, prog);
    });

    if (this.sugar >= 100) {
      this.triggerFinish(true, 'Colony Thriving!', [
        { label: 'Sugar Stored', value: '100/100' },
        { label: 'Time', value: `${this.elapsedRun.toFixed(1)}s` },
        { label: 'Score', value: `${this.score}` },
      ]);
      return;
    }

    this.dampCamera(0, 14, 13, 0, 0, 0, dt, 6);
  }

  public getHudSnapshot(): HudSnapshot {
    return {
      score: this.score,
      best: Math.max(this.ctx.bestScore, this.score),
      primaryLabel: 'Sugar',
      primaryValue: `${Math.floor(this.sugar)}/100`,
      secondaryLabel: 'Pheromone',
      secondaryValue: this.mode.toUpperCase(),
      energyPct: Math.min(100, Math.round(this.sugar)),
      statusBanner: 'Click Near White Sugar Mound to Place Pheromone Beacon',
      tools: [
        { id: 'forage', label: 'Forage Trail', keyHint: '1', badgeText: 'Sugar', roleHint: 'Harvest', active: this.mode === 'forage' },
        { id: 'guard', label: 'Guard Post', keyHint: '2', badgeText: 'Defend', roleHint: 'Patrol', active: this.mode === 'guard' },
      ],
    };
  }
}

// ============================================================================
// 42. Weather Lab — Atmospheric Sandbox
// ============================================================================
export class WeatherLabGame extends BaseThreeGame {
  public readonly id: GameId = 'weather-lab';
  private clouds: THREE.Mesh[] = [];
  private temp = 22; // C
  private humidity = 55; // %
  private wind = 15; // km/h
  private goalsDone = 0;

  protected setupScene(): void {
    this.setupAtmosphere(0x38bdf8, 28, 90, { skyColor: 0xe0f2fe, groundColor: 0x15803d });
    const valley = new THREE.Mesh(
      new THREE.CylinderGeometry(12, 13, 0.8, 24),
      new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.85 }),
    );
    valley.position.y = -0.4;
    this.root.add(valley);

    this.clouds = [];
    for (let i = 0; i < 6; i++) {
      const c = new THREE.Mesh(
        new THREE.SphereGeometry(1.3, 12, 10),
        new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.9 }),
      );
      c.scale.set(1.5, 0.7, 1.1);
      c.position.set((i - 2.5) * 2.8, 5.5, (i % 2) * 2 - 1);
      this.root.add(c);
      this.clouds.push(c);
    }
  }

  protected onStartRun(): void {
    this.temp = 22;
    this.humidity = 55;
    this.wind = 15;
    this.goalsDone = 0;
  }

  public override handleKeyDown(code: string): void {
    if (code === 'Digit1') this.selectTool('temp');
    if (code === 'Digit2') this.selectTool('humid');
    if (code === 'Digit3') this.selectTool('wind');
    if (code === 'Space') this.checkExperiment();
  }

  public override selectTool(toolId: string): void {
    if (toolId === 'temp') this.temp = (this.temp + 12 > 36 ? -4 : this.temp + 12);
    if (toolId === 'humid') this.humidity = (this.humidity + 20 > 95 ? 35 : this.humidity + 20);
    if (toolId === 'wind') this.wind = (this.wind + 20 > 75 ? 10 : this.wind + 20);
    this.ctx.audio.playClick();
  }

  public override handleAction(actionId: string): void {
    if (actionId === 'sample') this.checkExperiment();
  }

  private checkExperiment(): void {
    const isStorm = this.humidity >= 75 && this.wind >= 45;
    const isSnow = this.temp <= 2 && this.humidity >= 55;
    if (isStorm || isSnow) {
      this.goalsDone++;
      this.addScore(350);
      this.ctx.audio.playWin();
      this.particles.burst(0, 5, 0, 20, isSnow ? 0xf8fafc : 0x38bdf8, 6);
      if (this.goalsDone >= 2) {
        this.triggerFinish(true, 'Weather Mastered!', [
          { label: 'Experiments', value: '2/2' },
          { label: 'Score', value: `${this.score}` },
          { label: 'Best', value: `${Math.max(this.ctx.bestScore, this.score)}` },
        ]);
      }
    } else {
      this.ctx.audio.playHurt();
    }
  }

  protected onStep(dt: number): void {
    const cloudCol = this.humidity >= 75 ? 0x64748b : 0xf8fafc;
    this.clouds.forEach((c, i) => {
      c.position.x += (this.wind / 18) * dt;
      if (c.position.x > 9) c.position.x = -9;
      c.position.y = 5.4 + Math.sin(this.elapsedRun + i) * 0.25;
      (c.material as THREE.MeshStandardMaterial).color.setHex(cloudCol);
    });
    this.dampCamera(0, 8, 15, 0, 2.5, 0, dt, 6);
  }

  public getHudSnapshot(): HudSnapshot {
    return {
      score: this.score,
      best: Math.max(this.ctx.bestScore, this.score),
      primaryLabel: 'Experiments',
      primaryValue: `${this.goalsDone}/2`,
      secondaryLabel: 'Climate',
      secondaryValue: `${this.temp}°C · ${this.humidity}% · ${this.wind}km/h`,
      statusBanner: 'Reach Storm (Hum>=75% + Wind>=45) or Snow (Temp<=2°C + Hum>=55%) · Space Sample',
      tools: [
        { id: 'temp', label: 'Temp', keyHint: '1', badgeText: `${this.temp}°C`, roleHint: 'Cycle Temp', active: this.temp <= 2 },
        { id: 'humid', label: 'Humidity', keyHint: '2', badgeText: `${this.humidity}%`, roleHint: 'Cycle Humid', active: this.humidity >= 75 },
        { id: 'wind', label: 'Wind', keyHint: '3', badgeText: `${this.wind}km/h`, roleHint: 'Cycle Wind', active: this.wind >= 45 },
      ],
      actions: [{ id: 'sample', label: 'Sample Weather', keyHint: 'Space', primary: true }],
    };
  }
}

// ============================================================================
// 43. Starship Crew Manager — Bridge Bays & Sector Warp
// ============================================================================
export class StarshipCrewManagerGame extends BaseThreeGame {
  public readonly id: GameId = 'starship-crew-manager';
  private bays: Array<{ name: string; active: boolean; mesh: THREE.Mesh }> = [];
  private hull = 100;
  private sector = 1;
  private assigned = 0;

  protected setupScene(): void {
    this.setupAtmosphere(0x030712, 24, 75, { skyColor: 0x38bdf8, groundColor: 0x0f172a });
    const deck = new THREE.Mesh(
      new THREE.BoxGeometry(16, 0.5, 9),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.5, roughness: 0.4 }),
    );
    deck.position.y = -0.25;
    this.root.add(deck);

    this.bays = [];
    const defs: Array<[string, number, number]> = [
      ['Helm', -4.8, 0x38bdf8],
      ['Shields', 0, 0x22c55e],
      ['Reactor', 4.8, 0xf59e0b],
    ];
    defs.forEach(([name, x, hex]) => {
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(3.2, 1.4, 3.2),
        new THREE.MeshStandardMaterial({ color: hex, roughness: 0.4 }),
      );
      m.position.set(x, 0.7, 0);
      this.root.add(m);
      this.bays.push({ name, active: false, mesh: m });
    });
  }

  protected onStartRun(): void {
    this.hull = 100;
    this.sector = 1;
    this.assigned = 0;
    this.bays.forEach((b, i) => (b.active = i === 0));
  }

  public override handleKeyDown(code: string): void {
    if (code >= 'Digit1' && code <= 'Digit3') this.toggleBay(Number(code.replace('Digit', '')) - 1);
    if (code === 'Space') this.warpNext();
  }

  public override selectTool(toolId: string): void {
    const idx = Number(toolId.replace('bay', ''));
    if (!Number.isNaN(idx)) this.toggleBay(idx);
  }

  public override handlePointerDown(ndcX: number, ndcY: number): void {
    const hits = this.raycastObjects(ndcX, ndcY, this.bays.map((b) => b.mesh));
    if (hits.length === 0) return;
    const idx = this.bays.findIndex((b) => b.mesh === hits[0].object);
    if (idx >= 0) this.toggleBay(idx);
  }

  public override handleAction(actionId: string): void {
    if (actionId === 'warp') this.warpNext();
  }

  private toggleBay(idx: number): void {
    this.bays.forEach((b, i) => (b.active = i === idx));
    this.assigned = idx;
    this.ctx.audio.playClick();
  }

  private warpNext(): void {
    this.sector++;
    this.addScore(200);
    this.ctx.audio.playDash();
    this.particles.burst(0, 1.5, 0, 18, 0x38bdf8, 7);
    if (this.sector >= 5) {
      this.triggerFinish(true, 'Starbase Reached!', [
        { label: 'Sectors', value: '5/5' },
        { label: 'Hull', value: `${Math.round(this.hull)}%` },
        { label: 'Score', value: `${this.score}` },
      ]);
    }
  }

  protected onStep(dt: number): void {
    const shieldActive = this.assigned === 1;
    const reactorActive = this.assigned === 2;
    this.hull = Math.max(0, this.hull - (shieldActive ? 1.5 : 4.5) * dt);
    if (reactorActive) this.addScore(dt * 25);
    if (this.hull <= 0) {
      this.triggerFinish(false, 'Hull Breached!', [
        { label: 'Sector', value: `${this.sector}/5` },
        { label: 'Score', value: `${this.score}` },
        { label: 'Best', value: `${Math.max(this.ctx.bestScore, this.score)}` },
      ]);
      return;
    }
    this.bays.forEach((b, i) => {
      b.mesh.scale.y = i === this.assigned ? 1.25 : 0.85;
    });
    this.dampCamera(0, 9.5, 11.5, 0, 0.8, 0, dt, 6);
  }

  public getHudSnapshot(): HudSnapshot {
    return {
      score: this.score,
      best: Math.max(this.ctx.bestScore, this.score),
      primaryLabel: 'Sector',
      primaryValue: `${this.sector}/5`,
      secondaryLabel: 'Hull',
      secondaryValue: `${Math.round(this.hull)}%`,
      healthPct: Math.round(this.hull),
      statusBanner: '1-3 Assign Chief Engineer · Space Warp Jump to Sector 5',
      tools: this.bays.map((b, i) => ({
        id: `bay${i}`,
        label: b.name,
        keyHint: `${i + 1}`,
        badgeText: i === 1 ? 'Defense' : i === 2 ? '+Score' : 'Ready',
        roleHint: 'Assign Crew',
        active: b.active,
      })),
      actions: [{ id: 'warp', label: 'Warp Jump', keyHint: 'Space', primary: true }],
    };
  }
}

// ============================================================================
// 44. Robot Repair Bay — Faulty Module Diagnostics
// ============================================================================
export class RobotRepairBayGame extends BaseThreeGame {
  public readonly id: GameId = 'robot-repair-bay';
  private clientBot!: THREE.Group;
  private faultKind: 'core' | 'servo' | 'optic' = 'core';
  private repaired = 0;

  protected setupScene(): void {
    this.setupAtmosphere(0x0f172a, 22, 65, { skyColor: 0x38bdf8, groundColor: 0x1e293b });
    const tex = createGridFloorTexture('#0b1120', '#1e293b', '#38bdf8', this.ctx.renderer, 6);
    const pad = new THREE.Mesh(
      new THREE.CylinderGeometry(4.5, 5, 0.4, 24),
      new THREE.MeshStandardMaterial({ map: tex, color: 0xffffff, roughness: 0.5 }),
    );
    pad.position.y = -0.2;
    this.root.add(pad);

    this.clientBot = buildBotWorker(0xef4444);
    this.clientBot.scale.setScalar(2.1);
    this.root.add(this.clientBot);
  }

  protected onStartRun(): void {
    this.repaired = 0;
    this.nextClient();
  }

  private nextClient(): void {
    const faults: Array<'core' | 'servo' | 'optic'> = ['core', 'servo', 'optic'];
    this.faultKind = faults[this.repaired % 3];
    const hex = this.faultKind === 'core' ? 0xef4444 : this.faultKind === 'servo' ? 0xf59e0b : 0x38bdf8;
    const torso = this.clientBot.children[1] as THREE.Mesh;
    (torso.material as THREE.MeshStandardMaterial).color.setHex(hex);
  }

  public override handleKeyDown(code: string): void {
    if (code === 'Digit1') this.installPart('core');
    if (code === 'Digit2') this.installPart('servo');
    if (code === 'Digit3') this.installPart('optic');
  }

  public override selectTool(toolId: string): void {
    if (toolId === 'core' || toolId === 'servo' || toolId === 'optic') this.installPart(toolId);
  }

  private installPart(part: 'core' | 'servo' | 'optic'): void {
    if (part === this.faultKind) {
      this.repaired++;
      this.addScore(250);
      this.ctx.audio.playWin();
      this.particles.burst(0, 1.8, 0, 16, 0x22c55e, 6);
      if (this.repaired >= 5) {
        this.triggerFinish(true, 'All Bots Restored!', [
          { label: 'Repaired', value: '5/5' },
          { label: 'Score', value: `${this.score}` },
          { label: 'Best', value: `${Math.max(this.ctx.bestScore, this.score)}` },
        ]);
        return;
      }
      this.nextClient();
    } else {
      this.ctx.audio.playHurt();
    }
  }

  protected onStep(dt: number): void {
    this.clientBot.rotation.y += dt * 0.8;
    this.dampCamera(0, 4.5, 8.5, 0, 1.3, 0, dt, 6);
  }

  public getHudSnapshot(): HudSnapshot {
    const clue = this.faultKind === 'core' ? 'Red -> Core Cell [1]' : this.faultKind === 'servo' ? 'Amber -> Servo [2]' : 'Blue -> Optic [3]';
    return {
      score: this.score,
      best: Math.max(this.ctx.bestScore, this.score),
      primaryLabel: 'Repaired',
      primaryValue: `${this.repaired}/5`,
      secondaryLabel: 'Diagnosis',
      secondaryValue: clue,
      statusBanner: 'Install Replacement Matching Robot Fault Color',
      tools: [
        { id: 'core', label: 'Core Cell', keyHint: '1', badgeText: 'Red', roleHint: 'Power Fault', active: this.faultKind === 'core' },
        { id: 'servo', label: 'Gyro Servo', keyHint: '2', badgeText: 'Amber', roleHint: 'Motor Fault', active: this.faultKind === 'servo' },
        { id: 'optic', label: 'Optic Lens', keyHint: '3', badgeText: 'Blue', roleHint: 'Vision Fault', active: this.faultKind === 'optic' },
      ],
    };
  }
}

// ============================================================================
// 45. Potion Lab 3D — Cauldron Brewing & Alchemy Orders
// ============================================================================
export class PotionLab3DGame extends BaseThreeGame {
  public readonly id: GameId = 'potion-lab-3d';
  private liquid!: THREE.Mesh;
  private reagents: ReagentKind[] = [];
  private heated = false;
  private brewed = 0;

  protected setupScene(): void {
    this.setupAtmosphere(0x1e1035, 22, 65, { skyColor: 0xa855f7, groundColor: 0x0f172a });
    const table = new THREE.Mesh(
      new THREE.BoxGeometry(12, 0.5, 8),
      new THREE.MeshStandardMaterial({ color: 0x451a03, roughness: 0.7 }),
    );
    table.position.y = -0.25;
    this.root.add(table);

    const cauldron = new THREE.Mesh(
      new THREE.CylinderGeometry(1.6, 1.2, 1.8, 18),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.7, roughness: 0.35 }),
    );
    cauldron.position.y = 0.9;
    this.root.add(cauldron);

    this.liquid = new THREE.Mesh(
      new THREE.CylinderGeometry(1.4, 1.4, 0.25, 18),
      new THREE.MeshStandardMaterial({ color: 0xa855f7, emissive: 0x9333ea, emissiveIntensity: 0.8 }),
    );
    this.liquid.position.y = 1.75;
    this.root.add(this.liquid);
  }

  protected onStartRun(): void {
    this.reagents = [];
    this.heated = false;
    this.brewed = 0;
  }

  public override handleKeyDown(code: string): void {
    if (code === 'Digit1') this.addReagent('sunherb');
    if (code === 'Digit2') this.addReagent('mooncrystal');
    if (code === 'Digit3') this.addReagent('emberdust');
    if (code === 'Digit4') this.addReagent('dewdrop');
    if (code === 'Space') this.brew();
  }

  public override selectTool(toolId: string): void {
    if (toolId === 'heat') {
      this.heated = !this.heated;
      this.ctx.audio.playClick();
      return;
    }
    this.addReagent(toolId as ReagentKind);
  }

  public override handleAction(actionId: string): void {
    if (actionId === 'brew') this.brew();
  }

  private addReagent(r: ReagentKind): void {
    if (this.reagents.length >= 3) this.reagents.shift();
    this.reagents.push(r);
    this.ctx.audio.playPickup();
    this.particles.burst(0, 2.2, 0, 10, 0xa855f7, 4);
  }

  private brew(): void {
    if (this.reagents.length === 0) return;
    const res = resolvePotionRecipe(this.reagents, this.heated);
    const mat = this.liquid.material as THREE.MeshStandardMaterial;
    mat.color.setHex(res.colorHex);
    mat.emissive.setHex(res.colorHex);
    this.brewed++;
    this.addScore(res.points);
    this.reagents = [];
    this.ctx.audio.playWin();
    this.particles.burst(0, 2.3, 0, 18, res.colorHex, 6);
    if (this.brewed >= 5) {
      this.triggerFinish(true, 'Grand Alchemist!', [
        { label: 'Last Brew', value: res.name },
        { label: 'Potions', value: '5/5' },
        { label: 'Score', value: `${this.score}` },
      ]);
    }
  }

  protected onStep(dt: number): void {
    this.liquid.position.y = 1.75 + Math.sin(this.elapsedRun * (this.heated ? 8 : 3)) * 0.04;
    this.dampCamera(0, 6.5, 8.5, 0, 1.2, 0, dt, 6);
  }

  public getHudSnapshot(): HudSnapshot {
    return {
      score: this.score,
      best: Math.max(this.ctx.bestScore, this.score),
      primaryLabel: 'Potions',
      primaryValue: `${this.brewed}/5`,
      secondaryLabel: 'Cauldron',
      secondaryValue: `${this.reagents.length} items · ${this.heated ? 'Hot' : 'Cool'}`,
      statusBanner: '1-4 Add Reagents · Toggle Heat · Space Brew Potion',
      tools: [
        { id: 'sunherb', label: 'Sunherb', keyHint: '1', badgeText: 'Herb', roleHint: 'Warmth', active: this.reagents.includes('sunherb') },
        { id: 'mooncrystal', label: 'Mooncrystal', keyHint: '2', badgeText: 'Crystal', roleHint: 'Astral', active: this.reagents.includes('mooncrystal') },
        { id: 'emberdust', label: 'Emberdust', keyHint: '3', badgeText: 'Spice', roleHint: 'Power', active: this.reagents.includes('emberdust') },
        { id: 'dewdrop', label: 'Dewdrop', keyHint: '4', badgeText: 'Water', roleHint: 'Cool', active: this.reagents.includes('dewdrop') },
        { id: 'heat', label: this.heated ? 'Burner ON' : 'Burner OFF', keyHint: 'H', badgeText: this.heated ? 'Hot' : 'Cool', roleHint: 'Flame', active: this.heated },
      ],
      actions: [{ id: 'brew', label: 'Brew Cauldron', keyHint: 'Space', primary: true }],
    };
  }
}
