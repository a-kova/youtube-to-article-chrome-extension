import { defineConfig } from 'wxt';
import preact from '@preact/preset-vite';

export default defineConfig({
  srcDir: 'src',
  vite: () => ({ plugins: [preact()] }),
  manifest: {
    name: 'YouTube to Article',
    description: 'Turn a YouTube video into a readable article with Gemini.',
    permissions: ['sidePanel', 'storage', 'unlimitedStorage'],
    host_permissions: ['https://www.youtube.com/*', 'https://generativelanguage.googleapis.com/*'],
    action: { default_title: 'Open article panel' },
    minimum_chrome_version: '116',
  },
});
