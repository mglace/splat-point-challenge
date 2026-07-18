import { describe, expect, it } from 'vitest';
import { slugify } from '../lib/slug';

describe('slugify', () => {
  it('lowercases and hyphenates', () => {
    expect(slugify('Downtown Rivalry')).toBe('downtown-rivalry');
  });

  it('strips punctuation', () => {
    expect(slugify("Jamie's Summer Challenge!!")).toBe('jamie-s-summer-challenge');
  });

  it('falls back for an all-punctuation name', () => {
    expect(slugify('!!!')).toBe('competition');
  });
});
