import type { Chapter, TranscriptData, TranscriptSegment } from '../types';
import { parseTimestamp } from './format';

export const MODERN_TRANSCRIPT_PANEL_ID = 'PAmodern_transcript_view';

function walk(node: unknown, fn: (n: Record<string, any>) => boolean | void): boolean {
  if (!node || typeof node !== 'object') return false;
  if (fn(node as Record<string, any>) === true) return true;
  for (const v of Object.values(node as object)) if (walk(v, fn)) return true;
  return false;
}

/**
 * Params for `get_panel` are base64(protobuf): field 1173 (tag bytes 0xAA 0x09) wrapping
 * `{ 1: videoId (string), 3: 1 }`. Identical to what YouTube embeds in the page, so it can be
 * rebuilt from the id alone when the page copy cannot be found.
 */
export function buildPanelParams(videoId: string): string {
  const id = new TextEncoder().encode(videoId);
  const inner = new Uint8Array([0x0a, id.length, ...id, 0x18, 0x01]);
  const bytes = new Uint8Array([0xaa, 0x09, inner.length, ...inner]);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

/** Find the "Show transcript" panel params inside (a subtree of) `ytInitialData`. */
export function extractPanelParams(initialData: unknown): string | null {
  let found: string | null = null;
  walk(initialData, (n) => {
    if (n.contentSourcePanelIdentifier?.tag === MODERN_TRANSCRIPT_PANEL_ID && typeof n.globalConfiguration?.params === 'string') {
      found = n.globalConfiguration.params;
      return true;
    }
  });
  return found;
}

function startSecOf(item: any): number | null {
  const s = item?.onTap?.innertubeCommand?.watchEndpoint?.startTimeSeconds;
  return typeof s === 'number' ? s : null;
}

/** Parse a `get_panel` response for the modern transcript view into segments + chapters. */
export function parseGetPanel(json: unknown): TranscriptData {
  const segments: TranscriptSegment[] = [];
  const chapters: Chapter[] = [];
  const sections = (json as any)?.content?.engagementPanelSectionListRenderer?.content?.sectionListRenderer?.contents;
  if (!Array.isArray(sections)) return { segments, chapters };

  for (const section of sections) {
    const isr = section?.itemSectionRenderer;
    if (!isr) continue;
    const header = isr.header?.macroMarkersPanelItemViewModel;
    const chapterTitle: string | undefined = header?.item?.timelineChapterViewModel?.title;
    if (chapterTitle) {
      chapters.push({
        startSec: startSecOf(header) ?? 0,
        title: chapterTitle.replace(/^Chapter\s+\d+\s*:\s*/i, '').trim(),
      });
    }
    for (const entry of isr.contents ?? []) {
      const m = entry?.macroMarkersPanelItemViewModel;
      const vm = m?.item?.timelineItemViewModel?.contentItems?.find((c: any) => c?.transcriptSegmentViewModel)
        ?.transcriptSegmentViewModel;
      if (!vm || typeof vm.simpleText !== 'string') continue;
      const startSec = startSecOf(m) ?? parseTimestamp(String(vm.timestamp ?? '')) ?? 0;
      segments.push({ startSec, text: vm.simpleText });
    }
  }
  return { segments, chapters };
}
