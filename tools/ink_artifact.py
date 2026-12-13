# 把 dist/ 里的中文主页改造成一个 claude.ai Artifact 用的画画页（保存进 Artifact 的数据库）。
# 用法：npm run build && python3 tools/ink_artifact.py <输出目录>
# 输出目录里得到 index.html、js/*.js、portrait.webp，再用 Artifact 工具发布（files 带上 js 和照片，声明 db 能力）。
import re, sys, shutil, pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
DIST = ROOT / 'dist'
out = pathlib.Path(sys.argv[1]); (out / 'js').mkdir(parents=True, exist_ok=True)

html = (DIST / 'index.html').read_text(encoding='utf8')
head = re.search(r'<head>(.*?)</head>', html, re.S).group(1)
body = re.search(r'<body[^>]*>(.*)</body>', html, re.S).group(1)

css = ''.join((DIST / m.lstrip('/')).read_text(encoding='utf8') for m in re.findall(r'<link rel="stylesheet" href="([^"]+)"', head))
scripts = re.findall(r'<script[^>]*src="/_astro/[^"]+"[^>]*></script>', head)
inline_styles = ''.join(re.findall(r'<style[^>]*>.*?</style>', head, re.S))

page = f'''<title>主页批注</title>
<meta name="claude:search" content="个人主页的副本，打开就是画画模式：用鼠标、触控板或 Apple Pencil 直接在页面上画箭头、圈字，工具栏在底部，画完点保存。看起来就是暖白底的个人介绍页，左边文字，右边一张照片。">
<style>{css}</style>{inline_styles}
<script>window.__INK_DRAW__ = 1;</script>
{''.join(s.replace('/_astro/', 'js/') for s in scripts)}
{body}'''
page = page.replace('/portrait-retouch/portrait.webp', 'portrait.webp').replace('src="/_astro/', 'src="js/')
(out / 'index.html').write_text(page, encoding='utf8')
for js in (DIST / '_astro').glob('*.js'):
    if js.name.startswith('client.'): continue   # React 运行时，主页用不到
    shutil.copy(js, out / 'js' / js.name)
shutil.copy(ROOT / 'public/portrait-retouch/portrait.webp', out / 'portrait.webp')
print('\n'.join(str(p.relative_to(out)) for p in sorted(out.rglob('*')) if p.is_file()))
