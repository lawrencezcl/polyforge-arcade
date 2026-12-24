import { describe, expect, it } from 'vitest';
import { LEGACY_CSP, PORTAL_CSP, headersFile } from './headers.mjs';

describe('PORTAL_CSP', () => {
  it('allows WASM compilation for physics and model decoders', () => {
    expect(PORTAL_CSP).toContain("script-src 'self' 'wasm-unsafe-eval'");
    expect(PORTAL_CSP).toContain("'wasm-unsafe-eval'");
  });

  it('does not open the blanket unsafe-eval', () => {
    // 'wasm-unsafe-eval' contains the substring "unsafe-eval", so assert on
    // the full quoted token: 'unsafe-eval' (apostrophe directly before it).
    expect(PORTAL_CSP.includes("'unsafe-eval'")).toBe(false);
    expect(PORTAL_CSP).not.toContain("'unsafe-inline'");
  });

  it('keeps the rest of the policy same-origin only', () => {
    expect(PORTAL_CSP).toContain("default-src 'self'");
    expect(PORTAL_CSP).toContain('https://www.googletagmanager.com');
    expect(PORTAL_CSP).toContain('https://www.google-analytics.com');
    expect(PORTAL_CSP).toContain("object-src 'none'");
  });
});

describe('LEGACY_CSP', () => {
  it('still allows Google Fonts and inline content for the frozen site', () => {
    expect(LEGACY_CSP).toContain('https://fonts.googleapis.com');
    expect(LEGACY_CSP).toContain('https://fonts.gstatic.com');
    expect(LEGACY_CSP).toContain("'unsafe-inline'");
  });
});

describe('headersFile', () => {
  it('overrides the CSP for /next/* after the site-wide block', () => {
    const file = headersFile();
    const legacyIndex = file.indexOf('/*\n');
    const nextIndex = file.indexOf('/next/*');
    expect(legacyIndex).toBeGreaterThanOrEqual(0);
    expect(nextIndex).toBeGreaterThan(legacyIndex);
    expect(file).toContain('/next/*\n  ! Content-Security-Policy');
  });

  it('gives hashed assets immutable caching and HTML an edge-revalidated window', () => {
    const file = headersFile();
    expect(file).toContain(
      '/assets/*\n  ! Cache-Control\n  Cache-Control: public, max-age=31536000, immutable'
    );
    expect(file).toContain(
      '/next/assets/*\n  ! Cache-Control\n  Cache-Control: public, max-age=31536000, immutable'
    );
    // HTML stays fresh for browsers but may be reused at the edge for a minute,
    // and served stale for a day while it revalidates.
    expect(file).toContain('Cache-Control: public, max-age=0, s-maxage=60, stale-while-revalidate=86400');
  });

  it('caches prerendered OG images immutably and site files briefly', () => {
    const file = headersFile();
    expect(file).toContain('/og/*\n  ! Cache-Control\n  Cache-Control: public, max-age=31536000, immutable');
    expect(file).toContain('/sitemap.xml\n  ! Cache-Control\n  Cache-Control: public, max-age=3600');
    expect(file).toContain('/robots.txt\n  ! Cache-Control\n  Cache-Control: public, max-age=86400');
  });
});
