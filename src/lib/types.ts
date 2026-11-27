export type Preset = 'blog' | 'takeaways';
export const PRESETS: { id: Preset; label: string }[] = [
  { id: 'blog', label: 'Blog article' },
  { id: 'takeaways', label: 'Key takeaways' },
];

export interface TranscriptSegment {
  startSec: number;
  text: string;
}

export interface Chapter {
  startSec: number;
  title: string;
}

export interface CaptionTrackInfo {
  languageCode: string;
  name: string;
  auto: boolean;
}

export interface VideoMeta {
  videoId: string;
  title: string;
  channel: string;
  description: string;
  durationSec: number;
  isLive: boolean;
  isUpcoming: boolean;
  isPrivate: boolean;
  /** Caption tracks advertised in the player response (metadata only, no baseUrl use). */
  tracks: CaptionTrackInfo[];
}

export interface TranscriptData {
  segments: TranscriptSegment[];
  chapters: Chapter[];
}

export type VideoDataErrorCode =
  | 'NOT_WATCH_PAGE'
  | 'NOT_PLAYABLE'
  | 'LIVE_IN_PROGRESS'
  | 'NO_TRANSCRIPT'
  | 'TRANSCRIPT_FAILED'
  | 'NO_CONTENT_SCRIPT';

export type VideoDataResult =
  | { ok: true; meta: VideoMeta; transcript: TranscriptData }
  /** meta is present when the watch page itself loaded fine but the transcript did not (enables path E). */
  | { ok: false; code: VideoDataErrorCode; message: string; meta?: VideoMeta };

export interface TokenUsage {
  promptTokens: number;
  outputTokens: number;
  thoughtsTokens: number;
}

export interface PriceSnapshot {
  inputPer1M: number;
  outputPer1M: number;
  effectiveFrom: string;
  overridden: boolean;
}

export type CallKind = 'generate' | 'regenerate' | 'continue';
export type CallStatus = 'ok' | 'truncated' | 'error' | 'aborted';

export interface LedgerEntry {
  id?: number;
  ts: number;
  videoId: string;
  preset: Preset;
  model: string;
  kind: CallKind;
  status: CallStatus;
  usage: TokenUsage;
  costUsd: number;
  price: PriceSnapshot;
  error?: string;
}

export interface ArticleRecord {
  /** `${videoId}:${preset}` */
  key: string;
  videoId: string;
  preset: Preset;
  videoTitle: string;
  channel: string;
  durationSec: number;
  /** Human name used in the prompt, e.g. "German". */
  language: string;
  /** ISO 639-1 code, e.g. "de". Missing on articles saved before per-video language. */
  languageCode?: string;
  source: 'transcript' | 'video';
  markdown: string;
  readingMinutes: number;
  truncated: boolean;
  /** Ledger ids behind this version of the article. */
  callIds: number[];
  /** Prompt used, so "Continue" can replay the conversation. */
  userParts: PromptPart[];
  systemPrompt: string;
  createdAt: number;
  updatedAt: number;
}

export type PromptPart = { text: string } | { fileUri: string };

export interface Settings {
  apiKey: string;
  /** 'auto' = browser UI language */
  language: string;
  defaultPreset: Preset;
  priceOverride: { inputPer1M: number; outputPer1M: number } | null;
}
