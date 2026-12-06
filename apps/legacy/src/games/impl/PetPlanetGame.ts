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

interface ShadowWisp {
  mesh: THREE.Mesh;
  x: number;
  z: number;
  angle: number;
  speed: number;
}

const SANCTUARY_CHAPTERS = [
  { name: 'Sunlit Meadow', eggCount: 2, wispCount: 1, bg: 0x38bdf8 },
  { name: 'Starlight Grove', eggCount: 3, wispCount: 2, bg: 0x312e81 },
  { name: 'Aurora Peak', eggCount: 3, wispCount: 3, bg: 0x1e1b4b },
];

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
  private wisps: ShadowWisp[] = [];

  private selectedAction: 'egg' | 'treat' | 'decor' = 'treat';
  private treats = 6;
  private decorCount = 0;
  private chapter = 1;
  private harmony = 100;
  private score = 0;
  private best = 0;
  private finished = false;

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
      happiness: 80,
      energy: 90,
      happyTimer: 0,
    });
  }

  private setupChapter(ch: number): void {
    for (const e of this.eggs) {
      this.root.remove(e.mesh);
      e.mesh.geometry.dispose();
    }
    for (const w of this.wisps) {
      this.root.remove(w.mesh);
      w.mesh.geometry.dispose();
    }
    this.eggs = [];
    this.wisps = [];
    this.chapter = ch;
    const spec = SANCTUARY_CHAPTERS[ch - 1];
    (this.ctx.scene.background as THREE.Color).setHex(spec.bg);
    (this.ctx.scene.fog as THREE.Fog).color.setHex(spec.bg);

    const eggCoords: Array<[number, number, number]> = [
      [-6.2, 3.8, 0x38bdf8],
      [6.2, -3.2, 0xec4899],
      [0, -7.2, 0xa855f7],
    ];
    for (let i = 0; i < spec.eggCount; i++) {
      const [ex, ez, col] = eggCoords[i];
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

    for (let i = 0; i < spec.wispCount; i++) {
      const mesh = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.55, 0),
        new THREE.MeshStandardMaterial({ color: 0x7e22ce, emissive: 0xa855f7, emissiveIntensity: 1.4 }),
      );
      const a = (i / spec.wispCount) * Math.PI * 2;
      const x = Math.cos(a) * 8;
      const z = Math.sin(a) * 8;
      mesh.position.set(x, 1.1, z);
      this.root.add(mesh);
      this.wisps.push({ mesh, x, z, angle: a, speed: 2.8 + ch * 0.5 });
    }
  }

  private resetSanctuary(): void {
    for (const p of this.pets) {
      this.root.remove(p.mesh, p.shadow);
      disposeObject3D(p.mesh);
    }
    for (const d of this.decors) {
      this.root.remove(d);
      disposeObject3D(d);
    }
    this.pets = [];
    this.decors = [];

    this.playerX = 0;
    this.playerZ = 4;
    this.player.position.set(0, 0, 4);
    this.treats = 6;
    this.decorCount = 0;
    this.harmony = 100;
    this.score = 100;
    this.finished = false;

    this.spawnPet(1.5, 1.5, 0xfbbf24, 0xf97316);
    this.setupChapter(1);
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
    if (this.finished) return;
    if (actionId === 'interact') {
      if (this.selectedAction === 'treat') this.petAndFeedNearest();
      else if (this.selectedAction === 'egg') this.hatchNearestEgg();
      else this.placeDecor();
    } else if (actionId === 'pet-all') {
      this.petAndFeedNearest();
    } else if (actionId === 'hatch') {
      this.hatchNearestEgg();
    } else if (actionId === 'place-decor') {
      this.placeDecor();
    }
  }

  private petAndFeedNearest(): void {
    // Repel any Shadow Wisps near the caretaker
    for (const w of this.wisps) {
      if (Math.hypot(w.x - this.playerX, w.z - this.playerZ) < 5.5) {
        w.angle += Math.PI;
        w.x = Math.cos(w.angle) * 10;
        w.z = Math.sin(w.angle) * 10;
        this.score += 65;
        this.particles.burst(w.x, 1, w.z, 10, 0xfde047, 6, 0.9);
      }
    }
    const nearest = this.pets[0];
    if (!nearest) return;
    nearest.happiness = Math.min(100, nearest.happiness + 20);
    nearest.energy = Math.min(100, nearest.energy + 15);
    nearest.happyTimer = 2.0;
    nearest.mood = computeNextPetMood(nearest.happiness, nearest.energy, true);
    this.harmony = Math.min(100, this.harmony + 12);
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
    this.harmony = Math.min(100, this.harmony + 18);
    this.score += 320;
    this.ctx.audio.victory();
    this.particles.burst(egg.x, 1.1, egg.z, 20, b, 7, 1.1);

    if (this.eggs.every((e) => e.hatched)) {
      if (this.chapter < SANCTUARY_CHAPTERS.length) {
        this.setupChapter(this.chapter + 1);
      } else {
        this.finished = true;
        this.score += 500;
        this.best = Math.max(this.best, Math.round(this.score));
        this.ctx.onScoreUpdate?.(this.best);
        this.ctx.onFinishRun(Math.round(this.score), true, this.getHudSnapshot());
      }
    }
  }

  private placeDecor(): void {
    if (this.decorCount >= 6) return;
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
    this.harmony = Math.min(100, this.harmony + 10);
    this.score += 110;
    this.ctx.audio.build();
    this.particles.burst(lantern.position.x, 1.5, lantern.position.z, 10, 0xfde047, 5, 0.8);
  }

  public update(dt: number, elapsed: number, phase: GamePhase): void {
    this.particles.update(dt);

    for (const e of this.eggs) {
      if (!e.hatched) e.mesh.rotation.z = Math.sin(elapsed * 3.5 + e.x) * 0.12;
    }

    if (phase === 'title') {
      const a = elapsed * 0.28;
      this.ctx.camera.position.set(Math.sin(a) * 16, 9, Math.cos(a) * 16);
      this.ctx.camera.lookAt(0, 1, 0);
      return;
    }

    if (phase !== 'playing' || this.finished) return;

    const mx = (this.ctx.input.isDown('KeyD') || this.ctx.input.isDown('ArrowRight') ? 1 : 0) -
      (this.ctx.input.isDown('KeyA') || this.ctx.input.isDown('ArrowLeft') ? 1 : 0);
    const mz = (this.ctx.input.isDown('KeyS') || this.ctx.input.isDown('ArrowDown') ? 1 : 0) -
      (this.ctx.input.isDown('KeyW') || this.ctx.input.isDown('ArrowUp') ? 1 : 0);
    const len = Math.hypot(mx, mz);
    if (len > 0) {
      this.playerX = THREE.MathUtils.clamp(this.playerX + (mx / len) * 7.8 * dt, -11, 11);
      this.playerZ = THREE.MathUtils.clamp(this.playerZ + (mz / len) * 7.8 * dt, -11, 11);
      this.player.rotation.y = Math.atan2(mx, mz);
      this.player.position.y = Math.abs(Math.sin(elapsed * 10)) * 0.15;
    } else {
      this.player.position.y = 0;
    }
    this.player.position.x = this.playerX;
    this.player.position.z = this.playerZ;
    this.playerShadow.position.set(this.playerX, 0.02, this.playerZ);

    // Shadow Wisps patrol toward eggs/pets and are repelled by Lantern aura
    for (const w of this.wisps) {
      w.angle += dt * 0.85;
      const targetEgg = this.eggs.find((e) => !e.hatched);
      const tx = targetEgg ? targetEgg.x : Math.cos(w.angle) * 6;
      const tz = targetEgg ? targetEgg.z : Math.sin(w.angle) * 6;
      const dx = tx - w.x;
      const dz = tz - w.z;
      const d = Math.hypot(dx, dz) || 1;
      w.x += (dx / d) * w.speed * dt;
      w.z += (dz / d) * w.speed * dt;

      // Lantern ward pushback
      for (const lan of this.decors) {
        const ldx = w.x - lan.position.x;
        const ldz = w.z - lan.position.z;
        const ld = Math.hypot(ldx, ldz);
        if (ld < 3.6 && ld > 0.01) {
          w.x += (ldx / ld) * 8 * dt;
          w.z += (ldz / ld) * 8 * dt;
        }
      }

      w.mesh.position.set(w.x, 1.0 + Math.sin(elapsed * 4 + w.angle) * 0.25, w.z);
      w.mesh.rotation.y += dt * 3;

      if (targetEgg && Math.hypot(w.x - targetEgg.x, w.z - targetEgg.z) < 2.2) {
        this.harmony = Math.max(0, this.harmony - 8 * dt);
        targetEgg.progress = Math.max(0, targetEgg.progress - 20 * dt);
      }
    }

    if (this.harmony <= 0) {
      this.finished = true;
      this.ctx.audio.hit();
      this.ctx.onFinishRun(Math.round(this.score), false, this.getHudSnapshot());
      return;
    }

    // Proximity egg warming
    for (const egg of this.eggs) {
      if (egg.hatched) continue;
      if (Math.hypot(this.playerX - egg.x, this.playerZ - egg.z) < 2.2) {
        egg.progress += dt * 42;
        if (egg.progress >= 100) {
          this.hatchNearestEgg();
          return;
        }
      }
    }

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
    const unhatched = this.eggs.filter((e) => !e.hatched).length;
    const spec = SANCTUARY_CHAPTERS[this.chapter - 1];
    return {
      score: Math.round(this.score),
      best: Math.round(this.best),
      primaryLabel: `Chapter ${this.chapter}/3`,
      primaryValue: `${this.eggs.length - unhatched}/${this.eggs.length} Eggs`,
      secondaryLabel: 'Pets',
      secondaryValue: `${this.pets.length}`,
      tertiaryLabel: 'Lanterns',
      tertiaryValue: `${this.decorCount}/6`,
      healthPct: Math.round(this.harmony),
      statusBanner: `${spec.name} · Place Lanterns [3] or Dash Wisps [E]`,
      summaryMetrics: [
        { label: 'Sanctuary Score', value: `${Math.round(this.score)}` },
        { label: 'Chapter', value: `${this.chapter}/3` },
        { label: 'Companions', value: `${this.pets.length}` },
      ],
      tools: [
        { id: 'treat', label: 'Care & Repel', keyHint: '1', badgeText: `${this.treats}`, roleHint: 'Ward Wisps', active: this.selectedAction === 'treat' },
        { id: 'egg', label: 'Hatch Egg', keyHint: '2', badgeText: `${unhatched}`, roleHint: 'New Pet', active: this.selectedAction === 'egg' },
        { id: 'decor', label: 'Place Lantern', keyHint: '3', badgeText: `${6 - this.decorCount}`, roleHint: 'Aura Ward', active: this.selectedAction === 'decor' },
      ],
      actions: [
        { id: 'pet-all', label: 'Repel / Care', keyHint: 'E', primary: true },
        { id: 'hatch', label: 'Hatch Egg', disabled: unhatched === 0 },
        { id: 'place-decor', label: 'Place Lantern', disabled: this.decorCount >= 6 },
      ],
    };
  }

  public dispose(): void {
    this.ctx.scene.remove(this.root);
    disposeObject3D(this.root);
  }
}
