# yuxiangchen.dev

个人站源码。Astro 静态站，推到 `main` 后由 GitHub Actions 部署到 Cloudflare Pages（项目名 `yuxiangchen-dev`）。

| 路径 | 内容 |
| --- | --- |
| `/` | About：`src/pages/index.astro` |
| `/takeweave` | Takeweave 试听室：`src/pages/takeweave.astro` + `src/components/takeweave/` + `public/audio/takeweave/` |
| `/photo-editing/` | 照片编辑简史：`public/photo-editing/index.html`（生成物） |
| `/niigata-map/` | 新潟冒险地图：`public/niigata-map/`（生成物，由 niigata-map 仓库的 `node tools/publish-site.cjs` 导出；不要在这里手改；带 `noindex`，首页没有链接） |
| `/portrait-retouch/` | 肖像后期：`public/portrait-retouch/index.html`（生成物）+ `portrait.webp` |

```bash
npm install
npm run dev     # http://localhost:4321
npm run build   # 输出到 dist/
```

部署需要仓库 Secrets：`CLOUDFLARE_API_TOKEN`（Pages: Edit 权限）和 `CLOUDFLARE_ACCOUNT_ID`。commit message 用纯英文，Cloudflare Pages API 不收非 ASCII（错误 8000111）。

`/photo-editing/` 和 `/portrait-retouch/` 的源文件在 `personal-design-language` 仓库的 `lab/` 里，由那边的 `lab/publish_site.py` 导出到这里。不要在这里手改；两页目前带 `noindex`，首页也没有链接，定稿后再放开。
