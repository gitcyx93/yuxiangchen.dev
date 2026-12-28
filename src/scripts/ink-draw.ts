// 画画模式：一条工具栏，一层接住笔的透明板。
// 只在 ?draw 或 claude.ai 的 Artifact 里加载，平常访问的人不会下载这段代码。

import { renderInk, layoutNow, simplify, smoothPath, widthOf, anchorOffset, type InkData, type Stroke } from './ink';

type Saver = { label: string; save: (data: InkData) => Promise<string> };

const SIZES = [2.5, 4, 7];

export function startDrawing(opts: {
  root: HTMLElement;
  svg: SVGSVGElement;
  data: InkData;
  lang: string;
  saver: Saver;
}) {
  const { root, svg, lang, saver } = opts;
  let data: InkData = { strokes: opts.data.strokes.slice() };
  const undo: InkData[] = [];
  let color: Stroke['c'] = 'ink';
  let size = SIZES[1];
  let tool: 'pen' | 'eraser' | 'scroll' = 'pen';
  let dirty = false;
  let pending: Promise<string> | null = null;

  document.documentElement.classList.add('ink-drawing');
  const redraw = () => renderInk(root, svg, data, false);
  redraw();
  addEventListener('resize', redraw);

  // 接住笔的透明板，盖住整个窗口；滚轮照常滚页面
  const pad = document.createElement('div');
  pad.className = 'ink-pad';
  const live = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  live.classList.add('ink-live');
  pad.appendChild(live);
  document.body.appendChild(pad);

  // 工具栏
  const bar = document.createElement('div');
  bar.className = 'ink-bar';
  bar.innerHTML = `
    <button data-tool="pen" data-color="ink" aria-label="墨色笔"><i style="background:#23262a"></i></button>
    <button data-tool="pen" data-color="copper" aria-label="铜色笔"><i style="background:#a34a29"></i></button>
    <span class="ink-sep"></span>
    ${SIZES.map((s) => `<button data-size="${s}" aria-label="粗细 ${s}"><b style="width:${s + 2}px;height:${s + 2}px"></b></button>`).join('')}
    <span class="ink-sep"></span>
    <button data-tool="eraser">橡皮</button>
    <button data-tool="scroll" title="手指或鼠标拖动页面，不画">移动</button>
    <button data-act="undo">撤销</button>
    <span class="ink-sep"></span>
    <span class="ink-layout"></span>
    <button data-act="save" class="ink-save">${saver.label}</button>
    <span class="ink-status" aria-live="polite"></span>`;
  document.body.appendChild(bar);
  const status = bar.querySelector('.ink-status') as HTMLElement;
  const layoutTag = bar.querySelector('.ink-layout') as HTMLElement;

  function sync() {
    bar.querySelectorAll<HTMLButtonElement>('button[data-tool]').forEach((b) => {
      const on = b.dataset.tool === tool && (tool !== 'pen' || b.dataset.color === color);
      b.setAttribute('aria-pressed', String(on));
    });
    bar.querySelectorAll<HTMLButtonElement>('button[data-size]').forEach((b) => {
      b.setAttribute('aria-pressed', String(Number(b.dataset.size) === size));
    });
    pad.dataset.tool = tool;
    layoutTag.textContent = (layoutNow() === 'w' ? '宽屏' : '窄屏') + ' · ' + lang;
    layoutTag.title =
      layoutNow() === 'w'
        ? '现在画的线只在宽屏（大于 760 像素）上显示'
        : '现在画的线只在窄屏（手机）上显示';
  }
  addEventListener('resize', sync);
  sync();

  const commit = (next: InkData) => {
    undo.push(data);
    data = next;
    dirty = true;
    status.textContent = '没保存';
    redraw();
  };

  bar.addEventListener('click', async (e) => {
    const b = (e.target as HTMLElement).closest('button');
    if (!b) return;
    if (b.dataset.tool) {
      tool = b.dataset.tool as typeof tool;
      if (b.dataset.color) color = b.dataset.color as Stroke['c'];
    }
    if (b.dataset.size) size = Number(b.dataset.size);
    if (b.dataset.act === 'undo' && undo.length) {
      data = undo.pop()!;
      dirty = true;
      status.textContent = '没保存';
      redraw();
    }
    if (b.dataset.act === 'save') {
      const snapshot = data;
      status.textContent = '保存中…';
      const write = () => saver.save(snapshot);
      const request = pending ? pending.then(write, write) : write();
      pending = request;
      try {
        const message = await request;
        if (pending !== request || data !== snapshot) return;
        status.textContent = message;
        dirty = false;
      } catch (err) {
        if (pending !== request || data !== snapshot) return;
        status.textContent = '没保存成功：' + ((err as Error)?.message || err);
      } finally {
        if (pending === request) pending = null;
      }
    }
    sync();
  });

  addEventListener('beforeunload', (e) => {
    if (dirty) e.preventDefault();
  });

  // 找离这一点最近的锚点：点在元素里面时取最小的那个元素；在外面时取 48 像素以内最近的
  function anchorAt(x: number, y: number): string {
    let best = 'page';
    let bestD = 48;
    let bestArea = Infinity;
    root.querySelectorAll<HTMLElement>('[data-anchor]').forEach((el) => {
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) return;
      const dx = Math.max(r.left - x, 0, x - r.right);
      const dy = Math.max(r.top - y, 0, y - r.bottom);
      const d = Math.hypot(dx, dy);
      const area = r.width * r.height;
      if (d < bestD || (d === bestD && area < bestArea) || (d === 0 && bestD === 0 && area < bestArea)) {
        best = el.dataset.anchor!;
        bestD = d;
        bestArea = area;
      }
    });
    return best;
  }

  // 画
  let pts: [number, number, number][] = [];
  let livePath: SVGPathElement | null = null;
  let pid: number | null = null;
  let lastEnd: { x: number; y: number; t: number; a: string } | null = null;

  pad.addEventListener('pointerdown', (e) => {
    if (tool === 'scroll' || pid !== null) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    pad.setPointerCapture(e.pointerId);
    pid = e.pointerId;
    if (tool === 'eraser') {
      erase(e.clientX, e.clientY);
      return;
    }
    pts = [[e.clientX, e.clientY, e.pressure || 0.5]];
    live.setAttribute('width', String(innerWidth));
    live.setAttribute('height', String(innerHeight));
    livePath = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    livePath.setAttribute('fill', 'none');
    livePath.setAttribute('stroke', color === 'copper' ? '#a34a29' : '#23262a');
    livePath.setAttribute('stroke-linecap', 'round');
    livePath.setAttribute('stroke-linejoin', 'round');
    livePath.setAttribute('stroke-width', String(size));
    live.appendChild(livePath);
  });

  pad.addEventListener('pointermove', (e) => {
    if (e.pointerId !== pid) return;
    if (tool === 'eraser') {
      erase(e.clientX, e.clientY);
      return;
    }
    if (!livePath) return;
    const evs = (e.getCoalescedEvents?.() || [e]) as PointerEvent[];
    for (const ev of evs) pts.push([ev.clientX, ev.clientY, ev.pressure || 0.5]);
    livePath.setAttribute('d', smoothPath(simplify(pts).map((q) => [q[0], q[1]])));
  });

  const finish = (e: PointerEvent) => {
    if (e.pointerId !== pid) return;
    pid = null;
    if (!livePath) return;
    livePath.remove();
    livePath = null;
    if (pts.length < 2) return;
    const end = pts[pts.length - 1];
    // 连着画的几笔（比如箭杆和箭头）算一组，跟第一笔用同一个锚点，版面变了也不会散开
    const now = performance.now();
    const near = lastEnd && now - lastEnd.t < 2500 && pts.some((q) => Math.hypot(q[0] - lastEnd!.x, q[1] - lastEnd!.y) < 60);
    let a = near ? lastEnd!.a : anchorAt(end[0], end[1]);
    if (a === 'page') a = anchorAt(pts[0][0], pts[0][1]);
    lastEnd = { x: end[0], y: end[1], t: now, a };
    const rr = root.getBoundingClientRect();
    const [ox, oy] = anchorOffset(a, root);
    const p = simplify(pts).map(
      (q) => [+(q[0] - rr.left - ox).toFixed(1), +(q[1] - rr.top - oy).toFixed(1), +q[2].toFixed(2)] as [number, number, number],
    );
    commit({ strokes: [...data.strokes, { a, l: layoutNow(), c: color, s: size, p }] });
  };
  pad.addEventListener('pointerup', finish);
  pad.addEventListener('pointercancel', finish);

  // 橡皮：擦掉离指针最近、而且在笔宽范围内的那一笔
  function erase(x: number, y: number) {
    const rr = root.getBoundingClientRect();
    const layout = layoutNow();
    let hit = -1;
    let best = Infinity;
    data.strokes.forEach((st, i) => {
      if (st.l !== layout) return;
      const [ox, oy] = anchorOffset(st.a, root);
      let d = Infinity;
      for (const q of st.p) d = Math.min(d, Math.hypot(q[0] + ox + rr.left - x, q[1] + oy + rr.top - y));
      if (d <= 10 + widthOf(st) && d < best) {
        best = d;
        hit = i;
      }
    });
    if (hit >= 0) commit({ strokes: data.strokes.filter((_, i) => i !== hit) });
  }
}
