import { describe, expect, it, vi } from 'vitest';
import { fetchVideoData } from '../src/lib/transcript/innertube';
import { extractJsonAfter, parseTracks, parseVideoMeta, parseWatchPage } from '../src/lib/transcript/watchPage';
import { fixture } from './helpers';

const player = fixture('playerResponse.arj7oStGLkU.json');
const panelParams = fixture('ytInitialData.panelParams.arj7oStGLkU.json');
const panel = fixture('get_panel.arj7oStGLkU.json');

function watchHtml(pr: unknown, initialData: unknown = panelParams) {
  return `<html><script>var ytInitialPlayerResponse = ${JSON.stringify(pr)};</script>
<script>var ytInitialData = ${JSON.stringify(initialData)};</script>
<script>ytcfg.set({"INNERTUBE_CONTEXT":{"client":{"clientName":"WEB","clientVersion":"2.2026"}}});</script></html>`;
}

function mockFetch(html: string, panelRes: { status: number; body: unknown } = { status: 200, body: panel }) {
  return vi.fn(async (url: string, init?: RequestInit) => {
    if (String(url).startsWith('/watch')) return new Response(html, { status: 200 });
    return new Response(JSON.stringify(panelRes.body), { status: panelRes.status });
  }) as unknown as typeof fetch & ReturnType<typeof vi.fn>;
}

describe('watch page parsing', () => {
  it('extracts balanced JSON even with braces inside strings', () => {
    const html = 'x var ytInitialData = {"a":"}{ \\" }","b":{"c":1}}; more';
    expect(extractJsonAfter(html, 'var ytInitialData =')).toEqual({ a: '}{ " }', b: { c: 1 } });
  });
  it('parses meta and tracks from the real player response', () => {
    const meta = parseVideoMeta(player, 'x')!;
    expect(meta).toMatchObject({ videoId: 'arj7oStGLkU', channel: 'TED', durationSec: 844, isLive: false });
    expect(meta.title).toContain('Procrastinator');
    const tracks = parseTracks(player);
    expect(tracks.length).toBeGreaterThan(5);
    expect(tracks.some((t) => t.languageCode === 'en' && !t.auto)).toBe(true);
  });
  it('flags auto-generated tracks', () => {
    expect(parseTracks({ captions: { playerCaptionsTracklistRenderer: { captionTracks: [{ languageCode: 'en', kind: 'asr', name: { runs: [{ text: 'English (auto-generated)' }] } }] } } })).toEqual([
      { languageCode: 'en', name: 'English (auto-generated)', auto: true },
    ]);
  });
  it('parseWatchPage finds all three blobs', () => {
    const p = parseWatchPage(watchHtml(player));
    expect(p.playerResponse.videoDetails.videoId).toBe('arj7oStGLkU');
    expect(p.initialData).toBeTruthy();
    expect(p.innertubeContext.client.clientName).toBe('WEB');
  });
});

describe('fetchVideoData (path A)', () => {
  it('fetches fresh HTML, then get_panel with extracted params', async () => {
    const f = mockFetch(watchHtml(player));
    const res = await fetchVideoData('arj7oStGLkU', { fetch: f, getYtcfgContext: () => ({ client: { clientName: 'WEB', clientVersion: 'live' } }) });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.transcript.segments.length).toBeGreaterThan(30);
    expect(res.meta.durationSec).toBe(844);
    const [, init] = f.mock.calls[1] as [string, RequestInit];
    const body = JSON.parse(String(init.body));
    expect(body.panelId).toBe('PAmodern_transcript_view');
    expect(body.params).toBe('qgkPCgthcmo3b1N0R0xrVRgB');
    expect(body.context.client.clientVersion).toBe('live'); // prefers live ytcfg context
    expect(f.mock.calls[0][0]).toBe('/watch?v=arj7oStGLkU'); // not the stale global
  });

  it('falls back to built params when the page has none', async () => {
    const f = mockFetch(watchHtml(player, {}));
    await fetchVideoData('arj7oStGLkU', { fetch: f });
    expect(JSON.parse(String((f.mock.calls[1] as any)[1].body)).params).toBe('qgkPCgthcmo3b1N0R0xrVRgB');
  });

  it('reports NO_TRANSCRIPT with meta so path E can be offered', async () => {
    const f = mockFetch(watchHtml(player), { status: 200, body: { content: {} } });
    const res = await fetchVideoData('arj7oStGLkU', { fetch: f });
    expect(res).toMatchObject({ ok: false, code: 'NO_TRANSCRIPT' });
    expect((res as any).meta.title).toContain('Procrastinator');
  });

  it('reports TRANSCRIPT_FAILED on HTTP error', async () => {
    const f = mockFetch(watchHtml(player), { status: 400, body: { error: {} } });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await fetchVideoData('arj7oStGLkU', { fetch: f })).toMatchObject({ ok: false, code: 'TRANSCRIPT_FAILED' });
  });

  it('rejects live streams in progress and unplayable videos', async () => {
    const live = { ...player, videoDetails: { ...player.videoDetails, isLive: true } };
    expect(await fetchVideoData('x', { fetch: mockFetch(watchHtml(live)) })).toMatchObject({ ok: false, code: 'LIVE_IN_PROGRESS' });
    const bad = { playabilityStatus: { status: 'LOGIN_REQUIRED', reason: 'Private video' }, videoDetails: player.videoDetails };
    expect(await fetchVideoData('x', { fetch: mockFetch(watchHtml(bad)) })).toMatchObject({ ok: false, code: 'NOT_PLAYABLE', message: 'Private video' });
  });
});
