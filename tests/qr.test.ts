import { describe, expect, it } from 'vitest';
import { generateJoinQrPng } from '../lib/qr';

describe('generateJoinQrPng', () => {
  it('produces a valid PNG', async () => {
    const png = await generateJoinQrPng('downtown-rivalry');
    // PNG magic number: 89 50 4E 47 0D 0A 1A 0A
    expect(Array.from(png.slice(0, 8))).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    expect(png.length).toBeGreaterThan(100);
  });
});
