import { GEMINI_MODEL } from './constants';
import { appendLedger, putArticle } from './db';
import { GeminiError } from './errors';
import { classifyResult, streamGenerate, type StreamResult, type Turn } from './gemini';
import { computeCost, priceFor } from './pricing';
import { CONTINUE_INSTRUCTION } from './prompt';
import { readingMinutes } from './readingTime';
import { getSettings } from './settings';
import { linkifyTimestamps } from './transcript/format';
import type { ArticleRecord, CallKind, CallStatus, Preset, PromptPart, TokenUsage } from './types';

export interface GenerationRequest {
  videoId: string;
  preset: Preset;
  videoTitle: string;
  channel: string;
  durationSec: number;
  language: string;
  languageCode?: string;
  source: 'transcript' | 'video';
  systemPrompt: string;
  userParts: PromptPart[];
  kind: CallKind;
  /** Required for kind === 'continue'. */
  existing?: ArticleRecord;
}

export interface GenerationOutcome {
  /** Set when an article was saved (success, or truncated with partial text kept). */
  article?: ArticleRecord;
  error?: GeminiError;
  /** Latest text, even when nothing was saved. */
  text: string;
}

const ZERO: TokenUsage = { promptTokens: 0, outputTokens: 0, thoughtsTokens: 0 };

export function buildTurns(req: Pick<GenerationRequest, 'userParts' | 'kind' | 'existing'>): Turn[] {
  const first: Turn = { role: 'user', parts: req.userParts };
  if (req.kind !== 'continue' || !req.existing) return [first];
  return [
    first,
    { role: 'model', parts: [{ text: req.existing.markdown }] },
    { role: 'user', parts: [{ text: CONTINUE_INSTRUCTION }] },
  ];
}

/**
 * Run one Gemini call end to end: stream, record it in the append-only ledger (whatever the
 * outcome), and persist the article. Never throws for expected failures; inspect `error`.
 */
export async function runGeneration(
  req: GenerationRequest,
  signal: AbortSignal,
  onText: (fullText: string) => void,
): Promise<GenerationOutcome> {
  const settings = await getSettings();
  if (!settings.apiKey) return { error: new GeminiError('invalid_key'), text: '' };

  const prefix = req.kind === 'continue' && req.existing ? req.existing.markdown : '';
  const startedAt = Date.now();
  let result: StreamResult | null = null;
  let error: GeminiError | undefined;

  try {
    result = await streamGenerate(
      { apiKey: settings.apiKey, systemPrompt: req.systemPrompt, turns: buildTurns(req), lowMediaResolution: req.source === 'video' },
      signal,
      (t) => onText(prefix + t),
    );
  } catch (e) {
    error = e instanceof GeminiError ? e : new GeminiError('network', e);
    result = (error.partial as StreamResult | undefined) ?? null;
  }

  let status: CallStatus = 'ok';
  let outcomeKind = result ? classifyResult(result) : 'ok';
  if (error) status = error.kind === 'aborted' ? 'aborted' : 'error';
  else if (outcomeKind === 'safety') {
    status = 'error';
    error = new GeminiError('safety', { finishReason: result!.finishReason, blockReason: result!.blockReason });
  } else if (outcomeKind === 'truncated') {
    status = 'truncated';
    error = new GeminiError('truncated');
  } else if (!result!.text.trim()) {
    status = 'error';
    error = new GeminiError('bad_request', 'Empty response');
  }
  if (error && error.kind !== 'truncated') console.error('[yta] generation failed', error.kind, error.raw ?? '');

  const usage = result?.usage ?? ZERO;
  const price = priceFor(startedAt, GEMINI_MODEL, settings.priceOverride);
  const callId = await appendLedger({
    ts: startedAt,
    videoId: req.videoId,
    preset: req.preset,
    model: GEMINI_MODEL,
    kind: req.kind,
    status,
    usage,
    costUsd: computeCost(usage, price),
    price,
    error: error && error.kind !== 'truncated' ? error.kind : undefined,
  });

  const newText = result?.text ?? '';
  const text = prefix + newText;
  const savable = status === 'ok' || status === 'truncated';
  if (!savable) return { error, text };

  const markdown = linkifyTimestamps(text, req.videoId);
  const now = Date.now();
  const base = req.kind === 'continue' ? req.existing : undefined;
  const article: ArticleRecord = {
    key: `${req.videoId}:${req.preset}`,
    videoId: req.videoId,
    preset: req.preset,
    videoTitle: req.videoTitle,
    channel: req.channel,
    durationSec: req.durationSec,
    language: req.language,
    languageCode: req.languageCode,
    source: req.source,
    markdown,
    readingMinutes: readingMinutes(markdown),
    truncated: status === 'truncated',
    callIds: base ? [...base.callIds, callId] : [callId],
    userParts: req.userParts,
    systemPrompt: req.systemPrompt,
    createdAt: base?.createdAt ?? now,
    updatedAt: now,
  };
  await putArticle(article);
  return { article, error, text: markdown };
}
