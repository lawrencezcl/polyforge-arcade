import * as THREE from 'three';
import { createGridFloorTexture } from '../shared/threeHelpers';
import {
  POTION_ORDERS,
  type ReagentKind,
  WEATHER_TARGET_SPECS,
  matchesWeatherTarget,
  resolvePotionRecipe,
} from '../shared/rules50';
import { BaseThreeGame, buildBotWorker } from '../shared/threeHelpers50';
import type { GameId, HudSnapshot } from '../types';

// ============================================================================
// 41. Ant Colony Architect — 3 Seasons, Depleting Sugar & Beetle Predators
// ============================================================================
export class AntColonyArchitectGame extends BaseThreeGame {
  public readonly id: GameId = 'ant-colony-architect';
  private ants: THREE.Mesh[] = [];
  private sugarMound!: THREE.Mesh;
  private sugarPos = new THREE.Vector3(6, 0.8, -4);
  private sugarLeftInMound = 45;
  private beetles: Array<{ x: number; z: number; hitTimer: number; mesh: THREE.Mesh }> = [];
  private beaconMesh!: THREE.Mesh;
  private beaconPos = new THREE.Vector3(0, 0.15, 0);
  private mode: 'forage' | 'guard' = 'forage';
  private season = 1;
  private sugar = 0;
  private seasonGoal = 90;
  private winterTimer = 46;

  private readonly sugarSpots: Array<[number, number]> = [
    [6, -4],
    [-6, -5],
    [6.5, 4.5],
    [0, -5.5],
  ];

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

    this.sugarMound = new THREE.Mesh(
      new THREE.DodecahedronGeometry(1.4, 0),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, emissive: 0xe0f2fe, emissiveIntensity: 0.35 }),
    );
    this.sugarMound.position.copy(this.sugarPos);
    this.root.add(this.sugarMound);

    this.beaconMesh = new THREE.Mesh(
      new THREE.TorusGeometry(1.1, 0.16, 8, 20),
      new THREE.MeshStandardMaterial({ color: 0xf97316, emissive: 0xea580c, emissiveIntensity: 0.75 }),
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

    this.beetles = [];
    for (let i = 0; i < 2; i++) {
      const b = new THREE.Mesh(
        new THREE.BoxGeometry(1.1, 0.7, 1.3),
        new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0x991b1b, emissiveIntensity: 0.5 }),
      );
      b.position.set(8, 0.45, i === 0 ? -6 : 6);
      this.root.add(b);
      this.beetles.push({ x: 8, z: i === 0 ? -6 : 6, hitTimer: 0, mesh: b });
    }
  }

  protected onStartRun(): void {
    this.season = 1;
    this.startSeason(1);
  }

  private startSeason(s: number): void {
    this.season = s;
    this.sugar = 0;
    this.seasonGoal = s === 1 ? 90 : s === 2 ? 120 : 150;
    this.winterTimer = 46;
    this.mode = 'forage';
    this.beaconPos.set(0, 0.15, 0);
    this.beaconMesh.position.copy(this.beaconPos);
    this.relocateSugar(0);
    this.beetles.forEach((b, i) => {
      b.mesh.visible = i === 0 || s >= 2;
      b.x = 8;
      b.z = i === 0 ? -6 : 6;
      b.hitTimer = 0;
    });
  }

  private relocateSugar(idxHint?: number): void {
    const idx = idxHint ?? Math.floor(Math.random() * this.sugarSpots.length);
    const [sx, sz] = this.sugarSpots[idx % this.sugarSpots.length];
    this.sugarPos.set(sx, 0.8, sz);
    this.sugarMound.position.copy(this.sugarPos);
    this.sugarLeftInMound = 45;
  }

  public override handlePointerDown(ndcX: number, ndcY: number): void {
    const pt = this.raycastFloor(ndcX, ndcY, 0);
    if (!pt) return;
    this.beaconPos.set(THREE.MathUtils.clamp(pt.x, -8.5, 8.5), 0.15, THREE.MathUtils.clamp(pt.z, -7, 7));
    this.beaconMesh.position.copy(this.beaconPos);
    this.ctx.audio.playClick();
  }

  public override handleKeyDown(code: string): void {
    if (code === 'Digit1') this.setMode('forage');
    if (code === 'Digit2') this.setMode('guard');
  }

  public override selectTool(toolId: string): void {
    if (toolId === 'forage' || toolId === 'guard') this.setMode(toolId);
  }

  private setMode(m: 'forage' | 'guard'): void {
    this.mode = m;
    const mat = this.beaconMesh.material as THREE.MeshStandardMaterial;
    mat.color.setHex(m === 'forage' ? 0xf97316 : 0x38bdf8);
    mat.emissive.setHex(m === 'forage' ? 0xea580c : 0x0284c7);
    this.ctx.audio.playClick();
  }

  protected onStep(rawDt: number): void {
    const dt = Math.min(rawDt, 0.05);
    this.winterTimer = Math.max(0, this.winterTimer - dt);
    if (this.winterTimer <= 0) {
      this.triggerFinish(false, 'Winter Froze the Colony!', [
        { label: 'Season', value: `${this.season}/3` },
        { label: 'Sugar', value: `${Math.floor(this.sugar)}/${this.seasonGoal}` },
        { label: 'Score', value: `${this.score}` },
      ]);
      return;
    }

    const distToSugar = Math.hypot(this.beaconPos.x - this.sugarPos.x, this.beaconPos.z - this.sugarPos.z);
    if (this.mode === 'forage') {
      const rate = distToSugar < 2.8 ? 14 : 2.5;
      const gained = Math.min(this.sugarLeftInMound, dt * rate);
      this.sugar += gained;
      this.sugarLeftInMound -= gained;
      this.addScore(gained * 5);
      this.sugarMound.scale.setScalar(0.55 + (this.sugarLeftInMound / 45) * 0.55);
      if (this.sugarLeftInMound <= 0.1) {
        this.relocateSugar(Math.floor(this.elapsedRun * 7));
        this.particles.burst(this.sugarPos.x, 1, this.sugarPos.z, 12, 0xf8fafc, 5);
      }
    }

    this.beetles.forEach((b) => {
      if (!b.mesh.visible) return;
      if (b.hitTimer > 0) b.hitTimer = Math.max(0, b.hitTimer - dt);
      const dx = this.sugarPos.x - b.x;
      const dz = this.sugarPos.z - b.z;
      const dist = Math.hypot(dx, dz) || 1;
      const spd = 2.0 + this.season * 0.45;
      b.x += (dx / dist) * spd * dt;
      b.z += (dz / dist) * spd * dt;
      b.mesh.position.set(b.x, 0.45, b.z);

      const distBeacon = Math.hypot(b.x - this.beaconPos.x, b.z - this.beaconPos.z);
      if (this.mode === 'guard' && distBeacon < 2.6) {
        b.x -= (dx / dist) * 5.5;
        b.z -= (dz / dist) * 5.5;
        this.addScore(45);
        this.particles.burst(b.mesh.position.x, 0.8, b.mesh.position.z, 10, 0x38bdf8, 5);
        this.ctx.audio.playPickup();
      } else if (dist < 1.35 && b.hitTimer <= 0) {
        b.hitTimer = 2.2;
        this.sugar = Math.max(0, this.sugar - 14);
        this.trauma = 0.35;
        this.ctx.audio.playHurt();
      }
    });

    this.ants.forEach((a, i) => {
      const t = (this.elapsedRun * 0.55 + i * 0.12) % 2;
      const prog = t <= 1 ? t : 2 - t;
      a.position.x = THREE.MathUtils.lerp(-6, this.beaconPos.x, prog);
      a.position.z = THREE.MathUtils.lerp(4, this.beaconPos.z, prog);
    });

    if (this.sugar >= this.seasonGoal) {
      if (this.season < 3) {
        this.addScore(350);
        this.ctx.audio.playWin();
        this.startSeason(this.season + 1);
      } else {
        this.triggerFinish(true, 'Colony Survived All Winters!', [
          { label: 'Seasons', value: '3/3' },
          { label: 'Final Store', value: `${Math.floor(this.sugar)}` },
          { label: 'Score', value: `${this.score}` },
        ]);
      }
    }

    this.dampCamera(0, 14, 13, 0, 0, 0, dt, 6);
  }

  public getHudSnapshot(): HudSnapshot {
    return {
      score: this.score,
      best: Math.max(this.ctx.bestScore, this.score),
      primaryLabel: `Season ${this.season}/3`,
      primaryValue: `${Math.floor(this.sugar)}/${this.seasonGoal}`,
      secondaryLabel: 'Winter In',
      secondaryValue: `${Math.ceil(this.winterTimer)}s`,
      energyPct: Math.min(100, Math.round((this.sugar / this.seasonGoal) * 100)),
      statusBanner: 'Click Sugar Mound to Forage [1] · Switch to Guard Post [2] Near Beetles to Repel!',
      tools: [
        { id: 'forage', label: 'Forage Trail', keyHint: '1', badgeText: 'Orange', roleHint: 'Harvest Sugar', active: this.mode === 'forage' },
        { id: 'guard', label: 'Guard Post', keyHint: '2', badgeText: 'Blue', roleHint: 'Repel Beetles', active: this.mode === 'guard' },
      ],
    };
  }
}

// ============================================================================
// 42. Weather Lab — 3 Meteorological Contracts & Step-Budget Tuning
// ============================================================================
export class WeatherLabGame extends BaseThreeGame {
  public readonly id: GameId = 'weather-lab';
  private clouds: THREE.Mesh[] = [];
  private temp = 20;
  private humidity = 55;
  private wind = 25;
  private contractIdx = 0;
  private stepsLeft = 12;

  private readonly tempLadder = [-6, 4, 14, 20, 28, 34];
  private readonly humidLadder = [35, 55, 65, 80, 95];
  private readonly windLadder = [10, 25, 50, 70];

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
    this.contractIdx = 0;
    this.resetContract();
  }

  private resetContract(): void {
    this.temp = 20;
    this.humidity = 55;
    this.wind = 25;
    this.stepsLeft = 12;
  }

  public override handleKeyDown(code: string): void {
    if (code === 'Digit1') this.selectTool('temp');
    if (code === 'Digit2') this.selectTool('humid');
    if (code === 'Digit3') this.selectTool('wind');
    if (code === 'Space') this.checkExperiment();
  }

  public override selectTool(toolId: string): void {
    if (this.stepsLeft <= 0) {
      this.ctx.audio.playHurt();
      return;
    }
    this.stepsLeft--;
    if (toolId === 'temp') {
      const idx = this.tempLadder.indexOf(this.temp);
      this.temp = this.tempLadder[(idx + 1) % this.tempLadder.length];
    } else if (toolId === 'humid') {
      const idx = this.humidLadder.indexOf(this.humidity);
      this.humidity = this.humidLadder[(idx + 1) % this.humidLadder.length];
    } else if (toolId === 'wind') {
      const idx = this.windLadder.indexOf(this.wind);
      this.wind = this.windLadder[(idx + 1) % this.windLadder.length];
    }
    this.ctx.audio.playClick();
  }

  public override handleAction(actionId: string): void {
    if (actionId === 'sample') this.checkExperiment();
  }

  private checkExperiment(): void {
    const spec = WEATHER_TARGET_SPECS[this.contractIdx];
    if (matchesWeatherTarget(this.temp, this.humidity, this.wind, spec)) {
      this.addScore(350 + this.stepsLeft * 25);
      this.ctx.audio.playWin();
      this.particles.burst(0, 5, 0, 22, spec.name.includes('Blizzard') ? 0xf8fafc : 0x38bdf8, 6);
      if (this.contractIdx < WEATHER_TARGET_SPECS.length - 1) {
        this.contractIdx++;
        this.resetContract();
      } else {
        this.triggerFinish(true, 'Meteorology Mastery!', [
          { label: 'Contracts', value: '3/3' },
          { label: 'Last Target', value: spec.name },
          { label: 'Score', value: `${this.score}` },
        ]);
      }
    } else {
      this.stepsLeft = Math.max(0, this.stepsLeft - 1);
      this.ctx.audio.playHurt();
      if (this.stepsLeft <= 0) {
        this.triggerFinish(false, 'Calibration Budget Exhausted!', [
          { label: 'Contract', value: `${this.contractIdx + 1}/3` },
          { label: 'Target', value: spec.name },
          { label: 'Score', value: `${this.score}` },
        ]);
      }
    }
  }

  protected onStep(rawDt: number): void {
    const dt = Math.min(rawDt, 0.05);
    const cloudCol = this.humidity >= 75 ? 0x64748b : 0xf8fafc;
    this.clouds.forEach((c, i) => {
      c.position.x += (this.wind / 16) * dt;
      if (c.position.x > 9) c.position.x = -9;
      c.position.y = 5.4 + Math.sin(this.elapsedRun + i) * 0.25;
      (c.material as THREE.MeshStandardMaterial).color.setHex(cloudCol);
    });
    this.dampCamera(0, 8, 15, 0, 2.5, 0, dt, 6);
  }

  public getHudSnapshot(): HudSnapshot {
    const spec = WEATHER_TARGET_SPECS[this.contractIdx];
    return {
      score: this.score,
      best: Math.max(this.ctx.bestScore, this.score),
      primaryLabel: `Goal ${this.contractIdx + 1}/3`,
      primaryValue: spec.name,
      secondaryLabel: 'Target Band',
      secondaryValue: `${spec.minTemp}..${spec.maxTemp}°C · ${spec.minHumid}..${spec.maxHumid}% · ${spec.minWind}..${spec.maxWind}km/h`,
      tertiaryLabel: 'Steps Left',
      tertiaryValue: `${this.stepsLeft}/12`,
      statusBanner: `Current: ${this.temp}°C / ${this.humidity}% / ${this.wind}km/h · Tune Within Step Budget & Space Sample!`,
      tools: [
        { id: 'temp', label: 'Temp', keyHint: '1', badgeText: `${this.temp}°C`, roleHint: 'Cycle', active: this.temp >= spec.minTemp && this.temp <= spec.maxTemp },
        { id: 'humid', label: 'Humidity', keyHint: '2', badgeText: `${this.humidity}%`, roleHint: 'Cycle', active: this.humidity >= spec.minHumid && this.humidity <= spec.maxHumid },
        { id: 'wind', label: 'Wind', keyHint: '3', badgeText: `${this.wind}km/h`, roleHint: 'Cycle', active: this.wind >= spec.minWind && this.wind <= spec.maxWind },
      ],
      actions: [{ id: 'sample', label: 'Lock Forecast', keyHint: 'Space', primary: true }],
    };
  }
}

// ============================================================================
// 43. Starship Crew Manager — Warp Reactor Charge & Telegraphed Threat Bays
// ============================================================================
export class StarshipCrewManagerGame extends BaseThreeGame {
  public readonly id: GameId = 'starship-crew-manager';
  private bays: Array<{ name: string; active: boolean; mesh: THREE.Mesh }> = [];
  private hazardRing!: THREE.Mesh;
  private hull = 100;
  private sector = 1;
  private assigned = 2;
  private warpCharge = 0;
  private threatKind: 'none' | 'asteroid' | 'flare' = 'none';
  private threatTimer = 0;
  private nextThreatIn = 3.2;

  protected setupScene(): void {
    this.setupAtmosphere(0x030712, 24, 75, { skyColor: 0x38bdf8, groundColor: 0x0f172a });
    const deck = new THREE.Mesh(
      new THREE.BoxGeometry(16, 0.5, 9),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.5, roughness: 0.4 }),
    );
    deck.position.y = -0.25;
    this.root.add(deck);

    this.hazardRing = new THREE.Mesh(
      new THREE.TorusGeometry(6.2, 0.22, 8, 28),
      new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 0.9 }),
    );
    this.hazardRing.rotation.x = Math.PI / 2;
    this.hazardRing.position.y = 0.2;
    this.hazardRing.visible = false;
    this.root.add(this.hazardRing);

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
    this.assigned = 2;
    this.warpCharge = 0;
    this.threatKind = 'none';
    this.threatTimer = 0;
    this.nextThreatIn = 2.8;
    this.hazardRing.visible = false;
    this.bays.forEach((b, i) => (b.active = i === this.assigned));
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
    if (this.warpCharge < 100) {
      this.ctx.audio.playHurt();
      return;
    }
    this.sector++;
    this.warpCharge = 0;
    this.threatKind = 'none';
    this.hazardRing.visible = false;
    this.nextThreatIn = 2.4;
    this.addScore(280);
    this.ctx.audio.playDash();
    this.particles.burst(0, 1.5, 0, 20, 0x38bdf8, 7);
    if (this.sector >= 5) {
      this.triggerFinish(true, 'Starbase Reached!', [
        { label: 'Sectors', value: '5/5' },
        { label: 'Hull', value: `${Math.round(this.hull)}%` },
        { label: 'Score', value: `${this.score}` },
      ]);
    }
  }

  protected onStep(rawDt: number): void {
    const dt = Math.min(rawDt, 0.05);
    if (this.assigned === 2) {
      this.warpCharge = Math.min(100, this.warpCharge + 24 * dt);
      this.addScore(dt * 18);
    }

    if (this.threatKind === 'none') {
      this.nextThreatIn -= dt;
      if (this.nextThreatIn <= 0) {
        this.threatKind = Math.random() < 0.5 ? 'asteroid' : 'flare';
        this.threatTimer = Math.max(1.75, 2.7 - this.sector * 0.22);
        this.hazardRing.visible = true;
        const rMat = this.hazardRing.material as THREE.MeshStandardMaterial;
        rMat.color.setHex(this.threatKind === 'asteroid' ? 0x22c55e : 0x38bdf8);
        rMat.emissive.setHex(this.threatKind === 'asteroid' ? 0x16a34a : 0x0284c7);
      }
    } else {
      this.threatTimer -= dt;
      this.hazardRing.scale.setScalar(0.85 + (this.threatTimer / 2.5) * 0.35);
      if (this.threatTimer <= 0) {
        const defended =
          (this.threatKind === 'asteroid' && this.assigned === 1) ||
          (this.threatKind === 'flare' && this.assigned === 0);
        if (defended) {
          this.addScore(140);
          this.ctx.audio.playPickup();
          this.particles.burst(0, 1.5, 0, 14, 0x22c55e, 6);
        } else {
          this.hull = Math.max(0, this.hull - 28);
          this.trauma = 0.7;
          this.ctx.audio.playHurt();
          this.particles.burst(0, 1.5, 0, 16, 0xef4444, 6);
        }
        this.threatKind = 'none';
        this.hazardRing.visible = false;
        this.nextThreatIn = Math.max(2.2, 4.4 - this.sector * 0.45);
      }
    }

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
    const threatText =
      this.threatKind === 'asteroid'
        ? `ASTEROIDS (${this.threatTimer.toFixed(1)}s) -> Shields [2]!`
        : this.threatKind === 'flare'
          ? `SOLAR FLARE (${this.threatTimer.toFixed(1)}s) -> Helm [1]!`
          : this.warpCharge >= 100
            ? 'WARP READY -> Press Space!'
            : 'Charge Reactor [3] to 100%';
    return {
      score: this.score,
      best: Math.max(this.ctx.bestScore, this.score),
      primaryLabel: `Sector ${this.sector}/5`,
      primaryValue: `Warp ${Math.floor(this.warpCharge)}%`,
      secondaryLabel: 'Hull',
      secondaryValue: `${Math.round(this.hull)}%`,
      tertiaryLabel: 'Alert',
      tertiaryValue: threatText,
      healthPct: Math.round(this.hull),
      energyPct: Math.round(this.warpCharge),
      statusBanner: threatText,
      tools: this.bays.map((b, i) => ({
        id: `bay${i}`,
        label: b.name,
        keyHint: `${i + 1}`,
        badgeText: i === 0 ? 'Flares' : i === 1 ? 'Asteroids' : '+Warp%',
        roleHint: 'Assign Crew',
        active: b.active,
      })),
      actions: [{ id: 'warp', label: 'Warp Jump', keyHint: 'Space', primary: true, disabled: this.warpCharge < 100 }],
    };
  }
}

// ============================================================================
// 44. Robot Repair Bay — 3 Shifts, Multi-Step Fault LED Queue & Overheat Clock
// ============================================================================
export class RobotRepairBayGame extends BaseThreeGame {
  public readonly id: GameId = 'robot-repair-bay';
  private clientBot!: THREE.Group;
  private faultLeds: THREE.Mesh[] = [];
  private faultQueue: Array<'core' | 'servo' | 'optic'> = ['core'];
  private shift = 1;
  private repairedInShift = 0;
  private totalRepaired = 0;
  private strikes = 0;
  private overheatTimer = 15;
  private readonly shiftTargets = [3, 4, 5];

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

    this.faultLeds = [];
    for (let i = 0; i < 3; i++) {
      const led = new THREE.Mesh(
        new THREE.BoxGeometry(0.65, 0.65, 0.65),
        new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 0.8 }),
      );
      led.position.set((i - 1) * 1.1, 2.9, 0);
      this.root.add(led);
      this.faultLeds.push(led);
    }
  }

  protected onStartRun(): void {
    this.shift = 1;
    this.repairedInShift = 0;
    this.totalRepaired = 0;
    this.strikes = 0;
    this.nextClient();
  }

  private nextClient(): void {
    const faults: Array<'core' | 'servo' | 'optic'> = ['core', 'servo', 'optic'];
    const queueLen = this.shift === 1 ? 2 : this.shift === 2 ? 2 : 3;
    this.faultQueue = [];
    for (let i = 0; i < queueLen; i++) {
      this.faultQueue.push(faults[(this.totalRepaired + i * 2 + this.shift) % 3]);
    }
    this.overheatTimer = Math.max(9.5, 16 - this.shift * 2.2);
    this.syncBotVisuals();
  }

  private syncBotVisuals(): void {
    const colorMap: Record<'core' | 'servo' | 'optic', number> = {
      core: 0xef4444,
      servo: 0xf59e0b,
      optic: 0x38bdf8,
    };
    const nextFault = this.faultQueue[0] ?? 'core';
    const torso = this.clientBot.children[1] as THREE.Mesh;
    (torso.material as THREE.MeshStandardMaterial).color.setHex(colorMap[nextFault]);

    this.faultLeds.forEach((led, i) => {
      const f = this.faultQueue[i];
      led.visible = Boolean(f);
      if (f) {
        const mat = led.material as THREE.MeshStandardMaterial;
        mat.color.setHex(colorMap[f]);
        mat.emissive.setHex(colorMap[f]);
        led.scale.setScalar(i === 0 ? 1.25 : 0.78);
      }
    });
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
    const expected = this.faultQueue[0];
    if (part === expected) {
      this.faultQueue.shift();
      this.ctx.audio.playPickup();
      this.particles.burst(0, 2.2, 0, 12, 0x22c55e, 5);
      if (this.faultQueue.length === 0) {
        this.repairedInShift++;
        this.totalRepaired++;
        this.addScore(180 + Math.round(this.overheatTimer * 15));
        this.ctx.audio.playWin();
        const target = this.shiftTargets[this.shift - 1];
        if (this.repairedInShift >= target) {
          if (this.shift < 3) {
            this.shift++;
            this.repairedInShift = 0;
            this.addScore(320);
          } else {
            this.triggerFinish(true, 'Master Robotics Engineer!', [
              { label: 'Shifts', value: '3/3' },
              { label: 'Bots Restored', value: `${this.totalRepaired}` },
              { label: 'Score', value: `${this.score}` },
            ]);
            return;
          }
        }
        this.nextClient();
      } else {
        this.syncBotVisuals();
      }
    } else {
      this.strikes++;
      this.trauma = 0.45;
      this.ctx.audio.playHurt();
      if (this.strikes >= 3) {
        this.triggerFinish(false, 'Short-Circuit Meltdown!', [
          { label: 'Shift', value: `${this.shift}/3` },
          { label: 'Repaired', value: `${this.totalRepaired}` },
          { label: 'Score', value: `${this.score}` },
        ]);
      }
    }
  }

  protected onStep(rawDt: number): void {
    const dt = Math.min(rawDt, 0.05);
    this.overheatTimer = Math.max(0, this.overheatTimer - dt);
    if (this.overheatTimer <= 0) {
      this.triggerFinish(false, 'Core Overheated on Bench!', [
        { label: 'Shift', value: `${this.shift}/3` },
        { label: 'Repaired', value: `${this.totalRepaired}` },
        { label: 'Score', value: `${this.score}` },
      ]);
      return;
    }
    this.clientBot.rotation.y += dt * (0.9 + this.shift * 0.25);
    this.dampCamera(0, 4.8, 9.2, 0, 1.5, 0, dt, 6);
  }

  public getHudSnapshot(): HudSnapshot {
    const target = this.shiftTargets[this.shift - 1];
    const qText = this.faultQueue
      .map((f) => (f === 'core' ? 'Red[1]' : f === 'servo' ? 'Amb[2]' : 'Blu[3]'))
      .join(' -> ');
    const head = this.faultQueue[0] ?? 'core';
    return {
      score: this.score,
      best: Math.max(this.ctx.bestScore, this.score),
      primaryLabel: `Shift ${this.shift}/3`,
      primaryValue: `${this.repairedInShift}/${target}`,
      secondaryLabel: 'Overheat',
      secondaryValue: `${this.overheatTimer.toFixed(1)}s`,
      tertiaryLabel: 'Fault Queue',
      tertiaryValue: qText,
      statusBanner: `Install Left-to-Right: ${qText} · Strikes ${this.strikes}/3`,
      tools: [
        { id: 'core', label: 'Core Cell', keyHint: '1', badgeText: 'Red', roleHint: 'Power', active: head === 'core' },
        { id: 'servo', label: 'Gyro Servo', keyHint: '2', badgeText: 'Amber', roleHint: 'Motor', active: head === 'servo' },
        { id: 'optic', label: 'Optic Lens', keyHint: '3', badgeText: 'Blue', roleHint: 'Vision', active: head === 'optic' },
      ],
    };
  }
}

// ============================================================================
// 45. Potion Lab 3D — Strict Guild Orders, Patience Timer & Reputation Stars
// ============================================================================
export class PotionLab3DGame extends BaseThreeGame {
  public readonly id: GameId = 'potion-lab-3d';
  private liquid!: THREE.Mesh;
  private reagents: ReagentKind[] = [];
  private heated = false;
  private shift = 1;
  private filledInShift = 0;
  private totalBrewed = 0;
  private repStars = 3;
  private orderIdx = 0;
  private orderTimer = 22;
  private readonly shiftTargets = [2, 3, 3];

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
    this.shift = 1;
    this.filledInShift = 0;
    this.totalBrewed = 0;
    this.repStars = 3;
    this.reagents = [];
    this.heated = false;
    this.nextOrder();
  }

  private nextOrder(): void {
    this.orderIdx = this.totalBrewed % POTION_ORDERS.length;
    this.orderTimer = Math.max(14, 24 - this.shift * 3);
    this.reagents = [];
    const order = POTION_ORDERS[this.orderIdx];
    const mat = this.liquid.material as THREE.MeshStandardMaterial;
    mat.color.setHex(order.colorHex);
    mat.emissive.setHex(order.colorHex);
  }

  public override handleKeyDown(code: string): void {
    if (code === 'Digit1') this.addReagent('sunherb');
    if (code === 'Digit2') this.addReagent('mooncrystal');
    if (code === 'Digit3') this.addReagent('emberdust');
    if (code === 'Digit4') this.addReagent('dewdrop');
    if (code === 'KeyH') this.toggleHeat();
    if (code === 'Space') this.brew();
  }

  public override selectTool(toolId: string): void {
    if (toolId === 'heat') {
      this.toggleHeat();
      return;
    }
    this.addReagent(toolId as ReagentKind);
  }

  public override handleAction(actionId: string): void {
    if (actionId === 'brew') this.brew();
  }

  private toggleHeat(): void {
    this.heated = !this.heated;
    this.ctx.audio.playClick();
  }

  private addReagent(r: ReagentKind): void {
    if (this.reagents.length >= 2) this.reagents.shift();
    this.reagents.push(r);
    this.ctx.audio.playPickup();
    this.particles.burst(0, 2.2, 0, 8, 0xa855f7, 4);
  }

  private brew(): void {
    if (this.reagents.length === 0) return;
    const res = resolvePotionRecipe(this.reagents, this.heated);
    const targetOrder = POTION_ORDERS[this.orderIdx];

    if (res.name === targetOrder.targetName) {
      this.filledInShift++;
      this.totalBrewed++;
      this.addScore(res.points + Math.round(this.orderTimer * 10));
      this.ctx.audio.playWin();
      this.particles.burst(0, 2.3, 0, 20, res.colorHex, 6);

      const target = this.shiftTargets[this.shift - 1];
      if (this.filledInShift >= target) {
        if (this.shift < 3) {
          this.shift++;
          this.filledInShift = 0;
          this.addScore(350);
        } else {
          this.triggerFinish(true, 'Grand Guild Alchemist!', [
            { label: 'Guild Shifts', value: '3/3' },
            { label: 'Orders Filled', value: `${this.totalBrewed}` },
            { label: 'Reputation', value: `${this.repStars}/3` },
          ]);
          return;
        }
      }
      this.nextOrder();
    } else {
      this.repStars--;
      this.reagents = [];
      this.trauma = 0.5;
      this.ctx.audio.playHurt();
      if (this.repStars <= 0) {
        this.triggerFinish(false, 'Guild License Revoked!', [
          { label: 'Shift', value: `${this.shift}/3` },
          { label: 'Brewed', value: `${this.totalBrewed}` },
          { label: 'Score', value: `${this.score}` },
        ]);
      }
    }
  }

  protected onStep(rawDt: number): void {
    const dt = Math.min(rawDt, 0.05);
    this.orderTimer -= dt;
    if (this.orderTimer <= 0) {
      this.repStars--;
      this.trauma = 0.45;
      this.ctx.audio.playHurt();
      if (this.repStars <= 0) {
        this.triggerFinish(false, 'Customers Walked Out!', [
          { label: 'Shift', value: `${this.shift}/3` },
          { label: 'Brewed', value: `${this.totalBrewed}` },
          { label: 'Score', value: `${this.score}` },
        ]);
        return;
      }
      this.nextOrder();
    }
    this.liquid.position.y = 1.75 + Math.sin(this.elapsedRun * (this.heated ? 9 : 3)) * 0.04;
    this.dampCamera(0, 6.5, 8.5, 0, 1.2, 0, dt, 6);
  }

  public getHudSnapshot(): HudSnapshot {
    const order = POTION_ORDERS[this.orderIdx];
    const target = this.shiftTargets[this.shift - 1];
    return {
      score: this.score,
      best: Math.max(this.ctx.bestScore, this.score),
      primaryLabel: `Shift ${this.shift}/3`,
      primaryValue: `${this.filledInShift}/${target}`,
      secondaryLabel: `Order (${Math.ceil(this.orderTimer)}s)`,
      secondaryValue: `${order.targetName}`,
      tertiaryLabel: 'Rep Stars',
      tertiaryValue: `${this.repStars}/3`,
      statusBanner: `Customer Wants ${order.targetName} (${order.hint}) · Cauldron: ${this.reagents.join(' + ') || 'Empty'} · ${this.heated ? 'Hot' : 'Cool'}`,
      tools: [
        { id: 'sunherb', label: 'Sunherb', keyHint: '1', badgeText: 'Herb', roleHint: 'Warmth', active: this.reagents.includes('sunherb') },
        { id: 'mooncrystal', label: 'Mooncrystal', keyHint: '2', badgeText: 'Crystal', roleHint: 'Astral', active: this.reagents.includes('mooncrystal') },
        { id: 'emberdust', label: 'Emberdust', keyHint: '3', badgeText: 'Spice', roleHint: 'Power', active: this.reagents.includes('emberdust') },
        { id: 'dewdrop', label: 'Dewdrop', keyHint: '4', badgeText: 'Water', roleHint: 'Cool', active: this.reagents.includes('dewdrop') },
        { id: 'heat', label: this.heated ? 'Burner ON' : 'Burner OFF', keyHint: 'H', badgeText: this.heated ? 'Hot' : 'Cool', roleHint: 'Flame', active: this.heated },
      ],
      actions: [{ id: 'brew', label: 'Serve Order', keyHint: 'Space', primary: true }],
    };
  }
}
