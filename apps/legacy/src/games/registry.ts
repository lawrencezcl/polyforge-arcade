import type { GameId, IGameModule } from './types';

export async function createGameModule(id: GameId): Promise<IGameModule> {
  switch (id) {
    // === Original 10 Classics ===
    case 'crash-lab': {
      const { CrashLabGame } = await import('./impl/CrashLabGame');
      return new CrashLabGame();
    }
    case 'neon-drift': {
      const { NeonDriftGame } = await import('./impl/NeonDriftGame');
      return new NeonDriftGame();
    }
    case 'one-more-jump': {
      const { OneMoreJumpGame } = await import('./impl/OneMoreJumpGame');
      return new OneMoreJumpGame();
    }
    case 'tiny-arena': {
      const { TinyArenaGame } = await import('./impl/TinyArenaGame');
      return new TinyArenaGame();
    }
    case 'portal-puzzler': {
      const { PortalPuzzlerGame } = await import('./impl/PortalPuzzlerGame');
      return new PortalPuzzlerGame();
    }
    case 'island-forge': {
      const { IslandForgeGame } = await import('./impl/IslandForgeGame');
      return new IslandForgeGame();
    }
    case 'blob-brawl': {
      const { BlobBrawlGame } = await import('./impl/BlobBrawlGame');
      return new BlobBrawlGame();
    }
    case 'deep-sea-salvage': {
      const { DeepSeaSalvageGame } = await import('./impl/DeepSeaSalvageGame');
      return new DeepSeaSalvageGame();
    }
    case 'tower-tactics': {
      const { TowerTacticsGame } = await import('./impl/TowerTacticsGame');
      return new TowerTacticsGame();
    }
    case 'pet-planet': {
      const { PetPlanetGame } = await import('./impl/PetPlanetGame');
      return new PetPlanetGame();
    }

    // === Group 01: Mobility & Traversal ===
    case 'skyhook-courier': {
      const { SkyhookCourierGame } = await import('./impl50/group01Mobility');
      return new SkyhookCourierGame();
    }
    case 'hoverboard-halfpipe': {
      const { HoverboardHalfpipeGame } = await import('./impl50/group01Mobility');
      return new HoverboardHalfpipeGame();
    }
    case 'rooftop-parkour-trials': {
      const { RooftopParkourTrialsGame } = await import('./impl50/group01Mobility');
      return new RooftopParkourTrialsGame();
    }
    case 'creature-courier': {
      const { CreatureCourierGame } = await import('./impl50/group01Mobility');
      return new CreatureCourierGame();
    }
    case 'snowplow-rescue': {
      const { SnowplowRescueGame } = await import('./impl50/group01Mobility');
      return new SnowplowRescueGame();
    }

    // === Group 02: Physics Toys ===
    case 'magnet-mayhem': {
      const { MagnetMayhemGame } = await import('./impl50/group02Physics');
      return new MagnetMayhemGame();
    }
    case 'micro-golf-worlds': {
      const { MicroGolfWorldsGame } = await import('./impl50/group02Physics');
      return new MicroGolfWorldsGame();
    }
    case 'pinball-planet': {
      const { PinballPlanetGame } = await import('./impl50/group02Physics');
      return new PinballPlanetGame();
    }
    case 'cannonball-architect': {
      const { CannonballArchitectGame } = await import('./impl50/group02Physics');
      return new CannonballArchitectGame();
    }
    case 'balance-bistro': {
      const { BalanceBistroGame } = await import('./impl50/group02Physics');
      return new BalanceBistroGame();
    }

    // === Group 03: Engineering & Construction ===
    case 'marble-factory': {
      const { MarbleFactoryGame } = await import('./impl50/group03Engineering');
      return new MarbleFactoryGame();
    }
    case 'stack-architect': {
      const { StackArchitectGame } = await import('./impl50/group03Engineering');
      return new StackArchitectGame();
    }
    case 'bridge-builder-blitz': {
      const { BridgeBuilderBlitzGame } = await import('./impl50/group03Engineering');
      return new BridgeBuilderBlitzGame();
    }
    case 'mech-workshop-duel': {
      const { MechWorkshopDuelGame } = await import('./impl50/group03Engineering');
      return new MechWorkshopDuelGame();
    }
    case 'blocksmith-arena': {
      const { BlocksmithArenaGame } = await import('./impl50/group03Engineering');
      return new BlocksmithArenaGame();
    }

    // === Group 04: Spatial Puzzles ===
    case 'shadow-switch': {
      const { ShadowSwitchGame } = await import('./impl50/group04SpatialPuzzle');
      return new ShadowSwitchGame();
    }
    case 'folded-city': {
      const { FoldedCityGame } = await import('./impl50/group04SpatialPuzzle');
      return new FoldedCityGame();
    }
    case 'color-circuit': {
      const { ColorCircuitGame } = await import('./impl50/group04SpatialPuzzle');
      return new ColorCircuitGame();
    }
    case 'echo-maze': {
      const { EchoMazeGame } = await import('./impl50/group04SpatialPuzzle');
      return new EchoMazeGame();
    }
    case 'mirror-dimension': {
      const { MirrorDimensionGame } = await import('./impl50/group04SpatialPuzzle');
      return new MirrorDimensionGame();
    }

    // === Group 05: Mystery & Time ===
    case 'tiny-detective-3d': {
      const { TinyDetective3DGame } = await import('./impl50/group05MysteryTime');
      return new TinyDetective3DGame();
    }
    case 'treasure-map-cartographer': {
      const { TreasureMapCartographerGame } = await import('./impl50/group05MysteryTime');
      return new TreasureMapCartographerGame();
    }
    case 'museum-heist-puzzle': {
      const { MuseumHeistPuzzleGame } = await import('./impl50/group05MysteryTime');
      return new MuseumHeistPuzzleGame();
    }
    case 'time-loop-workshop': {
      const { TimeLoopWorkshopGame } = await import('./impl50/group05MysteryTime');
      return new TimeLoopWorkshopGame();
    }
    case 'world-seed-challenge': {
      const { WorldSeedChallengeGame } = await import('./impl50/group05MysteryTime');
      return new WorldSeedChallengeGame();
    }

    // === Group 06: Dispatch & Traffic ===
    case 'train-dispatcher': {
      const { TrainDispatcherGame } = await import('./impl50/group06DispatchTraffic');
      return new TrainDispatcherGame();
    }
    case 'airport-ground-crew': {
      const { AirportGroundCrewGame } = await import('./impl50/group06DispatchTraffic');
      return new AirportGroundCrewGame();
    }
    case 'subway-signal-sprint': {
      const { SubwaySignalSprintGame } = await import('./impl50/group06DispatchTraffic');
      return new SubwaySignalSprintGame();
    }
    case 'volcano-island-evacuation': {
      const { VolcanoIslandEvacuationGame } = await import('./impl50/group06DispatchTraffic');
      return new VolcanoIslandEvacuationGame();
    }
    case 'robo-rescue-dispatch': {
      const { RoboRescueDispatchGame } = await import('./impl50/group06DispatchTraffic');
      return new RoboRescueDispatchGame();
    }

    // === Group 07: Tycoon & Infrastructure ===
    case 'kitchen-rush-3d': {
      const { KitchenRush3DGame } = await import('./impl50/group07TycoonSim');
      return new KitchenRush3DGame();
    }
    case 'mall-manager-mini': {
      const { MallManagerMiniGame } = await import('./impl50/group07TycoonSim');
      return new MallManagerMiniGame();
    }
    case 'theme-park-queue': {
      const { ThemeParkQueueGame } = await import('./impl50/group07TycoonSim');
      return new ThemeParkQueueGame();
    }
    case 'city-waterworks': {
      const { CityWaterworksGame } = await import('./impl50/group07TycoonSim');
      return new CityWaterworksGame();
    }
    case 'power-grid-panic': {
      const { PowerGridPanicGame } = await import('./impl50/group07TycoonSim');
      return new PowerGridPanicGame();
    }

    // === Group 08: Exploration & Science ===
    case 'orbit-salvagers': {
      const { OrbitSalvagersGame } = await import('./impl50/group08Exploration');
      return new OrbitSalvagersGame();
    }
    case 'dino-dig-site': {
      const { DinoDigSiteGame } = await import('./impl50/group08Exploration');
      return new DinoDigSiteGame();
    }
    case 'crystal-cavern-miner': {
      const { CrystalCavernMinerGame } = await import('./impl50/group08Exploration');
      return new CrystalCavernMinerGame();
    }
    case 'wildlife-photo-safari': {
      const { WildlifePhotoSafariGame } = await import('./impl50/group08Exploration');
      return new WildlifePhotoSafariGame();
    }
    case 'fossil-sorter': {
      const { FossilSorterGame } = await import('./impl50/group08Exploration');
      return new FossilSorterGame();
    }

    // === Group 09: Strategy & Lab ===
    case 'ant-colony-architect': {
      const { AntColonyArchitectGame } = await import('./impl50/group09StrategyLab');
      return new AntColonyArchitectGame();
    }
    case 'weather-lab': {
      const { WeatherLabGame } = await import('./impl50/group09StrategyLab');
      return new WeatherLabGame();
    }
    case 'starship-crew-manager': {
      const { StarshipCrewManagerGame } = await import('./impl50/group09StrategyLab');
      return new StarshipCrewManagerGame();
    }
    case 'robot-repair-bay': {
      const { RobotRepairBayGame } = await import('./impl50/group09StrategyLab');
      return new RobotRepairBayGame();
    }
    case 'potion-lab-3d': {
      const { PotionLab3DGame } = await import('./impl50/group09StrategyLab');
      return new PotionLab3DGame();
    }

    // === Group 10: Creative, Rhythm & Builders ===
    case 'battle-chef-arena': {
      const { BattleChefArenaGame } = await import('./impl50/group10CreativeRhythm');
      return new BattleChefArenaGame();
    }
    case 'beat-blocks-3d': {
      const { BeatBlocks3DGame } = await import('./impl50/group10CreativeRhythm');
      return new BeatBlocks3DGame();
    }
    case 'light-painter': {
      const { LightPainterGame } = await import('./impl50/group10CreativeRhythm');
      return new LightPainterGame();
    }
    case 'mini-golf-course-builder': {
      const { MiniGolfCourseBuilderGame } = await import('./impl50/group10CreativeRhythm');
      return new MiniGolfCourseBuilderGame();
    }
    case 'dungeon-room-designer': {
      const { DungeonRoomDesignerGame } = await import('./impl50/group10CreativeRhythm');
      return new DungeonRoomDesignerGame();
    }

    default: {
      const _exhaustive: never = id;
      throw new Error(`Unknown game id: ${String(_exhaustive)}`);
    }
  }
}
