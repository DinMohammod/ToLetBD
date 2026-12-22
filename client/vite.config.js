import path from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { '@': path.resolve(import.meta.dirname, './src') },
  },
  server: {
    port: 5173,
    // Same-origin API calls in development, so the refresh cookie can stay SameSite=Strict.
    proxy: {
      '/api': { target: 'http://localhost:4000', changeOrigin: false },
      // The site map is served by the API at the site root.
      '/sitemap.xml': { target: 'http://localhost:4000', changeOrigin: false },
    },
  },
});
