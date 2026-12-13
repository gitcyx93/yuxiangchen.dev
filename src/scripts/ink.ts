// 手写批注：主人用鼠标、触控板或 Apple Pencil 直接在页面上画的线。
//
// 每一笔记在离它最近的那个「锚点」上（页面里带 data-anchor 的元素：名字、某一句介绍、某个项目、照片……），
// 坐标是相对这个锚点左上角的像素。版面变了，锚点移到哪里，笔迹就跟到哪里。
// 宽屏和窄屏的版面差别太大（照片从右边移到介绍下面），所以每一笔只在画它时的那种版面上显示。
//
// 地址后面加 ?draw 进入画画模式；在 claude.ai 的 Artifact 里打开时也是画画模式，并且能直接保存。

export type Stroke = {
  /** 锚点名（data-anchor 的值），找不到时是 page */
  a: string;
  /** 画的时候是宽屏 w 还是窄屏 n */
  l: 'w' | 'n';
  /** 颜色：ink 墨色，copper 铜色 */
  c: 'ink' | 'copper';
  /** 笔的粗细（像素） */
  s: number;
  /** 点：相对锚点左上角的 x、y，和压力（0–1） */
  p: [number, number, number][];
};

export type InkData = { strokes: Stroke[] };

const NARROW = 760;
const COLORS = { ink: '#23262a', copper: '#a34a29' };
const SVGNS = 'http://www.w3.org/2000/svg';

export const layoutNow = (): 'w' | 'n' => (window.innerWidth <= NARROW ? 'n' : 'w');

/** 用 Catmull-Rom 把点连成平滑的三次贝塞尔曲线 */
export function smoothPath(pts: [number, number][]): string {
  if (pts.length === 0) return '';
  if (pts.length === 1) {
    const [x, y] = pts[0];
    return `M${x} ${y}l0.01 0`;
  }
  let d = `M${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] || pts[i];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2] || p2;
    const c1x = p1[0] + (p2[0] - p0[0]) / 6;
    const c1y = p1[1] + (p2[1] - p0[1]) / 6;
    const c2x = p2[0] - (p3[0] - p1[0]) / 6;
    const c2y = p2[1] - (p3[1] - p1[1]) / 6;
    d += `C${c1x.toFixed(1)} ${c1y.toFixed(1)} ${c2x.toFixed(1)} ${c2y.toFixed(1)} ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
  }
  return d;
}

/** 把太密的点抽稀，手抖留着，鼠标事件的重复点去掉 */
export function simplify(p: [number, number, number][], min = 1.5): [number, number, number][] {
  const out: [number, number, number][] = [];
  for (const q of p) {
    const last = out[out.length - 1];
    if (!last || Math.hypot(q[0] - last[0], q[1] - last[1]) >= min) out.push(q);
  }
  if (p.length && out[out.length - 1] !== p[p.length - 1]) out.push(p[p.length - 1]);
  return out;
}

const avgPressure = (p: Stroke['p']) => {
  const vals = p.map((q) => q[2]).filter((v) => v > 0);
  return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0.5;
};
export const widthOf = (st: Stroke) => st.s * (0.55 + 0.9 * avgPressure(st.p));

function anchorEl(name: string, root: HTMLElement): HTMLElement {
  if (name === 'page') return root;
  return (root.querySelector(`[data-anchor="${CSS.escape(name)}"]`) as HTMLElement) || root;
}

/** 某个锚点左上角相对于 root 左上角的位置 */
export function anchorOffset(name: string, root: HTMLElement): [number, number] {
  const r = root.getBoundingClientRect();
  const a = anchorEl(name, root).getBoundingClientRect();
  return [a.left - r.left, a.top - r.top];
}

/**
 * 在 root（.page）上铺一层 SVG，把笔迹画上去。
 * animate 为真时，笔迹在滚进视野后按顺序「写」出来。
 */
export function renderInk(root: HTMLElement, svg: SVGSVGElement, data: InkData, animate: boolean) {
  const layout = layoutNow();
  svg.replaceChildren();
  const r = root.getBoundingClientRect();
  svg.setAttribute('viewBox', `0 0 ${r.width} ${r.height}`);
  svg.setAttribute('width', String(r.width));
  svg.setAttribute('height', String(r.height));
  const paths: SVGPathElement[] = [];
  data.strokes.forEach((st, i) => {
    if (st.l !== layout) return;
    const [ox, oy] = anchorOffset(st.a, root);
    const path = document.createElementNS(SVGNS, 'path');
    path.setAttribute('d', smoothPath(st.p.map((q) => [q[0] + ox, q[1] + oy])));
    path.setAttribute('fill', 'none');
    path.setAttribute('stroke', COLORS[st.c] || COLORS.ink);
    path.setAttribute('stroke-width', widthOf(st).toFixed(2));
    path.setAttribute('stroke-linecap', 'round');
    path.setAttribute('stroke-linejoin', 'round');
    path.dataset.index = String(i);
    svg.appendChild(path);
    paths.push(path);
  });
  if (!animate || matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  // 写出来：每一笔按自己的长度用 stroke-dashoffset 展开，一笔接一笔
  paths.forEach((path) => {
    const len = path.getTotalLength();
    path.style.strokeDasharray = `${len} ${len}`;
    path.style.strokeDashoffset = String(len);
  });
  const io = new IntersectionObserver(
    (entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      io.disconnect();
      let t = 250;
      paths.forEach((path) => {
        const len = path.getTotalLength();
        const dur = Math.min(900, 180 + len * 1.6);
        path.style.transition = `stroke-dashoffset ${dur}ms cubic-bezier(0.45, 0.05, 0.35, 1) ${t}ms`;
        t += dur * 0.85;
        requestAnimationFrame(() => (path.style.strokeDashoffset = '0'));
      });
    },
    { threshold: 0.15 },
  );
  io.observe(svg);
}
