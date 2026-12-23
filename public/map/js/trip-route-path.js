// roadRanges holds inclusive indices into pts. Everything outside those graph edges is a connector;
// old caches without this metadata remain a schematic route instead of claiming to follow roads.
export function splitRoutePath(route) {
  const pts = route?.pts;
  if (!Array.isArray(pts) || pts.length < 2) return [];
  const ranges = (Array.isArray(route.roadRanges) ? route.roadRanges : [])
    .filter(r => Array.isArray(r) && r.length === 2 && r.every(Number.isInteger)
      && r[0] >= 0 && r[1] > r[0] && r[1] < pts.length)
    .map(r => [...r]).sort((a, b) => a[0] - b[0]);
  const merged = [];
  for (const r of ranges) {
    const last = merged.at(-1);
    if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]);
    else merged.push(r);
  }
  const parts = []; let at = 0;
  const add = (kind, start, end) => { if (end > start) parts.push({ kind, pts: pts.slice(start, end + 1) }); };
  for (const [start, end] of merged) {
    add('connector', at, start); add('road', start, end); at = end;
  }
  add('connector', at, pts.length - 1);
  return parts;
}
