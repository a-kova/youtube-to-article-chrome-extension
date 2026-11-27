import { useState } from 'preact/hooks';
import { buildExportHtml, buildExportMarkdown, exportFileName } from '../lib/export';
import { renderMarkdown } from '../lib/markdown';
import { linkifyTimestamps } from '../lib/transcript/format';
import type { ArticleRecord } from '../lib/types';

function download(name: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function Actions({ article, onRegenerate, canRegenerate = true }: { article: ArticleRecord; onRegenerate?: () => void; canRegenerate?: boolean }) {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(buildExportMarkdown(article));
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch (e) {
      console.error('[yta] copy failed', e);
      alert('Could not copy to the clipboard.');
    }
  };
  const html = () => {
    const body = renderMarkdown(linkifyTimestamps(article.markdown, article.videoId));
    download(exportFileName(article, 'html'), buildExportHtml(article, body), 'text/html');
  };
  const open = () =>
    chrome.tabs.create({ url: chrome.runtime.getURL(`/reader.html?v=${article.videoId}&preset=${article.preset}`) });

  return (
    <div class="actions">
      <button onClick={copy}>{copied ? 'Copied' : 'Copy Markdown'}</button>
      <button onClick={() => download(exportFileName(article, 'md'), buildExportMarkdown(article), 'text/markdown')}>Download .md</button>
      <button onClick={html}>Download .html</button>
      <button onClick={open}>Open in new tab</button>
      {canRegenerate && onRegenerate && (
        <button class="secondary" onClick={onRegenerate}>
          Regenerate
        </button>
      )}
    </div>
  );
}
