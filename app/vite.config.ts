import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// Content Security Policy for built apps only (the dev server needs inline scripts for hot reload).
// connect-src allows any http(s) server because households may self-host ntfy on their own network.
const CSP =
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; " +
  "media-src 'self' data: blob:; connect-src 'self' https: http: wss: ws:; font-src 'self' data:";

// base './' so the same build runs from a web server, inside Electron and in the Android WebView.
export default defineConfig({
  base: './',
  plugins: [
    react(),
    {
      name: 'csp',
      transformIndexHtml: {
        order: 'post',
        handler(html, ctx) {
          if (ctx.server) return html;
          return html.replace('<head>', `<head>\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`);
        },
      },
    },
  ],
  build: { outDir: 'dist', sourcemap: false, target: 'es2020' },
  test: { globals: true, environment: 'node', include: ['tests/**/*.test.ts'] },
});
