import { BLOCK_TARGET_SECONDS } from '../constants';
import type { TranscriptSegment } from '../types';

export function formatTimestamp(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = h > 0 ? String(m).padStart(2, '0') : String(m);
  return (h > 0 ? `${h}:` : '') + `${mm}:${String(sec).padStart(2, '0')}`;
}

/** Parse "1:02", "01:02:03" into seconds. Returns null when unparsable. */
export function parseTimestamp(text: string): number | null {
  const parts = text.trim().split(':');
  if (parts.length < 2 || parts.length > 3 || parts.some((p) => !/^\d+$/.test(p))) return null;
  return parts.reduce((acc, p) => acc * 60 + Number(p), 0);
}

export interface TranscriptBlock {
  startSec: number;
  text: string;
}

/** Merge short caption segments into ~targetSec blocks so the prompt has fewer, denser lines. */
export function mergeSegments(
  segments: TranscriptSegment[],
  targetSec: number = BLOCK_TARGET_SECONDS,
): TranscriptBlock[] {
  const blocks: TranscriptBlock[] = [];
  let current: { startSec: number; parts: string[] } | null = null;
  for (const seg of segments) {
    const text = seg.text.replace(/\s+/g, ' ').trim();
    if (!text) continue;
    if (!current) {
      current = { startSec: seg.startSec, parts: [text] };
    } else if (seg.startSec - current.startSec >= targetSec) {
      blocks.push({ startSec: current.startSec, text: current.parts.join(' ') });
      current = { startSec: seg.startSec, parts: [text] };
    } else {
      current.parts.push(text);
    }
  }
  if (current) blocks.push({ startSec: current.startSec, text: current.parts.join(' ') });
  return blocks;
}

export function blocksToLines(blocks: TranscriptBlock[]): string {
  return blocks.map((b) => `[${formatTimestamp(b.startSec)}] ${b.text}`).join('\n');
}

export function watchUrl(videoId: string, startSec?: number): string {
  const base = `https://www.youtube.com/watch?v=${videoId}`;
  return startSec === undefined ? base : `${base}&t=${Math.floor(startSec)}s`;
}

/** Turn bare `[mm:ss]` / `[h:mm:ss]` markers (not already links) into watch links. */
export function linkifyTimestamps(markdown: string, videoId: string): string {
  return markdown.replace(/\[((?:\d{1,2}:)?\d{1,2}:\d{2})\](?!\()/g, (full, ts: string) => {
    const sec = parseTimestamp(ts);
    return sec === null ? full : `[${ts}](${watchUrl(videoId, sec)})`;
  });
}

/** Extract the seconds from a watch URL for `videoId`, or null if it is not a matching timestamp link. */
export function timestampFromHref(href: string, videoId: string): number | null {
  try {
    const u = new URL(href);
    if (!/(^|\.)youtube\.com$/.test(u.hostname) || u.pathname !== '/watch') return null;
    if (u.searchParams.get('v') !== videoId) return null;
    const t = u.searchParams.get('t');
    if (!t) return null;
    const n = parseInt(t, 10);
    return Number.isFinite(n) ? n : null;
  } catch {
    return null;
  }
}
