import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

/**
 * A D1 stand-in with real SQL semantics: `prepare().bind().first()/all()/run()`
 * backed by `node:sqlite`. Only the D1 surface this Worker uses exists.
 */
export class FakeD1 {
  private readonly db: DatabaseSync;

  /** `sql` is a migration script read from infra/migrations, never caller-typed SQL. */
  constructor(sql?: string) {
    this.db = new DatabaseSync(':memory:');
    if (sql) this.applyMigration(sql);
  }

  /**
   * Applies a migration one statement at a time through `prepare`, so the
   * helper never hands a whole script to the database. Statements are split on
   * `;` outside `--` comments, which is all our migrations contain.
   */
  private applyMigration(script: string): void {
    const withoutComments = script
      .split('\n')
      .filter((line) => !line.trimStart().startsWith('--'))
      .join('\n');
    for (const statement of withoutComments.split(';')) {
      if (statement.trim()) this.db.prepare(statement).run();
    }
  }

  /** Raw access for test fixtures (bypasses the D1 API). Single statement, bound parameters only. */
  run(sql: string, ...params: unknown[]): void {
    this.db.prepare(sql).run(...(params as never[]));
  }

  prepare(query: string) {
    return {
      bind: (...params: unknown[]) => {
        const statement = this.db.prepare(query);
        const args = params as never[];
        return {
          first: async <T>(): Promise<T | null> => (statement.get(...args) as T | undefined) ?? null,
          all: async <T>(): Promise<{ results: T[] }> => ({ results: statement.all(...args) as T[] }),
          run: async (): Promise<{ success: boolean }> => {
            statement.run(...args);
            return { success: true };
          },
        };
      },
      first: async <T>(): Promise<T | null> => (this.db.prepare(query).get() as T | undefined) ?? null,
      all: async <T>(): Promise<{ results: T[] }> => ({ results: this.db.prepare(query).all() as T[] }),
      run: async (): Promise<{ success: boolean }> => {
        this.db.prepare(query).run();
        return { success: true };
      },
    };
  }
}

export const MIGRATION_SQL = readFileSync(
  new URL('../../../infra/migrations/0001_scores.sql', import.meta.url),
  'utf8'
);

/** A catalog.gen.json fixture covering both scoring directions. */
export const TEST_CATALOG = {
  version: 1,
  generatedAt: '2026-12-06T00:00:00.000Z',
  games: [
    {
      id: 'demo-golf',
      title: 'Demo Golf',
      modes: [
        {
          id: 'daily-run',
          name: 'Daily Run',
          scoring: 'higher',
          seeded: true,
          leaderboard: true,
          scoreRange: { min: 0, max: 1000 },
        },
        { id: 'practice', name: 'Practice', scoring: 'higher', seeded: false, leaderboard: false },
      ],
    },
    {
      id: 'down-hill',
      title: 'Down Hill',
      modes: [
        {
          id: 'race',
          name: 'Race',
          scoring: 'lower',
          seeded: false,
          leaderboard: true,
          scoreRange: { min: 5, max: 500 },
        },
      ],
    },
  ],
};
