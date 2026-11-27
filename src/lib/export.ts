import { watchUrl } from './transcript/format';
import { formatDuration } from './readingTime';
import type { ArticleRecord } from './types';

/** Reading time + source link line used by exports. Never includes cost. */
export function exportInfoLine(a: ArticleRecord): string {
  return `${a.readingMinutes} min read · from a ${formatDuration(a.durationSec)} video · [Watch on YouTube](${watchUrl(a.videoId)})`;
}

/** Markdown with the info line inserted directly under the first H1. */
export function buildExportMarkdown(a: ArticleRecord): string {
  const info = `*${exportInfoLine(a)}*`;
  const lines = a.markdown.split('\n');
  const h1 = lines.findIndex((l) => /^#\s+\S/.test(l));
  if (h1 < 0) return `${info}\n\n${a.markdown}`;
  lines.splice(h1 + 1, 0, '', info);
  return lines.join('\n');
}

const CSS = `body{font:18px/1.65 Georgia,'Times New Roman',serif;color:#1d1d1f;max-width:720px;margin:48px auto;padding:0 20px;background:#fff}
h1,h2,h3{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;line-height:1.25}h1{font-size:2rem}h2{margin-top:2em}
a{color:#0b57d0}.info{color:#5f6368;font:14px -apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;margin:-.5em 0 2em}
blockquote{border-left:3px solid #ccc;margin:1em 0;padding-left:1em;color:#444}code{background:#f3f3f3;padding:.1em .3em;border-radius:3px}
@media (prefers-color-scheme:dark){body{background:#17181a;color:#e8eaed}a{color:#8ab4f8}.info{color:#9aa0a6}code{background:#2a2b2e}}`;

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/**
 * Self-contained styled HTML. `bodyHtml` is the (already sanitized) rendering of the article
 * markdown; the info line is injected after the first </h1>.
 */
export function buildExportHtml(a: ArticleRecord, bodyHtml: string): string {
  const info = `<p class="info">${a.readingMinutes} min read · from a ${escapeHtml(formatDuration(a.durationSec))} video · <a href="${watchUrl(a.videoId)}">Watch on YouTube</a></p>`;
  const body = bodyHtml.includes('</h1>') ? bodyHtml.replace('</h1>', `</h1>\n${info}`) : info + bodyHtml;
  return `<!doctype html>
<html lang="${escapeHtml(a.languageCode ?? '')}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(a.videoTitle)}</title><style>${CSS}</style></head>
<body><article>
${body}
</article></body></html>
`;
}

export function exportFileName(a: ArticleRecord, ext: 'md' | 'html'): string {
  const slug = a.videoTitle.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 60) || a.videoId;
  return `${slug}.${ext}`;
}
