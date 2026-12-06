import * as THREE from 'three';
import { createGridFloorTexture, disposeObject3D } from '../shared/threeHelpers';
import {
  BaseThreeGame,
  buildAirplane,
  buildBotWorker,
  buildTrainLocomotive,
} from '../shared/threeHelpers50';
import type { GameId, HudSnapshot } from '../types';

// ============================================================================
// 26. Train Dispatcher — 3 Schedules, Hold Gate & Rear-End Collision Avoidance
// ============================================================================
export class TrainDispatcherGame extends BaseThreeGame {
  public readonly id: GameId = 'train-dispatcher';
  private trains: Array<{
    z: number;
    lane: number;
    targetLane: number;
    speed: number;
    color: number;
    switched: boolean;
    mesh: THREE.Group;
  }> = [];
  private switches = [false, false];
  private holdGate = false;
  private wave = 1;
  private arrivedInWave = 0;
  private totalArrived = 0;
  private misrouted = 0;
  private spawnCooldown = 0;
  private spawnedInWave = 0;
  private switchMeshes: THREE.Mesh[] = [];
  private gateBar!: THREE.Mesh;

  private readonly waveSpecs = [
    { target: 4, speed: 4.8, spawnEvery: 2.8 },
    { target: 6, speed: 6.0, spawnEvery: 2.1 },
    { target: 8, speed: 7.1, spawnEvery: 1.75 },
  ];

  protected setupScene(): void {
    this.setupAtmosphere(0x0f172a, 28, 90, { skyColor: 0x10b981, groundColor: 0x1e293b });
    const floorTex = createGridFloorTexture('#1e293b', '#334155', '#10b981', this.ctx.renderer, 6);
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(24, 36),
      new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.8 }),
    );
    floor.rotation.x = -Math.PI / 2;
    this.root.add(floor);

    const railMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.7, roughness: 0.3 });
    [-4, 0, 4].forEach((lx) => {
      const track = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.12, 30), railMat);
      track.position.set(lx, 0.06, 0);
      this.root.add(track);
    });

    const stColors = [0xef4444, 0x10b981, 0x38bdf8];
    [-4, 0, 4].forEach((lx, i) => {
      const st = new THREE.Mesh(
        new THREE.BoxGeometry(2.6, 1.4, 2.4),
        new THREE.MeshStandardMaterial({ color: stColors[i], roughness: 0.4 }),
      );
      st.position.set(lx, 0.7, -13);
      this.root.add(st);
    });

    this.switchMeshes = [];
    [-2, 2].forEach((sx) => {
      const sw = new THREE.Mesh(
        new THREE.BoxGeometry(1.7, 0.55, 1.7),
        new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xeab308, emissiveIntensity: 0.6 }),
      );
      sw.position.set(sx, 0.3, 0);
      this.root.add(sw);
      this.switchMeshes.push(sw);
    });

    this.gateBar = new THREE.Mesh(
      new THREE.BoxGeometry(2.4, 0.28, 0.28),
      new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x16a34a, emissiveIntensity: 0.7 }),
    );
    this.gateBar.position.set(0, 1.1, 4.2);
    this.root.add(this.gateBar);
  }

  protected onStartRun(): void {
    this.clearTrains();
    this.wave = 1;
    this.arrivedInWave = 0;
    this.totalArrived = 0;
    this.misrouted = 0;
    this.spawnedInWave = 0;
    this.spawnCooldown = 0.4;
    this.switches = [false, false];
    this.holdGate = false;
    this.syncControlsVisual();
  }

  private clearTrains(): void {
    this.trains.forEach((t) => {
      disposeObject3D(t.mesh);
      this.root.remove(t.mesh);
    });
    this.trains = [];
  }

  private syncControlsVisual(): void {
    this.switchMeshes.forEach((sw, i) => {
      const mat = sw.material as THREE.MeshStandardMaterial;
      mat.color.setHex(this.switches[i] ? 0x22c55e : 0xfacc15);
      mat.emissive.setHex(this.switches[i] ? 0x16a34a : 0xeab308);
    });
    const gMat = this.gateBar.material as THREE.MeshStandardMaterial;
    gMat.color.setHex(this.holdGate ? 0xef4444 : 0x22c55e);
    gMat.emissive.setHex(this.holdGate ? 0xdc2626 : 0x16a34a);
    this.gateBar.position.y = this.holdGate ? 0.85 : 2.1;
  }

  private spawnTrain(): void {
    const spec = this.waveSpecs[this.wave - 1];
    const idx = Math.floor(Math.random() * 3);
    const cols = [0xef4444, 0x10b981, 0x38bdf8];
    const m = buildTrainLocomotive(cols[idx]);
    m.position.set(0, 0, 13.5);
    this.root.add(m);
    const speedJitter = spec.speed * (idx === 0 ? 1.15 : idx === 2 ? 0.92 : 1.0);
    this.trains.push({
      z: 13.5,
      lane: 1,
      targetLane: idx,
      speed: speedJitter,
      color: cols[idx],
      switched: false,
      mesh: m,
    });
    this.spawnedInWave++;
  }

  public override handleKeyDown(code: string): void {
    if (code === 'Digit1') this.toggleSwitch(0);
    if (code === 'Digit2') this.toggleSwitch(1);
    if (code === 'Digit3' || code === 'Space') this.toggleHoldGate();
  }

  public override selectTool(toolId: string): void {
    if (toolId === 'sw0') this.toggleSwitch(0);
    if (toolId === 'sw1') this.toggleSwitch(1);
    if (toolId === 'hold') this.toggleHoldGate();
  }

  public override handleAction(actionId: string): void {
    if (actionId === 'hold') this.toggleHoldGate();
  }

  public override handlePointerDown(ndcX: number, ndcY: number): void {
    const hits = this.raycastObjects(ndcX, ndcY, [...this.switchMeshes, this.gateBar]);
    if (hits.length === 0) return;
    if (hits[0].object === this.gateBar) {
      this.toggleHoldGate();
      return;
    }
    const idx = this.switchMeshes.indexOf(hits[0].object as THREE.Mesh);
    if (idx >= 0) this.toggleSwitch(idx);
  }

  private toggleSwitch(idx: number): void {
    this.switches[idx] = !this.switches[idx];
    if (this.switches[idx]) this.switches[1 - idx] = false;
    this.syncControlsVisual();
    this.ctx.audio.playClick();
  }

  private toggleHoldGate(): void {
    this.holdGate = !this.holdGate;
    this.syncControlsVisual();
    this.ctx.audio.playClick();
  }

  protected onStep(rawDt: number): void {
    const dt = Math.min(rawDt, 0.05);
    const spec = this.waveSpecs[this.wave - 1];

    this.spawnCooldown -= dt;
    if (this.spawnCooldown <= 0 && this.trains.length < 4 && this.spawnedInWave < spec.target + this.misrouted) {
      const clearAtStart = !this.trains.some((t) => t.z > 9.6);
      if (clearAtStart) {
        this.spawnTrain();
        this.spawnCooldown = spec.spawnEvery;
      }
    }

    for (let i = this.trains.length - 1; i >= 0; i--) {
      const tr = this.trains[i];
      const blockedByGate = this.holdGate && tr.lane === 1 && tr.z >= 4.4 && tr.z <= 5.8;
      if (!blockedByGate) {
        tr.z -= tr.speed * dt;
      }

      if (!tr.switched && tr.z < 1.1 && tr.z > -1.1) {
        tr.switched = true;
        if (this.switches[0]) tr.lane = 0;
        else if (this.switches[1]) tr.lane = 2;
        else tr.lane = 1;
      }

      const targetX = (tr.lane - 1) * 4;
      tr.mesh.position.x = THREE.MathUtils.damp(tr.mesh.position.x, targetX, 9, dt);
      tr.mesh.position.z = tr.z;

      if (tr.z <= -12.0) {
        const correct = tr.lane === tr.targetLane;
        disposeObject3D(tr.mesh);
        this.root.remove(tr.mesh);
        this.trains.splice(i, 1);
        if (correct) {
          this.arrivedInWave++;
          this.totalArrived++;
          this.addScore(220 + this.wave * 60);
          this.ctx.audio.playWin();
          this.particles.burst(targetX, 1, -12, 14, tr.color, 6);
        } else {
          this.misrouted++;
          this.trauma = 0.45;
          this.ctx.audio.playHurt();
          if (this.misrouted >= 3) {
            this.triggerFinish(false, 'Schedule Derailed!', [
              { label: 'Wave Reached', value: `${this.wave}/3` },
              { label: 'Misrouted', value: '3/3' },
              { label: 'Score', value: `${this.score}` },
            ]);
            return;
          }
        }
      }
    }

    // Check rear-end collision between any two trains on the same lane
    for (let i = 0; i < this.trains.length; i++) {
      for (let j = i + 1; j < this.trains.length; j++) {
        const a = this.trains[i];
        const b = this.trains[j];
        if (Math.abs(a.mesh.position.x - b.mesh.position.x) < 1.3 && Math.abs(a.z - b.z) < 2.2) {
          this.trauma = 0.9;
          this.particles.burst(a.mesh.position.x, 1, (a.z + b.z) * 0.5, 24, 0xef4444, 8);
          this.triggerFinish(false, 'Rail Collision Crash!', [
            { label: 'Wave', value: `${this.wave}/3` },
            { label: 'Delivered', value: `${this.totalArrived}` },
            { label: 'Score', value: `${this.score}` },
          ]);
          return;
        }
      }
    }

    if (this.arrivedInWave >= spec.target) {
      if (this.wave < 3) {
        this.wave++;
        this.arrivedInWave = 0;
        this.spawnedInWave = 0;
        this.spawnCooldown = 0.8;
        this.clearTrains();
        this.addScore(350);
        this.ctx.audio.playWin();
      } else {
        this.triggerFinish(true, 'Grand Central Mastered!', [
          { label: 'Schedules', value: '3/3 Waves' },
          { label: 'On-Time Trains', value: `${this.totalArrived}` },
          { label: 'Score', value: `${this.score}` },
        ]);
        return;
      }
    }

    this.dampCamera(0, 17, 19, 0, 0, 0.5, dt, 6);
  }

  public getHudSnapshot(): HudSnapshot {
    const spec = this.waveSpecs[this.wave - 1];
    const activeRoute = this.switches[0] ? 'Left (Red)' : this.switches[1] ? 'Right (Blue)' : 'Center (Green)';
    return {
      score: this.score,
      best: Math.max(this.ctx.bestScore, this.score),
      primaryLabel: `Wave ${this.wave}/3`,
      primaryValue: `${this.arrivedInWave}/${spec.target}`,
      secondaryLabel: 'Route',
      secondaryValue: activeRoute,
      tertiaryLabel: 'Errors',
      tertiaryValue: `${this.misrouted}/3`,
      statusBanner: '1/2 Route Left/Right · Space Hold Gate to Prevent Rear-End Crashes',
      tools: [
        { id: 'sw0', label: 'West Switch', keyHint: '1', badgeText: 'Red', roleHint: 'Route Left', active: this.switches[0] },
        { id: 'sw1', label: 'East Switch', keyHint: '2', badgeText: 'Blue', roleHint: 'Route Right', active: this.switches[1] },
        { id: 'hold', label: 'Hold Gate', keyHint: 'Space', badgeText: this.holdGate ? 'STOP' : 'OPEN', roleHint: 'Space Trains', active: this.holdGate },
      ],
      actions: [{ id: 'hold', label: this.holdGate ? 'Release Gate' : 'Hold Signal', keyHint: 'Space', primary: true }],
    };
  }
}

// ============================================================================
// 27. Airport Ground Crew — 3 Shifts, 4th Gate & VIP Express Turnaround
// ============================================================================
export class AirportGroundCrewGame extends BaseThreeGame {
  public readonly id: GameId = 'airport-ground-crew';
  private gates: Array<{
    x: number;
    z: number;
    needs: 'fuel' | 'bag' | 'bus';
    timer: number;
    maxTimer: number;
    vip: boolean;
    active: boolean;
    plane: THREE.Group;
    pad: THREE.Mesh;
  }> = [];
  private selectedCrew: 'fuel' | 'bag' | 'bus' = 'fuel';
  private shift = 1;
  private clearedInShift = 0;
  private totalCleared = 0;
  private delays = 0;
  private readonly shiftTargets = [5, 7, 9];

  protected setupScene(): void {
    this.setupAtmosphere(0x0f172a, 30, 95, { skyColor: 0x38bdf8, groundColor: 0x1e293b });
    const tex = createGridFloorTexture('#1e293b', '#334155', '#38bdf8', this.ctx.renderer, 8);
    const tarmac = new THREE.Mesh(
      new THREE.PlaneGeometry(32, 24),
      new THREE.MeshStandardMaterial({ map: tex, color: 0xffffff, roughness: 0.75 }),
    );
    tarmac.rotation.x = -Math.PI / 2;
    this.root.add(tarmac);

    this.gates = [];
    const positions: Array<[number, number]> = [
      [-6.5, -2.5],
      [0, -2.5],
      [6.5, -2.5],
      [0, 3.2],
    ];
    positions.forEach(([gx, gz]) => {
      const plane = buildAirplane(0x38bdf8);
      plane.position.set(gx, 0, gz);
      const pad = new THREE.Mesh(
        new THREE.BoxGeometry(3.8, 0.22, 4.6),
        new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xd97706, emissiveIntensity: 0.35 }),
      );
      pad.position.set(gx, 0.11, gz);
      this.root.add(plane, pad);
      this.gates.push({
        x: gx,
        z: gz,
        needs: 'fuel',
        timer: 14,
        maxTimer: 14,
        vip: false,
        active: true,
        plane,
        pad,
      });
    });
  }

  protected onStartRun(): void {
    this.shift = 1;
    this.clearedInShift = 0;
    this.totalCleared = 0;
    this.delays = 0;
    this.selectedCrew = 'fuel';
    this.applyShiftGates();
  }

  private applyShiftGates(): void {
    const order: Array<'fuel' | 'bag' | 'bus'> = ['fuel', 'bag', 'bus'];
    const baseTimer = this.shift === 1 ? 14 : this.shift === 2 ? 12 : 10.5;
    this.gates.forEach((g, i) => {
      g.active = this.shift >= 2 || i < 3;
      g.plane.visible = g.active;
      g.pad.visible = g.active;
      g.needs = order[(i + this.shift) % 3];
      g.maxTimer = baseTimer;
      g.timer = baseTimer - i * 1.1;
      g.vip = this.shift >= 2 && i === 1;
      this.syncGateVisual(g);
    });
  }

  private syncGateVisual(g: {
    needs: 'fuel' | 'bag' | 'bus';
    vip: boolean;
    pad: THREE.Mesh;
    plane: THREE.Group;
  }): void {
    const col = g.needs === 'fuel' ? 0xf59e0b : g.needs === 'bag' ? 0x38bdf8 : 0x22c55e;
    const pMat = g.pad.material as THREE.MeshStandardMaterial;
    pMat.color.setHex(col);
    pMat.emissive.setHex(g.vip ? 0xfacc15 : col);
    pMat.emissiveIntensity = g.vip ? 0.75 : 0.35;
    const fuselage = g.plane.children[0] as THREE.Mesh;
    (fuselage.material as THREE.MeshStandardMaterial).color.setHex(g.vip ? 0xfde047 : 0xf8fafc);
  }

  public override handleKeyDown(code: string): void {
    if (code === 'Digit1') this.selectedCrew = 'fuel';
    if (code === 'Digit2') this.selectedCrew = 'bag';
    if (code === 'Digit3') this.selectedCrew = 'bus';
  }

  public override selectTool(toolId: string): void {
    if (toolId === 'fuel' || toolId === 'bag' || toolId === 'bus') this.selectedCrew = toolId;
  }

  public override handlePointerDown(ndcX: number, ndcY: number): void {
    const activePads = this.gates.filter((g) => g.active).map((g) => g.pad);
    const hits = this.raycastObjects(ndcX, ndcY, activePads);
    if (hits.length === 0) return;
    const g = this.gates.find((gate) => gate.pad === hits[0].object);
    if (!g || !g.active) return;

    if (g.needs === this.selectedCrew) {
      this.clearedInShift++;
      this.totalCleared++;
      const pts = (160 + Math.round(g.timer * 10)) * (g.vip ? 2 : 1);
      this.addScore(pts);
      const next: Array<'fuel' | 'bag' | 'bus'> = ['fuel', 'bag', 'bus'];
      g.needs = next[Math.floor(Math.random() * 3)];
      g.vip = this.shift >= 2 && Math.random() < (this.shift === 3 ? 0.45 : 0.28);
      g.maxTimer = this.shift === 1 ? 14 : this.shift === 2 ? 12 : 10;
      g.timer = g.maxTimer;
      this.syncGateVisual(g);
      this.ctx.audio.playPickup();
      this.particles.burst(g.x, 1.2, g.z, 14, g.vip ? 0xfacc15 : 0x22c55e, 6);

      const target = this.shiftTargets[this.shift - 1];
      if (this.clearedInShift >= target) {
        if (this.shift < 3) {
          this.shift++;
          this.clearedInShift = 0;
          this.addScore(350);
          this.applyShiftGates();
          this.ctx.audio.playWin();
        } else {
          this.triggerFinish(true, 'International Hub Cleared!', [
            { label: 'Shifts', value: '3/3' },
            { label: 'Flights Cleared', value: `${this.totalCleared}` },
            { label: 'Delays', value: `${this.delays}/3` },
          ]);
        }
      }
    } else {
      g.timer = Math.max(0.5, g.timer - 3.0);
      this.trauma = 0.35;
      this.ctx.audio.playHurt();
    }
  }

  protected onStep(rawDt: number): void {
    const dt = Math.min(rawDt, 0.05);
    for (const g of this.gates) {
      if (!g.active) continue;
      g.timer -= dt * (g.vip ? 1.55 : 1.0);
      const frac = THREE.MathUtils.clamp(g.timer / g.maxTimer, 0, 1);
      g.pad.scale.x = 0.45 + 0.55 * frac;
      if (g.timer <= 0) {
        this.delays++;
        g.timer = g.maxTimer;
        this.trauma = 0.5;
        this.ctx.audio.playHurt();
        if (this.delays >= 3) {
          this.triggerFinish(false, 'Tarmac Gridlock!', [
            { label: 'Shift', value: `${this.shift}/3` },
            { label: 'Flights Cleared', value: `${this.totalCleared}` },
            { label: 'Score', value: `${this.score}` },
          ]);
          return;
        }
      }
    }
    this.dampCamera(0, 13.5, 14.5, 0, 0, -0.5, dt, 6);
  }

  public getHudSnapshot(): HudSnapshot {
    const target = this.shiftTargets[this.shift - 1];
    const needSummary = this.gates
      .map((g, i) => (g.active ? `G${i + 1}${g.vip ? '*' : ''}:${g.needs.toUpperCase()}(${Math.ceil(g.timer)}s)` : null))
      .filter(Boolean)
      .join(' · ');
    return {
      score: this.score,
      best: Math.max(this.ctx.bestScore, this.score),
      primaryLabel: `Shift ${this.shift}/3`,
      primaryValue: `${this.clearedInShift}/${target}`,
      secondaryLabel: 'Gates (*VIP)',
      secondaryValue: needSummary,
      tertiaryLabel: 'Delays',
      tertiaryValue: `${this.delays}/3`,
      statusBanner: '1-3 Dispatch Matching Crew · Gold *VIP Planes Drain 1.5x Faster!',
      tools: [
        { id: 'fuel', label: 'Fuel Truck', keyHint: '1', badgeText: 'Amber', roleHint: 'Refuel', active: this.selectedCrew === 'fuel' },
        { id: 'bag', label: 'Baggage Cart', keyHint: '2', badgeText: 'Blue', roleHint: 'Cargo', active: this.selectedCrew === 'bag' },
        { id: 'bus', label: 'Crew Shuttle', keyHint: '3', badgeText: 'Green', roleHint: 'Boarding', active: this.selectedCrew === 'bus' },
      ],
    };
  }
}

// ============================================================================
// 28. Subway Signal Sprint — True Central Diamond Crossover Collision Control
// ============================================================================
export class SubwaySignalSprintGame extends BaseThreeGame {
  public readonly id: GameId = 'subway-signal-sprint';
  private metros: Array<{
    pos: number; // along track axis (-13..+13 for track 0 East, +13..-13 for track 1 North)
    track: 0 | 1;
    speed: number;
    mesh: THREE.Group;
  }> = [];
  private signals = [true, true];
  private signalLights: THREE.Mesh[] = [];
  private shift = 1;
  private clearedInShift = 0;
  private totalCleared = 0;
  private timeLeft = 75;
  private spawnTimers = [0.2, 1.3];
  private readonly shiftTargets = [6, 10, 14];

  protected setupScene(): void {
    this.setupAtmosphere(0x090d16, 26, 85, { skyColor: 0xfacc15, groundColor: 0x0f172a });
    const tunnel = new THREE.Mesh(
      new THREE.PlaneGeometry(32, 32),
      new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.85 }),
    );
    tunnel.rotation.x = -Math.PI / 2;
    this.root.add(tunnel);

    // Eastbound track along z = 0
    const eastLine = new THREE.Mesh(
      new THREE.BoxGeometry(28, 0.14, 1.0),
      new THREE.MeshStandardMaterial({ color: 0xfacc15 }),
    );
    eastLine.position.set(0, 0.07, 0);
    this.root.add(eastLine);

    // Northbound intersecting track along x = 0
    const northLine = new THREE.Mesh(
      new THREE.BoxGeometry(1.0, 0.14, 28),
      new THREE.MeshStandardMaterial({ color: 0x38bdf8 }),
    );
    northLine.position.set(0, 0.08, 0);
    this.root.add(northLine);

    // Central Crossover Diamond Warning Zone
    const diamond = new THREE.Mesh(
      new THREE.BoxGeometry(2.6, 0.16, 2.6),
      new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0x991b1b, emissiveIntensity: 0.4 }),
    );
    diamond.position.set(0, 0.09, 0);
    this.root.add(diamond);

    this.signalLights = [];
    const postPos: Array<[number, number]> = [
      [-3.8, -1.8],
      [1.8, 3.8],
    ];
    postPos.forEach(([px, pz]) => {
      const lamp = new THREE.Mesh(
        new THREE.BoxGeometry(1.2, 1.4, 1.2),
        new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x16a34a, emissiveIntensity: 0.9 }),
      );
      lamp.position.set(px, 0.7, pz);
      this.root.add(lamp);
      this.signalLights.push(lamp);
    });
  }

  protected onStartRun(): void {
    this.clearMetros();
    this.signals = [true, false];
    this.syncSignals();
    this.shift = 1;
    this.clearedInShift = 0;
    this.totalCleared = 0;
    this.timeLeft = 75;
    this.spawnTimers = [0.2, 0.9];
    this.spawnMetro(0);
    this.spawnMetro(1);
  }

  private clearMetros(): void {
    this.metros.forEach((m) => {
      disposeObject3D(m.mesh);
      this.root.remove(m.mesh);
    });
    this.metros = [];
  }

  private syncSignals(): void {
    this.signalLights.forEach((lamp, i) => {
      const mat = lamp.material as THREE.MeshStandardMaterial;
      const green = this.signals[i];
      mat.color.setHex(green ? 0x22c55e : 0xef4444);
      mat.emissive.setHex(green ? 0x16a34a : 0xdc2626);
    });
  }

  private spawnMetro(track: 0 | 1): void {
    const m = buildTrainLocomotive(track === 0 ? 0xfacc15 : 0x38bdf8);
    if (track === 0) {
      m.rotation.y = -Math.PI / 2; // moving +X
      m.position.set(-13, 0, 0);
      this.metros.push({ pos: -13, track, speed: 6.8 + this.shift * 0.9, mesh: m });
    } else {
      m.rotation.y = 0; // moving -Z
      m.position.set(0, 0, 13);
      this.metros.push({ pos: 13, track, speed: 6.5 + this.shift * 0.9, mesh: m });
    }
    this.root.add(m);
  }

  public override handleKeyDown(code: string): void {
    if (code === 'Digit1') this.toggleSignal(0);
    if (code === 'Digit2') this.toggleSignal(1);
  }

  public override selectTool(toolId: string): void {
    if (toolId === 'sig0') this.toggleSignal(0);
    if (toolId === 'sig1') this.toggleSignal(1);
  }

  public override handlePointerDown(ndcX: number, ndcY: number): void {
    const hits = this.raycastObjects(ndcX, ndcY, this.signalLights);
    if (hits.length === 0) return;
    const idx = this.signalLights.indexOf(hits[0].object as THREE.Mesh);
    if (idx >= 0) this.toggleSignal(idx);
  }

  private toggleSignal(idx: number): void {
    this.signals[idx] = !this.signals[idx];
    this.syncSignals();
    this.ctx.audio.playClick();
  }

  protected onStep(rawDt: number): void {
    const dt = Math.min(rawDt, 0.05);
    this.timeLeft = Math.max(0, this.timeLeft - dt);
    if (this.timeLeft <= 0) {
      this.triggerFinish(false, 'Shift Clock Expired!', [
        { label: 'Shift', value: `${this.shift}/3` },
        { label: 'Cleared', value: `${this.totalCleared}` },
        { label: 'Score', value: `${this.score}` },
      ]);
      return;
    }

    const maxPerLine = this.shift >= 2 ? 2 : 1;
    ([0, 1] as const).forEach((track) => {
      this.spawnTimers[track] -= dt;
      const lineTrains = this.metros.filter((m) => m.track === track);
      if (lineTrains.length < maxPerLine && this.spawnTimers[track] <= 0) {
        const safe = track === 0
          ? !lineTrains.some((t) => t.pos < -7.5)
          : !lineTrains.some((t) => t.pos > 7.5);
        if (safe) {
          this.spawnMetro(track);
          this.spawnTimers[track] = 2.6 - this.shift * 0.35;
        }
      }
    });

    for (let i = this.metros.length - 1; i >= 0; i--) {
      const m = this.metros[i];
      const green = this.signals[m.track];
      let canMove = true;
      if (!green) {
        if (m.track === 0 && m.pos >= -4.8 && m.pos <= -3.2) canMove = false;
        if (m.track === 1 && m.pos <= 4.8 && m.pos >= 3.2) canMove = false;
      }

      // Prevent rear-end overlap behind stopped train on same track
      for (const other of this.metros) {
        if (other === m || other.track !== m.track) continue;
        if (m.track === 0 && other.pos > m.pos && other.pos - m.pos < 3.1) canMove = false;
        if (m.track === 1 && other.pos < m.pos && m.pos - other.pos < 3.1) canMove = false;
      }

      if (canMove) {
        m.pos += (m.track === 0 ? 1 : -1) * m.speed * dt;
      }

      if (m.track === 0) m.mesh.position.set(m.pos, 0, 0);
      else m.mesh.position.set(0, 0, m.pos);

      if ((m.track === 0 && m.pos > 13.5) || (m.track === 1 && m.pos < -13.5)) {
        disposeObject3D(m.mesh);
        this.root.remove(m.mesh);
        this.metros.splice(i, 1);
        this.clearedInShift++;
        this.totalCleared++;
        this.addScore(140 + this.shift * 30);
        this.ctx.audio.playPickup();

        const target = this.shiftTargets[this.shift - 1];
        if (this.clearedInShift >= target) {
          if (this.shift < 3) {
            this.shift++;
            this.clearedInShift = 0;
            this.timeLeft = Math.min(75, this.timeLeft + 18);
            this.addScore(300);
            this.ctx.audio.playWin();
          } else {
            this.triggerFinish(true, 'Metro Network Synchronized!', [
              { label: 'Shifts', value: '3/3' },
              { label: 'Total Trains', value: `${this.totalCleared}` },
              { label: 'Time Left', value: `${Math.ceil(this.timeLeft)}s` },
            ]);
            return;
          }
        }
      }
    }

    // Check diamond crossover collision at (x=0, z=0)
    const eastCross = this.metros.some((m) => m.track === 0 && Math.abs(m.pos) < 1.35);
    const northCross = this.metros.some((m) => m.track === 1 && Math.abs(m.pos) < 1.35);
    if (eastCross && northCross) {
      this.trauma = 1.0;
      this.particles.burst(0, 1.2, 0, 26, 0xef4444, 9);
      this.triggerFinish(false, 'Crossover Collision!', [
        { label: 'Shift', value: `${this.shift}/3` },
        { label: 'Cleared', value: `${this.totalCleared}` },
        { label: 'Score', value: `${this.score}` },
      ]);
      return;
    }

    this.dampCamera(0, 16, 15, 0, 0, 0, dt, 6);
  }

  public getHudSnapshot(): HudSnapshot {
    const target = this.shiftTargets[this.shift - 1];
    return {
      score: this.score,
      best: Math.max(this.ctx.bestScore, this.score),
      primaryLabel: `Shift ${this.shift}/3`,
      primaryValue: `${this.clearedInShift}/${target}`,
      secondaryLabel: 'Time',
      secondaryValue: `${Math.ceil(this.timeLeft)}s`,
      tertiaryLabel: 'Crossover',
      tertiaryValue: this.signals[0] && this.signals[1] ? 'RISK!' : 'Protected',
      statusBanner: '1/2 Toggle Yellow East & Blue North Signals — Never Let Both Enter Red Diamond!',
      tools: [
        { id: 'sig0', label: 'Eastbound (Yel)', keyHint: '1', badgeText: this.signals[0] ? 'GO' : 'STOP', roleHint: 'Signal 1', active: this.signals[0] },
        { id: 'sig1', label: 'Northbound (Blu)', keyHint: '2', badgeText: this.signals[1] ? 'GO' : 'STOP', roleHint: 'Signal 2', active: this.signals[1] },
      ],
    };
  }
}

// ============================================================================
// 29. Volcano Island Evacuation — 3 Phases, Rockslide Blockades & Airlift
// ============================================================================
export class VolcanoIslandEvacuationGame extends BaseThreeGame {
  public readonly id: GameId = 'volcano-island-evacuation';
  private villages: Array<{
    x: number;
    z: number;
    pop: number;
    rockslide: boolean;
    mesh: THREE.Mesh;
    boulder: THREE.Mesh;
  }> = [];
  private lavaRing!: THREE.Mesh;
  private lavaRadius = 2.2;
  private phaseIdx = 1;
  private rescuedInPhase = 0;
  private totalRescued = 0;
  private phaseTarget = 100;
  private rockTimer = 5.5;
  private selectedUnit: 'heli' | 'bus' | 'clear' = 'heli';

  private readonly phaseConfigs = [
    { target: 100, lavaRate: 0.44, coords: [[-8, -5], [8, -4], [-7, 6], [7, 6]] as Array<[number, number]> },
    { target: 150, lavaRate: 0.58, coords: [[-8.5, -5.5], [8.5, -5], [-8, 5.5], [7.5, 6], [0, 9]] as Array<[number, number]> },
    { target: 200, lavaRate: 0.72, coords: [[-9, -6], [9, -5.5], [-8.5, 6], [8.5, 6], [0, 9.5]] as Array<[number, number]> },
  ];

  protected setupScene(): void {
    this.setupAtmosphere(0x1f1209, 28, 90, { skyColor: 0xf97316, groundColor: 0x0369a1 });
    const island = new THREE.Mesh(
      new THREE.CylinderGeometry(14.5, 15.5, 0.8, 24),
      new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.85 }),
    );
    island.position.y = -0.4;
    this.root.add(island);

    const volcano = new THREE.Mesh(
      new THREE.ConeGeometry(3.2, 4.5, 14),
      new THREE.MeshStandardMaterial({ color: 0x44403c, roughness: 0.9 }),
    );
    volcano.position.y = 2.2;
    this.root.add(volcano);

    this.lavaRing = new THREE.Mesh(
      new THREE.CylinderGeometry(1, 1, 0.2, 24),
      new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xf97316, emissiveIntensity: 1.2 }),
    );
    this.lavaRing.position.y = 0.12;
    this.root.add(this.lavaRing);
  }

  protected onStartRun(): void {
    this.phaseIdx = 1;
    this.totalRescued = 0;
    this.selectedUnit = 'heli';
    this.setupPhase(1);
  }

  private setupPhase(p: number): void {
    this.villages.forEach((v) => {
      disposeObject3D(v.mesh);
      disposeObject3D(v.boulder);
      this.root.remove(v.mesh, v.boulder);
    });
    this.villages = [];
    this.lavaRadius = 2.2;
    this.rescuedInPhase = 0;
    this.rockTimer = 4.2;

    const cfg = this.phaseConfigs[p - 1];
    this.phaseTarget = cfg.target;
    const perVillage = Math.round(cfg.target / cfg.coords.length);
    cfg.coords.forEach(([vx, vz], idx) => {
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(2.2, 1.5, 2.2),
        new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.5 }),
      );
      m.position.set(vx, 0.75, vz);

      const boulder = new THREE.Mesh(
        new THREE.DodecahedronGeometry(0.95, 0),
        new THREE.MeshStandardMaterial({ color: 0x7f1d1d, roughness: 0.9, flatShading: true }),
      );
      boulder.position.set(vx, 1.85, vz);
      boulder.visible = p >= 2 && idx === 0;

      this.root.add(m, boulder);
      this.villages.push({ x: vx, z: vz, pop: perVillage, rockslide: boulder.visible, mesh: m, boulder });
    });
  }

  public override handleKeyDown(code: string): void {
    if (code === 'Digit1') this.selectedUnit = 'heli';
    if (code === 'Digit2') this.selectedUnit = 'bus';
    if (code === 'Digit3') this.selectedUnit = 'clear';
  }

  public override selectTool(toolId: string): void {
    if (toolId === 'heli' || toolId === 'bus' || toolId === 'clear') this.selectedUnit = toolId;
  }

  public override handlePointerDown(ndcX: number, ndcY: number): void {
    const targets = this.villages.flatMap((v) => [v.mesh, v.boulder]);
    const hits = this.raycastObjects(ndcX, ndcY, targets);
    if (hits.length === 0) return;
    const v = this.villages.find((vil) => vil.mesh === hits[0].object || vil.boulder === hits[0].object);
    if (!v || v.pop <= 0) return;

    if (this.selectedUnit === 'clear') {
      if (v.rockslide) {
        v.rockslide = false;
        v.boulder.visible = false;
        this.addScore(90);
        this.ctx.audio.playPickup();
        this.particles.burst(v.x, 2, v.z, 12, 0x94a3b8, 5);
      } else {
        this.ctx.audio.playClick();
      }
      return;
    }

    if (this.selectedUnit === 'bus' && v.rockslide) {
      this.ctx.audio.playHurt();
      return;
    }

    const amount = this.selectedUnit === 'heli' ? 16 : 30;
    const saved = Math.min(v.pop, amount);
    v.pop -= saved;
    this.rescuedInPhase += saved;
    this.totalRescued += saved;
    this.addScore(saved * 12);
    this.ctx.audio.playPickup();
    this.particles.burst(v.x, 1.5, v.z, 12, 0x22c55e, 5);

    if (v.pop === 0) {
      (v.mesh.material as THREE.MeshStandardMaterial).color.setHex(0x22c55e);
      v.rockslide = false;
      v.boulder.visible = false;
    }

    if (this.rescuedInPhase >= this.phaseTarget) {
      if (this.phaseIdx < 3) {
        this.phaseIdx++;
        this.addScore(400);
        this.setupPhase(this.phaseIdx);
        this.ctx.audio.playWin();
      } else {
        this.triggerFinish(true, 'Archipelago Evacuated!', [
          { label: 'Phases Cleared', value: '3/3' },
          { label: 'Total Saved', value: `${this.totalRescued}` },
          { label: 'Score', value: `${this.score}` },
        ]);
      }
    }
  }

  protected onStep(rawDt: number): void {
    const dt = Math.min(rawDt, 0.05);
    const cfg = this.phaseConfigs[this.phaseIdx - 1];
    this.lavaRadius += dt * cfg.lavaRate;
    this.lavaRing.scale.set(this.lavaRadius, 1, this.lavaRadius);

    this.rockTimer -= dt;
    if (this.rockTimer <= 0) {
      this.rockTimer = Math.max(3.2, 6.2 - this.phaseIdx);
      const active = this.villages.filter((v) => v.pop > 0 && !v.rockslide);
      if (active.length > 0) {
        const pick = active[Math.floor(Math.random() * active.length)];
        pick.rockslide = true;
        pick.boulder.visible = true;
      }
    }

    for (const v of this.villages) {
      if (v.pop > 0 && Math.hypot(v.x, v.z) < this.lavaRadius) {
        this.trauma = 0.85;
        this.triggerFinish(false, 'Lava Consumed Village!', [
          { label: 'Phase', value: `${this.phaseIdx}/3` },
          { label: 'Saved', value: `${this.totalRescued}` },
          { label: 'Score', value: `${this.score}` },
        ]);
        return;
      }
    }

    this.dampCamera(0, 16.5, 16, 0, 0.5, 0.5, dt, 6);
  }

  public getHudSnapshot(): HudSnapshot {
    return {
      score: this.score,
      best: Math.max(this.ctx.bestScore, this.score),
      primaryLabel: `Phase ${this.phaseIdx}/3`,
      primaryValue: `${this.rescuedInPhase}/${this.phaseTarget}`,
      secondaryLabel: 'Lava Radius',
      secondaryValue: `${this.lavaRadius.toFixed(1)}m`,
      statusBanner: '1 Heli (Bypasses Rocks) · 2 Bus (Fast, Needs Clear Road) · 3 Clear Rockslides',
      tools: [
        { id: 'heli', label: 'Sky Helipad', keyHint: '1', badgeText: '+16', roleHint: 'Ignores Rocks', active: this.selectedUnit === 'heli' },
        { id: 'bus', label: 'Convoy Bus', keyHint: '2', badgeText: '+30', roleHint: 'Needs Open Rd', active: this.selectedUnit === 'bus' },
        { id: 'clear', label: 'Blast Crew', keyHint: '3', badgeText: 'Clear', roleHint: 'Remove Rocks', active: this.selectedUnit === 'clear' },
      ],
    };
  }
}

// ============================================================================
// 30. Robo Rescue Dispatch — 3 Blocks, Decoy Alarms & Spreading Fire Integrity
// ============================================================================
export class RoboRescueDispatchGame extends BaseThreeGame {
  public readonly id: GameId = 'robo-rescue-dispatch';
  private hazards: Array<{
    kind: 'fire' | 'debris' | 'med' | 'decoy';
    timer: number;
    maxTimer: number;
    active: boolean;
    mesh: THREE.Group;
  }> = [];
  private selectedBot: 'fire' | 'debris' | 'med' = 'fire';
  private block = 1;
  private clearedInBlock = 0;
  private totalCleared = 0;
  private integrity = 100;
  private strikes = 0;
  private readonly blockTargets = [4, 5, 6];

  protected setupScene(): void {
    this.setupAtmosphere(0x0f172a, 25, 80, { skyColor: 0xef4444, groundColor: 0x1e293b });
    const tex = createGridFloorTexture('#0b1120', '#1e293b', '#ef4444', this.ctx.renderer, 8);
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(24, 20),
      new THREE.MeshStandardMaterial({ map: tex, color: 0xffffff, roughness: 0.75 }),
    );
    floor.rotation.x = -Math.PI / 2;
    this.root.add(floor);
  }

  protected onStartRun(): void {
    this.block = 1;
    this.totalCleared = 0;
    this.integrity = 100;
    this.strikes = 0;
    this.selectedBot = 'fire';
    this.setupBlock(1);
  }

  private setupBlock(b: number): void {
    this.hazards.forEach((h) => {
      disposeObject3D(h.mesh);
      this.root.remove(h.mesh);
    });
    this.hazards = [];
    this.clearedInBlock = 0;

    const specs: Array<[number, number]> = [
      [-6.5, -4],
      [0, -4.5],
      [6.5, -4],
      [-5, 3.5],
      [0, 3.5],
      [5, 3.5],
    ];
    const count = this.blockTargets[b - 1] + (b >= 2 ? 2 : 1); // includes decoys
    const kinds: Array<'fire' | 'debris' | 'med'> = ['fire', 'debris', 'med'];
    const colorMap: Record<'fire' | 'debris' | 'med' | 'decoy', number> = {
      fire: 0xef4444,
      debris: 0xf59e0b,
      med: 0x22c55e,
      decoy: 0x64748b,
    };

    for (let i = 0; i < Math.min(specs.length, count); i++) {
      const isDecoy = i >= this.blockTargets[b - 1];
      const kind: 'fire' | 'debris' | 'med' | 'decoy' = isDecoy
        ? 'decoy'
        : kinds[(i + b) % kinds.length];
      const [x, z] = specs[i];
      const grp = buildBotWorker(colorMap[kind]);
      grp.position.set(x, 0, z);
      this.root.add(grp);
      const maxT = Math.max(9, 16 - b * 2) + (i % 2) * 2;
      this.hazards.push({ kind, timer: maxT, maxTimer: maxT, active: true, mesh: grp });
    }
  }

  public override handleKeyDown(code: string): void {
    if (code === 'Digit1') this.selectedBot = 'fire';
    if (code === 'Digit2') this.selectedBot = 'debris';
    if (code === 'Digit3') this.selectedBot = 'med';
  }

  public override selectTool(toolId: string): void {
    if (toolId === 'fire' || toolId === 'debris' || toolId === 'med') this.selectedBot = toolId;
  }

  public override handlePointerDown(ndcX: number, ndcY: number): void {
    const activeMeshes = this.hazards.filter((h) => h.active).map((h) => h.mesh);
    const hits = this.raycastObjects(ndcX, ndcY, activeMeshes);
    if (hits.length === 0) return;
    const hz = this.hazards.find((h) => h.active && (hits[0].object === h.mesh || hits[0].object.parent === h.mesh));
    if (!hz) return;

    if (hz.kind === this.selectedBot) {
      hz.active = false;
      hz.mesh.visible = false;
      this.clearedInBlock++;
      this.totalCleared++;
      this.addScore(180 + Math.round(hz.timer * 12));
      this.ctx.audio.playWin();
      this.particles.burst(hz.mesh.position.x, 1, hz.mesh.position.z, 14, 0x22c55e, 6);

      const target = this.blockTargets[this.block - 1];
      if (this.clearedInBlock >= target) {
        if (this.block < 3) {
          this.block++;
          this.addScore(320);
          this.setupBlock(this.block);
        } else {
          this.triggerFinish(true, 'City Grid Secured!', [
            { label: 'Blocks Cleared', value: '3/3' },
            { label: 'Incidents', value: `${this.totalCleared}` },
            { label: 'City Integrity', value: `${Math.round(this.integrity)}%` },
          ]);
        }
      }
    } else {
      this.strikes++;
      this.trauma = 0.45;
      this.ctx.audio.playHurt();
      if (this.strikes >= 3) {
        this.triggerFinish(false, 'Dispatch Protocol Failed!', [
          { label: 'Block', value: `${this.block}/3` },
          { label: 'Mis-Dispatches', value: '3/3' },
          { label: 'Score', value: `${this.score}` },
        ]);
      }
    }
  }

  protected onStep(rawDt: number): void {
    const dt = Math.min(rawDt, 0.05);
    for (const h of this.hazards) {
      if (!h.active) continue;
      h.mesh.rotation.y += dt * (h.kind === 'decoy' ? 0.5 : 2.2);
      if (h.kind === 'decoy') continue;

      h.timer -= dt;
      const urgency = 1 - h.timer / h.maxTimer;
      h.mesh.scale.setScalar(1 + urgency * 0.28);
      if (h.timer <= 0) {
        this.integrity = Math.max(0, this.integrity - 34);
        h.timer = h.maxTimer;
        this.trauma = 0.6;
        this.ctx.audio.playHurt();
        if (this.integrity <= 0) {
          this.triggerFinish(false, 'Sector Overwhelmed!', [
            { label: 'Block', value: `${this.block}/3` },
            { label: 'Cleared', value: `${this.totalCleared}` },
            { label: 'Score', value: `${this.score}` },
          ]);
          return;
        }
      }
    }
    this.dampCamera(0, 13.5, 13.5, 0, 0, 0, dt, 6);
  }

  public getHudSnapshot(): HudSnapshot {
    const target = this.blockTargets[this.block - 1];
    return {
      score: this.score,
      best: Math.max(this.ctx.bestScore, this.score),
      primaryLabel: `Block ${this.block}/3`,
      primaryValue: `${this.clearedInBlock}/${target}`,
      secondaryLabel: 'Integrity',
      secondaryValue: `${Math.round(this.integrity)}%`,
      tertiaryLabel: 'Strikes',
      tertiaryValue: `${this.strikes}/3`,
      healthPct: Math.round(this.integrity),
      statusBanner: '1-3 Match Red/Amber/Green Bots — Ignore Gray False-Alarm Decoys!',
      tools: [
        { id: 'fire', label: 'Firebot', keyHint: '1', badgeText: 'Red', roleHint: 'Extinguish', active: this.selectedBot === 'fire' },
        { id: 'debris', label: 'Liftbot', keyHint: '2', badgeText: 'Amber', roleHint: 'Clear Debris', active: this.selectedBot === 'debris' },
        { id: 'med', label: 'Medbot', keyHint: '3', badgeText: 'Green', roleHint: 'Rescue', active: this.selectedBot === 'med' },
      ],
    };
  }
}
