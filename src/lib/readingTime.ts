import { CJK_CHARS_PER_MINUTE, WORDS_PER_MINUTE } from './constants';

const CJK_RE = /[぀-ヿ㐀-䶿一-鿿가-힯豈-﫿]/g;

function stripMarkdown(md: string): string {
  return md
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/[#>*_`~|-]+/g, ' ');
}

/** Minutes, rounded up (min 1 for non-empty text): words/230 for alphabetic text, chars/500 for CJK. */
export function readingMinutes(markdown: string): number {
  const text = stripMarkdown(markdown);
  const cjk = text.match(CJK_RE)?.length ?? 0;
  const words = text.replace(CJK_RE, ' ').split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
  if (cjk + words === 0) return 0;
  return Math.max(1, Math.ceil(words / WORDS_PER_MINUTE + cjk / CJK_CHARS_PER_MINUTE));
}

export function formatDuration(sec: number): string {
  const min = Math.max(1, Math.round(sec / 60));
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}
