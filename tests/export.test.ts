import { describe, expect, it } from 'vitest';
import { buildExportHtml, buildExportMarkdown, exportFileName } from '../src/lib/export';
import type { ArticleRecord } from '../src/lib/types';

const article: ArticleRecord = {
  key: 'abc:blog', videoId: 'abc', preset: 'blog', videoTitle: 'My <Talk>: Part 1', channel: 'Chan', durationSec: 47 * 60,
  language: 'en', source: 'transcript', markdown: '# Title\n\nIntro [1:00](https://www.youtube.com/watch?v=abc&t=60s)\n\n## Two',
  readingMinutes: 12, truncated: false, callIds: [1], userParts: [], systemPrompt: '', createdAt: 0, updatedAt: 0,
};

describe('exports', () => {
  it('markdown: info line under H1, with reading time and source link, no cost', () => {
    const md = buildExportMarkdown(article);
    expect(md.split('\n').slice(0, 3)).toEqual(['# Title', '', '*12 min read · from a 47 min video · [Watch on YouTube](https://www.youtube.com/watch?v=abc)*']);
    expect(md).not.toMatch(/\$\d/);
    expect(md).toContain('## Two');
  });
  it('markdown without an H1 gets the line on top', () => {
    expect(buildExportMarkdown({ ...article, markdown: 'Just text' })).toMatch(/^\*12 min read.*\*\n\nJust text$/);
  });
  it('html: self-contained, info after h1, no cost, title escaped', () => {
    const html = buildExportHtml(article, '<h1>Title</h1><p>x</p>');
    expect(html).toContain('<style>');
    expect(html).not.toMatch(/<link|<script/);
    expect(html).toContain('</h1>\n<p class="info">12 min read · from a 47 min video · <a href="https://www.youtube.com/watch?v=abc">Watch on YouTube</a></p>');
    expect(html).toContain('<title>My &lt;Talk&gt;: Part 1</title>');
    expect(html).not.toMatch(/\$\d/);
  });
  it('file names are slugged', () => {
    expect(exportFileName(article, 'md')).toBe('my-talk-part-1.md');
  });
});
