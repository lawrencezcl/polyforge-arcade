/**
 * Typed access to the generated catalog (`catalog.gen.json`, written by
 * `tools/gen-catalog.mjs` during `pnpm build`). The Worker trusts nothing the
 * client claims: every game/mode must exist here before a score is accepted.
 */
import catalogJson from './catalog.gen.json';

export interface CatalogMode {
  id: string;
  name: string;
  /** Which direction is better on the leaderboard. */
  scoring: 'higher' | 'lower';
  seeded: boolean;
  leaderboard: boolean;
  scoreRange?: { min: number; max: number };
}

export interface CatalogGame {
  id: string;
  title: string;
  modes: CatalogMode[];
}

export interface Catalog {
  version: number;
  generatedAt: string;
  games: CatalogGame[];
}

/** The whole generated catalog (also used by the retention job). */
export const catalog: Catalog = catalogJson as Catalog;

export function findGame(gameId: string): CatalogGame | undefined {
  return catalog.games.find((game) => game.id === gameId);
}

export function findMode(gameId: string, modeId: string): CatalogMode | undefined {
  return findGame(gameId)?.modes.find((mode) => mode.id === modeId);
}
