import { describe, expect, it } from 'vitest';
import { formatDuration, readingMinutes } from '../src/lib/readingTime';
import { metaLineText } from '../src/lib/metaLine';

const words = (n: number) => Array.from({ length: n }, () => 'word').join(' ');

describe('readingMinutes', () => {
  it('words / 230 rounded up', () => {
    expect(readingMinutes(words(230))).toBe(1);
    expect(readingMinutes(words(231))).toBe(2);
    expect(readingMinutes(words(2760))).toBe(12);
  });
  it('is at least 1 for short text and 0 for empty', () => {
    expect(readingMinutes('Hi')).toBe(1);
    expect(readingMinutes('')).toBe(0);
    expect(readingMinutes('# \n---')).toBe(0);
  });
  it('ignores markdown syntax and link urls', () => {
    expect(readingMinutes(`# Title\n\n[${words(10)}](https://example.com/very/long/url) ${'**bold**'}`)).toBe(1);
  });
  it('CJK uses chars / 500', () => {
    expect(readingMinutes('字'.repeat(500))).toBe(1);
    expect(readingMinutes('字'.repeat(501))).toBe(2);
    expect(readingMinutes('あ'.repeat(1000))).toBe(2);
  });
  it('mixes CJK and words', () => {
    expect(readingMinutes('字'.repeat(250) + ' ' + words(115))).toBe(1); // 0.5 + 0.5
    expect(readingMinutes('字'.repeat(250) + ' ' + words(116))).toBe(2);
  });
});

describe('meta line', () => {
  it('formats durations', () => {
    expect(formatDuration(47 * 60)).toBe('47 min');
    expect(formatDuration(20)).toBe('1 min');
    expect(formatDuration(3600)).toBe('1 h');
    expect(formatDuration(125 * 60)).toBe('2 h 5 min');
  });
  it('matches the spec example', () => {
    expect(metaLineText({ readingMinutes: 12, durationSec: 47 * 60 }, 0.0041)).toBe('12 min read · from a 47 min video · $0.0041');
    expect(metaLineText({ readingMinutes: 12, durationSec: 47 * 60 })).toBe('12 min read · from a 47 min video');
  });
});
