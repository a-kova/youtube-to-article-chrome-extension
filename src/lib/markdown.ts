import DOMPurify from 'dompurify';
import { marked } from 'marked';

marked.setOptions({ gfm: true, breaks: false });

/** Render Markdown to sanitized HTML. */
export function renderMarkdown(md: string): string {
  return DOMPurify.sanitize(marked.parse(md, { async: false }) as string, { ADD_ATTR: ['target', 'rel'] });
}

/** Split off the first H1 line so the meta line can be placed directly under it. */
export function splitH1(md: string): { h1: string | null; rest: string } {
  const lines = md.split('\n');
  const i = lines.findIndex((l) => /^#\s+\S/.test(l));
  if (i < 0) return { h1: null, rest: md };
  return { h1: lines[i].replace(/^#\s+/, '').trim(), rest: [...lines.slice(0, i), ...lines.slice(i + 1)].join('\n') };
}

// Open links in a new tab (links inside rendered articles are external or timestamp links).
DOMPurify.addHook('afterSanitizeAttributes', (node) => {
  if (node.tagName === 'A') {
    node.setAttribute('target', '_blank');
    node.setAttribute('rel', 'noopener noreferrer');
  }
});
