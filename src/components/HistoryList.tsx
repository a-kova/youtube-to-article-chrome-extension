import { useEffect, useState } from 'preact/hooks';
import { getAllLedger, listArticles, totalsFromLedger, type LedgerTotals } from '../lib/db';
import { metaLineText, sumCost, sumUsage, usageTooltip } from '../lib/metaLine';
import { formatUsd } from '../lib/pricing';
import { PRESETS, type ArticleRecord, type LedgerEntry } from '../lib/types';

export function HistoryList() {
  const [articles, setArticles] = useState<ArticleRecord[] | null>(null);
  const [ledger, setLedger] = useState<LedgerEntry[]>([]);
  const [totals, setTotals] = useState<LedgerTotals>({ month: 0, allTime: 0 });

  useEffect(() => {
    (async () => {
      const [a, l] = await Promise.all([listArticles(), getAllLedger()]);
      setArticles(a);
      setLedger(l);
      setTotals(totalsFromLedger(l));
    })().catch((e) => console.error('[yta] history load failed', e));
  }, []);

  const open = (a: ArticleRecord) =>
    chrome.tabs.create({ url: chrome.runtime.getURL(`/reader.html?v=${a.videoId}&preset=${a.preset}`) });

  return (
    <section class="history">
      <div class="totals">
        <div>
          <span class="label">This month</span>
          <strong>{formatUsd(totals.month)}</strong>
        </div>
        <div>
          <span class="label">All time</span>
          <strong>{formatUsd(totals.allTime)}</strong>
        </div>
      </div>
      <p class="hint">Totals include every Gemini call: failed, stopped, regenerated and continued ones.</p>
      {articles === null && <p>Loading…</p>}
      {articles?.length === 0 && <p>No articles yet.</p>}
      <ul class="list">
        {articles?.map((a) => {
          const calls = ledger.filter((l) => a.callIds.includes(l.id!));
          return (
            <li key={a.key}>
              <button class="link" onClick={() => open(a)}>
                {a.videoTitle}
              </button>
              <div class="sub">
                {PRESETS.find((p) => p.id === a.preset)?.label} · {a.channel}
              </div>
              <p class="meta">
                {metaLineText(a)} · <span title={usageTooltip(sumUsage(calls))}>{formatUsd(sumCost(calls))}</span>
              </p>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
