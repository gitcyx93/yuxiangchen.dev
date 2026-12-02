// House generator. A building is a spec (bays, heights, roof pitch, what fills each bay);
// the rules below lay the pieces. Same rules build the minka and the kura.
import * as THREE from 'three';
import { rng, vary, mix, wallFrame, slopeFrame, V, TILE, STONES, FSTONES, registerSill } from './pieces.js';

export const KEN = 1.82;
export const PAL = {
  cedar: '#8f6c4c', cedarGrey: '#77706a', timber: '#5b4432', timberDark: '#463527', pale: '#b99668',
  plaster: '#e6dcc8', kuraWhite: '#ebe7dc', paper: '#efe6cf', tile: '#5d6268', tileLight: '#70767c', tileDark: '#474b51',
  stone: '#8d877c', stoneMoss: '#6f7558', dark: '#17120f', soil: '#6a5440',
};

// ---- rule: stone foundation along one wall ----
// Fieldstones bedded under the sill: each has a flat top and a rough face to the outside; they
// touch (a little overlap hides the joint), big squarish quoins hold the corners, the occasional
// pair of small stones stacks where one big one was not to hand.
export function layStones(P, frame, len, h, r, { corner = true } = {}) {
  const tones = ['#8d877c', '#958d80', '#7f7a72', '#8a8478', '#9b9284'];
  const stone = (x, w, y0, hh, d, big) => {
    const col = vary(r.pick(tones), r, 0.09, 0.08, 0.02);
    P.put(r.pick(FSTONES), frame, [x, y0 + hh / 2, r.jit(0.02) + 0.035], [w * 1.1, hh, d], col,
      [r.jit(0.03), r.jit(0.14) + (r() < .5 ? 0 : Math.PI), r.jit(0.03)]);
  };
  const cw = 0.64;
  if (corner) stone(0, cw, -0.1, h + 0.12, 0.62, true);
  let x = cw / 2 + 0.01;
  while (x < len - cw / 2 - 0.01) {
    const end = len - cw / 2 - 0.01;
    let w = r.range(0.3, 0.58); if (end - (x + w) < 0.26) w = end - x;
    if (r() < 0.16 && h > 0.3 && w > 0.36) { const s = r.range(.45, .6); stone(x + w / 2, w, -0.1, h * s + 0.1, r.range(.36, .44)); stone(x + w / 2 + r.jit(.02), w * r.range(.75, .95), h * s - 0.01, h * (1 - s) + 0.04, r.range(.32, .4)); }
    else stone(x + w / 2, w, -0.1 - r() * 0.04, h + 0.1 + r.jit(0.012), r.range(.36, .46));
    x += w;
  }
}

// ---- rule: horizontal clapboards (下見板) over a rectangle, cut around openings ----
export function layBoards(P, frame, rect, openings, r, { z = 0.012, battens = true } = {}) {
  const H = rect.y1 - rect.y0, rows = Math.max(1, Math.round(H / 0.135)), e = H / rows, tilt = -Math.atan2(0.02, e);
  let n = 0;
  for (let j = 0; j < rows; j++) {
    const ya = rect.y0 + j * e, yb = ya + e;
    let spans = [[rect.x0, rect.x1]];
    for (const o of openings) if (o.y0 < yb - 0.02 && o.y1 > ya + 0.02) {
      const next = [];
      for (const [a, b] of spans) { if (o.x1 + 0.05 <= a || o.x0 - 0.05 >= b) { next.push([a, b]); continue; } if (o.x0 - 0.05 > a) next.push([a, o.x0 - 0.05]); if (o.x1 + 0.05 < b) next.push([o.x1 + 0.05, b]); }
      spans = next.filter(s => s[1] - s[0] > 0.04);
    }
    for (let [a, b] of spans) while (a < b - 1e-3) {
      let L = b - a; if (L > 2.3) L = r.range(1.2, 2.0);
      const weather = Math.max(0, 1 - j / rows) * 0.4 + r() * 0.25;
      const col = vary(mix(PAL.cedar, PAL.cedarGrey, weather), r, 0.075, 0.05);
      P.put('board', frame, [a + L / 2, ya + e / 2 + 0.012 + r.jit(0.002), z + 0.011], [L - r.range(0.003, 0.008), (e + 0.026) * r.range(.97, 1.02), 0.02], col, [tilt + r.jit(0.01), 0, r.jit(0.0035)]);
      a += L; n++;
    }
  }
  if (battens) { // 押縁: thin vertical battens that hold the boards, wherever a full-height strip is free
    const W = rect.x1 - rect.x0, k = Math.max(1, Math.round(W / 0.9));
    for (let i = 1; i <= k; i++) {
      const x = rect.x0 + (i - .5) * W / k;
      if (openings.some(o => x > o.x0 - 0.1 && x < o.x1 + 0.1)) continue;
      P.put('board', frame, [x + r.jit(0.01), rect.y0 + H / 2, z + 0.04], [0.036, H - 0.01, 0.022], vary(PAL.timber, r, 0.06), [0, 0, r.jit(0.003)]);
    }
  }
  return n;
}

// ---- rule: pantiles over one roof plane (frame: x along eave, z down-slope, origin on the ridge) ----
export function layTiles(P, frame, x0, x1, L, r, { z0 = 0, eave = true } = {}) {
  const cols = Math.max(1, Math.round((x1 - x0) / TILE.ew)), ew = (x1 - x0) / cols;
  const front = L + 0.07, rows = Math.max(2, Math.round((front - z0 - TILE.l) / TILE.el) + 1), el = (front - z0 - TILE.l) / (rows - 1);
  const th = Math.atan2(0.027, el), sx = ew / TILE.ew;
  for (let k = 0; k < rows; k++) {
    const zc = front - k * el - TILE.l / 2;
    for (let i = 0; i < cols; i++) {
      const q = r(), base = q < 0.03 ? PAL.tileLight : q < 0.07 ? PAL.tileDark : q < 0.082 ? '#6c6560' : q < 0.09 ? '#545a63' : PAL.tile;   // last two: replaced tiles, a browner and a bluer batch
      const col = vary(base, r, 0.055, 0.06, 0.02), slip = k > 1 && r() < 0.006;                                                                // a tile that has crept down the slope
      P.put(k === 0 && eave ? 'tileEave' : 'tile', frame, [x0 + (i + .5) * ew + r.jit(0.004) + (slip ? r.jit(0.02) : 0), 0.016 + Math.sin(th) * TILE.l / 2 + r() * 0.003 + (slip ? 0.012 : 0), zc + r.jit(0.004) + (slip ? r.range(0.04, 0.07) : 0)],
        [sx, 1, 1], col, [-th + r.jit(0.011) + (slip ? -0.04 : 0), r.jit(0.012) + (slip ? r.jit(0.06) : 0), r.jit(0.006)]);
    }
  }
  return { rows, cols, el, th };
}

// ---- rule: a whole roof plane = rafters + sheathing boards + tiles + barge boards + verge tiles ----
export function layRoof(P, frame, Wr, L, r, { rafters = true, bargeL = true, bargeR = true, soffit = null, z0 = 0 } = {}) {
  if (rafters) { // 垂木
    const n = Math.round(Wr / 0.34);
    for (let i = 0; i < n; i++) P.put('timber', frame, [0.07 + i * (Wr - 0.14) / (n - 1), -0.056, L / 2 - 0.015], [0.052, 0.072, L - 0.05], vary(PAL.timber, r, 0.06));
  }
  const bw = 0.19, rows = Math.ceil(L / bw); // 野地板, seen from below at the eave
  for (let j = 0; j < rows; j++) {
    let a = 0.02; const zc = L - (j + .5) * bw; if (zc < bw / 2) break;
    while (a < Wr - 0.02) { let l = Math.min(r.range(1.6, 3.4), Wr - 0.02 - a); if (Wr - 0.02 - a - l < 0.5) l = Wr - 0.02 - a;
      P.put('board', frame, [a + l / 2, -0.011, zc], [l - 0.004, 0.02, bw - 0.004], soffit ? vary(soffit, r, 0.02) : vary(PAL.pale, r, 0.07), [0, 0, 0]); a += l; }
  }
  P.put('board', frame, [Wr / 2, -0.03, L + 0.012], [Wr, 0.06, 0.025], soffit ? vary(soffit, r, 0.02) : vary(PAL.timber, r, 0.05)); // 鼻隠し
  const t = layTiles(P, frame, 0.035, Wr - 0.035, L, r, { z0 });
  for (const [on, x] of [[bargeL, -0.012], [bargeR, Wr + 0.012]]) if (on) { // 破風板 + 袖瓦
    for (let h = 0; h < 2; h++) P.put('board', frame, [x, -0.105, L * (h + .5) / 2 + 0.03], [0.04, 0.2, L / 2 + 0.05 - h * 0.002], soffit ? vary(soffit, r, 0.02) : vary(PAL.timberDark, r, 0.05));
    for (let k = 0; k < t.rows; k++) P.put('tileBox', frame, [x + (x < 0 ? -0.012 : 0.012), 0.0 + Math.sin(t.th) * TILE.l / 2, L + 0.07 - k * t.el - TILE.l / 2], [0.06, 0.1, TILE.l], vary(PAL.tile, r, 0.07), [-t.th + r.jit(0.01), 0, 0]);
  }
  return t;
}

// ---- rule: ridge = plaster bed + stacked のし瓦 + half-round caps + 鬼瓦 ends. frame x along the ridge, y up ----
export function layRidge(P, frame, len, r, { courses = 3 } = {}) {
  P.put('plaster', frame, [len / 2, 0.0, 0], [len - 0.02, 0.14, 0.34], vary(PAL.kuraWhite, r, 0.02));
  let y = 0.075;
  for (let c = 0; c < courses; c++) {
    const w = 0.5 - c * 0.085, n = Math.round(len / 0.3), l = len / n;
    for (let i = 0; i < n + (c % 2); i++) {
      const xa = Math.max(0, (i - (c % 2) * .5) * l), xb = Math.min(len, (i + 1 - (c % 2) * .5) * l);
      P.put('tileBox', frame, [(xa + xb) / 2, y + 0.019, r.jit(0.004)], [xb - xa - 0.004, 0.038, w + r.jit(0.008)], vary(PAL.tile, r, 0.07), [r.jit(0.012), r.jit(0.006), 0]);
    }
    y += 0.04;
  }
  const n = Math.round(len / 0.27), l = len / n;
  for (let i = 0; i < n; i++) P.put('cap', frame, [(i + .5) * l, y - 0.004, 0], [l + 0.035, 0.19, 0.2], vary(PAL.tile, r, 0.07), [0, r.jit(0.01), 0.035 + r.jit(0.01)]);
  for (const s of [-1, 1]) { // 鬼瓦, abstracted: plate, crest, shoulders, boss
    const x = s < 0 ? -0.05 : len + 0.05, c = () => vary(PAL.tileDark, r, 0.05);
    P.put('tileBox', frame, [x, y - 0.05, 0], [0.09, 0.4, 0.5], c());
    P.put('tileBox', frame, [x, y + 0.2, 0], [0.08, 0.2, 0.26], c());
    for (const k of [-1, 1]) P.put('tileBox', frame, [x, y - 0.17, k * 0.3], [0.075, 0.2, 0.2], c(), [k * 0.5, 0, 0]);
    P.put('cap', frame, [x + s * 0.03, y - 0.02, 0], [0.16, 0.14, 0.16], c(), [0, 0, -s * Math.PI / 2]);
  }
}

// ---- openings ----
function latticeWindow(P, f, o, r) {
  const w = o.x1 - o.x0, h = o.y1 - o.y0, xc = (o.x0 + o.x1) / 2, yc = (o.y0 + o.y1) / 2, c = () => vary(PAL.timberDark, r, 0.06);
  P.put('dark', f, [xc, yc, -0.05], [w + 0.1, h + 0.1, 0.02], PAL.dark);
  P.put('paper', f, [xc, yc, -0.01], [w, h, 0.012], vary(PAL.paper, r, 0.02));
  for (const s of [-1, 1]) P.put('timber', f, [xc + s * (w / 2 + 0.025), yc, 0.035], [0.055, h + 0.1, 0.12], c());
  P.put('timber', f, [xc, o.y1 + 0.03, 0.04], [w + 0.2, 0.055, 0.13], c());
  P.put('timber', f, [xc, o.y0 - 0.03, 0.055], [w + 0.24, 0.055, 0.17], c()); registerSill(f, xc, o.y0 - 0.06, w / 2 + 0.12);
  const n = Math.floor(w / 0.085);
  for (let i = 0; i < n; i++) P.put('lath', f, [o.x0 + (i + .5) * w / n, yc, 0.07], [0.028, h, 0.03], c(), [0, 0, r.jit(0.003)]);
  for (const t of [0.3, 0.7]) P.put('lath', f, [xc, o.y0 + h * t, 0.05], [w, 0.026, 0.02], c());
}
function slidingDoor(P, f, xa, xb, y1, r) {
  const w = xb - xa, lw = w / 2 + 0.025, lh = y1 - 0.06, c = () => vary(PAL.timber, r, 0.06);
  P.put('dark', f, [(xa + xb) / 2, y1 / 2, -0.07], [w, y1, 0.02], PAL.dark);
  P.put('timber', f, [(xa + xb) / 2, 0.022, 0.03], [w, 0.045, 0.16], c());
  const leaf = (xc, z) => {
    for (const s of [-1, 1]) P.put('timber', f, [xc + s * (lw / 2 - 0.03), 0.05 + lh / 2, z], [0.06, lh, 0.036], c());
    for (const y of [0.085, 0.78, lh + 0.015]) P.put('timber', f, [xc, y, z], [lw - 0.12, 0.07, 0.032], c());
    const n = 5, bw = (lw - 0.12) / n;
    for (let i = 0; i < n; i++) P.put('board', f, [xc - (lw - 0.12) / 2 + (i + .5) * bw, 0.43, z - 0.006], [bw - 0.004, 0.63, 0.014], vary(PAL.cedar, r, 0.08));
    const uh = lh - 0.83;
    P.put('paper', f, [xc, 0.815 + uh / 2, z - 0.012], [lw - 0.12, uh, 0.006], vary(PAL.paper, r, 0.02));
    for (let i = 0; i < 8; i++) P.put('lath', f, [xc - (lw - 0.12) / 2 + (i + .5) * (lw - 0.12) / 8, 0.815 + uh / 2, z], [0.02, uh, 0.02], c());
    P.put('lath', f, [xc, 0.815 + uh * 0.5, z - 0.004], [lw - 0.12, 0.02, 0.016], c());
  };
  leaf(xa + lw / 2, 0.036); leaf(xb - lw / 2 - 0.5, -0.008);
  // 庇: a board canopy on brackets — a transition piece between wall and weather
  const yk = y1 + 0.045, x0 = xa - 0.28, x1 = xb + 0.28;
  for (const x of [xa - 0.02, xb + 0.02]) {
    P.put('timber', f, [x, yk + 0.2, 0.37], [0.06, 0.07, 0.62], c());
    P.put('timber', f, [x, yk + 0.02, 0.26], [0.05, 0.05, 0.5], c(), [-0.72, 0, 0]);
  }
  P.put('timber', f, [(x0 + x1) / 2, yk + 0.215, 0.66], [x1 - x0, 0.06, 0.06], c());
  const nb = Math.round((x1 - x0) / 0.17), bw = (x1 - x0) / nb;
  for (let i = 0; i < nb; i++) P.put('board', f, [x0 + (i + .5) * bw, yk + 0.36 + (i % 2) * 0.012, 0.4], [bw + (i % 2 ? 0.03 : -0.006), 0.018, 0.86], vary(mix(PAL.cedar, PAL.cedarGrey, .5), r, 0.08), [0.3, 0, 0]);
}
function shoji(P, f, xa, xb, y1, r) {
  const w = xb - xa, lw = w / 2 + 0.015, lh = y1 - 0.05, c = () => vary(PAL.pale, r, 0.05);
  P.put('dark', f, [(xa + xb) / 2, y1 / 2, -0.07], [w, y1, 0.02], PAL.dark);
  P.put('timber', f, [(xa + xb) / 2, 0.02, 0.02], [w, 0.04, 0.13], vary(PAL.timber, r, 0.05));
  const leaf = (xc, z) => {
    for (const s of [-1, 1]) P.put('lath', f, [xc + s * (lw / 2 - 0.018), 0.04 + lh / 2, z], [0.036, lh, 0.03], c());
    for (const [y, h] of [[0.075, 0.07], [0.42, 0.04], [lh + 0.02, 0.045]]) P.put('lath', f, [xc, y, z], [lw - 0.07, h, 0.028], c());
    P.put('board', f, [xc, 0.25, z - 0.006], [lw - 0.072, 0.3, 0.012], vary(PAL.pale, r, 0.06));
    const ph = lh - 0.44, pw = lw - 0.072;
    P.put('paper', f, [xc, 0.44 + ph / 2, z - 0.01], [pw, ph, 0.005], vary(PAL.paper, r, 0.015));
    for (let i = 1; i < 4; i++) P.put('lath', f, [xc - pw / 2 + i * pw / 4, 0.44 + ph / 2, z], [0.012, ph, 0.014], c());
    for (let i = 1; i < 6; i++) P.put('lath', f, [xc, 0.44 + i * ph / 6, z + 0.001], [pw, 0.012, 0.012], c());
  };
  leaf(xa + lw / 2, 0.024); leaf(xb - lw / 2, -0.01);
}

// ---- one bay between two posts ----
function fillBay(P, f, xa, xb, type, S, r) {
  const { wallH, yk } = S, xc = (xa + xb) / 2, w = xb - xa, tc = () => vary(PAL.timber, r, 0.06);
  const plaster = (y0, y1) => P.put('plaster', f, [xc, (y0 + y1) / 2, 0], [w + 0.01, y1 - y0, 0.05], vary(PAL.plaster, r, 0.025, 0.03), [0, 0, r.jit(0.002)]);
  P.put('timber', f, [xc, yk, 0.02], [w, 0.09, 0.1], tc());       // 鴨居/長押 line all round the house
  plaster(yk + 0.045, wallH);
  const top = yk - 0.045;
  let boards = 0;
  if (type === 'board') boards = layBoards(P, f, { x0: xa, x1: xb, y0: 0, y1: top }, [], r);
  else if (type === 'half' || type === 'plaster') {
    const hy = type === 'half' ? 0.95 : 0.0;
    if (hy) boards = layBoards(P, f, { x0: xa, x1: xb, y0: 0, y1: hy }, [], r);
    P.put('timber', f, [xc, hy + 0.035, 0.015], [w, 0.07, 0.09], tc());
    plaster(hy + 0.07, top);
    if (type === 'plaster') P.put('timber', f, [xc, 0.95, 0.01], [w, 0.09, 0.07], tc());
  } else if (type === 'window') {
    const o = { x0: xc - 0.56, x1: xc + 0.56, y0: 0.98, y1: 1.62 };
    boards = layBoards(P, f, { x0: xa, x1: xb, y0: 0, y1: top }, [o], r);
    latticeWindow(P, f, o, r);
  } else if (type === 'door') slidingDoor(P, f, xa, xb, top, r);
  else if (type === 'shoji') shoji(P, f, xa, xb, top, r);
  return boards;
}

// ---- kura wall dressing ----
function kuraWall(P, f, len, S, r, side) {
  const { wallH } = S, white = () => vary(PAL.kuraWhite, r, 0.015, 0.02);
  P.put('plaster', f, [len / 2, wallH / 2, 0], [len, wallH, 0.16], white());
  // なまこ壁: square dark tiles with raised plaster joints
  const x0 = -0.08, x1 = len + 0.08, rows = 4, cols = Math.round((x1 - x0) / 0.3), cw = (x1 - x0) / cols, ch = 1.16 / rows;
  const gap = x => side === 'door' && Math.abs(x - len / 2) < 1.36;                                   // the band is cut where the door stands
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) if (!gap(x0 + (i + .5) * cw))
    P.put('tileBox', f, [x0 + (i + .5) * cw, (j + .5) * ch, 0.086], [cw - 0.036, ch - 0.036, 0.016], vary('#7b8086', r, 0.06), [r.jit(0.01), r.jit(0.01), r.jit(0.004)]);
  for (let i = 0; i <= cols; i++) if (!gap(x0 + i * cw)) P.put('plaster', f, [x0 + i * cw, 0.58, 0.092], [0.04, 1.16, 0.04], white());
  for (let j = 0; j <= rows; j++) for (const [a, b] of side === 'door' ? [[x0, len / 2 - 1.3], [len / 2 + 1.3, x1]] : [[x0, x1]]) P.put('plaster', f, [(a + b) / 2, j * ch, 0.094], [b - a, 0.04, 0.046], white());
  P.put('plaster', f, [len / 2, 1.2, 0.1], [x1 - x0 + 0.06, 0.07, 0.08], white());
  for (const [h, d, y] of [[0.2, 0.23, wallH - 0.34], [0.2, 0.31, wallH - 0.14]]) P.put('plaster', f, [len / 2, y, 0.02], [len + d, h, d], white()); // 鉢巻 cornice steps
  const xc = len / 2;
  if (side === 'door') {
    P.put('dark', f, [xc, 1.0, 0.085], [0.95, 2.0, 0.02], PAL.dark);
    for (let k = 0; k < 2; k++) { const g = 0.07 + k * 0.07, z = 0.13 - k * 0.025; // 掛子塗り stepped jamb
      for (const s of [-1, 1]) P.put('plaster', f, [xc + s * (0.475 + g - 0.035), 1.02, z], [0.07, 2.04 + g * 2 - 0.07, 0.1], white());
      P.put('plaster', f, [xc, 2.0 + g - 0.035, z], [0.95 + g * 2, 0.07, 0.1], white()); }
    for (const s of [-1, 1]) { // the thick earthen doors, swung open against the wall
      P.put('plaster', f, [xc + s * 1.0, 1.02, 0.15], [0.56, 2.0, 0.13], white()); P.put('plaster', f, [xc + s * 1.0, 1.02, 0.2], [0.42, 1.86, 0.06], white());
      P.put('lath', f, [xc + s * 0.72, 1.5, 0.19], [0.03, 0.12, 0.05], PAL.dark); P.put('lath', f, [xc + s * 0.72, 0.5, 0.19], [0.03, 0.12, 0.05], PAL.dark);
    }
    for (let i = 0; i < 6; i++) P.put('board', f, [xc - 0.4 + i * 0.16, 1.0, 0.1], [0.15, 1.96, 0.02], vary(PAL.timber, r, 0.07));
    for (const y of [0.45, 1.55]) P.put('timber', f, [xc, y, 0.115], [0.94, 0.07, 0.025], vary(PAL.timberDark, r, 0.05));
    P.put('cut', f, [xc, -0.14, 0.42], [1.5, 0.2, 0.5], vary(PAL.stone, r, 0.06)); P.put('cut', f, [xc, -0.32, 0.72], [1.8, 0.2, 0.5], vary(PAL.stone, r, 0.06));
  } else if (side === 'window') {
    const y = wallH - 1.15;
    P.put('dark', f, [xc, y, 0.085], [0.5, 0.6, 0.02], PAL.dark);
    for (const s of [-1, 1]) { P.put('plaster', f, [xc + s * 0.29, y, 0.12], [0.08, 0.76, 0.1], white()); P.put('plaster', f, [xc + s * 0.6, y, 0.14], [0.3, 0.66, 0.1], white()); }
    for (const s of [-1, 1]) P.put('plaster', f, [xc, y + s * 0.34, 0.12], [0.66, 0.08, 0.1], white());
    for (let i = 0; i < 4; i++) P.put('lath', f, [xc - 0.18 + i * 0.12, y, 0.1], [0.022, 0.6, 0.022], PAL.dark);
  }
}

// ---- the building ----
export function buildHouse(P, F, spec) {
  const r = rng(spec.seed), S = { ken: KEN, h0: 0.32, wallH: 2.75, yk: 1.85, pitch: 0.4636, overhang: 0.9, gableOver: 0.7, style: 'minka', ...spec };
  const before = P.count(), kura = S.style === 'kura';
  const base = new THREE.Matrix4().makeRotationY(S.rot || 0).setPosition(S.x, 0, S.z);
  const fr = m => m.premultiply(base);
  const W = S.nx * S.ken, D = S.nz * S.ken, hw = W / 2, hd = D / 2, ys = S.h0 + (kura ? 0 : 0.14), tp = Math.tan(S.pitch);
  const sides = [
    { key: 'S', o: V(-hw, 0, hd), n: V(0, 0, 1), len: W, bays: S.nx, long: true },
    { key: 'E', o: V(hw, 0, hd), n: V(1, 0, 0), len: D, bays: S.nz, long: false },
    { key: 'N', o: V(hw, 0, -hd), n: V(0, 0, -1), len: W, bays: S.nx, long: true },
    { key: 'W', o: V(-hw, 0, -hd), n: V(-1, 0, 0), len: D, bays: S.nz, long: false },
  ];
  const tc = () => vary(PAL.timber, r, 0.06);
  let boards = 0;
  for (const s of sides) {
    const g = fr(wallFrame(s.o, s.n)), f = fr(wallFrame(s.o.clone().setY(ys), s.n)), types = S.sides[s.key];
    if (kura) { // cut-stone plinth, thick plaster walls, no exposed frame
      let x = -0.12; while (x < s.len + 0.12) { let w = Math.min(r.range(.5, .9), s.len + 0.12 - x); if (s.len + 0.12 - x - w < 0.3) w = s.len + 0.12 - x;
        P.put('cut', g, [x + w / 2, S.h0 / 2 - 0.05, 0.03], [w - 0.008, S.h0 + 0.1, 0.34], vary(PAL.stone, r, 0.07)); x += w; }
      const fk = fr(wallFrame(s.o.clone().setY(ys).addScaledVector(V(0, 1, 0).cross(s.n), s.long ? -0.08 : 0.08), s.n));
      kuraWall(P, fk, s.long ? s.len + 0.16 : s.len - 0.16, S, r, types[0]);
      continue;
    }
    layStones(P, g, s.len, S.h0, r);
    P.put('timber', g, [s.len / 2, S.h0 + 0.07, 0], [s.len + (s.long ? 0.15 : -0.15), 0.14, 0.15], tc());                       // 土台
    for (let i = 0; i < s.bays; i++) {
      const sz = i === 0 ? 0.15 : 0.13;
      P.put('timber', f, [i * S.ken, S.wallH / 2, 0], [sz, S.wallH, sz], tc());                                                 // 柱
      boards += fillBay(P, f, i * S.ken + 0.065, (i + 1) * S.ken - 0.065, types[i], S, r);
    }
    if (s.long) P.put('timber', f, [s.len / 2, S.wallH + 0.12, 0], [s.len + 2 * S.gableOver - 0.2, 0.24, 0.15], tc());          // 桁, runs out under the gable
    else P.put('timber', f, [s.len / 2, S.wallH + 0.1, 0], [s.len + 0.44, 0.2, 0.16], tc());                                    // 梁, ends show past the front wall
  }
  if (!kura) P.put('dark', base, [0, ys + S.wallH / 2, 0], [W - 0.16, S.wallH, D - 0.16], PAL.dark);

  // roof
  const yPlate = ys + S.wallH + (kura ? 0 : 0.24), Wr = W + 2 * S.gableOver, L = (hd + S.overhang) / Math.cos(S.pitch);
  const ridgeY = yPlate + hd * tp + 0.092 / Math.cos(S.pitch);
  const tilesBefore = P.count('tile') + P.count('tileEave');
  for (const d of [1, -1]) {
    const f = fr(slopeFrame(V(-d * Wr / 2, ridgeY, 0), V(0, 0, d), S.pitch));
    layRoof(P, f, Wr, L, r, { rafters: !kura, soffit: kura ? PAL.kuraWhite : null });
    F.put('fbox', f, [Wr / 2, -0.05, L / 2], [Wr, 0.14, L], PAL.tile);
  }
  layRidge(P, fr(new THREE.Matrix4().setPosition(-Wr / 2 + 0.04, ridgeY + 0.03, 0)), Wr - 0.08, r, { courses: kura ? 4 : 3 });
  if (!kura) for (const z of [0, -hd * .52, hd * .52])                                                                          // 棟木 + 母屋 ends carry the gable overhang
    P.put('timber', base, [0, yPlate + (hd - Math.abs(z)) * tp - 0.085, z], [Wr - 0.12, 0.15, 0.13], tc());
  // gables
  for (const s of sides) if (!s.long) {
    const yb = ys + S.wallH + (kura ? 0 : 0.2), H = yPlate - yb + hd * tp - 0.01, f = fr(wallFrame(s.o.clone().setY(yb), s.n));
    P.put('prism', f, [D / 2, -0.01, kura ? 0 : -0.01], [D + (kura ? 0.16 : 0.2), H + 0.03, kura ? 0.16 : 0.06], vary(kura ? PAL.kuraWhite : PAL.plaster, r, 0.02));
    F.put('fprism', f, [D / 2, 0, 0], [D + 0.1, H, 0.1], kura ? PAL.kuraWhite : PAL.plaster);
    if (kura) { P.put('dark', f, [D / 2, H * 0.36, 0.085], [0.4, 0.45, 0.02], PAL.dark); for (const k of [-1, 1]) P.put('plaster', f, [D / 2 + k * 0.24, H * 0.36, 0.1], [0.08, 0.6, 0.08], vary(PAL.kuraWhite, r, 0.02));
      for (const k of [-1, 1]) P.put('plaster', f, [D / 2, H * 0.36 + k * 0.27, 0.1], [0.56, 0.08, 0.08], vary(PAL.kuraWhite, r, 0.02)); continue; }
    for (let k = -3; k <= 3; k++) { const x = k * S.ken / 2, h = H * (1 - Math.abs(x) / hd) - 0.16; if (h > 0.25) P.put('timber', f, [D / 2 + x, h / 2, 0.03], [k ? 0.1 : 0.13, h, 0.1], tc()); }  // 束
    for (const y of [0.62, 1.22]) { const half = hd * (1 - y / H) - 0.2; if (half > 0.4) P.put('timber', f, [D / 2, y, 0.02], [half * 2, 0.1, 0.085], tc()); }                                    // 貫, cut to the gable
    P.put('board', f, [D / 2, H - 0.42, S.gableOver + 0.045], [0.26, 0.42, 0.035], vary(PAL.timberDark, r, 0.05));                                                                                // 懸魚
    P.put('board', f, [D / 2, H - 0.66, S.gableOver + 0.05], [0.14, 0.16, 0.03], vary(PAL.timberDark, r, 0.05), [0, 0, Math.PI / 4]);
  }
  const tiles0 = P.count('tile') + P.count('tileEave') - tilesBefore;

  // flat twin: the same massing as plain boxes
  F.put('fbox', base, [0, S.h0 / 2, 0], [W + 0.3, S.h0, D + 0.3], PAL.stone);
  F.put('fbox', base, [0, ys + S.wallH / 2 + 0.1, 0], [W + 0.1, S.wallH + 0.25, D + 0.1], kura ? PAL.kuraWhite : PAL.plaster);
  F.put('fbox', base, [0, ys + (kura ? 0.6 : S.yk / 2), 0], [W + 0.16, kura ? 1.2 : S.yk, D + 0.16], kura ? PAL.tileDark : PAL.cedar);

  // extras: engawa + lean-to roof, woodpile, kura door canopy
  for (const e of S.extras || []) {
    const s = sides.find(q => q.key === e.side), f = fr(wallFrame(s.o.clone().setY(ys), s.n));
    const xa = e.from * S.ken - 0.2, xb = e.to * S.ken + 0.2, len = xb - xa;
    if (e.type === 'engawa' || e.type === 'canopy') {
      const depth = e.depth, pitch = e.pitch, yA = e.y, Ll = depth / Math.cos(pitch);
      const origin = s.o.clone().setY(ys + yA).addScaledVector(V(0, 1, 0).cross(s.n), xa).addScaledVector(s.n, kura ? 0.1 : 0.07);
      const lf = fr(slopeFrame(origin, s.n, pitch));
      layRoof(P, lf, len, Ll, r, { z0: 0.06 });
      F.put('fbox', lf, [len / 2, -0.05, Ll / 2], [len, 0.12, Ll], PAL.tile);
      const n = Math.round(len / 0.3);                                                                             // のし瓦 where the lean-to meets the wall
      P.put('plaster', lf, [len / 2, 0.05, 0.035], [len, 0.11, 0.08], vary(PAL.kuraWhite, r, 0.02));
      for (let i = 0; i < n; i++) P.put('tileBox', lf, [(i + .5) * len / n, 0.115, 0.08], [len / n - 0.004, 0.036, 0.17], vary(PAL.tile, r, 0.07), [0.12 + r.jit(0.01), r.jit(0.006), 0]);
      if (e.type === 'canopy') { for (const x of [xa + 0.12, xb - 0.12]) { P.put('timber', f, [x, yA - 0.26, 0.38], [0.08, 0.09, 0.62], tc()); P.put('timber', f, [x, yA - 0.5, 0.3], [0.07, 0.07, 0.6], tc(), [-0.85, 0, 0]); } continue; }
      const zp = 1.15, yb = yA - zp * Math.tan(pitch) - 0.17;
      for (let i = 0; i <= e.to - e.from; i++) {
        const x = xa + 0.2 + i * S.ken * (len - 0.4) / ((e.to - e.from) * S.ken);
        P.put('timber', f, [x, (yb - 0.06) / 2 - 0.03, zp], [0.1, yb + 0.06, 0.1], tc());
        P.put('timber', f, [x, -ys / 2 - 0.05, zp], [0.09, ys - 0.14, 0.09], tc());                                // 束
        P.put(r.pick(STONES), f, [x, -ys + 0.04, zp], [0.3, 0.16, 0.3], vary(PAL.stone, r, 0.07), [0, r() * 6, 0]); // 束石
        P.put('timber', f, [x, yb - 0.02, zp / 2], [0.07, 0.09, zp], tc());                                        // tie back to the wall
      }
      P.put('timber', f, [xa + len / 2, yb + 0.06, zp], [len + 0.1, 0.12, 0.1], tc());                             // 軒桁
      P.put('timber', f, [xa + len / 2, -0.06, zp - 0.04], [len - 0.1, 0.11, 0.07], tc());                         // 縁框
      const rows = 8, bw = (zp - 0.16) / rows;
      for (let j = 0; j < rows; j++) { let a = xa + 0.06; while (a < xb - 0.06) { let l = Math.min(r.range(1.4, 2.6), xb - 0.06 - a); if (xb - 0.06 - a - l < 0.5) l = xb - 0.06 - a;
        P.put('board', f, [a + l / 2, -0.018 + r.jit(0.0015), 0.08 + (j + .5) * bw], [l - 0.004, 0.028, bw - 0.004], vary(mix(PAL.pale, PAL.cedar, .35), r, 0.07)); a += l; } }
      F.put('fbox', f, [xa + len / 2, -ys / 2, zp / 2], [len, ys, zp], PAL.cedar);
      P.put('slab', f, [xa + len * 0.45, -ys + 0.1, zp + 0.42], [1.25, 0.3, 0.6], vary(PAL.stone, r, 0.06), [0, 0.05, 0]); // 沓脱石
    } else if (e.type === 'woodpile') {
      const d = 0.44, z = 0.42, rows = e.rows || 10; let logs = 0;
      for (const x of [xa + 0.25, xb - 0.25]) P.put('round', f, [x, -ys + 0.7, z], [0.08, 1.5, 0.08], tc(), [0, 0, r.jit(0.03)]);
      for (const zz of [z - 0.13, z + 0.13]) P.put('log', f, [xa + len / 2, -ys + 0.05, zz], [len - 0.4, 0.09, 0.09], tc());
      let y = -ys + 0.1;
      for (let j = 0; j < rows; j++) { let x = xa + 0.32 + (j % 2) * 0.05, hmax = 0;
        while (x < xb - 0.36) { const dia = r.range(0.085, 0.14); hmax = Math.max(hmax, dia);
          P.put('log', f, [x + dia / 2, y + dia / 2 + r.jit(0.008), z + r.jit(0.035)], [d * r.range(.9, 1.06), dia, dia * r.range(.85, 1)], vary(r() < .3 ? '#b08a5c' : '#7c5d42', r, 0.1), [r() * 6, Math.PI / 2 + r.jit(0.05), 0]); x += dia * 0.97; logs++; }
        y += hmax * 0.84; }
      for (let i = 0; i < 6; i++) P.put('board', f, [xa + 0.3 + (i + .5) * (len - 0.6) / 6, y + 0.05, z + 0.02], [(len - 0.6) / 6 + 0.02, 0.018, 0.62], vary(PAL.cedarGrey, r, 0.08), [0.14, 0, r.jit(0.01)]);
      for (let i = 0; i < 3; i++) P.put(r.pick(STONES), f, [xa + 0.6 + i * (len - 1.2) / 2, y + 0.11, z + 0.05], [0.2, 0.12, 0.17], vary(PAL.stone, r, 0.07), [0, r() * 6, 0]);
    }
  }
  const after = P.count();
  return { name: S.name, pieces: after - before, tiles: tiles0, boards, footprint: { x: S.x, z: S.z, hw: (S.rot ? hd : hw), hd: (S.rot ? hw : hd) }, ridgeY };
}
