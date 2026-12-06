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
    expect(PORTAL_CSP).not.toContain('http');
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

  it('gives hashed assets immutable caching and HTML must-revalidate', () => {
    const file = headersFile();
    expect(file).toContain(
      '/assets/*\n  ! Cache-Control\n  Cache-Control: public, max-age=31556952, immutable'
    );
    expect(file).toContain(
      '/next/assets/*\n  ! Cache-Control\n  Cache-Control: public, max-age=31556952, immutable'
    );
    expect(file).toContain('Cache-Control: public, max-age=0, must-revalidate');
  });
});
