import { DESCRIPTION_MAX_CHARS } from './constants';
import { blocksToLines, formatTimestamp, mergeSegments, watchUrl } from './transcript/format';
import type { Chapter, Preset, PromptPart, TranscriptSegment, VideoMeta } from './types';

export interface BuiltPrompt {
  systemPrompt: string;
  userParts: PromptPart[];
}

export function truncate(text: string, max: number): string {
  return text.length <= max ? text : text.slice(0, max).trimEnd() + '…';
}

const COMMON_RULES = `Rules:
- Write only from what the video says. Do not invent facts, quotes, numbers or links.
- Fix transcription errors and remove filler words, repetition and sponsor reads, but keep the speaker's meaning and voice.
- Output Markdown only, with no preamble and no code fence around the whole answer.
- Mark where each section starts in the video with a timestamp in square brackets right after the heading text or at the start of the bullet, written exactly like [12:34] or [1:02:03]. Use only timestamps that exist in the source.`;

const PRESET_INSTRUCTIONS: Record<Preset, string> = {
  blog: `Write a polished blog article.
Structure: one H1 title (clear, not clickbait), a short introduction, several H2 sections that follow the flow of the video (use the chapters as strong hints for the H2 sections when they are provided), and a conclusion.
Each H2 heading must carry a timestamp, e.g. "## Why it matters [12:34]".`,
  takeaways: `Write a "Key takeaways" summary.
Structure: one H1 title, a one-paragraph summary, then 5 to 12 takeaways as a bulleted list. Each bullet starts with a bold headline followed by one or two sentences and carries a timestamp, e.g. "- **Start small** [12:34] Explanation...".`,
};

export function buildSystemPrompt(preset: Preset, language: string): string {
  return `You turn YouTube videos into well-written articles.\n${PRESET_INSTRUCTIONS[preset]}\nWrite the article in ${language}; translate from the video's language if needed.\n${COMMON_RULES}`;
}

function metaBlock(meta: VideoMeta, chapters: Chapter[]): string {
  const lines = [
    `Title: ${meta.title}`,
    `Channel: ${meta.channel}`,
    `Video URL: ${watchUrl(meta.videoId)}`,
    `Duration: ${formatTimestamp(meta.durationSec)}`,
    `Description:\n${truncate(meta.description.trim(), DESCRIPTION_MAX_CHARS) || '(none)'}`,
  ];
  if (chapters.length) {
    lines.push('Chapters:\n' + chapters.map((c) => `[${formatTimestamp(c.startSec)}] ${c.title}`).join('\n'));
  }
  return lines.join('\n\n');
}

/** Path A prompt: metadata + merged `[mm:ss]` transcript. */
export function buildTranscriptPrompt(args: {
  meta: VideoMeta;
  segments: TranscriptSegment[];
  chapters: Chapter[];
  preset: Preset;
  language: string;
}): BuiltPrompt {
  const transcript = blocksToLines(mergeSegments(args.segments));
  return {
    systemPrompt: buildSystemPrompt(args.preset, args.language),
    userParts: [{ text: `${metaBlock(args.meta, args.chapters)}\n\nTranscript:\n${transcript}` }],
  };
}

/** Path E prompt: Gemini watches the video itself. */
export function buildVideoPrompt(args: {
  meta: Pick<VideoMeta, 'videoId' | 'title' | 'channel' | 'description' | 'durationSec'>;
  preset: Preset;
  language: string;
}): BuiltPrompt {
  const m = args.meta as VideoMeta;
  return {
    systemPrompt: buildSystemPrompt(args.preset, args.language),
    userParts: [
      { fileUri: watchUrl(m.videoId) },
      { text: `${metaBlock({ ...m, tracks: [], isLive: false, isUpcoming: false, isPrivate: false }, [])}\n\nThe attached video is the source. Use the spoken content (and on-screen text where it matters) with timestamps from the video.` },
    ],
  };
}

export const CONTINUE_INSTRUCTION =
  'Your previous answer was cut off. Continue exactly where it stopped, without repeating anything and without any preamble. Keep the same structure and formatting.';
