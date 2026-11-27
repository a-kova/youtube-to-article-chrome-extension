import { GEMINI_ENDPOINT, GEMINI_MODEL, MAX_OUTPUT_TOKENS } from './constants';
import { classifyHttpError, GeminiError, SAFETY_FINISH_REASONS } from './errors';
import type { PromptPart, TokenUsage } from './types';

export interface Turn {
  role: 'user' | 'model';
  parts: PromptPart[];
}

export interface GeminiRequestOptions {
  apiKey: string;
  systemPrompt: string;
  turns: Turn[];
  /** Path E: low-res video ingestion (~100 tokens/s). */
  lowMediaResolution: boolean;
  model?: string;
}

function toApiPart(p: PromptPart): Record<string, unknown> {
  return 'fileUri' in p ? { fileData: { fileUri: p.fileUri } } : { text: p.text };
}

export function buildRequestBody(o: Pick<GeminiRequestOptions, 'systemPrompt' | 'turns' | 'lowMediaResolution'>) {
  return {
    systemInstruction: { parts: [{ text: o.systemPrompt }] },
    contents: o.turns.map((t) => ({ role: t.role, parts: t.parts.map(toApiPart) })),
    generationConfig: {
      // 3.x models reject thinkingBudget together with thinkingLevel; 'minimal' is unsupported on 3.8.
      thinkingConfig: { thinkingLevel: 'low' },
      maxOutputTokens: MAX_OUTPUT_TOKENS,
      ...(o.lowMediaResolution ? { mediaResolution: 'MEDIA_RESOLUTION_LOW' } : {}),
    },
  };
}

export interface StreamResult {
  text: string;
  usage: TokenUsage | null;
  finishReason: string | null;
  blockReason: string | null;
}

export function readUsage(meta: any): TokenUsage | null {
  if (!meta) return null;
  return {
    promptTokens: Number(meta.promptTokenCount ?? 0),
    outputTokens: Number(meta.candidatesTokenCount ?? 0),
    thoughtsTokens: Number(meta.thoughtsTokenCount ?? 0),
  };
}

/** Incremental Server-Sent-Events parser yielding the JSON payload of each `data:` event. */
export class SseParser {
  private buf = '';
  push(chunk: string): string[] {
    this.buf += chunk;
    const out: string[] = [];
    let idx: number;
    while ((idx = this.buf.search(/\r?\n\r?\n/)) >= 0) {
      const raw = this.buf.slice(0, idx);
      this.buf = this.buf.slice(idx).replace(/^\r?\n\r?\n/, '');
      const data = raw
        .split(/\r?\n/)
        .filter((l) => l.startsWith('data:'))
        .map((l) => l.slice(5).trimStart())
        .join('\n');
      if (data) out.push(data);
    }
    return out;
  }
  flush(): string[] {
    const rest = this.buf.trim();
    this.buf = '';
    return rest.startsWith('data:') ? [rest.slice(5).trimStart()] : [];
  }
}

/** Fold one decoded SSE event into the running result. Returns the newly added text. */
export function applyEvent(result: StreamResult, event: any): string {
  let added = '';
  if (event?.promptFeedback?.blockReason) result.blockReason = String(event.promptFeedback.blockReason);
  const cand = event?.candidates?.[0];
  for (const part of cand?.content?.parts ?? []) {
    if (typeof part.text === 'string' && part.thought !== true) added += part.text;
  }
  if (cand?.finishReason) result.finishReason = String(cand.finishReason);
  const usage = readUsage(event?.usageMetadata);
  if (usage) result.usage = usage; // cumulative; last one wins
  result.text += added;
  return added;
}

/**
 * Stream a generation. `onUpdate` receives the accumulated text. Always resolves with whatever
 * was received (including usage) unless the HTTP request itself failed; callers inspect
 * `finishReason` / `blockReason`. On abort or a mid-stream failure, throws a GeminiError carrying the partial
 * StreamResult in `.partial`.
 */
export async function streamGenerate(
  o: GeminiRequestOptions,
  signal: AbortSignal,
  onUpdate: (text: string) => void,
): Promise<StreamResult> {
  const result: StreamResult = { text: '', usage: null, finishReason: null, blockReason: null };
  const url = `${GEMINI_ENDPOINT}/models/${o.model ?? GEMINI_MODEL}:streamGenerateContent?alt=sse`;
  let res: Response;
  try {
    res = await fetch(url, {
      method: 'POST',
      signal,
      headers: { 'content-type': 'application/json', 'x-goog-api-key': o.apiKey },
      body: JSON.stringify(buildRequestBody(o)),
    });
  } catch (e) {
    if (signal.aborted) throw new GeminiError('aborted', undefined, undefined, result);
    console.error('[yta] Gemini network error', e);
    throw new GeminiError('network', e);
  }

  if (!res.ok) {
    let body: any = null;
    try {
      body = await res.json();
    } catch {
      /* ignore */
    }
    console.error('[yta] Gemini HTTP error', res.status, body);
    throw new GeminiError(classifyHttpError(res.status, body), body, res.status);
  }

  const parser = new SseParser();
  const decoder = new TextDecoder();
  const handle = (data: string) => {
    try {
      const added = applyEvent(result, JSON.parse(data));
      if (added) onUpdate(result.text);
    } catch (e) {
      console.warn('[yta] bad SSE event', data.slice(0, 200), e);
    }
  };
  try {
    const reader = res.body!.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      parser.push(decoder.decode(value, { stream: true })).forEach(handle);
    }
    parser.flush().forEach(handle);
  } catch (e) {
    if (signal.aborted) throw new GeminiError('aborted', undefined, undefined, result);
    console.error('[yta] Gemini stream error', e);
    throw new GeminiError('network', e, undefined, result);
  }
  return result;
}

export function classifyResult(r: StreamResult): 'ok' | 'safety' | 'truncated' {
  if (r.blockReason) return 'safety';
  if (r.finishReason && SAFETY_FINISH_REASONS.has(r.finishReason) && !r.text.trim()) return 'safety';
  if (r.finishReason === 'MAX_TOKENS') return 'truncated';
  if (r.finishReason && SAFETY_FINISH_REASONS.has(r.finishReason)) return 'safety';
  return 'ok';
}
