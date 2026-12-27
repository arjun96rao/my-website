# my-website

Arjun Rao's personal website. A home page and one page per story, grayscale, no
scripts. The one exception is a small volleyball game at `/explore/volleyball/`,
which brings its own script and colors.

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
| Volleyball page | `src/pages/explore/volleyball.astro` |
| Volleyball game | `src/gizmos/volleyball/` |

To edit a story, edit its Markdown file. The front matter holds `slug`, `order`,
`where`, `role`, `when`, `title`, `summary`, and an optional `deepDives` list of
`title` and `body` pairs shown as expandable notes. To add a story, add a file
with the same fields and the next `order` number.

The game is plain canvas and TypeScript. `sim.ts` holds the rules and physics and
runs without a browser, `rig.ts` poses the players, `render.ts` draws, and
`main.ts` handles the clock and the controls.
