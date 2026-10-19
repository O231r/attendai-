import { describe, expect, it } from 'vitest';
import {
  currentToken,
  currentWindow,
  parseQrPayload,
  qrPayload,
  ROTATION_SECONDS,
  tokenForWindow,
  verifyToken,
} from '@/lib/qr/token';

const SECRET = 'a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4';
const BRANCH = 'dddddddd-1111-4111-8111-111111111111';

// A fixed instant so the tests never depend on the wall clock.
const T0 = Date.UTC(2026, 2, 18, 9, 0, 0);

describe('rotating window', () => {
  it('advances every ROTATION_SECONDS', () => {
    expect(ROTATION_SECONDS).toBe(30);
    const a = currentWindow(T0);
    const b = currentWindow(T0 + 29_000);
    const c = currentWindow(T0 + 30_000);
    expect(b.window).toBe(a.window);
    expect(c.window).toBe(a.window + 1);
  });

  it('reports a countdown that never exceeds the rotation length', () => {
    for (const offset of [0, 7_000, 29_999, 30_000, 58_000]) {
      const w = currentWindow(T0 + offset);
      expect(w.expiresInSeconds).toBeGreaterThan(0);
      expect(w.expiresInSeconds).toBeLessThanOrEqual(ROTATION_SECONDS);
    }
  });
});

describe('token', () => {
  it('is always six digits', () => {
    for (let w = 0; w < 200; w++) {
      expect(tokenForWindow(SECRET, w)).toMatch(/^\d{6}$/);
    }
  });

  it('changes every window, so a screenshot goes stale', () => {
    const codes = new Set(
      Array.from({ length: 60 }, (_, i) => tokenForWindow(SECRET, i))
    );
    // 60 windows, at most 10^6 codes — a collision across 60
    // samples would mean the folding is degenerate.
    expect(codes.size).toBeGreaterThan(55);
  });

  it('differs between branches sharing a time window', () => {
    const a = tokenForWindow(SECRET, 100);
    const b = tokenForWindow('ffffffffffffffffffffffffffffffff', 100);
    expect(a).not.toBe(b);
  });

  it('pads to keep the code six characters', () => {
    // Whatever the secret, the width must not collapse.
    const token = tokenForWindow(SECRET, 5);
    expect(token).toHaveLength(6);
  });
});

describe('verification', () => {
  it('accepts the code currently on screen', () => {
    const { token } = currentToken(SECRET, T0);
    expect(verifyToken(SECRET, token, T0)).toEqual({ ok: true });
  });

  it('tolerates one stale window so a slow scan still works', () => {
    // 10s INTO a window, so "20s ago" is the previous one rather
    // than sitting on the boundary — T0 is a round minute and
    // would otherwise straddle two windows.
    const now = T0 + 10_000;

    const current = currentToken(SECRET, now).token;
    expect(verifyToken(SECRET, current, now)).toEqual({ ok: true });

    // The previous window's code still verifies, but is reported
    // as expired so the UI can say "scan again" rather than
    // "wrong code".
    const stale = currentToken(SECRET, now - 20_000).token;
    expect(verifyToken(SECRET, stale, now)).toEqual({
      ok: false,
      reason: 'expired',
    });
  });

  it('rejects a code from the future, which would be a replay', () => {
    const future = currentToken(SECRET, T0 + ROTATION_SECONDS * 5_000).token;
    expect(verifyToken(SECRET, future, T0).ok).toBe(false);
  });

  it('rejects a code from another branch', () => {
    const other = currentToken('ffffffffffffffffffffffffffffffff', T0).token;
    expect(verifyToken(SECRET, other, T0)).toEqual({
      ok: false,
      reason: 'wrong',
    });
  });

  it('rejects malformed input without throwing', () => {
    for (const bad of ['', '123', 'abcdef', '1234567', '   ']) {
      expect(verifyToken(SECRET, bad, T0)).toEqual({
        ok: false,
        reason: 'malformed',
      });
    }
  });

  it('ignores spaces and dashes a person may type', () => {
    const { token } = currentToken(SECRET, T0);
    const pretty = `${token.slice(0, 3)} ${token.slice(3)}`;
    expect(verifyToken(SECRET, pretty, T0)).toEqual({ ok: true });
  });
});

describe('payload', () => {
  it('round-trips branch and code', () => {
    const { token } = currentToken(SECRET, T0);
    const parsed = parseQrPayload(qrPayload(SECRET, BRANCH, T0));
    expect(parsed).toEqual({ branchId: BRANCH, token });
  });

  it('falls back to a bare code when something else is scanned', () => {
    expect(parseQrPayload('482913')).toEqual({
      branchId: null,
      token: '482913',
    });
  });
});