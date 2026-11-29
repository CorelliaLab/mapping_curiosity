import { defineConfig } from 'vitest/config';

// Relative base so the build works from https://corellialab.github.io/mapping_curiosity/
// or any other sub-path.
export default defineConfig({
  base: './',
  build: {
    chunkSizeWarningLimit: 1000,
    rollupOptions: {
      input: {
        play: 'index.html',
      },
    },
  },
  test: {
    include: ['tests/**/*.test.ts'],
  },
});
