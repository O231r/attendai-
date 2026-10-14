import { describe, expect, it } from 'vitest';
import en from '../messages/en.json';
import ar from '../messages/ar.json';

/**
 * i18n parity: every key must exist in BOTH catalogs
 * so a missing translation can never ship (RTL/LTR
 * switch would show raw keys).
 */

type Json = Record<string, unknown>;

function keys(obj: Json, prefix = ''): string[] {
  const result: string[] = [];
  for (const [k, v] of Object.entries(obj)) {
    const path = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      result.push(...keys(v as Json, path));
    } else {
      result.push(path);
    }
  }
  return result;
}

describe('i18n catalogs', () => {
  const enKeys = keys(en as Json);
  const arKeys = keys(ar as Json);

  it('every English key exists in Arabic', () => {
    const missing = enKeys.filter((k) => !arKeys.includes(k));
    expect(missing, `missing in ar: ${missing.join(', ')}`).toEqual([]);
  });

  it('every Arabic key exists in English', () => {
    const extra = arKeys.filter((k) => !enKeys.includes(k));
    expect(extra, `missing in en: ${extra.join(', ')}`).toEqual([]);
  });

  it('both catalogs are non-trivial', () => {
    expect(enKeys.length).toBeGreaterThan(100);
    expect(arKeys.length).toBeGreaterThan(100);
  });
});
