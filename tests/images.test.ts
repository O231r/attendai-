import { describe, expect, it } from 'vitest';
import { avatarGradient, initials } from '@/lib/images';

describe('initials', () => {
  it('takes the first letter of the first two words', () => {
    expect(initials('Sara Al-Qahtani')).toBe('SA');
    expect(initials('Omar')).toBe('O');
  });

  it('drops punctuation instead of rendering it (bug: "You (Owner)")', () => {
    expect(initials('You (Owner)')).toBe('YO');
    expect(initials('ACME, Inc.')).toBe('AI');
  });

  it('handles Arabic names', () => {
    // "سارة" starts with سين, "القحطاني" with alif — not ق.
    expect(initials('سارة القحطاني')).toBe('سا');
  });

  it('falls back rather than rendering an empty badge', () => {
    expect(initials(null)).toBe('?');
    expect(initials(undefined)).toBe('?');
    expect(initials('')).toBe('?');
    expect(initials('   ')).toBe('?');
    expect(initials('!!!')).toBe('?');
  });

  it('ignores extra words beyond two', () => {
    // Case is left to CSS (Avatar renders `uppercase`), because
    // uppercasing here would corrupt case-less Arabic.
    expect(initials('a b c d')).toBe('ab');
  });
});

describe('avatarGradient', () => {
  it('is stable for the same person', () => {
    expect(avatarGradient('emp-1')).toBe(avatarGradient('emp-1'));
  });

  it('returns a literal Tailwind class pair', () => {
    // Tailwind scans source text, so an interpolated class name
    // would never exist in the CSS. Guard against a regression to
    // `from-x-${n}`.
    for (const seed of ['a', 'emp-1', 'سارة', 'x'.repeat(40)]) {
      const g = avatarGradient(seed);
      expect(g).toMatch(/^from-[a-z]+-\d{3} to-[a-z]+-\d{3}$/);
    }
  });
});