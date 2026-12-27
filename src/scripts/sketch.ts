import { ribbonPath } from './ribbon';

type Point = [number, number, number];
const key = 'margin-sketch-v1';

export function start(margin: HTMLDetailsElement) {
  const pad = margin.querySelector('svg')!;
  const layer = pad.querySelector('g')!;
  const cursor = pad.querySelector('circle')!;
  const undo = margin.querySelector<HTMLButtonElement>('#backstroke')!;
  const clear = margin.querySelector<HTMLButtonElement>('#erase')!;
  const colors = margin.querySelectorAll<HTMLButtonElement>('[data-color]');
  let color = colors[0].dataset.color!;
  let active: number | 'keyboard' | null = null;
  let points: Point[] = [];
  let x = 300, y = 135;

  function add(d: string, fill: string) {
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', d);
    path.setAttribute('fill', fill);
    layer.append(path);
  }
  type Stroke = [string, string];
  function read(): Stroke[] {
    const saved = JSON.parse(localStorage.getItem(key) || '[]');
    if (!Array.isArray(saved)) throw new Error('Invalid sketch');
    return saved.filter((row: unknown) =>
      Array.isArray(row) && typeof row[0] === 'string' && /^M[\d .aLQMZ-]+$/.test(row[0]) && /^#[a-f0-9]{6}$/.test(row[1]));
  }
  let previous: Stroke[] = [];
  try {
    previous = read();
    for (const [d, fill] of previous) add(d, fill);
  } catch {}
  undo.disabled = clear.disabled = !layer.childElementCount;

  function save() {
    const paths = Array.from(layer.children, (p): Stroke => [p.getAttribute('d')!, p.getAttribute('fill')!]);
    try {
      const latest = read();
      // Drawing appends and undo/clear truncate. Only remove strokes shared with this tab.
      function commonPrefix(rows: Stroke[]) {
        let i = 0;
        while (i < previous.length && i < rows.length &&
          previous[i][0] === rows[i][0] && previous[i][1] === rows[i][1]) i++;
        return i;
      }
      const kept = commonPrefix(paths);
      latest.splice(kept, Math.max(0, commonPrefix(latest) - kept));
      latest.push(...paths.slice(kept));
      const text = JSON.stringify(latest);
      localStorage.setItem(key, text);
      previous = latest;
      if (text !== JSON.stringify(paths)) {
        layer.replaceChildren();
        for (const [d, fill] of latest) add(d, fill);
      }
    } catch {}
    undo.disabled = clear.disabled = !layer.childElementCount;
  }
  function finish() {
    if (active === null) return;
    active = null;
    points = [];
    cursor.setAttribute('fill', 'none');
    save();
  }
  function draw(radius: number) {
    if (!points.length) add('', color);
    const last = points.at(-1);
    if (last && Math.hypot(last[0]-x, last[1]-y) < 1) return;
    points.push([x, y, radius]);
    layer.lastElementChild!.setAttribute('d', ribbonPath(points));
    if (points.length >= 1500) finish();
  }
  function move(a: number, b: number) {
    x = Math.max(0, Math.min(600, a));
    y = Math.max(0, Math.min(270, b));
    cursor.setAttribute('cx', String(x));
    cursor.setAttribute('cy', String(y));
  }
  function trace(e: PointerEvent) {
    if (active !== e.pointerId) return;
    const pos = new DOMPoint(e.clientX, e.clientY).matrixTransform(pad.getScreenCTM()!.inverse());
    move(pos.x, pos.y);
    draw(1 + e.pressure * 4);
  }
  pad.onpointerdown = e => {
    if (!e.isPrimary || e.button !== 0) return;
    finish();
    active = e.pointerId;
    pad.setPointerCapture(e.pointerId);
    trace(e);
  };
  pad.onpointermove = trace;
  pad.onlostpointercapture = e => { if (active === e.pointerId) finish(); };
  pad.onblur = finish;
  window.addEventListener("pagehide", finish);
  pad.onkeydown = e => {
    if (typeof active === 'number') return;
    if (e.key === ' ') {
      e.preventDefault();
      if (e.repeat) return;
      if (active) return finish();
      active = 'keyboard';
      cursor.setAttribute('fill', color);
    } else if (e.key.startsWith('Arrow')) {
      e.preventDefault();
      const step = e.shiftKey ? 18 : 6;
      move(x + (e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0),
           y + (e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0));
    } else return;
    if (active) draw(3);
  };
  colors.forEach(button => button.onclick = () => {
    color = button.dataset.color!;
    colors.forEach(b => b.setAttribute('aria-pressed', String(b === button)));
  });
  undo.onclick = () => { layer.lastElementChild?.remove(); save(); };
  clear.onclick = () => { layer.replaceChildren(); save(); };
  function close() {
    finish();
    margin.open = false;
    margin.querySelector('summary')!.focus();
  }
  margin.querySelector<HTMLButtonElement>('#fold')!.onclick = close;
  margin.onkeydown = e => { if (e.key === 'Escape') close(); };
  margin.scrollIntoView({block: 'nearest'});
}
