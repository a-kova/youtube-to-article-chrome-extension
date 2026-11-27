# Spike: does path A (InnerTube transcript) work today?

Date: 2026-11-27. Script: `scripts/spike-transcript.mjs` (`node scripts/spike-transcript.mjs <videoId> [--save]`).
Fixtures saved by the script are in `tests/fixtures/`.

## Result

**`/youtubei/v1/get_transcript` does NOT work any more. A different InnerTube endpoint, `/youtubei/v1/get_panel`, does, and is what the extension uses.**
Path A is kept behind the `TranscriptProvider` interface (`src/lib/transcript/provider.ts`), implemented in `src/lib/transcript/innertube.ts`.

## Evidence

1. Watch page fetched with plain `fetch` (no cookies beyond a consent cookie). `ytcfg`/`INNERTUBE_CONTEXT` (WEB, client version `2.20261125.00.00`) and `ytInitialData` extract fine. `ytInitialData` still contains the legacy `getTranscriptEndpoint.params` (`CgtqTlFYQUM5SVZSdxIO...`).
2. `POST /youtubei/v1/get_transcript` with those params and the page context: **HTTP 400 `FAILED_PRECONDITION` "Precondition check failed."** Same result for:
   - with/without `?key=INNERTUBE_API_KEY`;
   - adding `x-youtube-client-name/version`, `x-goog-visitor-id`, `x-origin` headers;
   - a minimal WEB context; hand-built protobuf params (with `asr` and manual track variants);
   - ANDROID client context + Android UA.
   - `/youtubei/v1/next` with MWEB / WEB_EMBEDDED / TVHTML5 / ANDROID / IOS returns no transcript params at all (only WEB does).
3. **Same 400 inside a real, logged-in Chrome tab**, MAIN world, same-origin with cookies and the page's own `ytcfg` context. So this is not a "needs a browser" problem: the endpoint itself is gated.
4. In that same tab, clicking "Show transcript" makes YouTube's own UI call **`POST /youtubei/v1/get_panel`** with body `{ context, panelId: "PAmodern_transcript_view", params }` (gzip-encoded by the page; plain JSON works too). The panel id `PAmodern_transcript_view` also appears in `ytInitialData`.
5. `get_panel` result: **HTTP 200 with segments**, from the browser (logged in) **and from node with no cookies**:
   - `jNQXAC9IVRw` ("Me at the zoo"): 3 segments, 3 chapter headers in the live panel.
   - `arj7oStGLkU` (TED, 14 min, chapters): 119 segments, 6 chapters.
   - `dQw4w9WgXcQ`: 24 segments, no chapters.
   - Nonexistent id `aaaaaaaaaaa`: HTTP 200, 0 segments (the extension maps this to NO_TRANSCRIPT).
6. The built extension script (`.output/chrome-mv3/content-scripts/youtube-main.js`) was injected into a live youtube.com tab (page was on video A) and asked for videos B and A via the `postMessage` bridge. Both returned `ok` with the right title, duration, segment count and chapters. This also confirms refetching the watch HTML avoids stale `ytInitialData` after SPA navigation.

## `get_panel` details

- Params = base64 of protobuf `field 1173 { 1: videoId, 3: 1 }`, i.e. bytes `AA 09 <len> 0A <len> <videoId> 18 01`. YouTube embeds the identical string in `ytInitialData` inside an `updateEngagementPanelContentCommand` whose `contentSourcePanelIdentifier.tag` is `PAmodern_transcript_view` (`globalConfiguration.params`). Verified equal for two videos. The extension reads it from `ytInitialData` first and rebuilds it from the id as a fallback.
- Response: `content.engagementPanelSectionListRenderer.content.sectionListRenderer.contents[]`, one `itemSectionRenderer` per chapter (or one for the whole video). Each has an optional `header.macroMarkersPanelItemViewModel.item.timelineChapterViewModel.title` ("Chapter 3: ...") and `contents[]` of `macroMarkersPanelItemViewModel` rows. Each row has `item.timelineItemViewModel.contentItems[].transcriptSegmentViewModel.simpleText` plus `onTap.innertubeCommand.watchEndpoint.startTimeSeconds`.
- Granularity is coarser than the old endpoint (merged lines, roughly 5 to 30 s per row), which suits the ~25 s blocks in the prompt anyway.

## What does NOT work / is unknown

- **Track selection (manual vs auto-generated, original language) is not possible via `get_panel`**: the request has no language/track parameter and the response has no language menu. YouTube picks the default track. The extension reads `ytInitialPlayerResponse.captions...captionTracks` only as metadata (`VideoMeta.tracks`, never `baseUrl`), so the UI could tell the user which kind exists, but it cannot choose. Not verified whether params with extra fields can select a language; no evidence either way.
- Members-only / private videos via path A were not tested (no such session available). The design (same-origin request with the user's cookies) should work but is unverified.
- No transcript at all (captions disabled) vs transient failure are not distinguishable by the response: both give 0 segments or an error; the extension offers path E in both cases.
- This is an undocumented internal API and has already changed once. Expect it to change again; the failure mode is a clear error plus the path E offer.
