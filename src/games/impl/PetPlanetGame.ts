import * as THREE from 'three';
import type { GameContext, GamePhase, HudSnapshot, IGameModule } from '../types';
import {
  buildCrashDummy,
  buildLowPolyTree,
  buildPetCreature,
  createContactShadowMesh,
  createThreePointRig,
  disposeObject3D,
  ParticlePool,
} from '../shared/threeHelpers';
import { computeNextPetMood, type PetMood } from '../shared/rules';

interface PetActor {
  mesh: THREE.Group;
  shadow: THREE.Mesh;
  x: number;
  z: number;
  yaw: number;
  mood: PetMood;
  happiness: number;
  energy: number;
  happyTimer: number;
}

interface EggSpot {
  mesh: THREE.Mesh;
  x: number;
  z: number;
  progress: number;
  hatched: boolean;
}

export class PetPlanetGame implements IGameModule {
  public readonly id = 'pet-planet' as const;
  private ctx!: GameContext;
  private root = new THREE.Group();
  private particles!: ParticlePool;

  private player!: THREE.Group;
  private playerShadow!: THREE.Mesh;
  private playerX = 0;
  private playerZ = 4;

  private pets: PetActor[] = [];
  private eggs: EggSpot[] = [];
  private decors: THREE.Object3D[] = [];

  private selectedAction: 'egg' | 'treat' | 'decor' = 'treat';
  private treats = 5;
  private decorCount = 0;
  private score = 0;
  private best = 0;

  public mount(ctx: GameContext): void {
    this.ctx = ctx;
    this.best = ctx.bestScore;
    ctx.scene.background = new THREE.Color(0x38bdf8);
    ctx.scene.fog = new THREE.Fog(0x7dd3fc, 28, 70);
    ctx.scene.add(this.root);

    createThreePointRig(ctx.scene, {
      skyColor: 0xe0f2fe,
      groundColor: 0x15803d,
      keyColor: 0xfef9c3,
      shadowBounds: 20,
    });

    // Sunlit sanctuary meadow island
    const island = new THREE.Mesh(
      new THREE.CylinderGeometry(14, 12.5, 1.8, 24),
      new THREE.MeshStandardMaterial({ color: 0x4ade80, roughness: 0.85, metalness: 0.02 }),
    );
    island.position.y = -0.9;
    island.receiveShadow = true;
    this.root.add(island);

    const pond = new THREE.Mesh(
      new THREE.CylinderGeometry(2.8, 2.8, 0.14, 18),
      new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.12, metalness: 0.35 }),
    );
    pond.position.set(-4.5, 0.04, -3.5);
    this.root.add(pond);

    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      const tree = buildLowPolyTree(0.9 + (i % 2) * 0.25, i % 2 === 0 ? 0x22c55e : 0x16a34a);
      tree.position.set(Math.cos(a) * 11.2, 0, Math.sin(a) * 11.2);
      this.root.add(tree);
    }

    // Player caretaker
    this.player = buildCrashDummy(0xfbbf24);
    this.root.add(this.player);
    this.playerShadow = createContactShadowMesh(0.75, 0.4);
    this.root.add(this.playerShadow);

    this.particles = new ParticlePool(120, 0.14);
    this.root.add(this.particles.mesh);

    this.resetSanctuary();
  }

  private spawnPet(x: number, z: number, bodyHex: number, accentHex: number): void {
    const mesh = buildPetCreature(bodyHex, accentHex);
    mesh.position.set(x, 0, z);
    this.root.add(mesh);
    const shadow = createContactShadowMesh(0.65, 0.38);
    shadow.position.set(x, 0.02, z);
    this.root.add(shadow);
    this.pets.push({
      mesh,
      shadow,
      x,
      z,
      yaw: 0,
      mood: 'follow',
      happiness: 75,
      energy: 90,
      happyTimer: 0,
    });
  }

  private resetSanctuary(): void {
    for (const p of this.pets) {
      this.root.remove(p.mesh, p.shadow);
      disposeObject3D(p.mesh);
    }
    for (const e of this.eggs) {
      this.root.remove(e.mesh);
      e.mesh.geometry.dispose();
    }
    for (const d of this.decors) {
      this.root.remove(d);
      disposeObject3D(d);
    }
    this.pets = [];
    this.eggs = [];
    this.decors = [];

    this.playerX = 0;
    this.playerZ = 4;
    this.player.position.set(0, 0, 4);
    this.treats = 6;
    this.decorCount = 0;
    this.score = 100;

    // 1 starter companion + 3 mystery eggs
    this.spawnPet(1.5, 1.5, 0xfbbf24, 0xf97316);

    const eggCoords: Array<[number, number, number]> = [
      [-5.5, 3.5, 0x38bdf8],
      [5.5, -2.5, 0xec4899],
      [0, -6.5, 0xa855f7],
    ];
    for (const [ex, ez, col] of eggCoords) {
      const eggMesh = new THREE.Mesh(
        new THREE.SphereGeometry(0.6, 14, 12),
        new THREE.MeshStandardMaterial({ color: col, roughness: 0.25, metalness: 0.15 }),
      );
      eggMesh.scale.set(0.85, 1.22, 0.85);
      eggMesh.position.set(ex, 0.72, ez);
      eggMesh.castShadow = true;
      this.root.add(eggMesh);
      this.eggs.push({ mesh: eggMesh, x: ex, z: ez, progress: 0, hatched: false });
    }
  }

  public start(): void {
    this.resetSanctuary();
  }

  public selectTool(toolId: string): void {
    if (toolId === 'egg' || toolId === 'treat' || toolId === 'decor') {
      this.selectedAction = toolId;
      this.ctx.audio.click();
    }
  }

  public handleKeyDown(code: string): void {
    if (code === 'Digit1') this.selectTool('treat');
    else if (code === 'Digit2') this.selectTool('egg');
    else if (code === 'Digit3') this.selectTool('decor');
    else if (code === 'KeyE' || code === 'Space') this.handleAction('interact');
  }

  public handleAction(actionId: string): void {
    if (actionId === 'interact') {
      if (this.selectedAction === 'treat') {
        this.petAndFeedNearest();
      } else if (this.selectedAction === 'egg') {
        this.hatchNearestEgg();
      } else {
        this.placeDecor();
      }
    } else if (actionId === 'pet-all') {
      this.petAndFeedNearest();
    } else if (actionId === 'hatch') {
      this.hatchNearestEgg();
    } else if (actionId === 'place-decor') {
      this.placeDecor();
    }
  }

  private petAndFeedNearest(): void {
    const nearest = this.pets[0];
    if (!nearest) return;
    nearest.happiness = Math.min(100, nearest.happiness + 20);
    nearest.energy = Math.min(100, nearest.energy + 15);
    nearest.happyTimer = 2.0;
    nearest.mood = computeNextPetMood(nearest.happiness, nearest.energy, true);
    this.treats = Math.max(0, this.treats - 1);
    this.score += 80;
    this.ctx.audio.pickup();
    this.particles.burst(nearest.x, 1.2, nearest.z, 12, 0xfbbf24, 5, 0.9);
  }

  private hatchNearestEgg(): void {
    const egg = this.eggs.find((e) => !e.hatched);
    if (!egg) return;
    egg.hatched = true;
    egg.mesh.visible = false;
    const palettes: Array<[number, number]> = [
      [0x38bdf8, 0x0284c7],
      [0xf472b6, 0xdb2777],
      [0xc084fc, 0x7e22ce],
    ];
    const [b, a] = palettes[this.pets.length % palettes.length];
    this.spawnPet(egg.x, egg.z, b, a);
    this.treats += 3;
    this.score += 300;
    this.ctx.audio.victory();
    this.particles.burst(egg.x, 1.1, egg.z, 20, b, 7, 1.1);
  }

  private placeDecor(): void {
    const lantern = new THREE.Group();
    const post = new THREE.Mesh(
      new THREE.CylinderGeometry(0.1, 0.14, 1.6, 8),
      new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.85 }),
    );
    post.position.y = 0.8;
    const lamp = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.32, 0),
      new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xfbbf24, emissiveIntensity: 1.2 }),
    );
    lamp.position.y = 1.75;
    lantern.add(post, lamp);
    lantern.position.set(this.playerX + 1.2, 0, this.playerZ - 1.2);
    this.root.add(lantern);
    this.decors.push(lantern);
    this.decorCount++;
    this.score += 110;
    this.ctx.audio.build();
    this.particles.burst(lantern.position.x, 1.5, lantern.position.z, 10, 0xfde047, 5, 0.8);
  }

  public update(dt: number, elapsed: number, phase: GamePhase): void {
    this.particles.update(dt);

    // Animate eggs & pet tails
    for (const e of this.eggs) {
      if (!e.hatched) {
        e.mesh.rotation.z = Math.sin(elapsed * 3.5 + e.x) * 0.12;
      }
    }

    if (phase === 'title') {
      const a = elapsed * 0.28;
      this.ctx.camera.position.set(Math.sin(a) * 16, 9, Math.cos(a) * 16);
      this.ctx.camera.lookAt(0, 1, 0);
      return;
    }

    if (phase !== 'playing') return;

    // Player exploration
    const mx = (this.ctx.input.isDown('KeyD') || this.ctx.input.isDown('ArrowRight') ? 1 : 0) -
      (this.ctx.input.isDown('KeyA') || this.ctx.input.isDown('ArrowLeft') ? 1 : 0);
    const mz = (this.ctx.input.isDown('KeyS') || this.ctx.input.isDown('ArrowDown') ? 1 : 0) -
      (this.ctx.input.isDown('KeyW') || this.ctx.input.isDown('ArrowUp') ? 1 : 0);
    const len = Math.hypot(mx, mz);
    if (len > 0) {
      this.playerX = THREE.MathUtils.clamp(this.playerX + (mx / len) * 7.5 * dt, -11, 11);
      this.playerZ = THREE.MathUtils.clamp(this.playerZ + (mz / len) * 7.5 * dt, -11, 11);
      this.player.rotation.y = Math.atan2(mx, mz);
      this.player.position.y = Math.abs(Math.sin(elapsed * 10)) * 0.15;
    } else {
      this.player.position.y = 0;
    }
    this.player.position.x = this.playerX;
    this.player.position.z = this.playerZ;
    this.playerShadow.position.set(this.playerX, 0.02, this.playerZ);

    // Proximity egg auto-warm
    for (const egg of this.eggs) {
      if (egg.hatched) continue;
      if (Math.hypot(this.playerX - egg.x, this.playerZ - egg.z) < 2.2) {
        egg.progress += dt * 45;
        if (egg.progress >= 100) {
          this.hatchNearestEgg();
        }
      }
    }

    // Companion steering & state machine (idle / follow / happy / sleep)
    this.pets.forEach((pet, idx) => {
      if (pet.happyTimer > 0) pet.happyTimer -= dt;
      pet.mood = computeNextPetMood(pet.happiness, pet.energy, pet.happyTimer > 0);
      const targetAngle = idx * 1.8;
      const tx = this.playerX + Math.cos(targetAngle) * 2.2;
      const tz = this.playerZ + Math.sin(targetAngle) * 2.2;
      const dx = tx - pet.x;
      const dz = tz - pet.z;
      const d = Math.hypot(dx, dz);
      if (d > 0.4 && pet.mood !== 'sleep') {
        pet.x += (dx / d) * 4.8 * dt;
        pet.z += (dz / d) * 4.8 * dt;
        pet.mesh.rotation.y = Math.atan2(-dx, -dz);
      }
      const hop = pet.mood === 'happy' ? Math.abs(Math.sin(elapsed * 10)) * 0.45 : Math.abs(Math.sin(elapsed * 5 + idx)) * 0.1;
      pet.mesh.position.set(pet.x, hop, pet.z);
      pet.shadow.position.set(pet.x, 0.02, pet.z);
      const tail = pet.mesh.getObjectByName('tail');
      if (tail) tail.rotation.z = Math.sin(elapsed * 9) * 0.35;
    });

    if (this.score > this.best) {
      this.best = Math.round(this.score);
      this.ctx.onScoreUpdate?.(this.best);
    }

    this.ctx.camera.position.x = THREE.MathUtils.damp(this.ctx.camera.position.x, this.playerX * 0.5, 5, dt);
    this.ctx.camera.position.y = 10.5;
    this.ctx.camera.position.z = THREE.MathUtils.damp(this.ctx.camera.position.z, this.playerZ * 0.5 + 14, 5, dt);
    this.ctx.camera.lookAt(this.playerX * 0.6, 0.9, this.playerZ * 0.6);
  }

  public getHudSnapshot(): HudSnapshot {
    const hatched = this.pets.length;
    const totalEggs = this.eggs.length + 1;
    const leadMood = this.pets[0]?.mood ?? 'idle';
    return {
      score: Math.round(this.score),
      best: Math.round(this.best),
      primaryLabel: 'Pets',
      primaryValue: `${hatched}/${totalEggs}`,
      secondaryLabel: 'Treats',
      secondaryValue: `${this.treats}`,
      tertiaryLabel: 'Decor',
      tertiaryValue: `${this.decorCount}`,
      statusBanner: `Companion Mood: ${leadMood}`,
      summaryMetrics: [
        { label: 'Sanctuary Score', value: `${Math.round(this.score)}` },
        { label: 'Companions', value: `${hatched}/${totalEggs}` },
        { label: 'Decorations', value: `${this.decorCount}` },
      ],
      tools: [
        { id: 'treat', label: 'Care & Treat', keyHint: '1', badgeText: `${this.treats}`, roleHint: 'Boost Mood', active: this.selectedAction === 'treat' },
        { id: 'egg', label: 'Hatch Egg', keyHint: '2', badgeText: `${this.eggs.filter((e) => !e.hatched).length}`, roleHint: 'New Pet', active: this.selectedAction === 'egg' },
        { id: 'decor', label: 'Place Lantern', keyHint: '3', badgeText: 'Free', roleHint: 'Camp Decor', active: this.selectedAction === 'decor' },
      ],
      actions: [
        { id: 'pet-all', label: 'Pet Companion', keyHint: 'E', primary: true },
        { id: 'hatch', label: 'Hatch Next Egg', disabled: this.eggs.every((e) => e.hatched) },
        { id: 'place-decor', label: 'Place Lantern' },
      ],
    };
  }

  public dispose(): void {
    this.ctx.scene.remove(this.root);
    disposeObject3D(this.root);
  }
}
