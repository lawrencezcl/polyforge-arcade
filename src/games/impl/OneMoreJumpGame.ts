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
import { generateRunnerSegment, type LaneObstacle } from '../shared/rules';

interface SegmentObj {
  index: number;
  zStart: number;
  group: THREE.Group;
  items: Array<{
    lane: number;
    kind: LaneObstacle;
    mesh: THREE.Object3D;
    collected: boolean;
  }>;
}

const LANE_WIDTH = 2.6;
const SEG_LEN = 12;

export class OneMoreJumpGame implements IGameModule {
  public readonly id = 'one-more-jump' as const;
  private ctx!: GameContext;
  private root = new THREE.Group();
  private particles!: ParticlePool;

  private hero!: THREE.Group;
  private heroShadow!: THREE.Mesh;
  private shieldBubble!: THREE.Mesh;

  private segments: SegmentObj[] = [];
  private nextSegmentIndex = 0;

  private lane = 1;
  private playerX = 0;
  private playerY = 0;
  private velY = 0;
  private grounded = true;
  private coyoteTimer = 0;
  private slideTimer = 0;
  private speed = 15;
  private distance = 0;
  private coins = 0;
  private shieldTimer = 0;
  private magnetTimer = 0;
  private best = 0;
  private finished = false;

  public mount(ctx: GameContext): void {
    this.ctx = ctx;
    this.best = ctx.bestScore;
    ctx.scene.background = new THREE.Color(0x0f172a);
    ctx.scene.fog = new THREE.Fog(0x0f172a, 35, 95);
    ctx.scene.add(this.root);

    createThreePointRig(ctx.scene, {
      skyColor: 0x7dd3fc,
      groundColor: 0x1e1b4b,
      keyColor: 0xfffbeb,
      shadowBounds: 26,
    });

    this.hero = buildCrashDummy(0x38bdf8);
    this.hero.rotation.y = Math.PI;
    this.root.add(this.hero);

    this.heroShadow = createContactShadowMesh(0.85, 0.45);
    this.root.add(this.heroShadow);

    this.shieldBubble = new THREE.Mesh(
      new THREE.SphereGeometry(1.15, 16, 12),
      new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0284c7,
        emissiveIntensity: 0.6,
        transparent: true,
        opacity: 0.35,
        depthWrite: false,
      }),
    );
    this.shieldBubble.position.y = 1;
    this.shieldBubble.visible = false;
    this.hero.add(this.shieldBubble);

    this.particles = new ParticlePool(140, 0.15);
    this.root.add(this.particles.mesh);

    this.resetRun();
  }

  private createSegment(index: number): SegmentObj {
    const data = generateRunnerSegment(index, 20261205);
    const group = new THREE.Group();
    const zStart = -index * SEG_LEN;
    group.position.z = zStart;

    // Track slab
    const floorTex = createGridFloorTexture('#1e293b', '#334155', '#38bdf8', this.ctx.renderer, 3);
    const slab = new THREE.Mesh(
      new THREE.BoxGeometry(LANE_WIDTH * 3 + 1.2, 0.6, SEG_LEN),
      new THREE.MeshStandardMaterial({ color: 0xffffff, map: floorTex, roughness: 0.7, metalness: 0.15 }),
    );
    slab.position.set(0, -0.3, -SEG_LEN / 2);
    slab.receiveShadow = true;
    group.add(slab);

    // Side rails
    const railMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.5 });
    for (const sx of [-LANE_WIDTH * 1.5 - 0.4, LANE_WIDTH * 1.5 + 0.4]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.45, SEG_LEN), railMat);
      rail.position.set(sx, 0.22, -SEG_LEN / 2);
      group.add(rail);
    }

    const items: SegmentObj['items'] = [];
    for (let l = 0; l < 3; l++) {
      const kind = data.lanes[l];
      if (kind === 'none') continue;
      const lx = (l - 1) * LANE_WIDTH;
      const lz = -SEG_LEN * 0.55;
      let mesh: THREE.Object3D;

      if (kind === 'barrier') {
        const g = new THREE.Group();
        const post = new THREE.Mesh(
          new THREE.BoxGeometry(1.9, 1.25, 0.65),
          new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.4, metalness: 0.3 }),
        );
        post.position.y = 0.625;
        post.castShadow = true;
        const cap = new THREE.Mesh(
          new THREE.BoxGeometry(2.05, 0.2, 0.72),
          new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xf59e0b, emissiveIntensity: 0.4 }),
        );
        cap.position.y = 1.28;
        g.add(post, cap);
        g.position.set(lx, 0, lz);
        mesh = g;
      } else if (kind === 'overhead') {
        const g = new THREE.Group();
        const beam = new THREE.Mesh(
          new THREE.BoxGeometry(2.2, 0.9, 0.65),
          new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.35, metalness: 0.4 }),
        );
        beam.position.y = 1.65;
        for (const px of [-0.95, 0.95]) {
          const leg = new THREE.Mesh(
            new THREE.CylinderGeometry(0.1, 0.1, 2.0, 8),
            new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.7, roughness: 0.3 }),
          );
          leg.position.set(px, 1.0, 0);
          g.add(leg);
        }
        g.add(beam);
        g.position.set(lx, 0, lz);
        mesh = g;
      } else {
        const color = kind === 'coin' ? 0xfbbf24 : kind === 'shield' ? 0x38bdf8 : 0xa855f7;
        const geo = kind === 'coin' ? new THREE.CylinderGeometry(0.45, 0.45, 0.14, 14) : new THREE.OctahedronGeometry(0.5, 0);
        const m = new THREE.Mesh(
          geo,
          new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.7, roughness: 0.25, metalness: 0.6 }),
        );
        if (kind === 'coin') m.rotation.x = Math.PI / 2;
        m.position.set(lx, 0.9, lz);
        mesh = m;
      }

      group.add(mesh);
      items.push({ lane: l, kind, mesh, collected: false });
    }

    this.root.add(group);
    return { index, zStart, group, items };
  }

  private resetRun(): void {
    for (const s of this.segments) {
      this.root.remove(s.group);
      disposeObject3D(s.group);
    }
    this.segments = [];
    this.nextSegmentIndex = 0;

    this.lane = 1;
    this.playerX = 0;
    this.playerY = 0;
    this.velY = 0;
    this.grounded = true;
    this.coyoteTimer = 0;
    this.slideTimer = 0;
    this.speed = 15;
    this.distance = 0;
    this.coins = 0;
    this.shieldTimer = 0;
    this.magnetTimer = 0;
    this.finished = false;
    this.hero.position.set(0, 0, 0);
    this.hero.scale.set(1, 1, 1);
    this.shieldBubble.visible = false;

    for (let i = 0; i < 9; i++) {
      this.segments.push(this.createSegment(this.nextSegmentIndex++));
    }
  }

  public start(): void {
    this.resetRun();
  }

  public handleKeyDown(code: string): void {
    if (code === 'KeyA' || code === 'ArrowLeft') {
      if (this.lane > 0) {
        this.lane--;
        this.ctx.audio.click();
      }
    } else if (code === 'KeyD' || code === 'ArrowRight') {
      if (this.lane < 2) {
        this.lane++;
        this.ctx.audio.click();
      }
    } else if (code === 'KeyW' || code === 'ArrowUp' || code === 'Space') {
      if (this.grounded || this.coyoteTimer > 0) {
        this.velY = 12.2;
        this.grounded = false;
        this.coyoteTimer = 0;
        this.slideTimer = 0;
        this.hero.scale.set(0.84, 1.22, 0.84);
        this.ctx.audio.jump();
        this.particles.burst(this.playerX, 0.1, this.hero.position.z, 6, 0x38bdf8, 4, 0.7);
      }
    } else if (code === 'KeyS' || code === 'ArrowDown') {
      if (this.grounded) {
        this.slideTimer = 0.65;
        this.ctx.audio.click();
      } else {
        this.velY = Math.min(this.velY, -16);
      }
    }
  }

  public update(dt: number, elapsed: number, phase: GamePhase): void {
    this.particles.update(dt);

    if (phase === 'title') {
      this.ctx.camera.position.set(Math.sin(elapsed * 0.35) * 6, 4.5, 8.5);
      this.ctx.camera.lookAt(0, 1.3, -8);
      this.hero.position.y = Math.abs(Math.sin(elapsed * 4)) * 0.35;
      return;
    }

    if (phase !== 'playing' || this.finished) return;

    // Difficulty ramp
    this.speed = Math.min(34, 15 + this.distance * 0.025);
    const moveZ = this.speed * dt;
    this.distance += moveZ;
    this.hero.position.z -= moveZ;

    // Lane smooth damping
    const targetX = (this.lane - 1) * LANE_WIDTH;
    this.playerX = THREE.MathUtils.damp(this.playerX, targetX, 14, dt);
    this.hero.position.x = this.playerX;

    // Jump & gravity
    if (!this.grounded) {
      this.velY -= 32 * dt;
      this.playerY += this.velY * dt;
      if (this.playerY <= 0) {
        this.playerY = 0;
        this.velY = 0;
        this.grounded = true;
        this.hero.scale.set(1.22, 0.78, 1.22);
        this.ctx.audio.land();
      }
    } else {
      this.coyoteTimer = 0.1;
    }

    if (this.slideTimer > 0) {
      this.slideTimer -= dt;
      this.hero.scale.y = THREE.MathUtils.damp(this.hero.scale.y, 0.52, 16, dt);
      this.hero.scale.x = THREE.MathUtils.damp(this.hero.scale.x, 1.15, 16, dt);
    } else {
      this.hero.scale.x = THREE.MathUtils.damp(this.hero.scale.x, 1, 10, dt);
      this.hero.scale.y = THREE.MathUtils.damp(this.hero.scale.y, 1, 10, dt);
      this.hero.scale.z = THREE.MathUtils.damp(this.hero.scale.z, 1, 10, dt);
    }

    this.hero.position.y = this.playerY + (this.grounded && this.slideTimer <= 0 ? Math.abs(Math.sin(this.distance * 0.9)) * 0.12 : 0);
    this.heroShadow.position.set(this.playerX, 0.02, this.hero.position.z);

    if (this.shieldTimer > 0) this.shieldTimer -= dt;
    if (this.magnetTimer > 0) this.magnetTimer -= dt;
    this.shieldBubble.visible = this.shieldTimer > 0;

    // Recycle passed segments and spawn ahead
    while (this.segments.length > 0 && this.segments[0].zStart - SEG_LEN > this.hero.position.z + 10) {
      const old = this.segments.shift()!;
      this.root.remove(old.group);
      disposeObject3D(old.group);
      this.segments.push(this.createSegment(this.nextSegmentIndex++));
    }

    // Collisions
    const pz = this.hero.position.z;
    for (const seg of this.segments) {
      for (const item of seg.items) {
        if (item.collected) continue;
        const itemWorldZ = seg.zStart + item.mesh.position.z;
        const itemWorldX = item.mesh.position.x;

        // Spin pickups
        if (item.kind === 'coin' || item.kind === 'shield' || item.kind === 'magnet') {
          item.mesh.rotation.y += dt * 3;
          if (this.magnetTimer > 0 && Math.abs(itemWorldZ - pz) < 6) {
            item.mesh.position.x = THREE.MathUtils.damp(item.mesh.position.x, this.playerX, 9, dt);
          }
        }

        if (Math.abs(itemWorldZ - pz) < 1.15 && Math.abs(itemWorldX - this.playerX) < 1.1) {
          if (item.kind === 'coin') {
            item.collected = true;
            item.mesh.visible = false;
            this.coins++;
            this.ctx.audio.pickup();
            this.particles.burst(itemWorldX, 1, itemWorldZ, 6, 0xfbbf24, 5, 0.8);
          } else if (item.kind === 'shield') {
            item.collected = true;
            item.mesh.visible = false;
            this.shieldTimer = 8;
            this.ctx.audio.pickup();
          } else if (item.kind === 'magnet') {
            item.collected = true;
            item.mesh.visible = false;
            this.magnetTimer = 8;
            this.ctx.audio.pickup();
          } else if (item.kind === 'barrier') {
            if (this.playerY < 1.1) {
              if (this.shieldTimer > 0) {
                this.shieldTimer = 0;
                item.collected = true;
                item.mesh.visible = false;
                this.ctx.audio.hit();
                this.particles.burst(itemWorldX, 1, itemWorldZ, 14, 0x38bdf8, 8, 1);
              } else {
                this.triggerDefeat();
                return;
              }
            }
          } else if (item.kind === 'overhead') {
            if (this.slideTimer <= 0 && this.playerY > 0.25) {
              if (this.shieldTimer > 0) {
                this.shieldTimer = 0;
                item.collected = true;
                item.mesh.visible = false;
                this.ctx.audio.hit();
              } else {
                this.triggerDefeat();
                return;
              }
            } else if (this.slideTimer <= 0 && this.playerY <= 0.25) {
              // Overhead blocks standing runners!
              if (this.shieldTimer > 0) {
                this.shieldTimer = 0;
                item.collected = true;
                item.mesh.visible = false;
                this.ctx.audio.hit();
              } else {
                this.triggerDefeat();
                return;
              }
            }
          }
        }
      }
    }

    // Camera follow
    this.ctx.camera.position.x = THREE.MathUtils.damp(this.ctx.camera.position.x, this.playerX * 0.55, 8, dt);
    this.ctx.camera.position.y = 4.6;
    this.ctx.camera.position.z = pz + 7.2;
    this.ctx.camera.lookAt(this.playerX * 0.4, 1.4, pz - 10);
    this.ctx.camera.fov = THREE.MathUtils.damp(this.ctx.camera.fov, 56 + (this.speed - 15) * 0.55, 5, dt);
    this.ctx.camera.updateProjectionMatrix();
  }

  private triggerDefeat(): void {
    this.finished = true;
    const totalScore = Math.round(this.distance + this.coins * 15);
    if (totalScore > this.best) {
      this.best = totalScore;
      this.ctx.onScoreUpdate?.(this.best);
    }
    this.ctx.audio.explosion();
    this.particles.burst(this.playerX, 1, this.hero.position.z, 20, 0xef4444, 9, 1.2);
    this.ctx.onFinishRun(totalScore, false, this.getHudSnapshot());
  }

  public getHudSnapshot(): HudSnapshot {
    const score = Math.round(this.distance + this.coins * 15);
    return {
      score,
      best: Math.round(this.best),
      primaryLabel: 'Score',
      primaryValue: `${score}`,
      secondaryLabel: 'Distance',
      secondaryValue: `${Math.round(this.distance)}m`,
      tertiaryLabel: 'Coins',
      tertiaryValue: `${this.coins}`,
      statusBanner: this.shieldTimer > 0 ? 'Shield Active' : this.magnetTimer > 0 ? 'Magnet Active' : `${Math.round(this.speed)} m/s`,
      summaryMetrics: [
        { label: 'Total Score', value: `${score}` },
        { label: 'Distance', value: `${Math.round(this.distance)}m` },
        { label: 'Coins', value: `${this.coins}` },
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
