import { defineConfig } from 'astro/config';

// Static pages. Styles are inlined so each page is a single request.
export default defineConfig({
  site: 'https://arjunrao.info',
  build: { inlineStylesheets: 'always' },
});
