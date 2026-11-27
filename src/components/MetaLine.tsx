import { formatUsd } from '../lib/pricing';
import { metaLineText, usageTooltip } from '../lib/metaLine';
import type { ArticleRecord, TokenUsage } from '../lib/types';

/** `12 min read · from a 47 min video · $0.0041` shown directly under the H1. */
export function MetaLine({ article, cost }: { article: Pick<ArticleRecord, 'readingMinutes' | 'durationSec'>; cost?: { usd: number; usage: TokenUsage } }) {
  return (
    <p class="meta">
      {metaLineText(article)}
      {cost && (
        <>
          {' · '}
          <span class="cost" title={usageTooltip(cost.usage)}>
            {formatUsd(cost.usd)}
          </span>
        </>
      )}
    </p>
  );
}
