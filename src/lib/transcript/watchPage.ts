import type { CaptionTrackInfo, VideoMeta } from '../types';

/** Extract the balanced JSON object that follows `marker` in `html`. */
export function extractJsonAfter(html: string, marker: string): unknown | null {
  const i = html.indexOf(marker);
  if (i < 0) return null;
  const start = html.indexOf('{', i + marker.length - 1);
  if (start < 0) return null;
  let depth = 0;
  let inStr = false;
  let esc = false;
  for (let p = start; p < html.length; p++) {
    const c = html[p];
    if (inStr) {
      if (esc) esc = false;
      else if (c === '\\') esc = true;
      else if (c === '"') inStr = false;
    } else if (c === '"') inStr = true;
    else if (c === '{') depth++;
    else if (c === '}' && --depth === 0) {
      try {
        return JSON.parse(html.slice(start, p + 1));
      } catch {
        return null;
      }
    }
  }
  return null;
}

export interface WatchPageData {
  playerResponse: any | null;
  initialData: any | null;
  innertubeContext: any | null;
}

export function parseWatchPage(html: string): WatchPageData {
  return {
    playerResponse: extractJsonAfter(html, 'var ytInitialPlayerResponse =') ?? extractJsonAfter(html, 'ytInitialPlayerResponse = '),
    initialData: extractJsonAfter(html, 'var ytInitialData =') ?? extractJsonAfter(html, 'ytInitialData = '),
    innertubeContext: extractJsonAfter(html, '"INNERTUBE_CONTEXT":'),
  };
}

export function parseTracks(playerResponse: any): CaptionTrackInfo[] {
  const raw = playerResponse?.captions?.playerCaptionsTracklistRenderer?.captionTracks;
  if (!Array.isArray(raw)) return [];
  return raw.map((t: any) => ({
    languageCode: String(t.languageCode ?? ''),
    name: String(t.name?.simpleText ?? t.name?.runs?.map((r: any) => r.text).join('') ?? ''),
    auto: t.kind === 'asr',
  }));
}

export function parseVideoMeta(playerResponse: any, fallbackId: string): VideoMeta | null {
  const d = playerResponse?.videoDetails;
  if (!d) return null;
  return {
    videoId: String(d.videoId ?? fallbackId),
    title: String(d.title ?? ''),
    channel: String(d.author ?? ''),
    description: String(d.shortDescription ?? ''),
    durationSec: Number(d.lengthSeconds ?? 0) || 0,
    isLive: d.isLive === true,
    isUpcoming: d.isUpcoming === true,
    isPrivate: d.isPrivate === true,
    tracks: parseTracks(playerResponse),
  };
}
