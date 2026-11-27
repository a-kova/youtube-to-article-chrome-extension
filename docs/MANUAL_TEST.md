# Manual test checklist

Setup: `npm run build`, load `.output/chrome-mv3` unpacked, set the Gemini API key in Options. **Reload any already-open YouTube tab** after installing/reloading the extension (content scripts are not injected into existing tabs). Open DevTools consoles (page, side panel) to watch for `[yta]` logs.

For every video: open it, click the toolbar icon, press "Generate article".

## 1. Video with manual captions and chapters
Example: TED talk `https://www.youtube.com/watch?v=arj7oStGLkU` (844 s, 6 chapters).
- [ ] Article streams in; H1, intro, H2 sections that follow the chapters, conclusion.
- [ ] Every H2 has a clickable `[mm:ss]`; clicking seeks the playing video.
- [ ] Meta line under H1: `N min read · from a 14 min video · $0.00xx`; hover on cost shows Input/Output/Thinking tokens.
- [ ] Copy Markdown, Download .md, Download .html (open the file offline: styled, has reading time + YouTube link, no cost).
- [ ] "Open in new tab" shows reader page with same meta line; timestamps are plain YouTube links.
- [ ] Close and reopen the panel: article appears instantly (cache) with "Regenerate". Regenerate replaces it; History shows the cost of the new version only, but totals include both calls.
- [ ] Switch preset to "Key takeaways": separate cache entry.

## 2. Auto-captions only
Pick a recent talk/podcast without uploaded captions (CC menu shows "auto-generated").
- [ ] Transcript is fetched and an article is produced. Note whether YouTube served the auto track (track choice is not selectable, see docs/SPIKE.md).

## 3. No captions -> path E
Pick a video with captions disabled (e.g. a music video or an old upload; check that "Show transcript" is missing).
- [ ] Panel shows "no transcript" with a confirmation: token estimate and $ estimate, buttons "Let Gemini watch it" / "Cancel".
- [ ] Cancel spends nothing (History totals unchanged).
- [ ] Confirm: article streams; real cost in meta line is roughly the estimate.
- [ ] A video over 3 hours shows the refusal message and no confirm button.

## 4. Long video (1.5 h+)
- [ ] Generation completes or ends with the "cut off" banner. If cut off: partial text is kept, "Continue" appends text, cost increases, History shows 2 calls' worth of cost.
- [ ] Stop button mid-stream: no article saved, History totals still increased (aborted call billed).

## 5. Non-English video
Example: a Spanish or Japanese talk with captions.
- [ ] With language = "Browser language" (English) the article is in English.
- [ ] Set another language in Options; Regenerate: output in that language.
- [ ] CJK output: reading time sanity-check (chars / 500).

## Navigation and errors
- [ ] With the panel open, click another video in YouTube's UI (SPA navigation): panel switches to the new video without reload; generating uses the new video's transcript (not stale).
- [ ] Shorts URL: "Shorts are not supported" message.
- [ ] Live stream in progress: "only after they have ended". Ended stream works.
- [ ] Non-YouTube tab: hint to open a video.
- [ ] Wrong API key: plain-words message + "Open options"; no article saved; a ledger row is recorded (totals unchanged at $0).
- [ ] Offline: network message + Retry.
- [ ] Options: price override changes the cost of the next generation only; old articles keep their cost.
