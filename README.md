# my-website

Arjun Rao's personal website. Static pages, grayscale, no scripts.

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

To edit a story, edit its Markdown file. To add one, add a file with the front
matter `slug`, `order`, `tier`, `where`, `role`, `when`, `title` and `summary`.
`tier: flagship` lists it under Selected Work and also shows its `bullets`.
`tier: earlier` lists it under Earlier Chapters.

The earlier site (3D LEGO hero, timeline scrubber, timeline pages) lives on the
`main` branch and its open pull requests.
