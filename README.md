# my-website

Arjun Rao's personal website. One static page, grayscale, no scripts.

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
| Page structure | `src/pages/index.astro` |
| Colors and type | `src/styles/global.css` |

To edit a story, edit its Markdown file. To add one, add a file with the same
front matter and the next `order` number.

The earlier site (3D LEGO hero, timeline scrubber, timeline pages) lives on the
`main` branch and its open pull requests.
