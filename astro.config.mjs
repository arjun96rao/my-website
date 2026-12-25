import { defineConfig } from 'astro/config';

// One static page. Styles are inlined so the page is a single request.
export default defineConfig({
  site: 'https://arjunrao.info',
  build: { inlineStylesheets: 'always' },
});
