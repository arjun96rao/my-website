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
front matter, a unique `slug` and the next `order` number. `tier: flagship` shows
the title, summary and dates on the home page; any other value, such as
`earlier`, shows a single line. `deepDives` is an optional list of `title` and
`body` notes, collapsed under the story.

The earlier site (3D LEGO hero, timeline scrubber, timeline pages) lives on the
`main` branch and its open pull requests.
