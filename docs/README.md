# phosphornotes.org

The Jekyll source for [phosphornotes.org](https://phosphornotes.org/): the home page, download page, documentation and blog. It's deployed to GitHub Pages by `.github/workflows/pages.yml` on every push to `main` that touches `docs/`.

## Running locally

Jekyll 4.4 needs a modern Ruby (3.x; CI uses 3.3).

```sh
cd docs
bundle install
bundle exec jekyll serve   # http://localhost:4000
```

No local Ruby? Docker works too:

```sh
docker run --rm -it -p 4000:4000 -v "$PWD/..:/repo" -w /repo/docs ruby:3.3 \
  bash -c "bundle install && bundle exec jekyll serve --host 0.0.0.0"
```

## Layout

| Path | What it is |
| --- | --- |
| `index.html` | Home page (layout `home`) |
| `download.html` | Download page. Links point at GitHub's latest release and are upgraded to direct installer links by `assets/js/site.js` via the GitHub API. |
| `blog.html`, `_posts/` | Blog index and posts (`YYYY-MM-DD-title.md`) |
| `docs/` | Documentation (layout `page`, with the sidebar). Pages directly in `docs/` are listed under "Guides"; each sub-folder becomes its own section. |
| `_layouts/` | `default` (shell), `home`, `page` (docs), `post` |
| `_includes/` | `head`, `header`, `footer`, `docs-nav`, `icon` (inline SVG icons), `shot` (theme-aware app screenshot) |
| `assets/css/style.css` | All styles. Colours are CSS variables; light is the base, dark applies via `prefers-color-scheme` or `data-theme="dark"`. |
| `assets/js/site.js` | Theme toggle, mobile menus, OS detection, latest-release lookup, palette preview |
| `images/app/` | App screenshots, `<name>-light.webp` / `<name>-dark.webp` at 2000×1250 |

## Adding content

**Blog post**: create `_posts/YYYY-MM-DD-title.md`:

```markdown
---
title: Your Post Title
excerpt: "One or two sentences shown on the blog index and home page."
---
```

**Documentation page**: add a Markdown file under `docs/` (or a sub-folder):

```markdown
---
title: Page Title
layout: page
description: "One sentence shown under the title and on the docs index."
---
```

Don't repeat the title as a `#` heading; the layout renders it. Add `nav_order: 1` (2, 3, …) to control sidebar order; otherwise pages sort by title.

## Screenshots

The screenshots are real renders of the app, made with the UI probe (`scripts/ui-probe/`) against a made-up demo vault, at a 1440×900 window and 2× scale, then converted with `cwebp -q 80 -resize 2000 0`. Keep demo content fictional, since this is a public repo. When you replace a screenshot, update both the `-light` and `-dark` versions.

## Writing copy

Keep claims honest. Before describing a feature on the site, check that it works in the current release.
