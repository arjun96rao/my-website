# my-website

Arjun Rao's personal website. A home page, one page per story, grayscale, no scripts.
The one exception is `/explore/basketball/`, a small 3D game that loads three.js on that page only.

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
| Colors and type | `src/styles/global.css` |
| Basketball page | `src/pages/explore/basketball.astro` |
| Basketball game | `src/gizmos/basketball/` (`game.ts` is the rules, `stage.ts` puts it on screen) |

To edit a story, edit its Markdown file. The front matter holds `slug`, `order`,
`where`, `role`, `when`, `title`, `summary`, and an optional `deepDives` list of
`title` and `body` pairs shown as expandable notes. To add a story, add a file
with the same fields and the next `order` number.
