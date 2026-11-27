import { describe, expect, it } from 'vitest';
import { buildPanelParams, extractPanelParams, parseGetPanel } from '../src/lib/transcript/panel';
import { fixture } from './helpers';

describe('get_panel parsing (real response fixtures)', () => {
  it('parses a short video', () => {
    const { segments, chapters } = parseGetPanel(fixture('get_panel.jNQXAC9IVRw.json'));
    expect(segments).toHaveLength(3);
    expect(segments[0]).toEqual({ startSec: 1, text: expect.stringContaining('in front of the elephants') });
    expect(segments.map((s) => s.startSec)).toEqual([...segments.map((s) => s.startSec)].sort((a, b) => a - b));
    expect(chapters).toEqual([{ startSec: 0, title: 'Intro' }, { startSec: 5, title: 'The cool thing' }]);
  });

  it('parses chapters and start seconds on a longer video', () => {
    const { segments, chapters } = parseGetPanel(fixture('get_panel.arj7oStGLkU.json'));
    expect(segments.length).toBeGreaterThan(30);
    expect(segments[0]).toEqual({ startSec: 12, text: 'So in college, I was a government major, which means I had to write a lot of papers.' });
    expect(segments[25].startSec).toBe(178); // first segment of the second section, "2:58"
    expect(chapters[0]).toEqual({ startSec: 0, title: 'My procrastination journey' });
    expect(chapters.length).toBe(2);
    expect(chapters[1].startSec).toBeGreaterThan(100);
  });

  it('returns empty data for an unexpected shape', () => {
    expect(parseGetPanel({})).toEqual({ segments: [], chapters: [] });
    expect(parseGetPanel(null)).toEqual({ segments: [], chapters: [] });
  });
});

describe('panel params', () => {
  it('extracts params from ytInitialData', () => {
    const data = fixture('ytInitialData.panelParams.jNQXAC9IVRw.json');
    expect(extractPanelParams(data)).toBe('qgkPCgtqTlFYQUM5SVZSdxgB');
  });

  it('ignores data that only has the legacy get_transcript endpoint', () => {
    expect(extractPanelParams(fixture('ytInitialData.panels.jNQXAC9IVRw.json'))).toBeNull();
    expect(extractPanelParams(null)).toBeNull();
  });

  it('can rebuild the exact params YouTube embeds from the video id', () => {
    expect(buildPanelParams('jNQXAC9IVRw')).toBe(extractPanelParams(fixture('ytInitialData.panelParams.jNQXAC9IVRw.json')));
    expect(buildPanelParams('arj7oStGLkU')).toBe(extractPanelParams(fixture('ytInitialData.panelParams.arj7oStGLkU.json')));
  });
});
