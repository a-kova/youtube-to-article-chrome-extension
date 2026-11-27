import { describe, expect, it } from 'vitest';
import { computeCost, formatUsd, priceFor } from '../src/lib/pricing';

const ts = (iso: string) => Date.parse(iso);

describe('pricing by date', () => {
  it('uses the old price through 2026-12-31 (UTC)', () => {
    expect(priceFor(ts('2026-11-27T10:00:00Z'))).toMatchObject({ inputPer1M: 0.75, outputPer1M: 3.75 });
    expect(priceFor(ts('2026-12-31T23:59:59.999Z'))).toMatchObject({ inputPer1M: 0.75, outputPer1M: 3.75 });
  });
  it('switches exactly at 2027-01-01 (UTC)', () => {
    expect(priceFor(ts('2027-01-01T00:00:00.000Z'))).toMatchObject({ inputPer1M: 1.5, outputPer1M: 7.5, effectiveFrom: '2027-01-01' });
    expect(priceFor(ts('2030-06-01T00:00:00Z'))).toMatchObject({ inputPer1M: 1.5, outputPer1M: 7.5 });
  });
  it('override wins and is flagged', () => {
    expect(priceFor(ts('2026-11-27T00:00:00Z'), undefined, { inputPer1M: 1, outputPer1M: 2 })).toMatchObject({ inputPer1M: 1, outputPer1M: 2, overridden: true });
  });
  it('throws for an unknown model', () => {
    expect(() => priceFor(0, 'nope')).toThrow();
  });
});

describe('computeCost', () => {
  it('bills thinking tokens as output', () => {
    const price = { inputPer1M: 0.75, outputPer1M: 3.75 };
    // 10k in, 1k out, 500 thinking
    expect(computeCost({ promptTokens: 10_000, outputTokens: 1000, thoughtsTokens: 500 }, price)).toBeCloseTo(0.0075 + 0.005625, 10);
    expect(computeCost({ promptTokens: 0, outputTokens: 0, thoughtsTokens: 0 }, price)).toBe(0);
  });
});

describe('formatUsd', () => {
  it('uses 4 decimals under a cent, 2 otherwise', () => {
    expect(formatUsd(0.0041)).toBe('$0.0041');
    expect(formatUsd(0)).toBe('$0.0000');
    expect(formatUsd(0.0099)).toBe('$0.0099');
    expect(formatUsd(0.01)).toBe('$0.01');
    expect(formatUsd(12.345)).toBe('$12.35');
  });
});
