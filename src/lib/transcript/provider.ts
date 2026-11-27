import type { VideoDataResult } from '../types';

/**
 * Path A boundary. Implementations live where they can reach YouTube with the user's session
 * (the page's MAIN world). Everything downstream only depends on this interface, so the
 * InnerTube endpoint behind it (get_panel today, get_transcript historically) can change freely.
 */
export interface TranscriptProvider {
  getVideoData(videoId: string): Promise<VideoDataResult>;
}
