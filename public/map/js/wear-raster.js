// Where the grass gives way, round the camera (WebGPU ground, grass-carpet-nodes.js). The art lab's ground study: a
// path's middle and a bank lose their grass, while the edges of roads and houses only press it low — two separate
// things, not one fade. The map's ground does not know where its roads and houses are, so this paints them into a small
// texture laid round where the camera looks, and repaints it when the camera has moved on:
//   r — the short verge beside a road and round a paddy (1 at the edge, 0 a few metres out)
//   g — the trodden earth right at a road's edge (grass gone)
//   b — a house's gravel yard (design: 砂石院 #CFC8BA)
//   a — the short grass round a house's foot
// Nothing is drawn farther out than `reach` (camera distance, map units): the verges are under a pixel there.
// This module is also run on an isolated worker. Only plain drawing data and
// the local tile arrive; never import the scene, the DOM or a map renderer.
const layer = (size = SIZE) => {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(size,size);
  const c=document.createElement('canvas'); c.width=c.height=size; return c;
};
let canvases, SIZE, ringSprite;
export function paintWear({x0,z0,span:SPAN,size,grass:GRASS_CARPET,blend:GROUND_BLEND,lamps:lampSpec,sources}) {
  if(size!==SIZE) { SIZE=size; canvases=null; }
  const data=new Uint8Array(SIZE*SIZE*4), data2=new Uint8Array(data.length);
  const W = GRASS_CARPET.wear, m = GRASS_CARPET.metre, k = SIZE / SPAN, R = GROUND_BLEND.on && GROUND_BLEND.road, px = v => v * k, inside = (x, z, pad) => x > x0 - pad && x < x0 + SPAN + pad && z > z0 - pad && z < z0 + SPAN + pad;
  canvases ||= [layer(), layer(), layer(), layer(), layer()];
  const [verge, earth, yard, foot] = canvases.slice(0, 5).map(c => { const g = c.getContext('2d', { willReadFrequently: true }); g.setTransform(1, 0, 0, 1, 0, 0); g.filter = 'none'; g.fillStyle = '#000'; g.fillRect(0, 0, SIZE, SIZE);
    g.setTransform(k, 0, 0, k, -x0 * k, -z0 * k); g.fillStyle = g.strokeStyle = '#fff'; g.lineCap = g.lineJoin = 'round'; return g; });
  // roads and lanes: drawn sharp at the verge's width, then blurred once, so the verge falls off from the edge outward
  const line = (g, route, extra) => { const pts = route.points;
    for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i]; if (a.structure === 'tunnel' || (!inside(a.x, a.z, .2) && !inside(b.x, b.z, .2))) continue;
      const hw = a.halfWidth ?? route.halfWidth; g.lineWidth = 2 * (hw + (typeof extra === 'function' ? extra(hw) : extra)); g.beginPath(); g.moveTo(a.x, a.z); g.lineTo(b.x, b.z); g.stroke(); } };
  // (ground-blend round 2) a road's edge as a band in proportion to the road, the way the lab's path is: earth beside
  // it, pressed grass farther out (GROUND_BLEND.road); a raised road has no verge on the ground beneath it
  if (R) for (const route of sources.roads) { const on = { ...route, points: route.points.map(p => p.structure && p.structure !== 'surface' ? { ...p, structure: 'tunnel' } : p) };
    // (redo-road 3) an expressway has no earth beside it: its grass embankment (road-geometry.js lipOf + the slope)
    // meets the land, and the pressed grass beyond (the verge) is the soft join. A band as wide as a road's, a 2 px rim
    // at the slope's toe, even the earth under the embankment showing in the seam at the paving's edge, each read as a
    // red-brown tape down both sides (tried 12-16: .8, .5, .3)
    line(verge, on, hw => Math.max(W.verge * m * .5, hw * R.verge));
    if (route.kind !== 'expressway') line(earth, on, hw => Math.max(W.earth[1] * m * .5, hw * R.earth)); }
  else for (const route of sources.roads) { line(verge, route, W.verge * m * .5); line(earth, route, W.earth[1] * m * .5); }
  const vergeLayer = verge;
  // the paddies' edges: the grass beside a field's ridge is short too (the ridge itself is the fields' own)
  let plots = null;
  if (R) { plots = (canvases[5] ||= layer()).getContext('2d', { willReadFrequently: true }); plots.setTransform(1, 0, 0, 1, 0, 0); plots.filter = 'none'; plots.fillStyle = '#000'; plots.fillRect(0, 0, SIZE, SIZE);
    plots.setTransform(k, 0, 0, k, -x0 * k, -z0 * k); plots.fillStyle = '#fff'; }
  for (const { q } of sources.parcels) { if (!inside(q[0][0], q[0][1], .3)) continue; const verge = plots || vergeLayer; verge.beginPath(); q.forEach(([x, z], i) => i ? verge.lineTo(x, z) : verge.moveTo(x, z)); verge.closePath(); verge.fill(); }
  // houses: a gravel yard round each, short grass a little farther out
  const box = (g, it, f, pad) => { g.save(); g.translate(it.x, it.z); g.rotate(-(it.a || 0)); const s = it.s || 1;
    g.fillRect(-f.halfWidth * s - pad, -f.halfDepth * s - pad, 2 * (f.halfWidth * s + pad), 2 * (f.halfDepth * s + pad)); g.restore(); };
  for (const it of sources.houses) { if (!inside(it.x, it.z, .1)) continue; const f = sources.footprints[it.type]; if (!f) continue;
    box(yard, it, f, W.yard * m); box(foot, it, f, W.houseVerge * m * .6); }
  // one blur per layer (radius in pixels), through a spare canvas
  const spare = canvases[4], sg = spare.getContext('2d', { willReadFrequently: true });
  const read = (c, blur) => { sg.setTransform(1, 0, 0, 1, 0, 0); sg.filter = 'none'; sg.fillStyle = '#000'; sg.fillRect(0, 0, SIZE, SIZE); sg.filter = `blur(${blur.toFixed(1)}px)`; sg.drawImage(c, 0, 0); sg.filter = 'none'; return sg.getImageData(0, 0, SIZE, SIZE).data; };
  const blurs = [px(W.verge * m * .5), px(W.earth[1] * m * .35), px(W.yard * m * .5), px(W.houseVerge * m * .5)];
  if (R) { blurs[0] = Math.max(blurs[0], px(R.soft * 2)); blurs[1] = Math.max(blurs[1], px(R.soft)); }
  for (let c = 0; c < 4; c++) { const d = read(canvases[c], blurs[c]); for (let i = 0; i < SIZE * SIZE * 4; i += 4) data[i + c] = d[i]; }
  if (R) { const F = GROUND_BLEND.field, near = read(canvases[5], px(F.rim)), among = read(canvases[5], px(F.among));
    for (let i = 0; i < SIZE * SIZE * 4; i += 4) { data2[i] = near[i]; data2[i + 1] = among[i]; } }
  const lit = lamps(x0, z0, k, inside, lampSpec, sources.roads); for (let i = 0; i < SIZE * SIZE * 4; i += 4) data2[i + 2] = lit[i];
  return {data,data2,x0,z0};
}
// The street lamps: each a soft ring (1 at the foot, 0 at `reach`, as smoothstep), added up and clipped at 1.
function lamps(x0, z0, k, inside, N, roads) {
  const g = (canvases[6] ||= layer()).getContext('2d', { willReadFrequently: true });
  g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-over'; g.fillStyle = '#000'; g.fillRect(0, 0, SIZE, SIZE);
  if (!ringSprite) { ringSprite = layer(64); const s = ringSprite.getContext('2d'), img = s.createImageData(64, 64);
    for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) { const d = Math.min(1, Math.hypot(x - 31.5, y - 31.5) / 32), v = 1 - d * d * (3 - 2 * d), i = (y * 64 + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = 255; img.data[i + 3] = Math.round(v * 255); }
    s.putImageData(img, 0, 0); }
  g.globalCompositeOperation = 'lighten'; // (the brighter ring counts where two overlap)
  const r = N.reach * k, lamp = (x, z, a) => { if (!inside(x, z, N.reach)) return; g.globalAlpha = a; g.drawImage(ringSprite, (x - x0) * k - r, (z - z0) * k - r, 2 * r, 2 * r); };
  for (const route of roads) {
    const pts = route.points; if (pts.length < 2) continue;
    lamp(pts[0].x, pts[0].z, 1); lamp(pts[pts.length - 1].x, pts[pts.length - 1].z, 1);
    let next = N.step, run = 0, side = 1;
    for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i], seg = Math.hypot(b.x - a.x, b.z - a.z);
      if (a.structure === 'tunnel' || (!inside(a.x, a.z, .3) && !inside(b.x, b.z, .3))) { run += seg; while (next <= run) next += N.step; continue; }
      const out = ((a.halfWidth ?? route.halfWidth ?? 0) + N.kerb) / (seg || 1), nx = -(b.z - a.z) * out, nz = (b.x - a.x) * out;
      while (next <= run + seg) { const t = (next - run) / (seg || 1); side = -side;
        lamp(a.x + (b.x - a.x) * t + nx * side, a.z + (b.z - a.z) * t + nz * side, 1 / N.junction); next += N.step; }
      run += seg; }
  }
  g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  return g.getImageData(0, 0, SIZE, SIZE).data;
}
