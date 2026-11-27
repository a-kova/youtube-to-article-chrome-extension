import { render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import '../../assets/app.css';
import { Actions } from '../../components/Actions';
import { ArticleView } from '../../components/ArticleView';
import { useArticleCost } from '../../components/useCalls';
import { getArticle } from '../../lib/db';
import { watchUrl } from '../../lib/transcript/format';
import type { ArticleRecord, Preset } from '../../lib/types';

function Reader() {
  const q = new URLSearchParams(location.search);
  const videoId = q.get('v') ?? '';
  const preset = (q.get('preset') ?? 'blog') as Preset;
  const [article, setArticle] = useState<ArticleRecord | null | undefined>();
  const cost = useArticleCost(article ?? undefined);

  useEffect(() => {
    getArticle(videoId, preset).then((a) => {
      setArticle(a ?? null);
      if (a) document.title = a.videoTitle;
    });
  }, [videoId, preset]);

  if (article === undefined) return <div class="reader">Loading…</div>;
  if (article === null)
    return (
      <div class="reader">
        <p>No saved article for this video and preset.</p>
        {videoId && <a href={watchUrl(videoId)}>Open the video on YouTube</a>}
      </div>
    );
  return (
    <div class="reader">
      <Actions article={article} canRegenerate={false} />
      <ArticleView videoId={videoId} markdown={article.markdown} article={article} cost={cost} />
    </div>
  );
}

render(<Reader />, document.getElementById('root')!);
