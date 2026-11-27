import { useEffect, useState } from 'preact/hooks';
import { getLedgerByIds } from '../lib/db';
import { sumCost, sumUsage } from '../lib/metaLine';
import type { ArticleRecord, TokenUsage } from '../lib/types';

/** Cost + token breakdown of the calls behind an article's current version. */
export function useArticleCost(article: ArticleRecord | undefined): { usd: number; usage: TokenUsage } | undefined {
  const [cost, setCost] = useState<{ usd: number; usage: TokenUsage }>();
  useEffect(() => {
    let live = true;
    if (!article) return setCost(undefined);
    getLedgerByIds(article.callIds).then((calls) => live && setCost({ usd: sumCost(calls), usage: sumUsage(calls) }));
    return () => {
      live = false;
    };
  }, [article?.key, article?.updatedAt]);
  return cost;
}
