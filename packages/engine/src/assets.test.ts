import type { AssetManifest, AudioService } from '@polyforge/game-sdk';
import { createMockAudio } from '@polyforge/game-sdk/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAssetLoader } from './assets';

// glTF models need a browser (WebGL, workers, Image decoding) — that part is
// exercised with a real GLB in the dev preview page, not here.

function manifestOf(...entries: AssetManifest['assets']): AssetManifest {
  return { assets: entries };
}

/** Fetch stub serving an in-memory map of url → body, with call tracking. */
function stubFetch(bodies: Record<string, string | Uint8Array>, status = 200) {
  const inflight: { current: number; max: number } = { current: 0, max: 0 };
  const fetchMock = vi.fn(async (url: string) => {
    inflight.current += 1;
    inflight.max = Math.max(inflight.max, inflight.current);
    await new Promise((resolve) => setTimeout(resolve, 5)); // force real overlap
    inflight.current -= 1;
    if (status !== 200) return new Response('nope', { status, statusText: 'boom' });
    const body = bodies[url];
    if (body === undefined) return new Response('missing', { status: 404 });
    const data = typeof body === 'string' ? body : body;
    return new Response(data as BodyInit, { status: 200 });
  });
  vi.stubGlobal('fetch', fetchMock);
  return { inflight, fetchMock };
}

const jsonBody = JSON.stringify({ level: 1 });

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('createAssetLoader.load — json/binary/audio', () => {
  it('loads json and binary entries into the store', async () => {
    const bytes = new Uint8Array([1, 2, 3]);
    stubFetch({
      '/a.json': jsonBody,
      '/b.bin': bytes,
    });
    const loader = createAssetLoader();
    const store = await loader.load(
      manifestOf(
        { key: 'level', url: '/a.json', kind: 'json' },
        { key: 'blob', url: '/b.bin', kind: 'binary' }
      ),
      createMockAudio()
    );
    expect(store.json<{ level: number }>('level')).toEqual({ level: 1 });
    // `binary` entries are exposed as raw bytes and count for `has`.
    expect(store.binary('blob')).toEqual(expect.any(ArrayBuffer));
    expect(store.has('blob')).toBe(true);
    expect(store.has('nothing')).toBe(false);
    expect(() => store.json('nothing')).toThrow(/No asset loaded under key "nothing"/);
  });

  it('hands audio buffers to the audio service under the entry key', async () => {
    stubFetch({ '/hit.ogg': new Uint8Array([9, 9, 9]) });
    const audio: AudioService & { loaded: Array<[string, ArrayBuffer]> } = Object.assign(createMockAudio(), {
      loaded: [],
    });
    const decoded = { duration: 0.25 } as unknown as AudioBuffer;
    audio.loadAudio = async (key, data) => {
      audio.loaded.push([key, data]);
      return decoded;
    };
    const loader = createAssetLoader();
    const store = await loader.load(manifestOf({ key: 'hit', url: '/hit.ogg', kind: 'audio' }), audio);
    expect(audio.loaded).toHaveLength(1);
    expect(audio.loaded[0]?.[0]).toBe('hit');
    expect(audio.loaded[0]?.[1].byteLength).toBe(3);
    expect(store.audio('hit')).toBe(decoded); // the decoded sample is readable for custom playback
    expect(store.has('hit')).toBe(true);
  });

  it('reports byte-weighted progress as entries complete', async () => {
    stubFetch({
      '/big.json': jsonBody,
      '/small.json': jsonBody,
    });
    const loader = createAssetLoader();
    const updates: Array<{ fraction: number; total: number; loaded: number }> = [];
    await loader.load(
      manifestOf(
        { key: 'big', url: '/big.json', kind: 'json', bytes: 8000 },
        { key: 'small', url: '/small.json', kind: 'json', bytes: 2000 }
      ),
      createMockAudio(),
      (p) => updates.push({ fraction: p.fraction, total: p.total, loaded: p.loaded })
    );
    // 10 workers run concurrently; the order of completion may vary, so check
    // the shape: total is the byte sum, fractions are in [0,1] and end at 1.
    expect(updates.every((u) => u.total === 10000)).toBe(true);
    expect(updates.every((u) => u.fraction >= 0 && u.fraction <= 1)).toBe(true);
    const last = updates[updates.length - 1];
    expect(last).toMatchObject({ fraction: 1, loaded: 10000 });
    // Some intermediate report must show a partial fraction.
    expect(updates.some((u) => u.fraction > 0 && u.fraction < 1)).toBe(true);
  });

  it('caps concurrency at 6', async () => {
    const bodies: Record<string, string> = {};
    for (let i = 0; i < 12; i++) bodies[`/f${i}.json`] = jsonBody;
    const { inflight } = stubFetch(bodies);
    const loader = createAssetLoader();
    await loader.load(
      manifestOf(
        ...Array.from({ length: 12 }, (_, i) => ({ key: `f${i}`, url: `/f${i}.json`, kind: 'json' as const }))
      ),
      createMockAudio()
    );
    expect(inflight.max).toBeLessThanOrEqual(6);
    expect(inflight.max).toBeGreaterThan(1); // actually parallel, not serialised
  });

  it('fails the whole load when one entry fails, with key and url in the message', async () => {
    stubFetch(
      {
        '/good.json': jsonBody,
        '/bad.json': '',
      },
      500
    );
    const loader = createAssetLoader();
    await expect(
      loader.load(
        manifestOf(
          { key: 'good', url: '/good.json', kind: 'json' },
          { key: 'bad', url: '/bad.json', kind: 'json' }
        ),
        createMockAudio()
      )
    ).rejects.toThrow(/asset "bad" \(\/bad\.json\): HTTP 500 boom/);
  });

  it('fails when a url is missing entirely (404)', async () => {
    stubFetch({});
    const loader = createAssetLoader();
    await expect(
      loader.load(manifestOf({ key: 'gone', url: '/nowhere.json', kind: 'json' }), createMockAudio())
    ).rejects.toThrow(/gone/);
  });
});
