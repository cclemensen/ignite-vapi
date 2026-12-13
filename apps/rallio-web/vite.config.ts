import { defineConfig } from 'vite';

/**
 * Builds one self-contained script, `dist/embed.js`, that Rallio loads on every
 * page. `public/` (the demo host page) is copied beside it. The Gateway serves
 * this folder at `/rallio/`.
 */
export default defineConfig({
  base: './',
  define: { 'process.env.NODE_ENV': JSON.stringify('production') },
  build: {
    target: 'es2020',
    sourcemap: true,
    lib: {
      entry: 'src/embed.ts',
      name: 'RallioAssistantBundle',
      formats: ['iife'],
      fileName: () => 'embed.js',
    },
  },
});
