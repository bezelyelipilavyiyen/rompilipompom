import { defineConfig } from 'vite';

// Relative base => works from any GitHub Pages project URL
// (https://<user>.github.io/<repo>/) as well as a custom domain or local preview.
export default defineConfig({
  base: './',
  server: {
    host: true,
    port: 5173,
  },
  preview: {
    host: true,
    port: 4173,
  },
  build: {
    target: 'es2020',
    outDir: 'dist',
    assetsDir: 'assets',
    chunkSizeWarningLimit: 1600,
    rollupOptions: {
      output: {
        // Vite 8 (Rolldown): keep Three.js in its own long-lived vendor chunk
        codeSplitting: {
          groups: [{ name: 'three', test: /node_modules[\\/]three[\\/]/ }],
        },
      },
    },
  },
});
