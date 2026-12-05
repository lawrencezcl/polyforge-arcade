import * as THREE from 'three';
import { createGridFloorTexture } from '../shared/threeHelpers';
import {
  BaseThreeGame,
  buildAirplane,
  buildBotWorker,
  buildTrainLocomotive,
} from '../shared/threeHelpers50';
import type { GameId, HudSnapshot } from '../types';

// ============================================================================
// 26. Train Dispatcher — Track Switch & Signal Control
// ============================================================================
export class TrainDispatcherGame extends BaseThreeGame {
  public readonly id: GameId = 'train-dispatcher';
  private trains: Array<{ z: number; lane: number; targetLane: number; speed: number; color: number; mesh: THREE.Group }> = [];
  private switches = [false, false];
  private arrived = 0;
  private switchMeshes: THREE.Mesh[] = [];

  protected setupScene(): void {
    this.setupAtmosphere(0x0f172a, 28, 90, { skyColor: 0x10b981, groundColor: 0x1e293b });
    const floorTex = createGridFloorTexture('#1e293b', '#334155', '#10b981', this.ctx.renderer, 6);
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(24, 34),
      new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.8 }),
    );
    floor.rotation.x = -Math.PI / 2;
    this.root.add(floor);

    const railMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.7, roughness: 0.3 });
    [-4, 0, 4].forEach((lx) => {
      const track = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.12, 28), railMat);
      track.position.set(lx, 0.06, 0);
      this.root.add(track);
    });

    // Color-coded destination stations at z = -12
    const stColors = [0xef4444, 0x10b981, 0x38bdf8];
    [-4, 0, 4].forEach((lx, i) => {
      const st = new THREE.Mesh(
        new THREE.BoxGeometry(2.6, 1.4, 2.4),
        new THREE.MeshStandardMaterial({ color: stColors[i], roughness: 0.4 }),
      );
      st.position.set(lx, 0.7, -12);
      this.root.add(st);
    });

    this.switchMeshes = [];
    [-2, 2].forEach((sx) => {
      const sw = new THREE.Mesh(
        new THREE.BoxGeometry(1.6, 0.5, 1.6),
        new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xeab308, emissiveIntensity: 0.6 }),
      );
      sw.position.set(sx, 0.3, 0);
      this.root.add(sw);
      this.switchMeshes.push(sw);
    });
  }

  protected onStartRun(): void {
    this.trains.forEach((t) => this.root.remove(t.mesh));
    this.trains = [];
    this.arrived = 0;
    this.switches = [false, false];
    this.spawnTrain();
  }

  private spawnTrain(): void {
    const idx = this.trains.length % 3;
    const cols = [0xef4444, 0x10b981, 0x38bdf8];
    const m = buildTrainLocomotive(cols[idx]);
    m.position.set(0, 0, 12);
    this.root.add(m);
    this.trains.push({ z: 12, lane: 1, targetLane: idx, speed: 4.5, color: cols[idx], mesh: m });
  }

  public override handleKeyDown(code: string): void {
    if (code === 'Digit1') this.toggleSwitch(0);
    if (code === 'Digit2') this.toggleSwitch(1);
    if (code === 'Space') this.spawnTrain();
  }

  public override selectTool(toolId: string): void {
    if (toolId === 'sw0') this.toggleSwitch(0);
    if (toolId === 'sw1') this.toggleSwitch(1);
  }

  public override handlePointerDown(ndcX: number, ndcY: number): void {
    const hits = this.raycastObjects(ndcX, ndcY, this.switchMeshes);
    if (hits.length > 0) {
      const idx = this.switchMeshes.indexOf(hits[0].object as THREE.Mesh);
      if (idx >= 0) this.toggleSwitch(idx);
    }
  }

  private toggleSwitch(idx: number): void {
    this.switches[idx] = !this.switches[idx];
    const mat = this.switchMeshes[idx].material as THREE.MeshStandardMaterial;
    mat.color.setHex(this.switches[idx] ? 0x22c55e : 0xfacc15);
    this.ctx.audio.playClick();
  }

  protected onStep(dt: number): void {
    if (this.trains.length < 3 && Math.random() < dt * 0.45) {
      this.spawnTrain();
    }
    for (let i = this.trains.length - 1; i >= 0; i--) {
      const tr = this.trains[i];
      tr.z -= tr.speed * dt;
      if (tr.z < 1 && tr.z > -1) {
        if (this.switches[0]) tr.lane = 0;
        else if (this.switches[1]) tr.lane = 2;
        else tr.lane = 1;
      }
      const targetX = (tr.lane - 1) * 4;
      tr.mesh.position.x = THREE.MathUtils.damp(tr.mesh.position.x, targetX, 8, dt);
      tr.mesh.position.z = tr.z;

      if (tr.z <= -11.5) {
        const correct = tr.lane === tr.targetLane;
        this.root.remove(tr.mesh);
        this.trains.splice(i, 1);
        if (correct) {
          this.arrived++;
          this.addScore(250);
          this.ctx.audio.playWin();
          this.particles.burst(targetX, 1, -12, 14, tr.color, 6);
        } else {
          this.ctx.audio.playHurt();
        }
        if (this.arrived >= 6) {
          this.triggerFinish(true, 'Schedule Perfected!', [
            { label: 'On-Time Trains', value: `${this.arrived}/6` },
            { label: 'Score', value: `${this.score}` },
            { label: 'Best', value: `${Math.max(this.ctx.bestScore, this.score)}` },
          ]);
          return;
        }
      }
    }
    this.dampCamera(0, 17, 19, 0, 0, 1, dt, 6);
  }

  public getHudSnapshot(): HudSnapshot {
    const activeRoute = this.switches[0] ? 'Left (Red)' : this.switches[1] ? 'Right (Blue)' : 'Center (Green)';
    return {
      score: this.score,
      best: Math.max(this.ctx.bestScore, this.score),
      primaryLabel: 'Arrived',
      primaryValue: `${this.arrived}/6`,
      secondaryLabel: 'Route',
      secondaryValue: activeRoute,
      statusBanner: '1/2 or Click Switches to Route Trains to Matching Color Station',
      tools: [
        { id: 'sw0', label: 'West Switch', keyHint: '1', badgeText: this.switches[0] ? 'Red' : 'Off', roleHint: 'Route Left', active: this.switches[0] },
        { id: 'sw1', label: 'East Switch', keyHint: '2', badgeText: this.switches[1] ? 'Blue' : 'Off', roleHint: 'Route Right', active: this.switches[1] },
      ],
    };
  }
}

// ============================================================================
// 27. Airport Ground Crew — Tarmac Flight Turnaround
// ============================================================================
export class AirportGroundCrewGame extends BaseThreeGame {
  public readonly id: GameId = 'airport-ground-crew';
  private gates: Array<{ x: number; z: number; needs: 'fuel' | 'bag' | 'bus'; timer: number; plane: THREE.Group; pad: THREE.Mesh }> = [];
  private selectedCrew: 'fuel' | 'bag' | 'bus' = 'fuel';
  private turnedAround = 0;
  private missed = 0;

  protected setupScene(): void {
    this.setupAtmosphere(0x0f172a, 30, 95, { skyColor: 0x38bdf8, groundColor: 0x1e293b });
    const tex = createGridFloorTexture('#1e293b', '#334155', '#38bdf8', this.ctx.renderer, 8);
    const tarmac = new THREE.Mesh(
      new THREE.PlaneGeometry(28, 22),
      new THREE.MeshStandardMaterial({ map: tex, color: 0xffffff, roughness: 0.75 }),
    );
    tarmac.rotation.x = -Math.PI / 2;
    this.root.add(tarmac);

    this.gates = [];
    [-6, 0, 6].forEach((gx) => {
      const plane = buildAirplane(0x38bdf8);
      plane.position.set(gx, 0, -2.5);
      const pad = new THREE.Mesh(
        new THREE.BoxGeometry(3.8, 0.2, 4.6),
        new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xd97706, emissiveIntensity: 0.35 }),
      );
      pad.position.set(gx, 0.1, -2.5);
      this.root.add(plane, pad);
      this.gates.push({ x: gx, z: -2.5, needs: 'fuel', timer: 14, plane, pad });
    });
  }

  protected onStartRun(): void {
    this.turnedAround = 0;
    this.missed = 0;
    this.selectedCrew = 'fuel';
    const order: Array<'fuel' | 'bag' | 'bus'> = ['fuel', 'bag', 'bus'];
    this.gates.forEach((g, i) => {
      g.needs = order[i % 3];
      g.timer = 16;
      this.syncGateColor(g);
    });
  }

  private syncGateColor(g: { needs: 'fuel' | 'bag' | 'bus'; pad: THREE.Mesh }): void {
    const col = g.needs === 'fuel' ? 0xf59e0b : g.needs === 'bag' ? 0x38bdf8 : 0x22c55e;
    (g.pad.material as THREE.MeshStandardMaterial).color.setHex(col);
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
    const hits = this.raycastObjects(ndcX, ndcY, this.gates.map((g) => g.pad));
    if (hits.length === 0) return;
    const g = this.gates.find((gate) => gate.pad === hits[0].object);
    if (!g) return;
    if (g.needs === this.selectedCrew) {
      this.turnedAround++;
      this.addScore(180 + Math.round(g.timer * 8));
      const next: Array<'fuel' | 'bag' | 'bus'> = ['fuel', 'bag', 'bus'];
      g.needs = next[(this.turnedAround + 1) % 3];
      g.timer = 15;
      this.syncGateColor(g);
      this.ctx.audio.playPickup();
      this.particles.burst(g.x, 1, g.z, 12, 0x22c55e, 5);
      if (this.turnedAround >= 9) {
        this.triggerFinish(true, 'Zero Flight Delays!', [
          { label: 'Flights Cleared', value: '9/9' },
          { label: 'Missed', value: `${this.missed}` },
          { label: 'Score', value: `${this.score}` },
        ]);
      }
    } else {
      this.ctx.audio.playHurt();
    }
  }

  protected onStep(dt: number): void {
    this.gates.forEach((g) => {
      g.timer -= dt;
      if (g.timer <= 0) {
        this.missed++;
        g.timer = 14;
        this.ctx.audio.playHurt();
        if (this.missed >= 3) {
          this.triggerFinish(false, 'Too Many Delays', [
            { label: 'Flights Cleared', value: `${this.turnedAround}` },
            { label: 'Delays', value: `${this.missed}` },
            { label: 'Score', value: `${this.score}` },
          ]);
        }
      }
    });
    this.dampCamera(0, 12, 13, 0, 0, -2, dt, 6);
  }

  public getHudSnapshot(): HudSnapshot {
    const needSummary = this.gates.map((g, i) => `G${i + 1}:${g.needs.toUpperCase()}`).join(' · ');
    return {
      score: this.score,
      best: Math.max(this.ctx.bestScore, this.score),
      primaryLabel: 'Flights',
      primaryValue: `${this.turnedAround}/9`,
      secondaryLabel: 'Gate Needs',
      secondaryValue: needSummary,
      statusBanner: '1-3 Select Vehicle · Click Matching Gate Pad',
      tools: [
        { id: 'fuel', label: 'Fuel Truck', keyHint: '1', badgeText: 'Amber', roleHint: 'Refuel Gate', active: this.selectedCrew === 'fuel' },
        { id: 'bag', label: 'Baggage Cart', keyHint: '2', badgeText: 'Blue', roleHint: 'Cargo Gate', active: this.selectedCrew === 'bag' },
        { id: 'bus', label: 'Crew Shuttle', keyHint: '3', badgeText: 'Green', roleHint: 'Boarding', active: this.selectedCrew === 'bus' },
      ],
    };
  }
}

// ============================================================================
// 28. Subway Signal Sprint — Metro Crossover Control
// ============================================================================
export class SubwaySignalSprintGame extends BaseThreeGame {
  public readonly id: GameId = 'subway-signal-sprint';
  private metros: Array<{ x: number; track: number; dir: number; held: boolean; mesh: THREE.Group }> = [];
  private signals = [true, true];
  private throughput = 0;
  private timeLeft = 60;

  protected setupScene(): void {
    this.setupAtmosphere(0x090d16, 25, 80, { skyColor: 0xfacc15, groundColor: 0x0f172a });
    const tunnel = new THREE.Mesh(
      new THREE.PlaneGeometry(30, 14),
      new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.85 }),
    );
    tunnel.rotation.x = -Math.PI / 2;
    this.root.add(tunnel);

    [-2.5, 2.5].forEach((tz) => {
      const line = new THREE.Mesh(
        new THREE.BoxGeometry(28, 0.14, 0.7),
        new THREE.MeshStandardMaterial({ color: 0xfacc15 }),
      );
      line.position.set(0, 0.07, tz);
      this.root.add(line);
    });
  }

  protected onStartRun(): void {
    this.metros.forEach((m) => this.root.remove(m.mesh));
    this.metros = [];
    this.signals = [true, true];
    this.throughput = 0;
    this.timeLeft = 60;
    this.spawnMetro(0);
    this.spawnMetro(1);
  }

  private spawnMetro(track: number): void {
    const m = buildTrainLocomotive(track === 0 ? 0xfacc15 : 0x38bdf8);
    m.rotation.y = track === 0 ? -Math.PI / 2 : Math.PI / 2;
    const startX = track === 0 ? -12 : 12;
    m.position.set(startX, 0, track === 0 ? -2.5 : 2.5);
    this.root.add(m);
    this.metros.push({ x: startX, track, dir: track === 0 ? 1 : -1, held: false, mesh: m });
  }

  public override handleKeyDown(code: string): void {
    if (code === 'Digit1') this.toggleSignal(0);
    if (code === 'Digit2') this.toggleSignal(1);
  }

  public override selectTool(toolId: string): void {
    if (toolId === 'sig0') this.toggleSignal(0);
    if (toolId === 'sig1') this.toggleSignal(1);
  }

  private toggleSignal(idx: number): void {
    this.signals[idx] = !this.signals[idx];
    this.ctx.audio.playClick();
  }

  protected onStep(dt: number): void {
    this.timeLeft = Math.max(0, this.timeLeft - dt);
    if (this.timeLeft <= 0) {
      this.triggerFinish(this.throughput >= 8, 'Rush Hour Over', [
        { label: 'Trains Cleared', value: `${this.throughput}` },
        { label: 'Score', value: `${this.score}` },
        { label: 'Best', value: `${Math.max(this.ctx.bestScore, this.score)}` },
      ]);
      return;
    }

    for (const m of this.metros) {
      const green = this.signals[m.track];
      const spd = green ? 7.2 : 0;
      m.x += m.dir * spd * dt;
      m.mesh.position.x = m.x;
      if ((m.dir > 0 && m.x > 13) || (m.dir < 0 && m.x < -13)) {
        m.x = m.dir > 0 ? -13 : 13;
        this.throughput++;
        this.addScore(120);
        this.ctx.audio.playPickup();
      }
    }

    this.dampCamera(0, 12, 13, 0, 0, 0, dt, 6);
  }

  public getHudSnapshot(): HudSnapshot {
    return {
      score: this.score,
      best: Math.max(this.ctx.bestScore, this.score),
      primaryLabel: 'Throughput',
      primaryValue: `${this.throughput}`,
      secondaryLabel: 'Time',
      secondaryValue: `${Math.ceil(this.timeLeft)}s`,
      statusBanner: '1/2 Toggle Green/Red Signals to Keep Express Trains Moving',
      tools: [
        { id: 'sig0', label: 'North Line', keyHint: '1', badgeText: this.signals[0] ? 'GO' : 'STOP', roleHint: 'Signal A', active: this.signals[0] },
        { id: 'sig1', label: 'South Line', keyHint: '2', badgeText: this.signals[1] ? 'GO' : 'STOP', roleHint: 'Signal B', active: this.signals[1] },
      ],
    };
  }
}

// ============================================================================
// 29. Volcano Island Evacuation — Crisis Bridge & Airlift
// ============================================================================
export class VolcanoIslandEvacuationGame extends BaseThreeGame {
  public readonly id: GameId = 'volcano-island-evacuation';
  private villages: Array<{ x: number; z: number; pop: number; mesh: THREE.Mesh }> = [];
  private lavaRing!: THREE.Mesh;
  private lavaRadius = 2.2;
  private rescued = 0;
  private selectedUnit: 'bus' | 'heli' = 'heli';

  protected setupScene(): void {
    this.setupAtmosphere(0x1f1209, 28, 90, { skyColor: 0xf97316, groundColor: 0x0369a1 });
    const island = new THREE.Mesh(
      new THREE.CylinderGeometry(14, 15, 0.8, 24),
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

    this.villages = [];
    [[-8, -5], [8, -4], [-7, 6], [7, 6]].forEach(([vx, vz]) => {
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(2.2, 1.5, 2.2),
        new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.5 }),
      );
      m.position.set(vx, 0.75, vz);
      this.root.add(m);
      this.villages.push({ x: vx, z: vz, pop: 25, mesh: m });
    });
  }

  protected onStartRun(): void {
    this.lavaRadius = 2.2;
    this.rescued = 0;
    this.villages.forEach((v) => {
      v.pop = 25;
      (v.mesh.material as THREE.MeshStandardMaterial).color.setHex(0xfbbf24);
    });
  }

  public override handleKeyDown(code: string): void {
    if (code === 'Digit1') this.selectedUnit = 'heli';
    if (code === 'Digit2') this.selectedUnit = 'bus';
  }

  public override selectTool(toolId: string): void {
    if (toolId === 'heli' || toolId === 'bus') this.selectedUnit = toolId;
  }

  public override handlePointerDown(ndcX: number, ndcY: number): void {
    const hits = this.raycastObjects(ndcX, ndcY, this.villages.map((v) => v.mesh));
    if (hits.length === 0) return;
    const v = this.villages.find((vil) => vil.mesh === hits[0].object);
    if (!v || v.pop <= 0) return;
    const amount = this.selectedUnit === 'heli' ? 15 : 25;
    const saved = Math.min(v.pop, amount);
    v.pop -= saved;
    this.rescued += saved;
    this.addScore(saved * 15);
    this.ctx.audio.playPickup();
    this.particles.burst(v.x, 1.5, v.z, 12, 0x22c55e, 5);
    if (v.pop === 0) {
      (v.mesh.material as THREE.MeshStandardMaterial).color.setHex(0x22c55e);
    }
    if (this.rescued >= 100) {
      this.triggerFinish(true, 'Island Evacuated!', [
        { label: 'Citizens Saved', value: '100/100' },
        { label: 'Score', value: `${this.score}` },
        { label: 'Best', value: `${Math.max(this.ctx.bestScore, this.score)}` },
      ]);
    }
  }

  protected onStep(dt: number): void {
    this.lavaRadius += dt * 0.42;
    this.lavaRing.scale.set(this.lavaRadius, 1, this.lavaRadius);

    for (const v of this.villages) {
      if (v.pop > 0 && Math.hypot(v.x, v.z) < this.lavaRadius) {
        this.triggerFinish(this.rescued >= 60, 'Lava Reached Village!', [
          { label: 'Saved', value: `${this.rescued}/100` },
          { label: 'Score', value: `${this.score}` },
          { label: 'Best', value: `${Math.max(this.ctx.bestScore, this.score)}` },
        ]);
        return;
      }
    }

    this.dampCamera(0, 16, 15, 0, 0.5, 0, dt, 6);
  }

  public getHudSnapshot(): HudSnapshot {
    return {
      score: this.score,
      best: Math.max(this.ctx.bestScore, this.score),
      primaryLabel: 'Evacuated',
      primaryValue: `${this.rescued}/100`,
      secondaryLabel: 'Lava Radius',
      secondaryValue: `${this.lavaRadius.toFixed(1)}m`,
      statusBanner: 'Click Amber Villages Repeatedly to Evacuate All 100 Residents',
      tools: [
        { id: 'heli', label: 'Sky Helipad', keyHint: '1', badgeText: '+15', roleHint: 'Fast Airlift', active: this.selectedUnit === 'heli' },
        { id: 'bus', label: 'Convoy Bus', keyHint: '2', badgeText: '+25', roleHint: 'Bulk Evac', active: this.selectedUnit === 'bus' },
      ],
    };
  }
}

// ============================================================================
// 30. Robo Rescue Dispatch — Specialist Bot Assignment
// ============================================================================
export class RoboRescueDispatchGame extends BaseThreeGame {
  public readonly id: GameId = 'robo-rescue-dispatch';
  private hazards: Array<{ kind: 'fire' | 'debris' | 'med'; active: boolean; mesh: THREE.Group }> = [];
  private selectedBot: 'fire' | 'debris' | 'med' = 'fire';
  private cleared = 0;
  private timeLeft = 50;

  protected setupScene(): void {
    this.setupAtmosphere(0x0f172a, 25, 80, { skyColor: 0xef4444, groundColor: 0x1e293b });
    const tex = createGridFloorTexture('#0b1120', '#1e293b', '#ef4444', this.ctx.renderer, 8);
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(24, 20),
      new THREE.MeshStandardMaterial({ map: tex, color: 0xffffff, roughness: 0.75 }),
    );
    floor.rotation.x = -Math.PI / 2;
    this.root.add(floor);

    this.hazards = [];
    const specs: Array<['fire' | 'debris' | 'med', number, number, number]> = [
      ['fire', -6, -4, 0xef4444],
      ['debris', 0, -4, 0xf59e0b],
      ['med', 6, -4, 0x22c55e],
      ['fire', -4, 4, 0xef4444],
      ['debris', 4, 4, 0xf59e0b],
    ];
    specs.forEach(([kind, x, z, hex]) => {
      const grp = buildBotWorker(hex);
      grp.position.set(x, 0, z);
      this.root.add(grp);
      this.hazards.push({ kind, active: true, mesh: grp });
    });
  }

  protected onStartRun(): void {
    this.cleared = 0;
    this.timeLeft = 50;
    this.selectedBot = 'fire';
    this.hazards.forEach((h) => {
      h.active = true;
      h.mesh.visible = true;
    });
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
    const hz = this.hazards.find((h) => hits[0].object === h.mesh || hits[0].object.parent === h.mesh);
    if (!hz || !hz.active) return;
    if (hz.kind === this.selectedBot) {
      hz.active = false;
      hz.mesh.visible = false;
      this.cleared++;
      this.addScore(220);
      this.ctx.audio.playWin();
      this.particles.burst(hz.mesh.position.x, 1, hz.mesh.position.z, 16, 0x22c55e, 6);
      if (this.cleared >= this.hazards.length) {
        this.triggerFinish(true, 'Sector Secured!', [
          { label: 'Incidents', value: `${this.cleared}/5` },
          { label: 'Time Left', value: `${Math.ceil(this.timeLeft)}s` },
          { label: 'Score', value: `${this.score}` },
        ]);
      }
    } else {
      this.ctx.audio.playHurt();
    }
  }

  protected onStep(dt: number): void {
    this.timeLeft = Math.max(0, this.timeLeft - dt);
    if (this.timeLeft <= 0) {
      this.triggerFinish(false, 'Response Timed Out', [
        { label: 'Cleared', value: `${this.cleared}/5` },
        { label: 'Score', value: `${this.score}` },
        { label: 'Best', value: `${Math.max(this.ctx.bestScore, this.score)}` },
      ]);
      return;
    }
    this.hazards.forEach((h) => {
      if (h.active) h.mesh.rotation.y += dt * 1.6;
    });
    this.dampCamera(0, 13, 13, 0, 0, 0, dt, 6);
  }

  public getHudSnapshot(): HudSnapshot {
    return {
      score: this.score,
      best: Math.max(this.ctx.bestScore, this.score),
      primaryLabel: 'Incidents',
      primaryValue: `${this.cleared}/5`,
      secondaryLabel: 'Time',
      secondaryValue: `${Math.ceil(this.timeLeft)}s`,
      statusBanner: 'Match 1-3 Specialist Bot Color to Target Zone & Click',
      tools: [
        { id: 'fire', label: 'Firebot', keyHint: '1', badgeText: 'Red', roleHint: 'Extinguish', active: this.selectedBot === 'fire' },
        { id: 'debris', label: 'Liftbot', keyHint: '2', badgeText: 'Amber', roleHint: 'Clear Debris', active: this.selectedBot === 'debris' },
        { id: 'med', label: 'Medbot', keyHint: '3', badgeText: 'Green', roleHint: 'Rescue', active: this.selectedBot === 'med' },
      ],
    };
  }
}
