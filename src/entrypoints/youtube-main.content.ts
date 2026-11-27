import { fetchVideoData } from '@/lib/transcript/innertube';
import type { BridgeRequest, BridgeResponse } from '@/lib/messages';

/**
 * Runs in the page's MAIN world so it can read `ytcfg` (client name/version, visitor data) and
 * make same-origin InnerTube requests exactly like YouTube's own code, with the user's cookies.
 * It cannot use chrome.* APIs; the isolated script (youtube.content.ts) bridges via postMessage.
 */
export default defineContentScript({
  matches: ['https://www.youtube.com/*'],
  world: 'MAIN',
  runAt: 'document_start',
  main() {
    window.addEventListener('message', async (e: MessageEvent) => {
      const data = e.data as Partial<BridgeRequest> | null;
      if (e.source !== window || data?.__yta !== 'req' || !data.id || !data.videoId) return;
      const result = await fetchVideoData(data.videoId, {
        fetch: window.fetch.bind(window),
        getYtcfgContext: () => (window as any).ytcfg?.get?.('INNERTUBE_CONTEXT') ?? null,
      });
      const res: BridgeResponse = { __yta: 'res', id: data.id, result };
      window.postMessage(res, '*');
    });
  },
});
