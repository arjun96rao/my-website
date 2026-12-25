# my-website

Arjun Rao's personal website. A static home page plus one page per story, grayscale, no scripts.

```bash
npm install
npm run dev      # http://localhost:4321
npm run build    # static output in dist/
```

## Where things are

| What | Where |
|---|---|
| About text at the top | `src/copy/about.md` |
| The stories, one file each | `src/copy/stories/` |
| Contact links | `src/site.ts` |
| Home page | `src/pages/index.astro` |
| Story page | `src/pages/stories/[slug].astro` |
| Colors and type | `src/styles/global.css` |

To edit a story, edit its Markdown file. To add one, add a file with the same
front matter, a unique `slug` and the next `order` number. `tier: flagship` puts
it under Selected Work; any other value, such as `earlier`, puts it under Earlier
Foundations.

The earlier site (3D LEGO hero, timeline scrubber, timeline pages) lives on the
`main` branch and its open pull requests.
