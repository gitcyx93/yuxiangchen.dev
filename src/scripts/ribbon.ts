export function ribbonPath(pts: [number, number, number][]): string {
  if (pts.length === 0) return '';
  if (pts.length === 1) {
    const [x, y, r] = pts[0];
    return `M${(x - r).toFixed(1)} ${y.toFixed(1)}a${r.toFixed(1)} ${r.toFixed(1)} 0 1 0 ${(r * 2).toFixed(1)} 0a${r.toFixed(1)} ${r.toFixed(1)} 0 1 0 ${(-r * 2).toFixed(1)} 0Z`;
  }
  const left: [number, number][] = [];
  const right: [number, number][] = [];
  for (let i = 0; i < pts.length; i++) {
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(pts.length - 1, i + 1)];
    const dx = next[0] - prev[0];
    const dy = next[1] - prev[1];
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    // Taper start and end gracefully like a lifted fountain-pen nib
    const edgeTaper =
      i === 0 || i === pts.length - 1
        ? 0.42
        : i === 1 || i === pts.length - 2
          ? 0.78
          : 1;
    const r = Math.max(0.45, pts[i][2] * edgeTaper);
    left.push([pts[i][0] + nx * r, pts[i][1] + ny * r]);
    right.push([pts[i][0] - nx * r, pts[i][1] - ny * r]);
  }
  let d = `M${left[0][0].toFixed(1)} ${left[0][1].toFixed(1)}`;
  for (let i = 1; i < left.length; i++) {
    const p0 = left[i - 1];
    const p1 = left[i];
    const mx = ((p0[0] + p1[0]) * 0.5).toFixed(1);
    const my = ((p0[1] + p1[1]) * 0.5).toFixed(1);
    d += `Q${p0[0].toFixed(1)} ${p0[1].toFixed(1)} ${mx} ${my}`;
  }
  const lLast = left[left.length - 1];
  d += `L${lLast[0].toFixed(1)} ${lLast[1].toFixed(1)}`;
  for (let i = right.length - 1; i >= 1; i--) {
    const p0 = right[i];
    const p1 = right[i - 1];
    const mx = ((p0[0] + p1[0]) * 0.5).toFixed(1);
    const my = ((p0[1] + p1[1]) * 0.5).toFixed(1);
    d += `Q${p0[0].toFixed(1)} ${p0[1].toFixed(1)} ${mx} ${my}`;
  }
  const rFirst = right[0];
  d += `L${rFirst[0].toFixed(1)} ${rFirst[1].toFixed(1)}Z`;
  return d;
}
