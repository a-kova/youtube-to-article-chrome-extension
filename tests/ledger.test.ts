import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { appendLedger, getAllLedger, getArticle, getLedgerByIds, getLedgerTotals, listArticles, putArticle, totalsFromLedger } from '../src/lib/db';
import { buildTurns, runGeneration, type GenerationRequest } from '../src/lib/generate';
import { sumCost, sumUsage } from '../src/lib/metaLine';
import type { ArticleRecord, LedgerEntry } from '../src/lib/types';

const price = { inputPer1M: 0.75, outputPer1M: 3.75, effectiveFrom: '1970-01-01', overridden: false };
const entry = (ts: number, costUsd: number, over: Partial<LedgerEntry> = {}): Omit<LedgerEntry, 'id'> => ({
  ts, videoId: 'v', preset: 'blog', model: 'm', kind: 'generate', status: 'ok',
  usage: { promptTokens: 1000, outputTokens: 100, thoughtsTokens: 10 }, costUsd, price, ...over,
});

describe('ledger + totals', () => {
  it('is append-only and totals month vs all time', async () => {
    const now = Date.parse('2026-11-15T12:00:00');
    await appendLedger(entry(Date.parse('2026-10-31T23:00:00'), 1));
    await appendLedger(entry(Date.parse('2026-11-02T10:00:00'), 0.5, { status: 'error' }));
    await appendLedger(entry(Date.parse('2026-11-10T10:00:00'), 0.25, { status: 'aborted', kind: 'regenerate' }));
    const all = await getAllLedger();
    expect(all.length).toBeGreaterThanOrEqual(3);
    const t = totalsFromLedger(all.filter((e) => e.model === 'm'), now);
    expect(t.allTime).toBeCloseTo(1.75);
    expect(t.month).toBeCloseTo(0.75);
    expect((await getLedgerTotals(now)).allTime).toBeGreaterThanOrEqual(1.75);
  });
  it('sums only the calls behind an article', async () => {
    const a = await appendLedger(entry(1, 0.1));
    const b = await appendLedger(entry(2, 0.2, { kind: 'continue' }));
    const calls = await getLedgerByIds([a, b]);
    expect(sumCost(calls)).toBeCloseTo(0.3);
    expect(sumUsage(calls)).toEqual({ promptTokens: 2000, outputTokens: 200, thoughtsTokens: 20 });
  });
  it('keeps one article per (video, preset), replacing on put', async () => {
    const base = { videoId: 'x1', preset: 'blog', key: 'x1:blog' } as ArticleRecord;
    await putArticle({ ...base, markdown: 'one', updatedAt: 1 } as ArticleRecord);
    await putArticle({ ...base, markdown: 'two', updatedAt: 2 } as ArticleRecord);
    expect((await getArticle('x1', 'blog'))?.markdown).toBe('two');
    expect((await listArticles()).filter((a) => a.videoId === 'x1')).toHaveLength(1);
  });
});

function sse(events: unknown[]): Response {
  const enc = new TextEncoder();
  const body = new ReadableStream({
    start(c) {
      for (const e of events) c.enqueue(enc.encode(`data: ${JSON.stringify(e)}\n\n`));
      c.close();
    },
  });
  return new Response(body, { status: 200 });
}

describe('runGeneration records every call', () => {
  const req: GenerationRequest = {
    videoId: 'gen1', preset: 'blog', videoTitle: 'T', channel: 'C', durationSec: 600, language: 'English',
    source: 'transcript', systemPrompt: 's', userParts: [{ text: 'u' }], kind: 'generate',
  };
  beforeEach(() => {
    vi.stubGlobal('chrome', { storage: { local: { get: async () => ({ settings: { apiKey: 'k' } }), set: async () => {} } }, i18n: { getUILanguage: () => 'en' } });
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  const forVideo = async () => (await getAllLedger()).filter((e) => e.videoId === 'gen1');

  it('success: saves article, cost frozen from usage incl. thinking', async () => {
    vi.stubGlobal('fetch', async () => sse([
      { candidates: [{ content: { parts: [{ text: '# Hi\n\n## A [1:00]\n' }] } }] },
      { candidates: [{ content: { parts: [{ text: 'body' }] }, finishReason: 'STOP' }], usageMetadata: { promptTokenCount: 1000, candidatesTokenCount: 200, thoughtsTokenCount: 100 } },
    ]));
    const seen: string[] = [];
    const out = await runGeneration(req, new AbortController().signal, (t) => seen.push(t));
    expect(out.error).toBeUndefined();
    expect(out.article?.markdown).toContain('[1:00](https://www.youtube.com/watch?v=gen1&t=60s)');
    expect(seen.length).toBe(2);
    const calls = await getLedgerByIds(out.article!.callIds);
    expect(calls[0].costUsd).toBeCloseTo((1000 * 0.75 + 300 * 3.75) / 1e6, 10);
    expect(calls[0].status).toBe('ok');
  });

  it('truncation keeps the partial article, then continue appends a call', async () => {
    vi.stubGlobal('fetch', async () => sse([{ candidates: [{ content: { parts: [{ text: '# T\n\npartial' }] }, finishReason: 'MAX_TOKENS' }], usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5 } }]));
    const out = await runGeneration(req, new AbortController().signal, () => {});
    expect(out.error?.kind).toBe('truncated');
    expect(out.article?.truncated).toBe(true);
    expect(out.article?.markdown).toBe('# T\n\npartial');

    const fetchSpy = vi.fn(async (_u: string, init: any) => sse([{ candidates: [{ content: { parts: [{ text: ' more' }] }, finishReason: 'STOP' }], usageMetadata: { promptTokenCount: 20, candidatesTokenCount: 2 } }]));
    vi.stubGlobal('fetch', fetchSpy);
    const out2 = await runGeneration({ ...req, kind: 'continue', existing: out.article }, new AbortController().signal, () => {});
    expect(out2.article?.markdown).toBe('# T\n\npartial more');
    expect(out2.article?.truncated).toBe(false);
    expect(out2.article?.callIds).toHaveLength(2);
    const sent = JSON.parse(fetchSpy.mock.calls[0][1].body);
    expect(sent.contents.map((c: any) => c.role)).toEqual(['user', 'model', 'user']);
  });

  it('http error is ledgered with zero tokens and does not save', async () => {
    const before = (await forVideo()).length;
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ error: { message: 'API key not valid' } }), { status: 400 }));
    const out = await runGeneration({ ...req, videoId: 'gen1', preset: 'takeaways' }, new AbortController().signal, () => {});
    expect(out.error?.kind).toBe('invalid_key');
    expect(out.article).toBeUndefined();
    const rows = await forVideo();
    expect(rows.length).toBe(before + 1);
    expect(rows.at(-1)).toMatchObject({ status: 'error', error: 'invalid_key', costUsd: 0 });
  });

  it('abort mid-stream is ledgered as aborted with the usage seen so far', async () => {
    const ac = new AbortController();
    vi.stubGlobal('fetch', async (_u: string, init: any) => {
      const enc = new TextEncoder();
      const body = new ReadableStream({
        start(c) {
          c.enqueue(enc.encode(`data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text: 'half' }] } }], usageMetadata: { promptTokenCount: 500, candidatesTokenCount: 1 } })}\n\n`));
          init.signal.addEventListener('abort', () => c.error(new DOMException('Aborted', 'AbortError')));
        },
      });
      return new Response(body, { status: 200 });
    });
    const out = await runGeneration({ ...req, preset: 'blog', videoId: 'gen2' }, ac.signal, (t) => t === 'half' && ac.abort());
    expect(out.error?.kind).toBe('aborted');
    expect(out.article).toBeUndefined();
    const row = (await getAllLedger()).filter((e) => e.videoId === 'gen2').at(-1)!;
    expect(row.status).toBe('aborted');
    expect(row.usage.promptTokens).toBe(500);
    expect(row.costUsd).toBeGreaterThan(0);
  });

  it('no API key: no call, no ledger row', async () => {
    vi.stubGlobal('chrome', { storage: { local: { get: async () => ({}), set: async () => {} } } });
    const before = (await getAllLedger()).length;
    const out = await runGeneration(req, new AbortController().signal, () => {});
    expect(out.error?.kind).toBe('invalid_key');
    expect((await getAllLedger()).length).toBe(before);
  });
});

describe('buildTurns', () => {
  it('single user turn for generate', () => {
    expect(buildTurns({ kind: 'generate', userParts: [{ text: 'u' }] })).toHaveLength(1);
  });
});
