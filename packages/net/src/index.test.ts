// @vitest-environment jsdom
// jsdom provides `navigator.onLine`, which `createNet` requires to consider
// itself online; Node's bare navigator has no `onLine` and would short-circuit
// every call to its offline fast-path.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createNet } from './index';

type FetchMock = ReturnType<typeof vi.fn>;

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('createNet', () => {
  let fetchMock: FetchMock;

  beforeEach(() => {
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('reports online from navigator.onLine', () => {
    expect(createNet().online).toBe(true);
    vi.stubGlobal('navigator', { onLine: false });
    expect(createNet().online).toBe(false);
  });

  it('fetches the leaderboard with query parameters and validates entries', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        entries: [
          { rank: 1, name: 'anon', score: 42, mode: 'daily-run', achievedAt: '2026-12-06T00:00:00.000Z' },
        ],
      })
    );
    const net = createNet({ baseUrl: 'https://api.example.com' });
    const entries = await net.leaderboard({
      gameId: 'mini-golf',
      mode: 'daily-run',
      scope: 'daily',
      limit: 5,
    });
    expect(entries).toEqual([
      { rank: 1, name: 'anon', score: 42, mode: 'daily-run', achievedAt: '2026-12-06T00:00:00.000Z' },
    ]);
    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.example.com/api/leaderboard?gameId=mini-golf&mode=daily-run&scope=daily&limit=5',
      expect.objectContaining({ signal: expect.any(AbortSignal) })
    );
  });

  it('returns [] on HTTP errors, schema mismatches and offline state', async () => {
    const net = createNet();
    fetchMock.mockResolvedValue(jsonResponse({ entries: 'garbage' }, 200));
    expect(await net.leaderboard({ gameId: 'g', mode: 'm' })).toEqual([]);

    fetchMock.mockResolvedValue(jsonResponse({ error: 'boom' }, 500));
    expect(await net.leaderboard({ gameId: 'g', mode: 'm' })).toEqual([]);

    vi.stubGlobal('navigator', { onLine: false });
    fetchMock.mockClear();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(await net.leaderboard({ gameId: 'g', mode: 'm' })).toEqual([]);
    expect(await net.submitScore({ gameId: 'g', mode: 'm', score: 1 })).toEqual({ accepted: false });
    expect(await net.dailySeed('g')).toBeNull();
  });

  it('returns [] when fetch rejects or hangs past the timeout', async () => {
    fetchMock.mockRejectedValue(new TypeError('network down'));
    const net = createNet();
    expect(await net.leaderboard({ gameId: 'g', mode: 'm' })).toEqual([]);

    const hanging = vi.fn(
      (_url: string, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
        })
    );
    vi.stubGlobal('fetch', hanging);
    const impatient = createNet({ timeoutMs: 20 });
    expect(await impatient.leaderboard({ gameId: 'g', mode: 'm' })).toEqual([]);
    expect(await impatient.submitScore({ gameId: 'g', mode: 'm', score: 1 })).toEqual({ accepted: false });
    expect(await impatient.dailySeed('g')).toBeNull();
  });

  it('posts scores as JSON and maps accepted/rank', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ accepted: true, rank: 3 }));
    const net = createNet();
    const result = await net.submitScore({ gameId: 'mini-golf', mode: 'daily-run', score: 120, seed: 99 });
    expect(result).toEqual({ accepted: true, rank: 3 });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/scores');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body as string)).toEqual({
      gameId: 'mini-golf',
      mode: 'daily-run',
      score: 120,
      seed: 99,
    });
    expect((init.headers as Record<string, string>)['Content-Type']).toBe('application/json');
  });

  it('degrades to accepted:false on rejection, bad schema or JSON garbage', async () => {
    const net = createNet();
    fetchMock.mockResolvedValue(jsonResponse({ accepted: false, reason: 'rate limited' }, 429));
    expect(await net.submitScore({ gameId: 'g', mode: 'm', score: 1 })).toEqual({ accepted: false });

    fetchMock.mockResolvedValue(jsonResponse({ accepted: true }));
    expect(await net.submitScore({ gameId: 'g', mode: 'm', score: 1 })).toEqual({ accepted: false });

    fetchMock.mockResolvedValue(new Response('<html>', { status: 200 }));
    expect(await net.submitScore({ gameId: 'g', mode: 'm', score: 1 })).toEqual({ accepted: false });
  });

  it('fetches the daily seed with an optional date key', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ gameId: 'g', date: '2026-12-06', seed: 123 }));
    expect(await createNet().dailySeed('g', '2026-12-06')).toBe(123);
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/daily-seed?gameId=g&date=2026-12-06',
      expect.objectContaining({ signal: expect.any(AbortSignal) })
    );

    fetchMock.mockResolvedValue(jsonResponse({ gameId: 'g', date: '2026-12-06' }));
    expect(await createNet().dailySeed('g')).toBeNull();
  });
});
