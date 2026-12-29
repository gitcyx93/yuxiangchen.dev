# yuxiangchen.dev

个人站源码。Astro 静态站，推到 `main` 后由 Cloudflare Pages 的 Git 集成构建和部署（项目名 `yuxiangchen-dev`）。

| 路径 | 内容 |
| --- | --- |
| `/` | About：`src/pages/index.astro` |
| `/photo-editing/` | 照片编辑简史：`public/photo-editing/index.html`（生成物） |
| `/map/` | 新潟冒险地图：`public/map/`（生成物，由 niigata-map 仓库的 `node tools/publish-site.cjs` 导出；不要在这里手改；带 `noindex`；旧网址 `/niigata-map/` 会转过来） |
| `/portrait-retouch/` | 肖像后期：`public/portrait-retouch/index.html`（生成物）+ `portrait.webp`、`original.webp`；日文版 `/ja/portrait-retouch/` |

```bash
npm install
npm run dev     # http://localhost:4321
npm run build   # 输出到 dist/
```

commit message 用纯英文，Cloudflare Pages API 不收非 ASCII（错误 8000111）。

`/photo-editing/`、`/portrait-retouch/`、`/ja/portrait-retouch/` 和 `/niigata-inbound/` 的源文件在 `personal-design-language` 仓库的 `lab/` 里，由那边的 `lab/publish_site.py` 导出到这里。不要在这里手改；这几页目前带 `noindex`，首页标着「草稿」，定稿后再放开。
