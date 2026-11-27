// Spike: verify InnerTube transcript retrieval from a plain HTTP client (no cookies, no browser).
// Usage: node scripts/spike-transcript.mjs [videoId] [--save]
//
// Findings (2026-11-27, see docs/SPIKE.md):
//  - POST /youtubei/v1/get_transcript  -> 400 FAILED_PRECONDITION (also inside a real logged-in tab).
//  - POST /youtubei/v1/get_panel {panelId:"PAmodern_transcript_view", params} -> 200 with segments.
import { writeFileSync } from 'node:fs';

const videoId = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : 'jNQXAC9IVRw';
const save = process.argv.includes('--save');
const UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';
const log = (...a) => console.log(...a);
const fixture = (name) => new URL(`../tests/fixtures/${name}`, import.meta.url);

function extractJson(html, marker) {
  const i = html.indexOf(marker);
  if (i < 0) return null;
  const start = html.indexOf('{', i);
  let depth = 0, inStr = false, esc = false;
  for (let p = start; p < html.length; p++) {
    const c = html[p];
    if (inStr) {
      if (esc) esc = false;
      else if (c === '\\') esc = true;
      else if (c === '"') inStr = false;
    } else if (c === '"') inStr = true;
    else if (c === '{') depth++;
    else if (c === '}' && --depth === 0) return JSON.parse(html.slice(start, p + 1));
  }
  return null;
}

function walk(node, fn) {
  if (!node || typeof node !== 'object') return;
  fn(node);
  for (const v of Object.values(node)) walk(v, fn);
}

const res = await fetch(`https://www.youtube.com/watch?v=${videoId}&hl=en`, {
  headers: { 'user-agent': UA, 'accept-language': 'en-US,en;q=0.9', cookie: 'CONSENT=YES+1; SOCS=CAI' },
});
const html = await res.text();
log('watch page', res.status, html.length, 'bytes');

const context = extractJson(html, '"INNERTUBE_CONTEXT":');
const initialData = extractJson(html, 'var ytInitialData =');
log({ clientName: context?.client?.clientName, clientVersion: context?.client?.clientVersion, hasInitialData: !!initialData });

const panels = initialData?.engagementPanels?.map((p) => p.engagementPanelSectionListRenderer) ?? [];
const modern = panels.find((p) => p?.identifier?.tag === 'PAmodern_transcript_view');
const legacy = panels.find((p) => p?.panelIdentifier === 'engagement-panel-searchable-transcript' || p?.targetId === 'engagement-panel-searchable-transcript');
let legacyParams = null;
walk(initialData, (n) => { if (!legacyParams && n.getTranscriptEndpoint?.params) legacyParams = n.getTranscriptEndpoint.params; });
let htmlPanelParams = null;
let paramsNode = null;
walk(initialData, (n) => {
  if (!htmlPanelParams && n.contentSourcePanelIdentifier?.tag === 'PAmodern_transcript_view' && n.globalConfiguration?.params) { htmlPanelParams = n.globalConfiguration.params; paramsNode = n; }
});
// Params are base64(protobuf) of field 1173 {1: videoId, 3: 1}; reconstructable from the video id alone.
const inner = Buffer.concat([Buffer.from([0x0a, videoId.length]), Buffer.from(videoId), Buffer.from([0x18, 0x01])]);
const builtParams = Buffer.concat([Buffer.from([0xaa, 0x09, inner.length]), inner]).toString('base64');
log('legacy getTranscriptEndpoint params present:', !!legacyParams);
log('modern panel params in HTML:', htmlPanelParams, '| built from id:', builtParams, '| equal:', htmlPanelParams === builtParams);

async function post(endpoint, body) {
  const r = await fetch(`https://www.youtube.com/youtubei/v1/${endpoint}?prettyPrint=false`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'user-agent': UA, origin: 'https://www.youtube.com' },
    body: JSON.stringify(body),
  });
  return { status: r.status, text: await r.text() };
}

if (legacyParams) {
  const r = await post('get_transcript', { context, params: legacyParams });
  log('get_transcript ->', r.status, r.status === 200 ? 'OK' : r.text.replace(/\s+/g, ' ').slice(0, 120));
}

const r = await post('get_panel', { context, panelId: 'PAmodern_transcript_view', params: htmlPanelParams ?? builtParams });
log('get_panel ->', r.status, r.text.length, 'bytes');
if (r.status !== 200) { log(r.text.slice(0, 400)); process.exit(1); }
const json = JSON.parse(r.text);
const segs = [];
walk(json, (n) => {
  if (n.timelineItemViewModel) {
    const seg = n.timelineItemViewModel.contentItems?.[0]?.transcriptSegmentViewModel;
    if (seg) segs.push({ t: seg.timestamp, text: seg.simpleText });
  }
});
log('segments:', segs.length, 'first:', segs[0]);
if (!segs.length) process.exit(1);

if (save) {
  const sections = json.content.engagementPanelSectionListRenderer.content.sectionListRenderer.contents;
  if (sections.length > 2) json.content.engagementPanelSectionListRenderer.content.sectionListRenderer.contents = sections.slice(0, 2);
  writeFileSync(fixture(`get_panel.${videoId}.json`), JSON.stringify(json, null, 2));
  const snippet = { engagementPanels: (initialData.engagementPanels ?? []).filter((p) => {
    const x = p.engagementPanelSectionListRenderer;
    return x?.identifier?.tag === 'PAmodern_transcript_view' || x?.panelIdentifier === 'engagement-panel-searchable-transcript' || x?.targetId === 'engagement-panel-searchable-transcript';
  }) };
  writeFileSync(fixture(`ytInitialData.panels.${videoId}.json`), JSON.stringify(snippet, null, 2));
  if (paramsNode) writeFileSync(fixture(`ytInitialData.panelParams.${videoId}.json`), JSON.stringify({ updateEngagementPanelContentCommand: paramsNode }, null, 2));
  const pr = extractJson(html, 'var ytInitialPlayerResponse =');
  if (pr) {
    const tracks = (pr.captions?.playerCaptionsTracklistRenderer?.captionTracks ?? []).map(({ baseUrl, ...t }) => t);
    const trimmedPr = {
      playabilityStatus: { status: pr.playabilityStatus?.status },
      videoDetails: { ...pr.videoDetails, shortDescription: (pr.videoDetails?.shortDescription ?? '').slice(0, 600), thumbnail: undefined },
      captions: { playerCaptionsTracklistRenderer: { captionTracks: tracks } },
    };
    writeFileSync(fixture(`playerResponse.${videoId}.json`), JSON.stringify(trimmedPr, null, 2));
  }
  log('saved fixtures');
}
