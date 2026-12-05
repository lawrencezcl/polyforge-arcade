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
import { computeCrashImpactScore, type CrashReplayEvent } from '../shared/rules';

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
  private replayLog: CrashReplayEvent[] = [];

  private selectedTool: ToolKind = 'spring';
  private toolBudget = 5;
  private launched = false;
  private launchElapsed = 0;
  private hitstopTimer = 0;
  private trauma = 0;
  private score = 0;
  private best = 0;
  private combo = 1;
  private targetsHit = 0;
  private totalTargets = 0;
  private challengeIdx = 1;
  private finished = false;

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

    // Chamber floor with industrial grid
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

    // Chamber back & side safety rails
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.65, metalness: 0.4 });
    const railMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.35, metalness: 0.5 });

    const backWall = new THREE.Mesh(new THREE.BoxGeometry(38, 5, 0.8), wallMat);
    backWall.position.set(0, 2.5, -13);
    backWall.receiveShadow = true;
    this.root.add(backWall);

    const stripe = new THREE.Mesh(new THREE.BoxGeometry(37.6, 0.28, 0.85), railMat);
    stripe.position.set(0, 1.2, -13);
    this.root.add(stripe);

    // Launch catapult ramp on the left
    const rampBase = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.7, 2.8), wallMat);
    rampBase.position.set(-8.5, 0.35, 0);
    rampBase.castShadow = true;
    this.root.add(rampBase);

    const pad = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.2, 0.25, 18), railMat);
    pad.position.set(-8.2, 0.82, 0);
    this.root.add(pad);

    // Dummy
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
    // Clear old placed tools & blocks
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
    this.replayLog = [];

    this.launched = false;
    this.launchElapsed = 0;
    this.finished = false;
    this.score = 0;
    this.combo = 1;
    this.targetsHit = 0;
    this.toolBudget = 5;
    this.hitstopTimer = 0;
    this.trauma = 0;

    this.dummyPos.set(-8.2, 0.94, 0);
    this.dummyVel.set(0, 0, 0);
    this.dummyRot.set(0, Math.PI / 2, 0);
    this.dummyAngVel.set(0, 0, 0);
    this.dummy.position.copy(this.dummyPos);
    this.dummy.rotation.set(this.dummyRot.x, this.dummyRot.y, this.dummyRot.z);

    // Spawn destructible target stack on the right
    const crateGeo = new THREE.BoxGeometry(1.15, 1.15, 1.15);
    const crateMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.75, metalness: 0.08 });
    const targetMat = new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0x991b1b,
      emissiveIntensity: 0.45,
      roughness: 0.35,
      metalness: 0.25,
    });

    const cols = 3;
    const rows = 3 + (this.challengeIdx % 2);
    const baseX = 5.5 + (this.challengeIdx % 3) * 1.2;
    let tCount = 0;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const isTarget = r === rows - 1 || (r === 1 && c === 1);
        const mesh = new THREE.Mesh(crateGeo.clone(), isTarget ? targetMat.clone() : crateMat.clone());
        const x = baseX + c * 1.3;
        const y = 0.58 + r * 1.18;
        const z = (c - 1) * 1.35;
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

    // Pre-place one helpful spring pad so launching immediately produces fun action
    this.placeToolAt('spring', -2.5, 0, true);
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
        this.dummyVel.set(14.5, 9.5, (Math.random() - 0.5) * 1.2);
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
      const rx = -1 + Math.random() * 6;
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

    // Animate spinning fans
    for (const t of this.placedTools) {
      if (t.kind === 'fan') {
        const rotor = t.mesh.getObjectByName('rotor');
        if (rotor) rotor.rotation.z += dt * 12;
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
      // Dummy physics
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

      // Arena bounds bounce
      if (this.dummyPos.x > 16 || this.dummyPos.x < -16) {
        this.dummyVel.x *= -0.6;
        this.dummyPos.x = THREE.MathUtils.clamp(this.dummyPos.x, -16, 16);
      }
      if (this.dummyPos.z > 11 || this.dummyPos.z < -11) {
        this.dummyVel.z *= -0.6;
        this.dummyPos.z = THREE.MathUtils.clamp(this.dummyPos.z, -11, 11);
      }

      // Check placed tools
      for (const tool of this.placedTools) {
        const dx = this.dummyPos.x - tool.x;
        const dz = this.dummyPos.z - tool.z;
        const distSq = dx * dx + dz * dz;
        if (tool.kind === 'fan' && distSq < 12) {
          this.dummyVel.x += 22 * dt;
          this.dummyVel.y += 12 * dt;
        }
        if (distSq < 2.25 && this.dummyPos.y < 2.1 && !tool.triggered) {
          tool.triggered = true;
          if (tool.kind === 'spring') {
            this.dummyVel.y = 13.5;
            this.dummyVel.x += 5.5;
            this.score += 120;
            this.ctx.audio.jump();
            this.particles.burst(tool.x, 0.6, tool.z, 12, 0x22c55e, 6, 1);
          } else if (tool.kind === 'bomb') {
            this.dummyVel.y = 14;
            this.dummyVel.x += 9;
            this.trauma = Math.min(1, this.trauma + 0.75);
            this.hitstopTimer = 0.05;
            this.score += 220;
            this.ctx.audio.explosion();
            this.particles.burst(tool.x, 0.8, tool.z, 26, 0xef4444, 11, 1.4);
            tool.mesh.visible = false;
            // Blast nearby blocks
            for (const b of this.blocks) {
              const bdx = b.x - tool.x;
              const bdz = b.z - tool.z;
              const bd = Math.hypot(bdx, bdz) || 0.1;
              if (bd < 7.5) {
                b.disturbed = true;
                const force = (1 - bd / 7.5) * 18;
                b.vx += (bdx / bd) * force;
                b.vy += force * 0.7;
                b.vz += (bdz / bd) * force;
              }
            }
          } else if (tool.kind === 'bumper') {
            this.dummyVel.x *= -0.9;
            this.dummyVel.x += 8;
            this.dummyVel.y = 8;
            this.score += 150;
            this.ctx.audio.hit();
            this.particles.burst(tool.x, 0.9, tool.z, 12, 0xec4899, 7, 1);
          }
        }
      }

      // Dummy vs blocks + block physics
      for (const b of this.blocks) {
        const dx = b.x - this.dummyPos.x;
        const dy = b.y - this.dummyPos.y;
        const dz = b.z - this.dummyPos.z;
        const dist = Math.hypot(dx, dy, dz);
        if (dist < 1.45) {
          b.disturbed = true;
          const speed = this.dummyVel.length();
          const push = Math.max(5, speed * 0.85);
          const nx = dx / (dist || 0.01);
          const ny = Math.max(0.25, dy / (dist || 0.01));
          const nz = dz / (dist || 0.01);
          b.vx += nx * push;
          b.vy += ny * push;
          b.vz += nz * push;
          this.dummyVel.multiplyScalar(0.84);

          // Wake stacked/adjacent blocks
          for (const other of this.blocks) {
            if (!other.disturbed && Math.hypot(other.x - b.x, other.z - b.z) < 2.1) {
              other.disturbed = true;
              other.vx += nx * push * 0.45;
              other.vz += nz * push * 0.45;
            }
          }

          if (!b.hit) {
            b.hit = true;
            if (b.isTarget) this.targetsHit++;
            this.combo = Math.min(5, this.combo + 0.5);
            const pts = computeCrashImpactScore(push, this.combo, b.isTarget);
            this.score += pts;
            this.trauma = Math.min(1, this.trauma + (b.isTarget ? 0.55 : 0.25));
            if (b.isTarget) this.hitstopTimer = 0.04;
            this.ctx.audio.hit();
            this.particles.burst(b.x, b.y, b.z, b.isTarget ? 18 : 8, b.isTarget ? 0xef4444 : 0xf59e0b, 7, 1);
          }
        }

        if (!b.disturbed) continue;

        // Integrate disturbed block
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
      }

      this.dummy.position.copy(this.dummyPos);
      this.dummy.rotation.set(this.dummyRot.x, this.dummyRot.y, this.dummyRot.z);

      // End round after 7 seconds or when settled after 2.5s
      if (
        !this.finished &&
        (this.launchElapsed > 7 || (this.launchElapsed > 2.5 && this.dummyVel.lengthSq() < 0.35))
      ) {
        this.finished = true;
        if (this.score > this.best) {
          this.best = this.score;
          this.ctx.onScoreUpdate?.(this.best);
        }
        const won = this.targetsHit >= Math.max(1, Math.ceil(this.totalTargets * 0.5));
        if (won) this.challengeIdx++;
        this.ctx.onFinishRun(this.score, won, this.getHudSnapshot());
      }
    }

    this.dummyShadow.position.set(this.dummyPos.x, 0.015, this.dummyPos.z);
    const sScale = Math.max(0.35, 1 - this.dummyPos.y * 0.08);
    this.dummyShadow.scale.setScalar(sScale);

    // Smooth camera follow + trauma shake
    const targetCamX = this.launched ? THREE.MathUtils.clamp(this.dummyPos.x * 0.45, -4, 7) : 0;
    const shake = this.trauma * this.trauma * 0.45;
    this.ctx.camera.position.x = THREE.MathUtils.damp(this.ctx.camera.position.x, targetCamX, 5, dt) + (Math.random() - 0.5) * shake;
    this.ctx.camera.position.y = THREE.MathUtils.damp(this.ctx.camera.position.y, 10.5, 5, dt) + (Math.random() - 0.5) * shake;
    this.ctx.camera.position.z = THREE.MathUtils.damp(this.ctx.camera.position.z, 17.5, 5, dt);
    this.ctx.camera.lookAt(targetCamX * 0.6, 1.8, 0);
  }

  public getHudSnapshot(): HudSnapshot {
    return {
      score: Math.round(this.score),
      best: Math.round(this.best),
      primaryLabel: 'Score',
      primaryValue: `${Math.round(this.score)}`,
      secondaryLabel: 'Targets',
      secondaryValue: `${this.targetsHit}/${this.totalTargets}`,
      tertiaryLabel: 'Tools Left',
      tertiaryValue: `${this.toolBudget}`,
      statusBanner: this.launched ? `Combo x${this.combo.toFixed(1)}` : 'Click Floor to Place Tools',
      summaryMetrics: [
        { label: 'Crash Score', value: `${Math.round(this.score)}` },
        { label: 'Targets Hit', value: `${this.targetsHit}/${this.totalTargets}` },
        { label: 'Best Score', value: `${Math.round(Math.max(this.best, this.score))}` },
      ],
      tools: [
        { id: 'spring', label: 'Spring Pad', keyHint: '1', badgeText: 'Bounce', roleHint: 'High Vertical Boost', active: this.selectedTool === 'spring' },
        { id: 'bomb', label: 'Blast Charge', keyHint: '2', badgeText: 'Blast', roleHint: 'Radial Shockwave', active: this.selectedTool === 'bomb' },
        { id: 'fan', label: 'Aero Fan', keyHint: '3', badgeText: 'Lift', roleHint: 'Sustained Tailwind', active: this.selectedTool === 'fan' },
        { id: 'bumper', label: 'Pin Bumper', keyHint: '4', badgeText: 'Ricochet', roleHint: 'Horizontal Deflect', active: this.selectedTool === 'bumper' },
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
