import type { VideoDataResult } from '../types';
import { buildPanelParams, extractPanelParams, MODERN_TRANSCRIPT_PANEL_ID, parseGetPanel } from './panel';
import { parseVideoMeta, parseWatchPage } from './watchPage';

export interface InnertubeDeps {
  fetch: typeof fetch;
  /** Context from the live page's `ytcfg` (MAIN world). Falls back to the one embedded in the HTML. */
  getYtcfgContext?: () => unknown | null;
}

/**
 * Path A. Always refetches the watch page HTML for the requested id: `ytInitialData` /
 * `ytInitialPlayerResponse` globals go stale after SPA navigation, the HTML never does.
 * Same-origin + cookies make this work for members-only videos the user can watch.
 */
export async function fetchVideoData(videoId: string, deps: InnertubeDeps): Promise<VideoDataResult> {
  const f = deps.fetch;
  let html: string;
  try {
    const res = await f(`/watch?v=${encodeURIComponent(videoId)}`, { credentials: 'same-origin' });
    if (!res.ok) {
      return { ok: false, code: 'NOT_PLAYABLE', message: `YouTube returned HTTP ${res.status} for this video.` };
    }
    html = await res.text();
  } catch (e) {
    console.error('[yta] watch page fetch failed', e);
    return { ok: false, code: 'NOT_PLAYABLE', message: 'Could not load the video page from YouTube.' };
  }

  const { playerResponse, initialData, innertubeContext } = parseWatchPage(html);
  const meta = parseVideoMeta(playerResponse, videoId);
  const status: string | undefined = playerResponse?.playabilityStatus?.status;
  if (!meta || (status && status !== 'OK' && status !== 'LIVE_STREAM_OFFLINE')) {
    const reason = playerResponse?.playabilityStatus?.reason;
    return {
      ok: false,
      code: 'NOT_PLAYABLE',
      message: typeof reason === 'string' ? reason : 'This video is not available.',
    };
  }
  if (meta.isLive || meta.isUpcoming) {
    return {
      ok: false,
      code: 'LIVE_IN_PROGRESS',
      message: 'Live streams and premieres can only be converted after they have ended.',
      meta,
    };
  }

  const context = deps.getYtcfgContext?.() ?? innertubeContext;
  if (!context) {
    return { ok: false, code: 'TRANSCRIPT_FAILED', message: 'Could not read YouTube client settings.', meta };
  }

  const params = extractPanelParams(initialData) ?? buildPanelParams(videoId);
  try {
    const res = await f('/youtubei/v1/get_panel?prettyPrint=false', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ context, panelId: MODERN_TRANSCRIPT_PANEL_ID, params }),
    });
    const text = await res.text();
    if (!res.ok) {
      console.error('[yta] get_panel failed', res.status, text.slice(0, 500));
      return { ok: false, code: 'TRANSCRIPT_FAILED', message: `YouTube refused the transcript request (HTTP ${res.status}).`, meta };
    }
    const transcript = parseGetPanel(JSON.parse(text));
    if (transcript.segments.length === 0) {
      return { ok: false, code: 'NO_TRANSCRIPT', message: 'This video has no transcript available.', meta };
    }
    return { ok: true, meta, transcript };
  } catch (e) {
    console.error('[yta] get_panel error', e);
    return { ok: false, code: 'TRANSCRIPT_FAILED', message: 'Could not fetch the transcript from YouTube.', meta };
  }
}
