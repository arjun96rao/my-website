# my-website

Arjun Rao's personal website. A home page, one page per story, and a small volleyball rally you play with a teammate.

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
| Name, tagline, and social links | `src/site.ts` |
| Home page | `src/pages/index.astro` |
| Story pages | `src/pages/stories/[slug].astro` |
| Volleyball toy | `src/pages/explore/volleyball.astro` |
| Volleyball game code | `src/gizmos/volleyball/` |
| Colors and type | `src/styles/global.css` |

To edit a story, edit its Markdown file. The front matter holds `slug`, `order`,
`where`, `role`, `when`, `title`, `summary`, and an optional `deepDives` list of
`title` and `body` pairs shown as expandable notes. To add a story, add a file
with the same fields and the next `order` number.
