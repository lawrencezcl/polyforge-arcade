import type { GameId, IGameModule } from './types';
import { CrashLabGame } from './impl/CrashLabGame';
import { NeonDriftGame } from './impl/NeonDriftGame';
import { OneMoreJumpGame } from './impl/OneMoreJumpGame';
import { TinyArenaGame } from './impl/TinyArenaGame';
import { PortalPuzzlerGame } from './impl/PortalPuzzlerGame';
import { IslandForgeGame } from './impl/IslandForgeGame';
import { BlobBrawlGame } from './impl/BlobBrawlGame';
import { DeepSeaSalvageGame } from './impl/DeepSeaSalvageGame';
import { TowerTacticsGame } from './impl/TowerTacticsGame';
import { PetPlanetGame } from './impl/PetPlanetGame';

export function createGameModule(id: GameId): IGameModule {
  switch (id) {
    case 'crash-lab':
      return new CrashLabGame();
    case 'neon-drift':
      return new NeonDriftGame();
    case 'one-more-jump':
      return new OneMoreJumpGame();
    case 'tiny-arena':
      return new TinyArenaGame();
    case 'portal-puzzler':
      return new PortalPuzzlerGame();
    case 'island-forge':
      return new IslandForgeGame();
    case 'blob-brawl':
      return new BlobBrawlGame();
    case 'deep-sea-salvage':
      return new DeepSeaSalvageGame();
    case 'tower-tactics':
      return new TowerTacticsGame();
    case 'pet-planet':
      return new PetPlanetGame();
  }
}
