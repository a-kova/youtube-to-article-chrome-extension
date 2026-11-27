# YouTube to Article

Chrome extension (Manifest V3) that turns a YouTube video into a readable article with Gemini. Personal tool, unpacked install, bring your own Gemini API key. No backend.

- Presets: Blog article, Key takeaways. Timestamped sections; click to seek the video in the side panel.
- Per-article cost (from Gemini usage metadata) and a local spend ledger, reading time, history, Markdown/HTML export.
- Transcript comes from YouTube's own InnerTube transcript panel via your logged-in session; if there is none, Gemini can watch the video instead (after you confirm a cost estimate).

## Setup

```sh
npm install
npm run dev      # WXT dev server with hot reload (opens Chrome with the extension)
# or
npm run build    # production build into .output/chrome-mv3
```

Load unpacked: `chrome://extensions` -> Developer mode -> Load unpacked -> select `.output/chrome-mv3` (for `npm run dev` it is `.output/chrome-mv3-dev`).

Then open the extension's Options page and paste your Gemini API key (https://aistudio.google.com/apikey). It is stored in `chrome.storage.local` and only sent to `generativelanguage.googleapis.com`.

Reload open YouTube tabs once after installing or reloading the extension. Click the toolbar icon on a video page to open the side panel.

## Scripts

| Command | What |
| --- | --- |
| `npm test` | Vitest unit tests (fixtures in `tests/fixtures`) |
| `npm run compile` | `tsc --noEmit` |
| `npm run spike` | Live check of the transcript endpoint from node |

## Layout

- `src/entrypoints/` background (opens side panel), MAIN-world + isolated YouTube content scripts, side panel, reader, options
- `src/lib/transcript/` InnerTube access and parsing (path A), timestamp formatting/merging
- `src/lib/gemini.ts`, `generate.ts` streaming, errors, ledger recording; `pricing.ts` dated price table
- `docs/SPEC.md` spec, `docs/SPIKE.md` transcript endpoint findings, `docs/MANUAL_TEST.md` checklist

The Gemini model is pinned in `src/lib/constants.ts`; prices in `src/lib/pricing.ts` (update `PRICING_LAST_UPDATED` when you edit them).

## Caveats

The transcript endpoint is an undocumented YouTube internal API and has changed before (see `docs/SPIKE.md`). Generation runs in the side panel page, so closing the panel mid-generation stops it (the partial call is still billed and recorded).
