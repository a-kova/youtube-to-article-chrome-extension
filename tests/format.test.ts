import { describe, expect, it } from 'vitest';
import { formatTimestamp, linkifyTimestamps, mergeSegments, parseTimestamp, timestampFromHref, blocksToLines } from '../src/lib/transcript/format';

describe('timestamps', () => {
  it('formats', () => {
    expect(formatTimestamp(0)).toBe('0:00');
    expect(formatTimestamp(65)).toBe('1:05');
    expect(formatTimestamp(754)).toBe('12:34');
    expect(formatTimestamp(3600)).toBe('1:00:00');
    expect(formatTimestamp(3725.9)).toBe('1:02:05');
  });
  it('parses', () => {
    expect(parseTimestamp('12:34')).toBe(754);
    expect(parseTimestamp('1:02:05')).toBe(3725);
    expect(parseTimestamp('nope')).toBeNull();
    expect(parseTimestamp('12')).toBeNull();
  });
});

describe('mergeSegments', () => {
  const segs = [
    { startSec: 0, text: 'Hello' },
    { startSec: 5, text: 'there  ' },
    { startSec: 24, text: 'still first block' },
    { startSec: 26, text: 'second block' },
    { startSec: 30, text: '   ' },
    { startSec: 60, text: 'third' },
  ];
  it('merges into ~25s blocks keyed by the first segment start', () => {
    const blocks = mergeSegments(segs, 25);
    expect(blocks).toEqual([
      { startSec: 0, text: 'Hello there still first block' },
      { startSec: 26, text: 'second block' },
      { startSec: 60, text: 'third' },
    ]);
  });
  it('renders [mm:ss] lines', () => {
    expect(blocksToLines(mergeSegments(segs, 25))).toBe('[0:00] Hello there still first block\n[0:26] second block\n[1:00] third');
  });
  it('handles empty input', () => {
    expect(mergeSegments([])).toEqual([]);
  });
});

describe('timestamp links', () => {
  it('linkifies bare timestamps only', () => {
    const md = '## Intro [1:05]\nSee [12:34] and [1:02:03](https://x.test) and [link](https://y.test).';
    expect(linkifyTimestamps(md, 'abc')).toBe(
      '## Intro [1:05](https://www.youtube.com/watch?v=abc&t=65s)\nSee [12:34](https://www.youtube.com/watch?v=abc&t=754s) and [1:02:03](https://x.test) and [link](https://y.test).',
    );
  });
  it('reads seconds back from a watch href', () => {
    expect(timestampFromHref('https://www.youtube.com/watch?v=abc&t=754s', 'abc')).toBe(754);
    expect(timestampFromHref('https://www.youtube.com/watch?v=other&t=754s', 'abc')).toBeNull();
    expect(timestampFromHref('https://example.com/watch?v=abc&t=5s', 'abc')).toBeNull();
    expect(timestampFromHref('not a url', 'abc')).toBeNull();
  });
});
