import { defineConfig } from 'astro/config';
import tailwindcss from '@tailwindcss/vite';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { syncContent } from './scripts/sync-content.mjs';
import { rehypeProseEnhance } from './src/lib/rehype-prose-enhance.mjs';

function watchExternalBlogContent() {
  const sourceDir = process.env.BLOG_CONTENT_DIR || path.join(os.homedir(), 'blog-content');
  let timer = null;
  let watcher = null;

  return {
    name: 'watch-external-blog-content',
    configureServer(server) {
      if (!fs.existsSync(sourceDir)) return;
      try {
        watcher = fs.watch(sourceDir, { recursive: true }, (_event, filename) => {
          if (!filename) return;
          if (filename.startsWith('.git') || filename.endsWith('.DS_Store') || filename === 'publish.sh') {
            return;
          }
          clearTimeout(timer);
          timer = setTimeout(() => {
            try {
              syncContent({ quiet: true });
            } catch (err) {
              server.config.logger.error(`[blog-content] sync failed: ${err.message}`);
            }
          }, 150);
        });
      } catch {
        // Fallback silently on platforms without recursive fs.watch
      }
      server.httpServer?.once('close', () => {
        watcher?.close();
      });
    },
  };
}

export default defineConfig({
  site: 'https://genghaoqi.com',
  trailingSlash: 'always',
  prefetch: {
    prefetchAll: true,
    defaultStrategy: 'hover',
  },
  markdown: {
    rehypePlugins: [rehypeProseEnhance],
    shikiConfig: {
      themes: {
        light: 'github-light',
        dark: 'github-dark-dimmed',
      },
      langAlias: {
        assembly: 'riscv',
        ld: 'c',
        pipet: 'ini',
      },
      defaultColor: false,
      wrap: false,
    },
  },
  vite: {
    plugins: [tailwindcss(), watchExternalBlogContent()],
  },
});
