# For agents

This is Chen Yuxiang's personal site. It is the public face of a private repository, `gitcyx93/personal-design-language` (PDL), which holds the owner's design language: his verdicts, references, tokens and rules.

## The two repositories work as one

- Attach PDL to the session before designing or changing anything visible here (`add_repo`, owner `gitcyx93`, repo `personal-design-language`), then read its `AGENTS.md`. Its rules apply to this site.
- Everything the owner says about how something looks or feels goes into PDL's `taste/verdicts.md`, verbatim, not into this repository. This repository is public; PDL's `taste/` and `sensibility/` are private and must never be copied here.
- Pages under `public/photo-editing/`, `public/portrait-retouch/`, `public/ja/portrait-retouch/` and `public/niigata-inbound/` are generated from PDL's `lab/` by `python3.13 lab/publish_site.py <path to this repo>`. Do not edit them here.
- Pages written directly in this repository (`src/`) follow PDL's `web` dialect (`dialects/web/`). It is at an early stage: where it is silent, follow the owner's corrections and record them in PDL.

## Deploying

Push to `main`. Cloudflare Pages builds through its Git integration (project `yuxiangchen-dev`). Commit messages must be plain ASCII. The GitHub Actions workflow in `.github/workflows/deploy.yml` has no secrets configured and fails on every push; it is not what deploys the site.

The domain `yuxiangchen.dev` is bound to this Pages project (rebound by the owner on 2026-12-02), so a push to `main` goes live there.

## Hand-drawn ink on the home page

The owner draws arrows and circles on the home page himself. Strokes live in `src/data/ink.json` (one entry per language) and are drawn by `src/scripts/ink.ts`; each stroke is pinned to the nearest `data-anchor` element and shows only on the layout it was drawn on (wide or narrow, split at 760px).

- Drawing page: the private Artifact https://claude.ai/artifact/D5ktrGVtsQqAXwC6QoJqHN (built by `tools/ink_artifact.py` from `dist/`). Its save button writes `ink/<lang>` into that Artifact's database as `{json, at}`. To publish his drawing: read it with `ArtifactData` (`get`, collection `ink`, doc `zh`), put the parsed object under that language in `src/data/ink.json`, build, commit.
- Fallback: the home page with `?draw` in the URL opens the same tools locally and downloads `ink-<lang>.json` on save.
- After changing the page layout, rebuild the Artifact so the owner draws on the current layout.

<!-- pdl:start（由 personal-design-language 的 npm run export 生成，不手改） -->
## 设计语言

主人的品味记在私有仓库 `gitcyx93/personal-design-language`。本仓库是公开的，所以这里只放指针，不放内容。

- 做任何看得见、听得见的东西之前，先把那个仓库加进会话（`add_repo`，owner `gitcyx93`，repo `personal-design-language`），读它的 `AGENTS.md`、`sensibility/README.md` 和 `dialects/web/DIALECT.md`；同目录有 `CASES.md` 的也读，图要打开看。
- 这几份说明书里没做过的东西，到那个仓库别的 `dialects/<名>/DIALECT.md` 里按用途找参照。只是参照，不是要求；交付时说明借了哪一条、改了什么、为什么。
- 主人对设计的意见（一件东西看起来、听起来、用起来怎么样；功能需求、报错、流程上的话不算，拿不准的不记，在回复里说一声），当场原话追加到那个仓库的 `taste/verdicts.md`，中间一栏写明本仓库的名字、具体是哪件东西，和上下文（他当时面前是什么、在回应你的哪句话），并在那边提交推送。那个文件只往里写，做东西时不读。
- 主人的原话、参考、那个仓库的 `taste/` 和 `sensibility/` 里的任何内容，都不能复制到本仓库，包括提交说明和 PR。
- 加不进那个仓库时：告诉主人，按通用做法完成，把他的评价在回复里原样列出来，请他带回那个仓库。
<!-- pdl:end -->
