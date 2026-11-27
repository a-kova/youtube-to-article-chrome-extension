import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import { Actions } from '../../components/Actions';
import { ArticleView } from '../../components/ArticleView';
import { HistoryList } from '../../components/HistoryList';
import { useArticleCost } from '../../components/useCalls';
import { getArticle } from '../../lib/db';
import { estimateVideoRun } from '../../lib/estimate';
import { GeminiError } from '../../lib/errors';
import { runGeneration, type GenerationRequest } from '../../lib/generate';
import { parseYoutubeUrl, type PageVideo, type ToContent } from '../../lib/messages';
import { formatUsd } from '../../lib/pricing';
import { buildTranscriptPrompt, buildVideoPrompt } from '../../lib/prompt';
import { getSettings, LANGUAGE_OPTIONS, onSettingsChanged, resolveLanguageCode, resolveLanguageName } from '../../lib/settings';
import { PRESETS, type ArticleRecord, type Preset, type Settings, type VideoDataResult, type VideoMeta } from '../../lib/types';

type Run =
  | { phase: 'idle' }
  | { phase: 'fetching' }
  | { phase: 'streaming'; text: string }
  | { phase: 'error'; message: string; retry?: boolean; kind?: string; text?: string }
  /** Path A failed: ask before spending tokens on path E. */
  | { phase: 'confirm-video'; reason: string; meta: Pick<VideoMeta, 'videoId' | 'title' | 'channel' | 'description' | 'durationSec'>; regenerate: boolean };

const openOptions = () => chrome.runtime.openOptionsPage();

async function activeTab(): Promise<chrome.tabs.Tab | undefined> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

export function App() {
  const [view, setView] = useState<'article' | 'history'>('article');
  const [tab, setTab] = useState<{ id?: number; page: PageVideo }>({ page: { kind: 'none' } });
  const [settings, setSettings] = useState<Settings | null>(null);
  const [preset, setPreset] = useState<Preset>('blog');
  const [cached, setCached] = useState<ArticleRecord | undefined>();
  const [run, setRun] = useState<Run>({ phase: 'idle' });
  /** Per-video language picked in the panel; null = saved article's language, else the global default. */
  const [langOverride, setLangOverride] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const runKey = useRef('');

  const videoId = tab.page.kind === 'video' ? tab.page.videoId : null;
  const cost = useArticleCost(cached);
  const lang = langOverride ?? cached?.languageCode ?? resolveLanguageCode(settings?.language ?? 'auto');
  const langChanged = !!cached && langOverride !== null && langOverride !== cached.languageCode;

  // Settings
  useEffect(() => {
    getSettings().then((s) => {
      setSettings(s);
      setPreset(s.defaultPreset);
    });
    return onSettingsChanged(setSettings);
  }, []);

  // Track the active tab (tab switches, URL changes, YouTube SPA navigation).
  const refreshTab = useCallback(async () => {
    const t = await activeTab();
    setTab({ id: t?.id, page: parseYoutubeUrl(t?.url) });
  }, []);
  useEffect(() => {
    refreshTab();
    const onUpdated = (_id: number, info: { url?: string; status?: string }) => (info.url || info.status === 'complete') && refreshTab();
    const onMsg = (m: { type?: string }) => m?.type === 'yta/navigated' && refreshTab();
    chrome.tabs.onActivated.addListener(refreshTab);
    chrome.tabs.onUpdated.addListener(onUpdated);
    chrome.runtime.onMessage.addListener(onMsg);
    return () => {
      chrome.tabs.onActivated.removeListener(refreshTab);
      chrome.tabs.onUpdated.removeListener(onUpdated);
      chrome.runtime.onMessage.removeListener(onMsg);
    };
  }, [refreshTab]);

  // Load cached article for (video, preset).
  useEffect(() => {
    let live = true;
    setCached(undefined);
    setLangOverride(null);
    // Detach any in-flight run from the UI: it keeps going and saves to its own video's history,
    // but must not render under (or be cached as) the newly selected video.
    runKey.current = '';
    setRun({ phase: 'idle' });
    if (videoId) getArticle(videoId, preset).then((a) => live && setCached(a));
    return () => {
      live = false;
    };
  }, [videoId, preset]);

  const seek = (seconds: number) => {
    if (tab.id === undefined) return;
    const m: ToContent = { type: 'yta/seek', seconds };
    chrome.tabs.sendMessage(tab.id, m).catch((e) => console.error('[yta] seek failed', e));
  };

  const finish = (out: Awaited<ReturnType<typeof runGeneration>>, key: string) => {
    if (runKey.current !== key) return; // user moved on; result is saved in the cache anyway
    if (out.article) setCached(out.article);
    if (!out.error) return setRun({ phase: 'idle' });
    if (out.error.kind === 'aborted') return setRun({ phase: 'idle' });
    if (out.error.kind === 'truncated') return setRun({ phase: 'error', kind: 'truncated', message: out.error.message });
    setRun({ phase: 'error', kind: out.error.kind, message: out.error.message, retry: true });
  };

  const execute = async (req: GenerationRequest) => {
    abortRef.current?.abort();
    const ac = new AbortController();
    abortRef.current = ac;
    const key = `${req.videoId}:${req.preset}:${Date.now()}`;
    runKey.current = key;
    setRun({ phase: 'streaming', text: req.existing?.markdown ?? '' });
    const out = await runGeneration(req, ac.signal, (text) => runKey.current === key && setRun({ phase: 'streaming', text }));
    finish(out, key);
  };

  const languageName = () => resolveLanguageName(lang);

  /** Path A: get the transcript from the page, then generate. */
  const generate = async (regenerate = false) => {
    if (!videoId || tab.id === undefined) return;
    if (!settings?.apiKey) return setRun({ phase: 'error', kind: 'invalid_key', message: new GeminiError('invalid_key').message });
    setRun({ phase: 'fetching' });
    let data: VideoDataResult;
    try {
      const m: ToContent = { type: 'yta/get-video-data', videoId };
      data = await chrome.tabs.sendMessage(tab.id, m);
    } catch (e) {
      console.error('[yta] content script unreachable', e);
      return setRun({ phase: 'error', retry: true, message: 'Could not talk to the YouTube tab. Reload the tab and try again.' });
    }
    if (!data) return setRun({ phase: 'error', retry: true, message: 'No answer from the YouTube tab. Reload it and try again.' });
    if (!data.ok) {
      console.warn('[yta] path A failed', data);
      if (data.meta && (data.code === 'NO_TRANSCRIPT' || data.code === 'TRANSCRIPT_FAILED')) {
        return setRun({ phase: 'confirm-video', reason: data.message, meta: data.meta, regenerate });
      }
      return setRun({ phase: 'error', message: data.message, retry: data.code === 'TRANSCRIPT_FAILED' });
    }
    const language = languageName();
    const p = buildTranscriptPrompt({ meta: data.meta, segments: data.transcript.segments, chapters: data.transcript.chapters, preset, language });
    await execute({
      videoId, preset, videoTitle: data.meta.title, channel: data.meta.channel, durationSec: data.meta.durationSec,
      language, languageCode: lang, source: 'transcript', systemPrompt: p.systemPrompt, userParts: p.userParts,
      kind: regenerate ? 'regenerate' : 'generate',
    });
  };

  /** Path E: only after the user confirmed the estimate. */
  const generateFromVideo = async (meta: Extract<Run, { phase: 'confirm-video' }>['meta'], regenerate: boolean) => {
    const language = languageName();
    const p = buildVideoPrompt({ meta, preset, language });
    await execute({
      videoId: meta.videoId, preset, videoTitle: meta.title, channel: meta.channel, durationSec: meta.durationSec,
      language, languageCode: lang, source: 'video', systemPrompt: p.systemPrompt, userParts: p.userParts,
      kind: regenerate ? 'regenerate' : 'generate',
    });
  };

  const regenerate = () => {
    if (cached?.source === 'video') {
      setRun({
        phase: 'confirm-video', reason: 'This article was made by Gemini watching the video.', regenerate: true,
        meta: { videoId: cached.videoId, title: cached.videoTitle, channel: cached.channel, description: '', durationSec: cached.durationSec },
      });
    } else generate(true);
  };

  const cont = () => cached && execute({ ...cached, kind: 'continue', existing: cached });

  const stop = () => abortRef.current?.abort();

  // ---- render ----
  const streaming = run.phase === 'streaming';
  const shownText = streaming ? run.text : run.phase === 'error' && run.text ? run.text : cached?.markdown ?? '';

  return (
    <div class="app">
      <div class="tabs">
        <button class={view === 'article' ? 'on' : ''} onClick={() => setView('article')}>Article</button>
        <button class={view === 'history' ? 'on' : ''} onClick={() => setView('history')}>History</button>
        <span style="flex:1" />
        <button class="link" onClick={openOptions}>Options</button>
      </div>

      {view === 'history' && <HistoryList />}

      {view === 'article' && (
        <>
          {tab.page.kind === 'none' && <p>Open a YouTube video, then use this panel to turn it into an article.</p>}
          {tab.page.kind === 'short' && <p>YouTube Shorts are not supported. Open a regular video.</p>}

          {videoId && settings && !settings.apiKey && (
            <div class="banner info">
              <p>Add your Gemini API key to get started.</p>
              <button class="primary" onClick={openOptions}>Open options</button>
            </div>
          )}

          {videoId && (
            <div class="row">
              <select value={preset} disabled={streaming} onChange={(e) => setPreset((e.target as HTMLSelectElement).value as Preset)}>
                {PRESETS.map((p) => <option value={p.id}>{p.label}</option>)}
              </select>
              <select value={lang} disabled={streaming} title="Article language" onChange={(e) => setLangOverride((e.target as HTMLSelectElement).value)}>
                {!LANGUAGE_OPTIONS.some((l) => l.code === lang) && <option value={lang}>{resolveLanguageName(lang)}</option>}
                {LANGUAGE_OPTIONS.filter((l) => l.code !== 'auto').map((l) => <option value={l.code}>{l.label}</option>)}
              </select>
              {!cached && !streaming && run.phase !== 'fetching' && run.phase !== 'confirm-video' && (
                <button class="primary" onClick={() => generate(false)}>Generate article</button>
              )}
              {streaming && <button onClick={stop}>Stop</button>}
            </div>
          )}

          {langChanged && !streaming && run.phase === 'idle' && (
            <div class="banner info">
              <p>This article is in {cached!.language}. Regenerate it in {resolveLanguageName(lang)}?</p>
              <div class="row">
                <button class="primary" onClick={regenerate}>Regenerate in {resolveLanguageName(lang)}</button>
                <button onClick={() => setLangOverride(null)}>Keep {cached!.language}</button>
              </div>
            </div>
          )}

          {run.phase === 'fetching' && <p class="hint">Reading the transcript…</p>}

          {run.phase === 'confirm-video' && <ConfirmVideo run={run} cost={settings?.priceOverride ?? null}
            onConfirm={() => generateFromVideo(run.meta, run.regenerate)} onCancel={() => setRun({ phase: 'idle' })} />}

          {run.phase === 'error' && (
            <div class="banner">
              <p>{run.message}</p>
              <div class="row">
                {run.kind === 'truncated' && <button class="primary" onClick={cont}>Continue</button>}
                {run.kind === 'invalid_key' && <button class="primary" onClick={openOptions}>Open options</button>}
                {run.retry && <button onClick={() => (cached && run.kind !== 'invalid_key' ? regenerate() : generate(false))}>Retry</button>}
              </div>
            </div>
          )}

          {videoId && shownText && (
            <>
              {cached && !streaming && <Actions article={cached} onRegenerate={regenerate} />}
              <ArticleView videoId={videoId} markdown={shownText} article={streaming ? undefined : cached} cost={cost} onSeek={seek} />
            </>
          )}
        </>
      )}
    </div>
  );
}

function ConfirmVideo({ run, onConfirm, onCancel, cost }: {
  run: Extract<Run, { phase: 'confirm-video' }>;
  onConfirm: () => void;
  onCancel: () => void;
  cost: { inputPer1M: number; outputPer1M: number } | null;
}) {
  const est = estimateVideoRun(run.meta.durationSec, Date.now(), cost);
  if (est.tooLong) {
    return (
      <div class="banner">
        <p>{run.reason}</p>
        <p>This video is longer than 3 hours, which is too long for Gemini to watch in one request.</p>
        <button onClick={onCancel}>OK</button>
      </div>
    );
  }
  return (
    <div class="banner info">
      <p>{run.reason} Gemini can watch the video instead.</p>
      <p>
        Estimated: ~{est.inputTokens.toLocaleString('en-US')} input tokens + ~{est.outputTokens.toLocaleString('en-US')} output tokens
        {' '}≈ <strong>{formatUsd(est.costUsd)}</strong>. This is an estimate; the real cost is shown afterwards.
      </p>
      <div class="row">
        <button class="primary" onClick={onConfirm}>Let Gemini watch it</button>
        <button onClick={onCancel}>Cancel</button>
      </div>
    </div>
  );
}
