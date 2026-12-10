# For agents

This is Chen Yuxiang's personal site. It is the public face of a private repository, `gitcyx93/personal-design-language` (PDL), which holds the owner's design language: his verdicts, references, tokens and rules.

## The two repositories work as one

- Attach PDL to the session before designing or changing anything visible here (`add_repo`, owner `gitcyx93`, repo `personal-design-language`), then read its `AGENTS.md`. Its rules apply to this site.
- Everything the owner says about how something looks or feels goes into PDL's `taste/verdicts.md`, verbatim, not into this repository. This repository is public; PDL's `taste/` and `sensibility/` are private and must never be copied here.
- Pages under `public/photo-editing/` and `public/portrait-retouch/` are generated from PDL's `lab/` by `python3 lab/publish_site.py <path to this repo>`. Do not edit them here.
- Pages written directly in this repository (`src/`) should use PDL's tokens once a web dialect exists there. Until then, follow the owner's corrections and record them in PDL.

## Deploying

Push to `main`. Cloudflare Pages builds through its Git integration (project `yuxiangchen-dev`). Commit messages must be plain ASCII. The GitHub Actions workflow in `.github/workflows/deploy.yml` has no secrets configured and fails on every push; it is not what deploys the site.

As of 2026-12-02 the domain `yuxiangchen.dev` is still bound to a Worker named `voice-restoration-preview`, so pushes show up only at `yuxiangchen-dev.pages.dev` until the owner rebinds the domain.

## Hand-drawn ink on the home page

The owner draws arrows and circles on the home page himself. Strokes live in `src/data/ink.json` (one entry per language) and are drawn by `src/scripts/ink.ts`; each stroke is pinned to the nearest `data-anchor` element and shows only on the layout it was drawn on (wide or narrow, split at 760px).

- Drawing page: the private Artifact https://claude.ai/artifact/D5ktrGVtsQqAXwC6QoJqHN (built by `tools/ink_artifact.py` from `dist/`). Its save button writes `ink/<lang>` into that Artifact's database as `{json, at}`. To publish his drawing: read it with `ArtifactData` (`get`, collection `ink`, doc `zh`), put the parsed object under that language in `src/data/ink.json`, build, commit.
- Fallback: any page with `?draw` in the URL opens the same tools locally and downloads `ink-<lang>.json` on save.
- After changing the page layout, rebuild the Artifact so the owner draws on the current layout.
