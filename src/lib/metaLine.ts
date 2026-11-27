import { formatDuration } from './readingTime';
import { formatUsd } from './pricing';
import type { ArticleRecord, LedgerEntry, TokenUsage } from './types';

export function sumUsage(calls: LedgerEntry[]): TokenUsage {
  return calls.reduce(
    (acc, c) => ({
      promptTokens: acc.promptTokens + c.usage.promptTokens,
      outputTokens: acc.outputTokens + c.usage.outputTokens,
      thoughtsTokens: acc.thoughtsTokens + c.usage.thoughtsTokens,
    }),
    { promptTokens: 0, outputTokens: 0, thoughtsTokens: 0 },
  );
}

export function sumCost(calls: LedgerEntry[]): number {
  return calls.reduce((a, c) => a + c.costUsd, 0);
}

export function usageTooltip(u: TokenUsage): string {
  const n = (x: number) => x.toLocaleString('en-US');
  return `Input ${n(u.promptTokens)} · Output ${n(u.outputTokens)} · Thinking ${n(u.thoughtsTokens)} tokens`;
}

/** `12 min read · from a 47 min video` (+ ` · $0.0041` when a cost is given). */
export function metaLineText(a: Pick<ArticleRecord, 'readingMinutes' | 'durationSec'>, costUsd?: number): string {
  const base = `${a.readingMinutes} min read · from a ${formatDuration(a.durationSec)} video`;
  return costUsd === undefined ? base : `${base} · ${formatUsd(costUsd)}`;
}
