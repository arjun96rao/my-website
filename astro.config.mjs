import { defineConfig } from 'astro/config';

// Static pages. Styles are inlined so no page needs a stylesheet request.
export default defineConfig({
  site: 'https://arjunrao.info',
  build: { inlineStylesheets: 'always' },
});
