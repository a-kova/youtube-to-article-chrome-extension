import type { VideoDataResult } from './types';

export type ToContent =
  | { type: 'yta/get-video-data'; videoId: string }
  | { type: 'yta/seek'; seconds: number };

export type FromContent = { type: 'yta/navigated'; url: string };

export type GetVideoDataResponse = VideoDataResult;

/** Bridge between the isolated content script and the MAIN-world script (window.postMessage). */
export interface BridgeRequest {
  __yta: 'req';
  id: string;
  videoId: string;
}
export interface BridgeResponse {
  __yta: 'res';
  id: string;
  result: VideoDataResult;
}

export type PageVideo =
  | { kind: 'video'; videoId: string }
  | { kind: 'short' }
  | { kind: 'none' };

export function parseYoutubeUrl(url: string | undefined): PageVideo {
  if (!url) return { kind: 'none' };
  try {
    const u = new URL(url);
    if (u.hostname !== 'www.youtube.com' && u.hostname !== 'youtube.com' && u.hostname !== 'm.youtube.com') return { kind: 'none' };
    if (u.pathname.startsWith('/shorts/')) return { kind: 'short' };
    const v = u.pathname === '/watch' ? u.searchParams.get('v') : null;
    return v && /^[\w-]{6,20}$/.test(v) ? { kind: 'video', videoId: v } : { kind: 'none' };
  } catch {
    return { kind: 'none' };
  }
}
