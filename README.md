# sshpod docs

Documentation site for [`sshpod`](https://github.com/sshpod/sshpod), built with
VitePress and published at [www.sshpod.com](https://www.sshpod.com).

## Local development

Install dependencies:

```bash
npm install
```

Or with `just`:

```bash
just install
```

Start the dev server:

```bash
npm run dev
```

Create a production build:

```bash
npm run build
```

Preview the built site locally:

```bash
npm run preview
```

Run the production build smoke test:

```bash
just test
```

## Project structure

- `docs/index.md` is the homepage.
- `docs/.vitepress/config.mts` contains site config, nav, sidebar, and metadata.
- `docs/.vitepress/theme/` contains the hero layout override and the palette.
- `docs/install.md`, `docs/quick-start.md`, `docs/providers.md`, `docs/devcontainer.md`,
  `docs/compose.md`, `docs/openssh.md`, `docs/dotfiles.md`, `docs/config.md`,
  `docs/cli.md`, `docs/troubleshooting.md`, and `docs/about.md` are the content.
- `docs/public/` contains the vector `logo.svg`, generated PNG/ICO favicons,
  `social-card.svg` / `social-card.png`, and `architecture*.svg` / `up-flow*.svg` diagrams.
- D2 diagram sources live in `assets/*.d2` and can be re-rendered with `just diagrams`.
- `assets/logo.svg` is the vector source artwork and `assets/sshpod.png` is the
  1024×1024 square master PNG.

## Deployment

The site is deployed with **Cloudflare Pages**, connected to this repository.
Build settings:

| Setting | Value |
| --- | --- |
| Framework preset | None (or VitePress) |
| Build command | `npm run build` |
| Build output directory | `docs/.vitepress/dist` |
| Root directory | `/` |

`.node-version` pins Node 20 for the Cloudflare build image. The custom domain
`www.sshpod.com` is set in the Cloudflare Pages project, not in this repo.

`docs/public/_headers` is picked up by Cloudflare Pages and sets
`X-Content-Type-Options`, `X-Frame-Options`, and `Referrer-Policy` on every
response.
