import { useMemo } from 'preact/hooks';
import { renderMarkdown, splitH1 } from '../lib/markdown';
import { linkifyTimestamps, timestampFromHref } from '../lib/transcript/format';
import type { ArticleRecord, TokenUsage } from '../lib/types';
import { MetaLine } from './MetaLine';

interface Props {
  videoId: string;
  markdown: string;
  /** Present once generation finished; the meta line is hidden while streaming. */
  article?: ArticleRecord;
  cost?: { usd: number; usage: TokenUsage };
  /** Side panel: seek the playing video instead of following the link. */
  onSeek?: (seconds: number) => void;
}

export function ArticleView({ videoId, markdown, article, cost, onSeek }: Props) {
  const { h1, html } = useMemo(() => {
    const { h1, rest } = splitH1(linkifyTimestamps(markdown, videoId));
    return { h1, html: renderMarkdown(rest) };
  }, [markdown, videoId]);

  const onClick = (e: MouseEvent) => {
    const a = (e.target as HTMLElement).closest('a');
    if (!a || !onSeek) return;
    const sec = timestampFromHref(a.getAttribute('href') ?? '', videoId);
    if (sec !== null) {
      e.preventDefault();
      onSeek(sec);
    }
  };

  return (
    <article class="article" onClick={onClick}>
      {h1 && <h1>{h1}</h1>}
      {h1 && article && <MetaLine article={article} cost={cost} />}
      <div class="md" dangerouslySetInnerHTML={{ __html: html }} />
    </article>
  );
}
