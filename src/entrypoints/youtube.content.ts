import type { BridgeRequest, BridgeResponse, FromContent, ToContent } from '@/lib/messages';
import type { VideoDataResult } from '@/lib/types';

const TIMEOUT_MS = 25_000;

function requestFromMainWorld(videoId: string): Promise<VideoDataResult> {
  return new Promise((resolve) => {
    const id = crypto.randomUUID();
    const timer = setTimeout(() => {
      window.removeEventListener('message', onMsg);
      resolve({ ok: false, code: 'TRANSCRIPT_FAILED', message: 'YouTube did not respond in time. Reload the tab and retry.' });
    }, TIMEOUT_MS);
    function onMsg(e: MessageEvent) {
      const d = e.data as Partial<BridgeResponse> | null;
      if (e.source !== window || d?.__yta !== 'res' || d.id !== id) return;
      clearTimeout(timer);
      window.removeEventListener('message', onMsg);
      resolve(d.result as VideoDataResult);
    }
    window.addEventListener('message', onMsg);
    const req: BridgeRequest = { __yta: 'req', id, videoId };
    window.postMessage(req, '*');
  });
}

export default defineContentScript({
  matches: ['https://www.youtube.com/*'],
  main() {
    chrome.runtime.onMessage.addListener((msg: ToContent, _sender, sendResponse) => {
      if (msg?.type === 'yta/get-video-data') {
        requestFromMainWorld(msg.videoId).then(sendResponse);
        return true; // async response
      }
      if (msg?.type === 'yta/seek') {
        const video = document.querySelector<HTMLVideoElement>('video.html5-main-video') ?? document.querySelector<HTMLVideoElement>('video');
        if (video) {
          video.currentTime = msg.seconds;
          video.play().catch(() => {});
        }
        sendResponse({ ok: !!video });
      }
      return false;
    });

    // YouTube is a SPA: tell the side panel when the user navigates to another video.
    document.addEventListener('yt-navigate-finish', () => {
      const m: FromContent = { type: 'yta/navigated', url: location.href };
      chrome.runtime.sendMessage(m).catch(() => {});
    });
  },
});
