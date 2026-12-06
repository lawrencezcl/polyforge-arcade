import * as THREE from 'three';
import type { GameContext, GamePhase, HudSnapshot, IGameModule } from '../types';
import {
  buildCrashDummy,
  createContactShadowMesh,
  createGridFloorTexture,
  createThreePointRig,
  disposeObject3D,
  ParticlePool,
} from '../shared/threeHelpers';
import { CRASH_BAY_SPECS, computeCrashImpactScore, type CrashReplayEvent } from '../shared/rules';

type ToolKind = 'spring' | 'bomb' | 'fan' | 'bumper';

interface PlacedTool {
  kind: ToolKind;
  mesh: THREE.Group;
  x: number;
  z: number;
  triggered: boolean;
}

interface DynamicBlock {
  mesh: THREE.Mesh;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  w: number;
  h: number;
  d: number;
  isTarget: boolean;
  hit: boolean;
  disturbed: boolean;
}

interface StaticBarrier {
  mesh: THREE.Mesh;
  x: number;
  y: number;
  z: number;
  hw: number;
  hh: number;
  hd: number;
  isMoving: boolean;
  baseZ: number;
  phase: number;
}

const _raycaster = new THREE.Raycaster();
const _ndc = new THREE.Vector2();
const _floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const _hitPt = new THREE.Vector3();

export class CrashLabGame implements IGameModule {
  public readonly id = 'crash-lab' as const;
  private ctx!: GameContext;
  private root = new THREE.Group();
  private particles!: ParticlePool;

  private dummy!: THREE.Group;
  private dummyShadow!: THREE.Mesh;
  private dummyPos = new THREE.Vector3(-8, 0.85, 0);
  private dummyVel = new THREE.Vector3(0, 0, 0);
  private dummyRot = new THREE.Vector3(0, 0, 0);
  private dummyAngVel = new THREE.Vector3(0, 0, 0);

  private placedTools: PlacedTool[] = [];
  private blocks: DynamicBlock[] = [];
  private barriers: StaticBarrier[] = [];
  private replayLog: CrashReplayEvent[] = [];

  private selectedTool: ToolKind = 'spring';
  private toolBudget = 4;
  private launched = false;
  private launchElapsed = 0;
  private hitstopTimer = 0;
  private trauma = 0;
  private score = 0;
  private totalScore = 0;
  private best = 0;
  private combo = 1;
  private targetsHit = 0;
  private totalTargets = 0;
  private bayIdx = 0;
  private finished = false;
  private statusNote = 'Click Floor to Place Tools';

  public mount(ctx: GameContext): void {
    this.ctx = ctx;
    this.best = ctx.bestScore;
    ctx.scene.background = new THREE.Color(0x111827);
    ctx.scene.fog = new THREE.Fog(0x111827, 26, 65);
    ctx.scene.add(this.root);

    createThreePointRig(ctx.scene, {
      skyColor: 0xfde68a,
      groundColor: 0x1e293b,
      keyColor: 0xfff7ed,
      shadowBounds: 20,
      keyPos: [12, 20, 14],
    });

    const floorTex = createGridFloorTexture('#1e293b', '#334155', '#f59e0b', ctx.renderer, 10);
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: floorTex,
      roughness: 0.75,
      metalness: 0.15,
    });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(38, 26), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.root.add(floor);

    const wallMat = new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.65, metalness: 0.4 });
    const railMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.35, metalness: 0.5 });

    const backWall = new THREE.Mesh(new THREE.BoxGeometry(38, 5, 0.8), wallMat);
    backWall.position.set(0, 2.5, -13);
    backWall.receiveShadow = true;
    this.root.add(backWall);

    const stripe = new THREE.Mesh(new THREE.BoxGeometry(37.6, 0.28, 0.85), railMat);
    stripe.position.set(0, 1.2, -13);
    this.root.add(stripe);

    const rampBase = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.7, 2.8), wallMat);
    rampBase.position.set(-8.5, 0.35, 0);
    rampBase.castShadow = true;
    this.root.add(rampBase);

    const pad = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.2, 0.25, 18), railMat);
    pad.position.set(-8.2, 0.82, 0);
    this.root.add(pad);

    this.dummy = buildCrashDummy(0xf59e0b);
    this.dummy.rotation.y = Math.PI / 2;
    this.root.add(this.dummy);
    this.dummyShadow = createContactShadowMesh(0.9, 0.45);
    this.root.add(this.dummyShadow);

    this.particles = new ParticlePool(160, 0.18);
    this.root.add(this.particles.mesh);

    this.resetStage();
  }

  private buildToolMesh(kind: ToolKind): THREE.Group {
    const g = new THREE.Group();
    const metal = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.35, metalness: 0.75 });
    if (kind === 'spring') {
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.05, 0.22, 16), metal);
      base.position.y = 0.11;
      const top = new THREE.Mesh(
        new THREE.CylinderGeometry(0.85, 0.85, 0.18, 16),
        new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.3, metalness: 0.4 }),
      );
      top.position.y = 0.42;
      const coil = new THREE.Mesh(
        new THREE.TorusGeometry(0.45, 0.09, 8, 16),
        new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.2, metalness: 0.85 }),
      );
      coil.rotation.x = Math.PI / 2;
      coil.position.y = 0.26;
      g.add(base, coil, top);
    } else if (kind === 'bomb') {
      const body = new THREE.Mesh(
        new THREE.SphereGeometry(0.68, 16, 14),
        new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.35, metalness: 0.65 }),
      );
      body.position.y = 0.68;
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 0.22, 12), metal);
      cap.position.y = 1.34;
      const core = new THREE.Mesh(
        new THREE.TorusGeometry(0.58, 0.08, 8, 18),
        new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 1.4 }),
      );
      core.rotation.x = Math.PI / 2;
      core.position.y = 0.68;
      g.add(body, cap, core);
    } else if (kind === 'fan') {
      const frame = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.5, 0.6), metal);
      frame.position.y = 0.75;
      const rotor = new THREE.Mesh(
        new THREE.BoxGeometry(1.15, 0.22, 0.72),
        new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.3, metalness: 0.5 }),
      );
      rotor.position.y = 0.75;
      rotor.name = 'rotor';
      g.add(frame, rotor);
    } else {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.4, 0.7, 12), metal);
      post.position.y = 0.35;
      const ring = new THREE.Mesh(
        new THREE.CylinderGeometry(0.95, 0.95, 0.42, 18),
        new THREE.MeshStandardMaterial({ color: 0xec4899, roughness: 0.25, metalness: 0.3 }),
      );
      ring.position.y = 0.85;
      g.add(post, ring);
    }
    return g;
  }

  private resetStage(): void {
    for (const t of this.placedTools) {
      this.root.remove(t.mesh);
      disposeObject3D(t.mesh);
    }
    this.placedTools = [];

    for (const b of this.blocks) {
      this.root.remove(b.mesh);
      b.mesh.geometry.dispose();
    }
    this.blocks = [];

    for (const bar of this.barriers) {
      this.root.remove(bar.mesh);
      bar.mesh.geometry.dispose();
    }
    this.barriers = [];
    this.replayLog = [];

    const spec = CRASH_BAY_SPECS[this.bayIdx];
    this.launched = false;
    this.launchElapsed = 0;
    this.finished = false;
    this.score = 0;
    this.combo = 1;
    this.targetsHit = 0;
    this.toolBudget = spec.budget;
    this.hitstopTimer = 0;
    this.trauma = 0;
    this.statusNote = spec.shieldWall
      ? `${spec.name}: Arcade Over/Around Blast Shield`
      : `${spec.name}: Click Floor to Place Tools`;

    this.dummyPos.set(-8.2, 0.94, 0);
    this.dummyVel.set(0, 0, 0);
    this.dummyRot.set(0, Math.PI / 2, 0);
    this.dummyAngVel.set(0, 0, 0);
    this.dummy.position.copy(this.dummyPos);
    this.dummy.rotation.set(this.dummyRot.x, this.dummyRot.y, this.dummyRot.z);

    // Armored concrete shield wall (Bays 2-4)
    if (spec.shieldWall) {
      const shieldGeo = new THREE.BoxGeometry(0.9, 3.2, 5.2);
      const shieldMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.4, metalness: 0.7 });
      const shield = new THREE.Mesh(shieldGeo, shieldMat);
      const sx = spec.baseX - 3.6;
      shield.position.set(sx, 1.6, 0);
      shield.castShadow = true;
      shield.receiveShadow = true;
      this.root.add(shield);
      this.barriers.push({ mesh: shield, x: sx, y: 1.6, z: 0, hw: 0.55, hh: 1.65, hd: 2.65, isMoving: false, baseZ: 0, phase: 0 });
    }

    // Moving security patrol drone shield (Bays 3-4)
    if (spec.movingBlocker) {
      const droneGeo = new THREE.BoxGeometry(0.85, 2.5, 2.2);
      const droneMat = new THREE.MeshStandardMaterial({
        color: 0xef4444,
        emissive: 0x7f1d1d,
        emissiveIntensity: 0.7,
        roughness: 0.3,
        metalness: 0.6,
      });
      const drone = new THREE.Mesh(droneGeo, droneMat);
      const dx = 1.6;
      drone.position.set(dx, 1.4, 0);
      drone.castShadow = true;
      this.root.add(drone);
      this.barriers.push({ mesh: drone, x: dx, y: 1.4, z: 0, hw: 0.5, hh: 1.35, hd: 1.15, isMoving: true, baseZ: 0, phase: 0 });
    }

    const crateGeo = new THREE.BoxGeometry(1.15, 1.15, 1.15);
    const crateMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.75, metalness: 0.08 });
    const targetMat = new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0x991b1b,
      emissiveIntensity: 0.45,
      roughness: 0.35,
      metalness: 0.25,
    });

    let tCount = 0;
    for (let r = 0; r < spec.rows; r++) {
      for (let c = 0; c < spec.cols; c++) {
        const isTarget = r === spec.rows - 1 || (r === 1 && c === 1) || (this.bayIdx >= 2 && r === 2 && c === spec.cols - 1);
        const mesh = new THREE.Mesh(crateGeo.clone(), isTarget ? targetMat.clone() : crateMat.clone());
        const x = spec.baseX + c * 1.3;
        const y = 0.58 + r * 1.18;
        const z = (c - (spec.cols - 1) / 2) * 1.35;
        mesh.position.set(x, y, z);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        this.root.add(mesh);
        if (isTarget) tCount++;
        this.blocks.push({
          mesh,
          x,
          y,
          z,
          vx: 0,
          vy: 0,
          vz: 0,
          rx: 0,
          ry: 0,
          rz: 0,
          w: 1.15,
          h: 1.15,
          d: 1.15,
          isTarget,
          hit: false,
          disturbed: false,
        });
      }
    }
    this.totalTargets = tCount;

    if (this.bayIdx === 0) {
      this.placeToolAt('spring', -2.5, 0, true);
    }
  }

  private placeToolAt(kind: ToolKind, x: number, z: number, freeStarter = false): boolean {
    if (this.launched) return false;
    if (!freeStarter && this.toolBudget <= 0) return false;
    const clampedX = THREE.MathUtils.clamp(x, -5.5, 11);
    const clampedZ = THREE.MathUtils.clamp(z, -9, 9);
    const mesh = this.buildToolMesh(kind);
    mesh.position.set(clampedX, 0, clampedZ);
    this.root.add(mesh);
    this.placedTools.push({ kind, mesh, x: clampedX, z: clampedZ, triggered: false });
    if (!freeStarter) {
      this.toolBudget--;
      this.ctx.audio.build();
      this.particles.burst(clampedX, 0.5, clampedZ, 8, 0xf59e0b, 4, 0.8);
    }
    return true;
  }

  public start(): void {
    this.bayIdx = 0;
    this.totalScore = 0;
    this.resetStage();
  }

  public handleKeyDown(code: string): void {
    if (code === 'Digit1') this.selectTool('spring');
    else if (code === 'Digit2') this.selectTool('bomb');
    else if (code === 'Digit3') this.selectTool('fan');
    else if (code === 'Digit4') this.selectTool('bumper');
    else if (code === 'Space' || code === 'Enter') this.handleAction('launch');
    else if (code === 'KeyR') this.resetStage();
  }

  public selectTool(toolId: string): void {
    if (toolId === 'spring' || toolId === 'bomb' || toolId === 'fan' || toolId === 'bumper') {
      this.selectedTool = toolId;
      this.ctx.audio.click();
    }
  }

  public handleAction(actionId: string): void {
    if (actionId === 'launch') {
      if (!this.launched) {
        this.launched = true;
        this.launchElapsed = 0;
        this.dummyVel.set(14.5, 9.2, 0);
        this.dummyAngVel.set(2.5, 1.5, -5.5);
        this.replayLog.push({
          t: 0,
          type: 'impulse',
          entityId: 'dummy',
          impulse: this.dummyVel.length(),
        });
        this.ctx.audio.jump();
        this.particles.burst(this.dummyPos.x, 1.0, this.dummyPos.z, 14, 0xf59e0b, 7, 1.1);
      }
    } else if (actionId === 'quick-place') {
      const rx = -1.5 + Math.random() * 5.2;
      const rz = (Math.random() - 0.5) * 4;
      this.placeToolAt(this.selectedTool, rx, rz);
    } else if (actionId === 'reset') {
      this.resetStage();
    }
  }

  public handlePointerDown(ndcX: number, ndcY: number): void {
    if (this.launched) return;
    _ndc.set(ndcX, ndcY);
    _raycaster.setFromCamera(_ndc, this.ctx.camera);
    if (_raycaster.ray.intersectPlane(_floorPlane, _hitPt)) {
      this.placeToolAt(this.selectedTool, _hitPt.x, _hitPt.z);
    }
  }

  public update(dt: number, elapsed: number, phase: GamePhase): void {
    this.particles.update(dt);

    for (const t of this.placedTools) {
      if (t.kind === 'fan') {
        const rotor = t.mesh.getObjectByName('rotor');
        if (rotor) rotor.rotation.z += dt * 12;
      }
    }

    for (const bar of this.barriers) {
      if (bar.isMoving) {
        bar.z = bar.baseZ + Math.sin(elapsed * (2.2 + this.bayIdx * 0.45) + bar.phase) * 4.5;
        bar.mesh.position.z = bar.z;
      }
    }

    if (phase === 'title') {
      const angle = elapsed * 0.25;
      this.ctx.camera.position.set(Math.sin(angle) * 18, 9.5, Math.cos(angle) * 18);
      this.ctx.camera.lookAt(0, 2.2, 0);
      this.dummy.position.y = 0.94 + Math.sin(elapsed * 2.4) * 0.12;
      return;
    }

    if (phase !== 'playing') return;

    this.trauma = Math.max(0, this.trauma - dt * 1.8);

    if (this.hitstopTimer > 0) {
      this.hitstopTimer -= dt;
    } else if (this.launched) {
      this.launchElapsed += dt;
      this.dummyVel.y -= 20 * dt;
      this.dummyPos.addScaledVector(this.dummyVel, dt);
      this.dummyRot.addScaledVector(this.dummyAngVel, dt);

      if (this.dummyPos.y < 0.45) {
        this.dummyPos.y = 0.45;
        if (this.dummyVel.y < -3) {
          this.ctx.audio.land();
          this.particles.burst(this.dummyPos.x, 0.2, this.dummyPos.z, 6, 0x94a3b8, 3, 0.7);
        }
        this.dummyVel.y = Math.abs(this.dummyVel.y) * 0.45;
        this.dummyVel.x *= 0.88;
        this.dummyVel.z *= 0.88;
        this.dummyAngVel.multiplyScalar(0.82);
      }

      if (this.dummyPos.x > 16 || this.dummyPos.x < -16) {
        this.dummyVel.x *= -0.6;
        this.dummyPos.x = THREE.MathUtils.clamp(this.dummyPos.x, -16, 16);
      }
      if (this.dummyPos.z > 11 || this.dummyPos.z < -11) {
        this.dummyVel.z *= -0.6;
        this.dummyPos.z = THREE.MathUtils.clamp(this.dummyPos.z, -11, 11);
      }

      // Shield walls & moving drone collision
      for (const bar of this.barriers) {
        if (
          Math.abs(this.dummyPos.x - bar.x) < bar.hw + 0.5 &&
          Math.abs(this.dummyPos.y - bar.y) < bar.hh + 0.5 &&
          Math.abs(this.dummyPos.z - bar.z) < bar.hd + 0.5
        ) {
          this.dummyVel.x = -Math.abs(this.dummyVel.x) * 0.65 - 2;
          this.dummyPos.x = bar.x - bar.hw - 0.55;
          this.trauma = Math.min(1, this.trauma + 0.35);
          this.ctx.audio.hit();
          this.particles.burst(this.dummyPos.x, this.dummyPos.y, this.dummyPos.z, 10, 0x94a3b8, 6, 0.9);
        }
      }

      // Placed tools
      for (const tool of this.placedTools) {
        const dx = this.dummyPos.x - tool.x;
        const dz = this.dummyPos.z - tool.z;
        const distSq = dx * dx + dz * dz;
        if (tool.kind === 'fan' && distSq < 12) {
          this.dummyVel.x += 22 * dt;
          this.dummyVel.y += 14 * dt;
        }
        if (distSq < 2.25 && this.dummyPos.y < 2.1 && !tool.triggered) {
          tool.triggered = true;
          if (tool.kind === 'spring') {
            this.dummyVel.y = 14.5;
            this.dummyVel.x += 6.2;
            this.score += 120;
            this.ctx.audio.jump();
            this.particles.burst(tool.x, 0.6, tool.z, 12, 0x22c55e, 6, 1);
          } else if (tool.kind === 'bomb') {
            this.dummyVel.y = 14.5;
            this.dummyVel.x += 9.5;
            this.trauma = Math.min(1, this.trauma + 0.75);
            this.hitstopTimer = 0.05;
            this.score += 220;
            this.ctx.audio.explosion();
            this.particles.burst(tool.x, 0.8, tool.z, 26, 0xef4444, 11, 1.4);
            tool.mesh.visible = false;
            for (const b of this.blocks) {
              const bdx = b.x - tool.x;
              const bdz = b.z - tool.z;
              const bd = Math.hypot(bdx, bdz) || 0.1;
              if (bd < 7.8) {
                b.disturbed = true;
                const force = (1 - bd / 7.8) * 19;
                b.vx += (bdx / bd) * force;
                b.vy += force * 0.7;
                b.vz += (bdz / bd) * force;
              }
            }
          } else if (tool.kind === 'bumper') {
            this.dummyVel.x = Math.abs(this.dummyVel.x) + 8;
            this.dummyVel.y = 9;
            this.dummyVel.z += (this.dummyPos.z >= 0 ? -1 : 1) * 4;
            this.score += 150;
            this.ctx.audio.hit();
            this.particles.burst(tool.x, 0.9, tool.z, 12, 0xec4899, 7, 1);
          }
        }
      }

      // Dummy vs blocks + block chain collapse
      for (const b of this.blocks) {
        const dx = b.x - this.dummyPos.x;
        const dy = b.y - this.dummyPos.y;
        const dz = b.z - this.dummyPos.z;
        const dist = Math.hypot(dx, dy, dz);
        if (dist < 1.45) {
          b.disturbed = true;
          const speed = this.dummyVel.length();
          const push = Math.max(5.5, speed * 0.88);
          const nx = dx / (dist || 0.01);
          const ny = Math.max(0.25, dy / (dist || 0.01));
          const nz = dz / (dist || 0.01);
          b.vx += nx * push;
          b.vy += ny * push;
          b.vz += nz * push;
          this.dummyVel.multiplyScalar(0.84);

          for (const other of this.blocks) {
            if (!other.disturbed && Math.hypot(other.x - b.x, other.z - b.z) < 2.15) {
              other.disturbed = true;
              other.vx += nx * push * 0.5;
              other.vz += nz * push * 0.5;
            }
          }
        }

        if (!b.disturbed) continue;

        b.vy -= 20 * dt;
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.z += b.vz * dt;
        if (b.y < 0.58) {
          b.y = 0.58;
          b.vy = Math.abs(b.vy) * 0.3;
          b.vx *= 0.85;
          b.vz *= 0.85;
        }
        b.rx += b.vz * dt * 0.8;
        b.rz -= b.vx * dt * 0.8;
        b.mesh.position.set(b.x, b.y, b.z);
        b.mesh.rotation.set(b.rx, b.ry, b.rz);

        if (!b.hit && Math.hypot(b.vx, b.vz) > 2.2) {
          b.hit = true;
          if (b.isTarget) this.targetsHit++;
          this.combo = Math.min(5, this.combo + 0.5);
          const pts = computeCrashImpactScore(Math.hypot(b.vx, b.vy, b.vz), this.combo, b.isTarget);
          this.score += pts;
          this.trauma = Math.min(1, this.trauma + (b.isTarget ? 0.45 : 0.15));
          if (b.isTarget) this.hitstopTimer = 0.03;
          this.ctx.audio.hit();
          this.particles.burst(b.x, b.y, b.z, b.isTarget ? 14 : 6, b.isTarget ? 0xef4444 : 0xf59e0b, 6, 0.9);
        }
      }

      this.dummy.position.copy(this.dummyPos);
      this.dummy.rotation.set(this.dummyRot.x, this.dummyRot.y, this.dummyRot.z);

      const spec = CRASH_BAY_SPECS[this.bayIdx];
      const reqTargets = Math.max(1, Math.ceil(this.totalTargets * spec.requiredRatio));

      if (
        !this.finished &&
        (this.launchElapsed > 6.5 || (this.launchElapsed > 2.4 && this.dummyVel.lengthSq() < 0.35))
      ) {
        const wonBay = this.targetsHit >= reqTargets;
        this.totalScore += this.score;
        if (this.totalScore > this.best) {
          this.best = this.totalScore;
          this.ctx.onScoreUpdate?.(this.best);
        }
        if (wonBay && this.bayIdx + 1 < CRASH_BAY_SPECS.length) {
          this.bayIdx++;
          this.ctx.audio.victory();
          this.resetStage();
          return;
        }
        this.finished = true;
        this.ctx.onFinishRun(Math.round(this.totalScore), wonBay, this.getHudSnapshot());
      }
    }

    this.dummyShadow.position.set(this.dummyPos.x, 0.015, this.dummyPos.z);
    const sScale = Math.max(0.35, 1 - this.dummyPos.y * 0.08);
    this.dummyShadow.scale.setScalar(sScale);

    const targetCamX = this.launched ? THREE.MathUtils.clamp(this.dummyPos.x * 0.45, -4, 7) : 0;
    const shake = this.trauma * this.trauma * 0.45;
    this.ctx.camera.position.x = THREE.MathUtils.damp(this.ctx.camera.position.x, targetCamX, 5, dt) + (Math.random() - 0.5) * shake;
    this.ctx.camera.position.y = THREE.MathUtils.damp(this.ctx.camera.position.y, 10.5, 5, dt) + (Math.random() - 0.5) * shake;
    this.ctx.camera.position.z = THREE.MathUtils.damp(this.ctx.camera.position.z, 17.5, 5, dt);
    this.ctx.camera.lookAt(targetCamX * 0.6, 1.8, 0);
  }

  public getHudSnapshot(): HudSnapshot {
    const spec = CRASH_BAY_SPECS[this.bayIdx];
    const reqTargets = Math.max(1, Math.ceil(this.totalTargets * spec.requiredRatio));
    const displayScore = Math.round(this.totalScore + this.score);
    return {
      score: displayScore,
      best: Math.round(this.best),
      primaryLabel: 'Bay',
      primaryValue: `${this.bayIdx + 1}/${CRASH_BAY_SPECS.length}`,
      secondaryLabel: 'Targets',
      secondaryValue: `${this.targetsHit}/${reqTargets} (Need ${reqTargets})`,
      tertiaryLabel: 'Tools Left',
      tertiaryValue: `${this.toolBudget}`,
      statusBanner: this.launched ? `Combo x${this.combo.toFixed(1)}` : this.statusNote,
      summaryMetrics: [
        { label: 'Total Score', value: `${displayScore}` },
        { label: 'Bay Cleared', value: `${this.bayIdx + 1}/${CRASH_BAY_SPECS.length}` },
        { label: 'Targets Hit', value: `${this.targetsHit}/${this.totalTargets}` },
      ],
      tools: [
        { id: 'spring', label: 'Spring Pad', keyHint: '1', badgeText: 'Bounce', roleHint: 'Vault Shields', active: this.selectedTool === 'spring' },
        { id: 'bomb', label: 'Blast Charge', keyHint: '2', badgeText: 'Blast', roleHint: 'Radial Shockwave', active: this.selectedTool === 'bomb' },
        { id: 'fan', label: 'Aero Fan', keyHint: '3', badgeText: 'Lift', roleHint: 'Sustained Tailwind', active: this.selectedTool === 'fan' },
        { id: 'bumper', label: 'Pin Bumper', keyHint: '4', badgeText: 'Ricochet', roleHint: 'Bank Around Shield', active: this.selectedTool === 'bumper' },
      ],
      actions: [
        { id: 'quick-place', label: 'Auto Place', primary: false, disabled: this.launched || this.toolBudget <= 0 },
        { id: 'launch', label: this.launched ? 'Running...' : 'Launch Dummy', keyHint: 'Space', primary: true, disabled: this.launched },
      ],
    };
  }

  public dispose(): void {
    this.ctx.scene.remove(this.root);
    disposeObject3D(this.root);
  }
}
