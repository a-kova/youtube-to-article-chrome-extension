import { describe, expect, it } from 'vitest';
import { buildTranscriptPrompt, buildVideoPrompt, truncate } from '../src/lib/prompt';
import type { VideoMeta } from '../src/lib/types';

const meta: VideoMeta = {
  videoId: 'abc123', title: 'My Talk', channel: 'Chan', description: 'd'.repeat(5000), durationSec: 3725,
  isLive: false, isUpcoming: false, isPrivate: false, tracks: [],
};
const segments = [
  { startSec: 0, text: 'Hello' }, { startSec: 10, text: 'world' }, { startSec: 40, text: 'next part' },
];

describe('buildTranscriptPrompt', () => {
  const p = buildTranscriptPrompt({ meta, segments, chapters: [{ startSec: 0, title: 'Intro' }, { startSec: 40, title: 'Part two' }], preset: 'blog', language: 'German' });
  const text = (p.userParts[0] as { text: string }).text;

  it('includes title, channel and url', () => {
    expect(text).toContain('Title: My Talk');
    expect(text).toContain('Channel: Chan');
    expect(text).toContain('https://www.youtube.com/watch?v=abc123');
  });
  it('truncates the description to ~2k chars', () => {
    const desc = text.split('Description:\n')[1].split('\n\nChapters:')[0];
    expect(desc.length).toBeLessThanOrEqual(2001);
    expect(desc.endsWith('…')).toBe(true);
  });
  it('includes chapters and merged [mm:ss] lines', () => {
    expect(text).toContain('Chapters:\n[0:00] Intro\n[0:40] Part two');
    expect(text).toContain('Transcript:\n[0:00] Hello world\n[0:40] next part');
  });
  it('system prompt carries preset, language and timestamp rules', () => {
    expect(p.systemPrompt).toContain('H2');
    expect(p.systemPrompt).toContain('in German');
    expect(p.systemPrompt).toContain('[12:34]');
    expect(p.systemPrompt).toContain('chapters');
  });
  it('omits the chapters block when there are none', () => {
    const q = buildTranscriptPrompt({ meta, segments, chapters: [], preset: 'takeaways', language: 'English' });
    expect((q.userParts[0] as any).text).not.toContain('Chapters:');
    expect(q.systemPrompt).toContain('Key takeaways');
  });
});

describe('buildVideoPrompt (path E)', () => {
  it('attaches the video by URL', () => {
    const p = buildVideoPrompt({ meta, preset: 'blog', language: 'English' });
    expect(p.userParts[0]).toEqual({ fileUri: 'https://www.youtube.com/watch?v=abc123' });
    expect('text' in p.userParts[1]).toBe(true);
  });
});

describe('truncate', () => {
  it('keeps short text', () => expect(truncate('abc', 10)).toBe('abc'));
});
