import * as THREE from 'three';
import type { GameContext, GamePhase, HudSnapshot, IGameModule } from '../types';
import {
  buildDriftCar,
  createCanvasTexture,
  createContactShadowMesh,
  createThreePointRig,
  disposeObject3D,
  ParticlePool,
} from '../shared/threeHelpers';
import { stepDriftScoring } from '../shared/rules';

interface TrafficCar {
  mesh: THREE.Group;
  t: number;
  laneOffset: number;
  baseLane: number;
  speed: number;
  weaveFreq: number;
}

interface TrackPad {
  mesh: THREE.Mesh;
  t: number;
  laneOffset: number;
  kind: 'boost' | 'oil';
}

const HEAT_QUOTAS = [900, 2100, 3600];

const _pt = new THREE.Vector3();
const _tan = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _side = new THREE.Vector3();
const _camGoal = new THREE.Vector3();

export class NeonDriftGame implements IGameModule {
  public readonly id = 'neon-drift' as const;
  private ctx!: GameContext;
  private root = new THREE.Group();
  private particles!: ParticlePool;

  private curve!: THREE.CatmullRomCurve3;
  private trackLength = 200;

  private car!: THREE.Group;
  private carShadow!: THREE.Mesh;
  private ghostCar!: THREE.Group;

  private traffic: TrafficCar[] = [];
  private pads: TrackPad[] = [];
  private currentGhost: Array<{ t: number; offset: number; yaw: number }> = [];
  private bestGhost: Array<{ t: number; offset: number; yaw: number }> = [];

  private trackT = 0;
  private laneOffset = 0;
  private lateralVel = 0;
  private speed = 0;
  private headingSlip = 0;
  private nitro = 50;
  private combo = 1;
  private score = 0;
  private best = 0;
  private timeRemaining = 55;
  private laps = 0;
  private heat = 1;
  private spinTimer = 0;
  private boostTimer = 0;
  private ghostRecordTimer = 0;
  private finished = false;

  public mount(ctx: GameContext): void {
    this.ctx = ctx;
    this.best = ctx.bestScore;
    ctx.scene.background = new THREE.Color(0x070b14);
    ctx.scene.fog = new THREE.FogExp2(0x070b14, 0.011);
    ctx.scene.add(this.root);

    createThreePointRig(ctx.scene, {
      skyColor: 0x38bdf8,
      groundColor: 0x0f172a,
      keyColor: 0xe0f2fe,
      keyIntensity: 1.8,
      shadowBounds: 45,
    });

    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(280, 280),
      new THREE.MeshStandardMaterial({ color: 0x090d18, roughness: 0.9, metalness: 0.1 }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.05;
    ground.receiveShadow = true;
    this.root.add(ground);

    this.curve = new THREE.CatmullRomCurve3(
      [
        new THREE.Vector3(0, 0, 55),
        new THREE.Vector3(48, 0, 48),
        new THREE.Vector3(62, 0, 8),
        new THREE.Vector3(38, 0, -34),
        new THREE.Vector3(0, 0, -24),
        new THREE.Vector3(-42, 0, -48),
        new THREE.Vector3(-64, 0, -8),
        new THREE.Vector3(-44, 0, 44),
      ],
      true,
      'catmullrom',
      0.5,
    );
    this.trackLength = this.curve.getLength();

    const segments = 160;
    const roadHalfW = 5.5;
    const roadPositions: number[] = [];
    const roadIndices: number[] = [];
    const roadNormals: number[] = [];
    const roadUvs: number[] = [];

    for (let i = 0; i <= segments; i++) {
      const u = i / segments;
      const p = this.curve.getPointAt(u % 1);
      const tan = this.curve.getTangentAt(u % 1).normalize();
      const right = new THREE.Vector3().crossVectors(tan, _up).normalize();
      const leftPt = p.clone().addScaledVector(right, -roadHalfW);
      const rightPt = p.clone().addScaledVector(right, roadHalfW);
      roadPositions.push(leftPt.x, 0.02, leftPt.z, rightPt.x, 0.02, rightPt.z);
      roadNormals.push(0, 1, 0, 0, 1, 0);
      roadUvs.push(0, u * 30, 1, u * 30);
      if (i < segments) {
        const b = i * 2;
        roadIndices.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
      }
    }
    const roadGeo = new THREE.BufferGeometry();
    roadGeo.setAttribute('position', new THREE.Float32BufferAttribute(roadPositions, 3));
    roadGeo.setAttribute('normal', new THREE.Float32BufferAttribute(roadNormals, 3));
    roadGeo.setAttribute('uv', new THREE.Float32BufferAttribute(roadUvs, 2));
    roadGeo.setIndex(roadIndices);

    const roadTex = createCanvasTexture(
      (c, s) => {
        c.fillStyle = '#1e293b';
        c.fillRect(0, 0, s, s);
        c.fillStyle = '#06b6d4';
        c.fillRect(0, 0, 10, s);
        c.fillRect(s - 10, 0, 10, s);
        c.fillStyle = '#e2e8f0';
        for (let y = 16; y < s; y += 64) {
          c.fillRect(s / 2 - 4, y, 8, 34);
        }
      },
      256,
      true,
      ctx.renderer,
      1,
    );
    const roadMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: roadTex, roughness: 0.65, metalness: 0.15 });
    const roadMesh = new THREE.Mesh(roadGeo, roadMat);
    roadMesh.receiveShadow = true;
    this.root.add(roadMesh);

    const pylonGeo = new THREE.BoxGeometry(0.35, 2.4, 0.35);
    const pylonMat = new THREE.MeshStandardMaterial({
      color: 0x06b6d4,
      emissive: 0x06b6d4,
      emissiveIntensity: 1.2,
      roughness: 0.25,
    });
    const pylonCount = 80;
    const pylons = new THREE.InstancedMesh(pylonGeo, pylonMat, pylonCount);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < pylonCount; i++) {
      const u = i / pylonCount;
      const p = this.curve.getPointAt(u);
      const tan = this.curve.getTangentAt(u).normalize();
      const right = new THREE.Vector3().crossVectors(tan, _up).normalize();
      const sideSign = i % 2 === 0 ? 1 : -1;
      dummy.position.set(p.x + right.x * sideSign * 6.3, 1.2, p.z + right.z * sideSign * 6.3);
      dummy.updateMatrix();
      pylons.setMatrixAt(i, dummy.matrix);
    }
    pylons.computeBoundingSphere();
    this.root.add(pylons);

    const bldgGeo = new THREE.BoxGeometry(6, 1, 6);
    const bldgMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.5, metalness: 0.5 });
    const bldgs = new THREE.InstancedMesh(bldgGeo, bldgMat, 36);
    for (let i = 0; i < 36; i++) {
      const a = (i / 36) * Math.PI * 2;
      const r = 82 + (i % 3) * 14;
      const h = 10 + (i % 5) * 6;
      dummy.position.set(Math.cos(a) * r, h / 2, Math.sin(a) * r);
      dummy.scale.set(1 + (i % 2) * 0.4, h, 1 + (i % 3) * 0.3);
      dummy.updateMatrix();
      bldgs.setMatrixAt(i, dummy.matrix);
    }
    bldgs.computeBoundingSphere();
    this.root.add(bldgs);

    // Oil slicks & turbo boost pads along the circuit
    const padSpecs: Array<{ t: number; offset: number; kind: 'boost' | 'oil' }> = [
      { t: 0.08, offset: -2.2, kind: 'boost' },
      { t: 0.19, offset: 1.8, kind: 'oil' },
      { t: 0.31, offset: 2.3, kind: 'boost' },
      { t: 0.44, offset: -1.6, kind: 'oil' },
      { t: 0.56, offset: 0, kind: 'boost' },
      { t: 0.69, offset: 2.2, kind: 'oil' },
      { t: 0.81, offset: -2.4, kind: 'boost' },
      { t: 0.91, offset: -1.2, kind: 'oil' },
    ];
    for (const ps of padSpecs) {
      this.curve.getPointAt(ps.t, _pt);
      this.curve.getTangentAt(ps.t, _tan).normalize();
      _side.crossVectors(_tan, _up).normalize();
      const mesh = new THREE.Mesh(
        ps.kind === 'boost' ? new THREE.BoxGeometry(2.2, 0.06, 3.6) : new THREE.CylinderGeometry(1.55, 1.55, 0.05, 16),
        new THREE.MeshStandardMaterial({
          color: ps.kind === 'boost' ? 0x22d3ee : 0x4c1d95,
          emissive: ps.kind === 'boost' ? 0x06b6d4 : 0x7e22ce,
          emissiveIntensity: ps.kind === 'boost' ? 1.1 : 0.45,
          roughness: ps.kind === 'boost' ? 0.25 : 0.08,
          metalness: ps.kind === 'boost' ? 0.3 : 0.75,
        }),
      );
      mesh.position.set(_pt.x + _side.x * ps.offset, 0.05, _pt.z + _side.z * ps.offset);
      mesh.rotation.y = Math.atan2(_tan.x, _tan.z);
      this.root.add(mesh);
      this.pads.push({ mesh, t: ps.t, laneOffset: ps.offset, kind: ps.kind });
    }

    this.car = buildDriftCar(0x06b6d4);
    this.root.add(this.car);
    this.carShadow = createContactShadowMesh(1.8, 0.5);
    this.root.add(this.carShadow);

    this.ghostCar = buildDriftCar(0xa855f7);
    this.ghostCar.traverse((c) => {
      const m = c as THREE.Mesh;
      if (m.material && !Array.isArray(m.material)) {
        m.material = m.material.clone();
        m.material.transparent = true;
        m.material.opacity = 0.35;
      }
    });
    this.ghostCar.visible = false;
    this.root.add(this.ghostCar);

    for (let i = 0; i < 7; i++) {
      const mesh = buildDriftCar(0xf43f5e);
      this.root.add(mesh);
      const baseLane = (i % 2 === 0 ? -1 : 1) * (1.8 + (i % 3) * 0.7);
      this.traffic.push({
        mesh,
        t: (0.14 + i * 0.13) % 1,
        laneOffset: baseLane,
        baseLane,
        speed: 14 + (i % 3) * 2.5,
        weaveFreq: 0.6 + (i % 3) * 0.35,
      });
    }

    this.particles = new ParticlePool(160, 0.16);
    this.root.add(this.particles.mesh);

    this.resetRun();
  }

  private resetRun(): void {
    this.trackT = 0;
    this.laneOffset = 0;
    this.lateralVel = 0;
    this.speed = 18;
    this.headingSlip = 0;
    this.nitro = 60;
    this.combo = 1;
    this.score = 0;
    this.timeRemaining = 55;
    this.laps = 0;
    this.heat = 1;
    this.spinTimer = 0;
    this.boostTimer = 0;
    this.ghostRecordTimer = 0;
    this.currentGhost = [];
    this.finished = false;
    this.ghostCar.visible = this.bestGhost.length > 5;
    this.positionCarOnTrack();
  }

  private positionCarOnTrack(): void {
    this.curve.getPointAt(this.trackT % 1, _pt);
    this.curve.getTangentAt(this.trackT % 1, _tan).normalize();
    _side.crossVectors(_tan, _up).normalize();
    this.car.position.set(_pt.x + _side.x * this.laneOffset, 0, _pt.z + _side.z * this.laneOffset);
    const baseYaw = Math.atan2(-_tan.x, -_tan.z);
    this.car.rotation.y = baseYaw + this.headingSlip + (this.spinTimer > 0 ? this.spinTimer * 12 : 0);
    this.carShadow.position.set(this.car.position.x, 0.025, this.car.position.z);
  }

  public start(): void {
    this.resetRun();
  }

  public handleKeyDown(): void {
    // continuous input polled in update
  }

  public update(dt: number, elapsed: number, phase: GamePhase): void {
    this.particles.update(dt);

    if (phase === 'title') {
      this.trackT = (this.trackT + (18 * dt) / this.trackLength) % 1;
      this.headingSlip = Math.sin(elapsed * 1.4) * 0.28;
      this.positionCarOnTrack();
      this.curve.getPointAt((this.trackT + 0.015) % 1, _pt);
      this.ctx.camera.position.set(
        this.car.position.x + Math.sin(elapsed * 0.4) * 8,
        4.2,
        this.car.position.z + Math.cos(elapsed * 0.4) * 8,
      );
      this.ctx.camera.lookAt(this.car.position.x, 0.9, this.car.position.z);
      return;
    }

    if (phase !== 'playing') return;

    this.timeRemaining = Math.max(0, this.timeRemaining - dt);
    if (this.timeRemaining <= 0 && !this.finished) {
      this.finished = true;
      if (this.currentGhost.length > 10 && this.score >= this.best) {
        this.bestGhost = [...this.currentGhost];
      }
      if (this.score > this.best) {
        this.best = this.score;
        this.ctx.onScoreUpdate?.(this.best);
      }
      this.ctx.onFinishRun(Math.round(this.score), this.heat >= 3 && this.score >= HEAT_QUOTAS[2], this.getHudSnapshot());
      return;
    }

    this.spinTimer = Math.max(0, this.spinTimer - dt);
    this.boostTimer = Math.max(0, this.boostTimer - dt);

    const steerLeft = this.ctx.input.isDown('KeyA') || this.ctx.input.isDown('ArrowLeft');
    const steerRight = this.ctx.input.isDown('KeyD') || this.ctx.input.isDown('ArrowRight');
    const throttle = this.ctx.input.isDown('KeyW') || this.ctx.input.isDown('ArrowUp');
    const brake = this.ctx.input.isDown('KeyS') || this.ctx.input.isDown('ArrowDown');
    const driftHeld = this.ctx.input.isDown('Space') || this.ctx.input.isDown('ShiftLeft');

    const steerDir = this.spinTimer > 0 ? 0 : (steerRight ? 1 : 0) - (steerLeft ? 1 : 0);

    const heatSpeedBonus = (this.heat - 1) * 4;
    const usingNitro = (driftHeld && steerDir === 0 && this.nitro > 5) || this.boostTimer > 0;
    const maxSpeed = (usingNitro ? 46 : throttle ? 36 : 25) + heatSpeedBonus;
    const accel = this.spinTimer > 0 ? -18 : usingNitro ? 30 : throttle ? 17 : brake ? -24 : 5;
    this.speed = THREE.MathUtils.clamp(this.speed + accel * dt, 10, maxSpeed);
    if (driftHeld && steerDir === 0 && this.nitro > 5) {
      this.nitro = Math.max(0, this.nitro - 25 * dt);
    }

    const drifting = (driftHeld && steerDir !== 0) || Math.abs(this.headingSlip) > 0.25;
    const targetSlip = steerDir * (drifting ? -0.6 : -0.22);
    this.headingSlip = THREE.MathUtils.damp(this.headingSlip, targetSlip, drifting ? 7 : 10, dt);

    const targetLatVel = steerDir * (drifting ? 12.2 : 8.8);
    this.lateralVel = THREE.MathUtils.damp(this.lateralVel, targetLatVel, 9, dt);
    this.laneOffset += this.lateralVel * dt;

    if (Math.abs(this.laneOffset) > 4.6) {
      this.laneOffset = THREE.MathUtils.clamp(this.laneOffset, -4.6, 4.6);
      this.speed = Math.max(10, this.speed * 0.92);
      this.combo = 1;
    }

    const prevT = this.trackT;
    this.trackT = (this.trackT + (this.speed * dt) / this.trackLength) % 1;
    if (this.trackT < prevT) {
      this.laps++;
      this.score += 450;
      this.timeRemaining = Math.min(85, this.timeRemaining + 10);
      this.ctx.audio.pickup();
    }

    const driftRes = stepDriftScoring({
      speed: this.speed,
      slipAngleRad: this.headingSlip,
      drifting: Math.abs(this.headingSlip) > 0.16 && steerDir !== 0 && this.spinTimer <= 0,
      combo: this.combo,
      dt,
    });
    this.score += driftRes.pointsDelta + this.speed * dt * 0.55;
    this.combo = driftRes.nextCombo;
    this.nitro = Math.min(100, this.nitro + driftRes.nitroGain);

    // Check Heat championship advancement
    if (this.heat < 3 && this.score >= HEAT_QUOTAS[this.heat - 1]) {
      this.heat++;
      this.timeRemaining = Math.min(85, this.timeRemaining + 18);
      this.ctx.audio.victory();
      this.particles.burst(this.car.position.x, 1.2, this.car.position.z, 18, 0x22d3ee, 8, 1.2);
    } else if (this.heat === 3 && this.score >= HEAT_QUOTAS[2] && !this.finished) {
      this.finished = true;
      this.best = Math.max(this.best, Math.round(this.score));
      this.ctx.onScoreUpdate?.(this.best);
      this.ctx.audio.victory();
      this.ctx.onFinishRun(Math.round(this.score), true, this.getHudSnapshot());
      return;
    }

    if (driftRes.pointsDelta > 0 && Math.random() < 0.4) {
      this.particles.burst(this.car.position.x, 0.2, this.car.position.z, 2, 0x06b6d4, 3.5, 0.75, 4);
    }

    this.positionCarOnTrack();

    // Oil & boost pads
    for (const pad of this.pads) {
      if (this.car.position.distanceTo(pad.mesh.position) < 2.2) {
        if (pad.kind === 'boost' && this.boostTimer <= 0.1) {
          this.boostTimer = 1.4;
          this.nitro = Math.min(100, this.nitro + 25);
          this.score += 75;
          this.ctx.audio.jump();
          this.particles.burst(this.car.position.x, 0.4, this.car.position.z, 10, 0x22d3ee, 6, 0.9);
        } else if (pad.kind === 'oil' && this.spinTimer <= 0.1) {
          this.spinTimer = 0.75;
          this.combo = 1;
          this.speed = Math.max(10, this.speed * 0.7);
          this.ctx.audio.hit();
          this.particles.burst(this.car.position.x, 0.4, this.car.position.z, 10, 0xa855f7, 6, 0.9);
        }
      }
    }

    // Rival traffic scaling with Heat
    const activeTrafficCount = Math.min(this.traffic.length, 4 + this.heat);
    for (let i = 0; i < this.traffic.length; i++) {
      const tr = this.traffic[i];
      if (i >= activeTrafficCount) {
        tr.mesh.visible = false;
        continue;
      }
      tr.mesh.visible = true;
      const heatTrafficFactor = 1 + (this.heat - 1) * 0.22;
      tr.t = (tr.t + (tr.speed * heatTrafficFactor * dt) / this.trackLength) % 1;
      if (this.heat >= 2) {
        tr.laneOffset = tr.baseLane + Math.sin(elapsed * tr.weaveFreq + i) * 1.4;
      }
      this.curve.getPointAt(tr.t, _pt);
      this.curve.getTangentAt(tr.t, _tan).normalize();
      _side.crossVectors(_tan, _up).normalize();
      tr.mesh.position.set(_pt.x + _side.x * tr.laneOffset, 0, _pt.z + _side.z * tr.laneOffset);
      tr.mesh.rotation.y = Math.atan2(-_tan.x, -_tan.z);

      const dist = tr.mesh.position.distanceTo(this.car.position);
      if (dist < 2.2) {
        this.speed = Math.max(10, this.speed * 0.62);
        this.combo = 1;
        this.laneOffset += this.laneOffset > tr.laneOffset ? 1.6 : -1.6;
        this.ctx.audio.hit();
        this.particles.burst(this.car.position.x, 0.7, this.car.position.z, 10, 0xf43f5e, 7, 1);
      } else if (dist < 3.6) {
        this.score += 45 * dt;
      }
    }

    this.ghostRecordTimer += dt;
    if (this.ghostRecordTimer >= 0.15) {
      this.ghostRecordTimer = 0;
      this.currentGhost.push({ t: this.trackT, offset: this.laneOffset, yaw: this.car.rotation.y });
    }
    if (this.bestGhost.length > 5) {
      const idx = Math.floor((elapsed / 0.15)) % this.bestGhost.length;
      const g = this.bestGhost[idx];
      this.curve.getPointAt(g.t % 1, _pt);
      this.curve.getTangentAt(g.t % 1, _tan).normalize();
      _side.crossVectors(_tan, _up).normalize();
      this.ghostCar.position.set(_pt.x + _side.x * g.offset, 0, _pt.z + _side.z * g.offset);
      this.ghostCar.rotation.y = g.yaw;
    }

    this.curve.getPointAt(this.trackT % 1, _pt);
    this.curve.getTangentAt(this.trackT % 1, _tan).normalize();
    _camGoal.copy(this.car.position).addScaledVector(_tan, -8.5);
    _camGoal.y = 3.8;
    this.ctx.camera.position.x = THREE.MathUtils.damp(this.ctx.camera.position.x, _camGoal.x, 8, dt);
    this.ctx.camera.position.y = THREE.MathUtils.damp(this.ctx.camera.position.y, _camGoal.y, 8, dt);
    this.ctx.camera.position.z = THREE.MathUtils.damp(this.ctx.camera.position.z, _camGoal.z, 8, dt);
    this.ctx.camera.lookAt(this.car.position.x + _tan.x * 6, 1.1, this.car.position.z + _tan.z * 6);
    this.ctx.camera.fov = THREE.MathUtils.damp(this.ctx.camera.fov, 60 + (this.speed - 14) * 0.65, 6, dt);
    this.ctx.camera.updateProjectionMatrix();
  }

  public getHudSnapshot(): HudSnapshot {
    const kmh = Math.round(this.speed * 5.2);
    const goal = HEAT_QUOTAS[this.heat - 1];
    return {
      score: Math.round(this.score),
      best: Math.round(this.best),
      primaryLabel: `Heat ${this.heat}/3`,
      primaryValue: `${Math.round(this.score)} / ${goal}`,
      secondaryLabel: 'Speed',
      secondaryValue: `${kmh} km/h`,
      tertiaryLabel: 'Time',
      tertiaryValue: `${Math.ceil(this.timeRemaining)}s`,
      energyPct: Math.round(this.nitro),
      statusBanner: this.spinTimer > 0 ? 'OIL SLICK SPINOUT!' : this.boostTimer > 0 ? 'TURBO BOOST!' : `Drift x${this.combo.toFixed(1)} · Lap ${this.laps + 1}`,
      summaryMetrics: [
        { label: 'Drift Score', value: `${Math.round(this.score)}` },
        { label: 'Heat Reached', value: `${this.heat}/3` },
        { label: 'Best Score', value: `${Math.round(Math.max(this.best, this.score))}` },
      ],
    };
  }

  public dispose(): void {
    this.ctx.camera.fov = 55;
    this.ctx.camera.updateProjectionMatrix();
    this.ctx.scene.remove(this.root);
    disposeObject3D(this.root);
  }
}
