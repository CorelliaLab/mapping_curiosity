import { defineConfig } from 'vitest/config';

// Relative base so the build works from https://corellialab.github.io/mapping_curiosity/
// or any other sub-path.
export default defineConfig({
  base: './',
  define: {
    __BUILD__: JSON.stringify(process.env.GITHUB_SHA?.slice(0, 7) ?? `local-${new Date().toISOString().slice(0, 10)}`),
  },
  build: {
    chunkSizeWarningLimit: 1000,
    rollupOptions: {
      input: {
        play: 'index.html',
        viewer: 'viewer.html',
        designer: 'designer.html',
        film: 'film.html',
      },
    },
  },
  test: {
    include: ['tests/**/*.test.ts'],
  },
});
