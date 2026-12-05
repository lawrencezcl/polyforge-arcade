import * as THREE from 'three';
import type { GameContext, GamePhase, HudSnapshot, IGameModule } from '../types';
import {
  buildSubmarine,
  createThreePointRig,
  disposeObject3D,
  ParticlePool,
} from '../shared/threeHelpers';
import { stepSubmarineSurvival } from '../shared/rules';

interface SalvageRelic {
  mesh: THREE.Mesh;
  x: number;
  y: number;
  z: number;
  value: number;
  collected: boolean;
}

interface SeaMine {
  mesh: THREE.Group;
  x: number;
  y: number;
  z: number;
  phase: number;
}

export class DeepSeaSalvageGame implements IGameModule {
  public readonly id = 'deep-sea-salvage' as const;
  private ctx!: GameContext;
  private root = new THREE.Group();
  private particles!: ParticlePool;

  private sub!: THREE.Group;
  private sonarRing!: THREE.Mesh;
  private motherShip!: THREE.Group;

  private relics: SalvageRelic[] = [];
  private mines: SeaMine[] = [];

  private subPos = new THREE.Vector3(0, -1, 0);
  private subVel = new THREE.Vector3(0, 0, 0);
  private subYaw = 0;

  private oxygen = 100;
  private battery = 100;
  private cargo = 0;
  private bankScore = 0;
  private best = 0;
  private sonarPulseTimer = 0;
  private finished = false;

  public mount(ctx: GameContext): void {
    this.ctx = ctx;
    this.best = ctx.bestScore;
    ctx.scene.background = new THREE.Color(0x041e30);
    ctx.scene.fog = new THREE.FogExp2(0x041e30, 0.032);
    ctx.scene.add(this.root);

    createThreePointRig(ctx.scene, {
      skyColor: 0x38bdf8,
      groundColor: 0x020617,
      keyColor: 0xbae6fd,
      keyIntensity: 1.6,
      shadowBounds: 25,
    });

    // Surface water plane
    const surface = new THREE.Mesh(
      new THREE.PlaneGeometry(120, 120),
      new THREE.MeshStandardMaterial({
        color: 0x0ea5e9,
        roughness: 0.15,
        metalness: 0.4,
        transparent: true,
        opacity: 0.55,
        side: THREE.DoubleSide,
      }),
    );
    surface.rotation.x = -Math.PI / 2;
    surface.position.y = 0.5;
    this.root.add(surface);

    // Seafloor trench
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(100, 100, 18, 18),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.9, metalness: 0.05, flatShading: true }),
    );
    const posAttr = floor.geometry.attributes.position;
    for (let i = 0; i < posAttr.count; i++) {
      const vx = posAttr.getX(i);
      const vy = posAttr.getY(i);
      posAttr.setZ(i, Math.sin(vx * 0.25) * 1.4 + Math.cos(vy * 0.25) * 1.4);
    }
    floor.geometry.computeVertexNormals();
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -24;
    this.root.add(floor);

    // Mother ship extraction buoy at surface (0, 0.6, 0)
    this.motherShip = new THREE.Group();
    const hull = new THREE.Mesh(
      new THREE.BoxGeometry(4.2, 1.2, 6.2),
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.5, metalness: 0.4 }),
    );
    const beacon = new THREE.Mesh(
      new THREE.CylinderGeometry(0.4, 0.4, 1.4, 12),
      new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x22c55e, emissiveIntensity: 1.2 }),
    );
    beacon.position.y = 1.2;
    this.motherShip.add(hull, beacon);
    this.motherShip.position.set(0, 0.4, 0);
    this.root.add(this.motherShip);

    // Submarine
    this.sub = buildSubmarine(0xf59e0b);
    this.root.add(this.sub);

    // Sonar ping ring
    this.sonarRing = new THREE.Mesh(
      new THREE.TorusGeometry(1, 0.05, 8, 32),
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x38bdf8, emissiveIntensity: 1.6, transparent: true, opacity: 0.8 }),
    );
    this.sonarRing.rotation.x = Math.PI / 2;
    this.sonarRing.visible = false;
    this.root.add(this.sonarRing);

    this.particles = new ParticlePool(120, 0.14);
    this.root.add(this.particles.mesh);

    this.resetDive();
  }

  private resetDive(): void {
    for (const r of this.relics) {
      this.root.remove(r.mesh);
      r.mesh.geometry.dispose();
    }
    for (const m of this.mines) {
      this.root.remove(m.mesh);
      disposeObject3D(m.mesh);
    }
    this.relics = [];
    this.mines = [];

    this.subPos.set(0, -2, 0);
    this.subVel.set(0, 0, 0);
    this.subYaw = 0;
    this.oxygen = 100;
    this.battery = 100;
    this.cargo = 0;
    this.bankScore = 0;
    this.sonarPulseTimer = 0;
    this.finished = false;

    // Spawn 14 treasure relics across trench depths
    const chestGeo = new THREE.OctahedronGeometry(0.65, 0);
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + Math.random() * 0.4;
      const r = 6 + (i % 4) * 5;
      const depth = -5 - (i % 5) * 3.6;
      const value = Math.round(120 + Math.abs(depth) * 15);
      const mesh = new THREE.Mesh(
        chestGeo.clone(),
        new THREE.MeshStandardMaterial({
          color: 0xfbbf24,
          emissive: 0xd97706,
          emissiveIntensity: 0.7,
          roughness: 0.25,
          metalness: 0.75,
        }),
      );
      mesh.position.set(Math.cos(a) * r, depth, Math.sin(a) * r);
      this.root.add(mesh);
      this.relics.push({ mesh, x: mesh.position.x, y: depth, z: mesh.position.z, value, collected: false });
    }

    // Spawn 8 glowing jellyfish/mine hazards
    for (let i = 0; i < 8; i++) {
      const g = new THREE.Group();
      const core = new THREE.Mesh(
        new THREE.SphereGeometry(0.65, 12, 10),
        new THREE.MeshStandardMaterial({ color: 0xf43f5e, emissive: 0xe11d48, emissiveIntensity: 0.9, roughness: 0.3 }),
      );
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.85, 0.08, 6, 16),
        new THREE.MeshStandardMaterial({ color: 0xfda4af, emissive: 0xf43f5e, emissiveIntensity: 0.6 }),
      );
      ring.rotation.x = Math.PI / 2;
      g.add(core, ring);
      const a = (i / 8) * Math.PI * 2;
      const r = 9 + (i % 2) * 6;
      const y = -7 - (i % 4) * 3.5;
      g.position.set(Math.cos(a) * r, y, Math.sin(a) * r);
      this.root.add(g);
      this.mines.push({ mesh: g, x: g.position.x, y, z: g.position.z, phase: i * 0.9 });
    }
  }

  public start(): void {
    this.resetDive();
  }

  public handleKeyDown(code: string): void {
    if (code === 'Space') this.handleAction('sonar');
  }

  public handleAction(actionId: string): void {
    if (actionId === 'sonar' && this.battery >= 10 && this.sonarPulseTimer <= 0) {
      this.battery = Math.max(0, this.battery - 10);
      this.sonarPulseTimer = 1.4;
      this.sonarRing.visible = true;
      this.sonarRing.position.copy(this.subPos);
      this.ctx.audio.sonar();
    } else if (actionId === 'surface') {
      this.subVel.y += 8;
    }
  }

  public update(dt: number, elapsed: number, phase: GamePhase): void {
    this.particles.update(dt);
    const prop = this.sub.getObjectByName('propeller');
    if (prop) prop.rotation.z += dt * 14;

    if (phase === 'title') {
      const a = elapsed * 0.3;
      this.sub.position.set(Math.sin(a) * 5, -3.5 + Math.sin(elapsed * 1.6) * 0.4, Math.cos(a) * 5);
      this.sub.rotation.y = a + Math.PI / 2;
      this.ctx.camera.position.set(Math.sin(a + 0.8) * 11, -1.5, Math.cos(a + 0.8) * 11);
      this.ctx.camera.lookAt(this.sub.position);
      return;
    }

    if (phase !== 'playing' || this.finished) return;

    // 3D submarine controls
    const turn = (this.ctx.input.isDown('KeyA') || this.ctx.input.isDown('ArrowLeft') ? 1 : 0) -
      (this.ctx.input.isDown('KeyD') || this.ctx.input.isDown('ArrowRight') ? 1 : 0);
    const thrust = (this.ctx.input.isDown('KeyW') || this.ctx.input.isDown('ArrowUp') ? 1 : 0) -
      (this.ctx.input.isDown('KeyS') || this.ctx.input.isDown('ArrowDown') ? 1 : 0);
    const vertical = (this.ctx.input.isDown('KeyE') ? 1 : 0) - (this.ctx.input.isDown('KeyQ') ? 1 : 0);

    this.subYaw += turn * 2.1 * dt;
    const fx = -Math.sin(this.subYaw);
    const fz = -Math.cos(this.subYaw);

    this.subVel.x += fx * thrust * 18 * dt;
    this.subVel.z += fz * thrust * 18 * dt;
    this.subVel.y += vertical * 15 * dt;

    this.subVel.multiplyScalar(Math.pow(0.2, dt));
    this.subPos.addScaledVector(this.subVel, dt);
    this.subPos.x = THREE.MathUtils.clamp(this.subPos.x, -30, 30);
    this.subPos.z = THREE.MathUtils.clamp(this.subPos.z, -30, 30);
    this.subPos.y = THREE.MathUtils.clamp(this.subPos.y, -22, -0.4);

    this.sub.position.copy(this.subPos);
    this.sub.rotation.y = this.subYaw;

    // Survival tick
    const atSurface = this.subPos.y > -2.0 && Math.hypot(this.subPos.x, this.subPos.z) < 6;
    if (atSurface && this.cargo > 0) {
      this.bankScore += this.cargo;
      this.cargo = 0;
      this.ctx.audio.victory();
      this.particles.burst(this.subPos.x, 0, this.subPos.z, 18, 0x22c55e, 7, 1.1);
      if (this.bankScore > this.best) {
        this.best = Math.round(this.bankScore);
        this.ctx.onScoreUpdate?.(this.best);
      }
      if (this.relics.every((r) => r.collected)) {
        this.finished = true;
        this.ctx.onFinishRun(Math.round(this.bankScore), true, this.getHudSnapshot());
        return;
      }
    }

    const surv = stepSubmarineSurvival(
      this.oxygen,
      this.battery,
      Math.abs(this.subPos.y),
      this.sonarPulseTimer > 0,
      atSurface,
      dt,
    );
    this.oxygen = surv.oxygen;
    this.battery = surv.battery;
    if (surv.drowned) {
      this.finished = true;
      if (this.bankScore > this.best) {
        this.best = Math.round(this.bankScore);
        this.ctx.onScoreUpdate?.(this.best);
      }
      this.ctx.onFinishRun(Math.round(this.bankScore), false, this.getHudSnapshot());
      return;
    }

    if (this.sonarPulseTimer > 0) {
      this.sonarPulseTimer = Math.max(0, this.sonarPulseTimer - dt);
      const scale = 1 + (1.4 - this.sonarPulseTimer) * 14;
      this.sonarRing.scale.set(scale, scale, 1);
      if (this.sonarPulseTimer <= 0) this.sonarRing.visible = false;
    }

    // Relics pickup
    for (const r of this.relics) {
      if (r.collected) continue;
      r.mesh.rotation.y += dt * 1.6;
      if (this.subPos.distanceTo(r.mesh.position) < 2.1) {
        r.collected = true;
        r.mesh.visible = false;
        this.cargo += r.value;
        this.ctx.audio.pickup();
        this.particles.burst(r.x, r.y, r.z, 12, 0xfbbf24, 5, 0.9);
      }
    }

    // Mine hazards
    for (const m of this.mines) {
      m.mesh.position.y = m.y + Math.sin(elapsed * 2 + m.phase) * 0.6;
      if (this.subPos.distanceTo(m.mesh.position) < 1.85) {
        this.oxygen = Math.max(0, this.oxygen - 14);
        this.subVel.subVectors(this.subPos, m.mesh.position).normalize().multiplyScalar(11);
        this.ctx.audio.hit();
        this.particles.burst(this.subPos.x, this.subPos.y, this.subPos.z, 14, 0xf43f5e, 7, 1);
      }
    }

    // Chase camera
    const camDist = 9.5;
    this.ctx.camera.position.x = THREE.MathUtils.damp(this.ctx.camera.position.x, this.subPos.x - fx * camDist, 6, dt);
    this.ctx.camera.position.y = THREE.MathUtils.damp(this.ctx.camera.position.y, this.subPos.y + 3.2, 6, dt);
    this.ctx.camera.position.z = THREE.MathUtils.damp(this.ctx.camera.position.z, this.subPos.z - fz * camDist, 6, dt);
    this.ctx.camera.lookAt(this.subPos.x + fx * 3, this.subPos.y + 0.4, this.subPos.z + fz * 3);
  }

  public getHudSnapshot(): HudSnapshot {
    const collectedCount = this.relics.filter((r) => r.collected).length;
    return {
      score: Math.round(this.bankScore),
      best: Math.round(this.best),
      primaryLabel: 'Banked',
      primaryValue: `${Math.round(this.bankScore)}`,
      secondaryLabel: 'Cargo',
      secondaryValue: `${Math.round(this.cargo)} (${collectedCount}/${this.relics.length})`,
      tertiaryLabel: 'Depth',
      tertiaryValue: `${Math.round(Math.abs(this.subPos.y))}m`,
      healthPct: Math.round(this.oxygen),
      energyPct: Math.round(this.battery),
      statusBanner: this.cargo > 0 ? 'Return to Green Surface Buoy to Bank Cargo' : 'Dive & Collect Relics',
      summaryMetrics: [
        { label: 'Salvage Banked', value: `${Math.round(this.bankScore)}` },
        { label: 'Relics Found', value: `${collectedCount}/${this.relics.length}` },
        { label: 'Best Score', value: `${Math.round(Math.max(this.best, this.bankScore))}` },
      ],
      actions: [
        { id: 'sonar', label: 'Sonar Ping', keyHint: 'Space', primary: true, disabled: this.battery < 10 },
        { id: 'surface', label: 'Ascend', keyHint: 'E' },
      ],
    };
  }

  public dispose(): void {
    this.ctx.scene.remove(this.root);
    disposeObject3D(this.root);
  }
}
