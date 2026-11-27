# SPEC: YouTube → Article Chrome extension

## Scope
- Personal tool (unpacked install), user supplies own Gemini API key in options page. No backend. Structured to be Web-Store-ready later.
- Supported: public + unlisted normal videos; members-only/private only via path A; live streams only after they end. No Shorts.

## Transcript
- Path A (primary): InnerTube `get_transcript`. Content script obtains transcript `params` from `ytInitialData` (engagement panel "Show transcript" continuation params) and POSTs to `https://www.youtube.com/youtubei/v1/get_transcript` with the page's INNERTUBE context (client name/version from `ytcfg`), same-origin with the user's cookies. Must run in the page's MAIN world (or read ytcfg/ytInitialData via an injected main-world script) since isolated world can't see page globals. Also handle SPA navigation (`yt-navigate-finish`) — ytInitialData goes stale after in-app navigation; refetch the watch page HTML or use `/youtubei/v1/next` to get fresh data. Track selection: prefer manual over auto-generated (ASR), original language.
- Path E (fallback): Gemini with `file_data: { file_uri: "https://www.youtube.com/watch?v=ID" }`, `media_resolution: low` (~100 tokens/sec). Only after explicit user confirmation showing token + $ estimate (duration × ~100 tok/s + expected output). Refuse videos > ~3h with a clear message.
- Do NOT implement timedtext/captionTracks baseUrl (needs PoToken), player request interception, DOM scraping, or YouTube Data API.

## Gemini
- Model pinned in one constant: `gemini-3.8-flash`. `thinkingConfig: { thinkingLevel: "low" }` (do NOT send thinkingBudget; 3.x models reject both together; `minimal` unsupported on 3.8). Single call, no chunking. Stream via `streamGenerateContent?alt=sse` (REST fetch is fine; use @google/genai only if it bundles cleanly for MV3 service worker — prefer plain fetch for simplicity).
- Prompt includes: title, channel, description (truncate ~2k chars), chapters (if present — strong hint for H2s), transcript as `[mm:ss]` lines merged into ~20–30s blocks.
- Presets: "Blog article" (H1 title, intro, H2 sections, conclusion) and "Key takeaways". Each section carries a clickable timestamp. Output language = setting, default browser UI language; Gemini translates if needed.
- API key stored in `chrome.storage.local`.

## Cost tracking
- `pricing.ts`: dated price table `{ model, effectiveFrom, inputPer1M, outputPer1M }`. gemini-3.8-flash: $0.75 in / $3.75 out per 1M until 2026-12-31; from 2027-01-01: $1.50 in / $7.50 out. Show the table's "last updated" date in options; options page allows overriding prices.
- Cost computed from response `usageMetadata` (promptTokenCount, candidatesTokenCount, thoughtsTokenCount — thinking billed as output), price chosen by generation date, FROZEN at generation time.
- Separate append-only ledger (IndexedDB) of every Gemini call incl. failed/aborted/regenerated/"Continue" calls. Article's displayed cost = sum of calls behind its current version. History view shows totals: this month + all time. USD only, 4 decimals when < $0.01. No free-tier handling — all calls treated as billed.

## UI
- Toolbar action opens Chrome Side Panel; article streams in rendered Markdown.
- Line directly under H1: `12 min read · from a 47 min video · $0.0041`; tooltip on cost shows token breakdown (in/out/thinking). Reading time = words / 230 wpm rounded up, computed locally after generation; CJK: characters / 500. Same line in side panel, reader tab and history list.
- Timestamps: in side panel, click seeks the currently playing video (message content script → `video.currentTime`); elsewhere they're plain `https://www.youtube.com/watch?v=ID&t=123s` links.
- Actions: Copy Markdown, Download .md, Download .html (styled, self-contained), Open in new tab (extension page reader.html?v=ID&preset=...). Exports include reading time + source video link but NOT cost.
- Cache: one article per (videoId, preset); if exists show instantly with "Regenerate" button (replaces entry). History in IndexedDB; request `unlimitedStorage`.

## Errors
- Plain-words messages + Retry for: invalid key, 429, safety block, truncated output (MAX_TOKENS). On truncation keep partial article and offer "Continue" (sends follow-up continuing the text). No captions / path A failure → offer path E confirm. Never fail silently; log raw errors to console.

## Stack & testing
- WXT + TypeScript + Vite + Preact, Manifest V3. Minimal permissions: sidePanel, storage, unlimitedStorage, activeTab/tabs as needed, host permissions for https://www.youtube.com/* and https://generativelanguage.googleapis.com/*.
- Vitest unit tests with fixtures: transcript parsing (get_transcript response + ytInitialData param extraction), timestamp formatting/merging, prompt building, pricing (date boundary), reading time.
- docs/MANUAL_TEST.md: checklist with 4–5 real video types (manual captions, auto-captions only, no captions → path E, long video, video with chapters, non-English).
- README with setup (npm install, npm run dev / build, load unpacked from .output/chrome-mv3, add key).

## Order
1. SPIKE FIRST: verify path A works today. Using curl/node from the shell, fetch a real public watch page (e.g. a well-known video with captions), extract INNERTUBE_API_KEY/context and the get_transcript params from ytInitialData, POST to /youtubei/v1/get_transcript, and confirm segments come back. Save the spike script under scripts/spike-transcript.mjs and real response fixtures (trimmed) under tests/fixtures/. If it fails, investigate (e.g. different client name/version, /next endpoint for params) and document precisely what does/doesn't work in docs/SPIKE.md — then still build everything, keeping path A behind a clean interface.
2. Then: Gemini streaming in side panel → cost + reading time → history/exports → path E fallback → options page.

## Done criteria
- `npm run build` succeeds, `npm test` passes, `npx tsc --noEmit` clean. Report: spike outcome (with evidence), file tree, what's implemented vs stubbed, any deviations from spec and why, known risks. Do not commit.

## Decisions after the spike (2026-11-27)
- Path A uses `/youtubei/v1/get_panel` (`PAmodern_transcript_view`); `get_transcript` returns 400. See docs/SPIKE.md.
- Caption track choice is dropped: `get_panel` can't select one, so YouTube's default track is used and Gemini translates as needed.
- Generation runs in the side panel page for v1; closing the panel stops it (the partial call is still in the ledger).
