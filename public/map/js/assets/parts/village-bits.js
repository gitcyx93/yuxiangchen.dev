// The small things that make the map's villages read as villages of the Echigo plain, in metres, foot at y = 0,
// facing +z (a row's things run along x). Geometry only: position, normal and a linear vertex colour from
// LOOK.albedo.village (core/look.js), no placement (js/village-props.js and js/settle.js lay them by rule).
// Each comes in a full form ('fine', close up) and a plain one (the silhouette and colour only, farther off).
// Sizes after niigata-art-lab japan-community/DESIGN-PARTS.md and scene-desc/DESIGN.md (「四、形状和比例」):
//   · hasa-gi はさ木: 8–10 m, a bare stem for 55–70 % of it, a knuckle where it is lopped and 3–6 limbs from it, a flat,
//     open crown 3.5–5 m wide and 2.5–3.5 m high, wider than the 2–3 m between trees so a row's crowns join in a band;
//     the stems lean 3–8° the same way, each bent its own way, with round knobs at old cuts; bark #6A6052, pale flecks
//   · the rice hung on a hasa-gi row in autumn: 8–10 bamboo poles from about .5 m to 4 m, a gold wall about .6 m thick
//   · a free-standing rice rack 稲架 (估: legs crossed every 2.5 m, two rails at 1.1 and 1.6 m, sheaves on the lower)
//   · a concrete utility pole 電柱: 10 m above ground, .35 → .19 m across, one short crossarm, two insulators
//   · a garden lantern 石灯籠 (估: a small kasuga form, 1.6 m), stepping stones 踏み石, a garden rock 庭石
//   · a clipped garden pine 仕立て松 (1.4–2.2 m, 估) and its winter rope umbrella 雪吊り: a pole from its middle, ropes
//     fanned from the pole's top to a ring round the crown
// The caller's random numbers make each one; the same numbers, the same thing.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0), _q = new THREE.Quaternion();
// one piece in one colour (or a colour per vertex from a function of its position)
function paint(g, colour) {
  if (g.index) { const o = g; g = g.toNonIndexed(); o.dispose(); }
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
  if (!g.attributes.normal) g.computeVertexNormals();
  const p = g.attributes.position, c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) { const k = typeof colour === 'function' ? colour(p.getX(i), p.getY(i), p.getZ(i)) : colour; c[i * 3] = k[0]; c[i * 3 + 1] = k[1]; c[i * 3 + 2] = k[2]; }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g;
}
const join = list => { const g = mergeGeometries(list); list.forEach(x => x.dispose()); return g; };
const scale = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
// a tapering round limb from p to q
function limb(p, q, r0, r1, sides = 6, open = false) {
  const d = q.clone().sub(p), L = d.length() || 1e-4, g = new THREE.CylinderGeometry(r1, r0, L, sides, 1, open);
  g.applyQuaternion(_q.setFromUnitVectors(UP, d.normalize())); const m = p.clone().add(q).multiplyScalar(.5); g.translate(m.x, m.y, m.z); return g;
}
// a round lump, uneven, smooth-lit from its own middle
function lump(r, detail, seed, amp = .2, sx = 1, sy = 1, sz = 1) {
  const g = new THREE.IcosahedronGeometry(r, detail), p = g.attributes.position, s = seed * 12.9898;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + amp * (Math.sin(x / r * 2.3 + s) * Math.cos(z / r * 2.9 + s * 1.7) + .5 * Math.sin(y / r * 4.1 + s * .6));
    p.setXYZ(i, x * k * sx, y * k * sy, z * k * sz); }
  const n = g.attributes.normal; for (let i = 0; i < p.count; i++) { const v = V(p.getX(i) / sx, p.getY(i) / sy, p.getZ(i) / sz).normalize(); n.setXYZ(i, v.x, v.y, v.z); }
  return g;
}
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0);
const cyl = (rt, rb, h, n = 8) => new THREE.CylinderGeometry(rt, rb, h, n).translate(0, h / 2, 0);

// Snow on what faces up (winter): the colour goes toward the snow's where the normal points up, its shade where it
// leans. Used on a copy, so the summer form stays as it is.
export function snowed(g, look) {
  const S = look.albedo.village, n = g.attributes.normal, c = g.attributes.color, out = g.clone(), oc = out.attributes.color;
  for (let i = 0; i < n.count; i++) { const up = n.getY(i), t = THREE.MathUtils.smoothstep(up, .45, .8); if (t <= 0) continue;
    const s = mix(S.snowShade, S.snow, THREE.MathUtils.smoothstep(up, .6, .95)); oc.setXYZ(i, ...mix([c.getX(i), c.getY(i), c.getZ(i)], s, t)); }
  return out;
}

// ---------- hasa-gi はさ木: one tree, its row along x, leaning toward +x ----------
// wood: stem, knobs, knuckle, limbs; leaf: grey light-and-shade only (the kit's soft leaf material gives the season's
// colour, js/kit.js; the grey sets how bright, tone). Returns { wood, leaf, height }.
export function hasagiTree(look, r, fine, tone = .2) {
  const S = look.albedo.village, wood = [], leaf = [];
  const H = 8 + 2 * r(), fork = H * (.55 + .15 * r()), lean = (3 + 5 * r()) * Math.PI / 180, bend = (r() - .5) * .5, side = (r() - .5) * .3;
  const stemAt = t => V(Math.tan(lean) * fork * t + bend * Math.sin(t * Math.PI), fork * t, side * Math.sin(t * Math.PI * .8));
  const bark = (x, y, z) => { const f = Math.sin(x * 9.1 + y * 3.7) * Math.sin(z * 8.3 - y * 5.3) > .55; return f ? S.hasaFleck : scale(S.hasaBark, .9 + .2 * Math.sin(y * 1.7)); };
  const cuts = fine ? 6 : 2;
  for (let k = 0; k < cuts; k++) { const a = stemAt(k / cuts), b = stemAt((k + 1) / cuts); if (!k) a.y = -.2;
    wood.push(paint(limb(a, b, .16 - .045 * k / cuts, .16 - .045 * (k + 1) / cuts, fine ? 7 : 5), bark)); }
  for (let y = 1.3 + r(); y < fork - .6; y += 1 + r()) { const p = stemAt(y / fork), a = r() * 6.28, k = .09 + .04 * r(); if (!fine) continue; // the round knobs of old cuts (the same numbers drawn either way)
    wood.push(paint(lump(k, 0, y * 7, .25).translate(p.x + Math.cos(a) * .11, p.y, p.z + Math.sin(a) * .11), bark)); }
  const top = stemAt(1); wood.push(paint(lump(.27, fine ? 1 : 0, H, .25, 1, .8, 1).translate(top.x, top.y + .05, top.z), bark)); // the knuckle 拳
  // limbs from the knuckle, 30–60° up, each forking once; the crown's lumps sit over their ends
  const n = 3 + Math.floor(r() * 4), spin = r() * 6.28, ends = [];
  const crownW = 3.5 + 1.5 * r(), crownH = 2.5 + r(), spread = crownW / 2 - .5;
  for (let i = 0; i < n; i++) {
    const a = spin + i * 6.283 / n + (r() - .5) * .5, up = (30 + 30 * r()) * Math.PI / 180, L = 1.3 + .8 * r();
    // (the row's band: limbs reach farther along the row, +-x, than across it)
    const dx = Math.cos(a) * Math.cos(up), dz = Math.sin(a) * Math.cos(up) * .55, e = top.clone().add(V(dx * L * spread / 1.6, Math.sin(up) * L, dz * L));
    wood.push(paint(limb(top, e, .085, .05, fine ? 5 : 4), bark)); ends.push(e);
    if (fine) { const e2 = e.clone().add(V(dx * .7, .6, dz * .7)); wood.push(paint(limb(e, e2, .045, .025, 4), bark)); }
  }
  // the crown: flat, open, made of many small clusters round the limbs' ends with the sky between them, and a fringe of
  // leaf sprays (cards) so its edge is leafy, not a smooth cap; wider along the row (x) than across it
  const grey = (y, own) => { const g = tone * own * (.6 + .55 * THREE.MathUtils.smoothstep(y, top.y, top.y + crownH)); return [g, g, g]; };
  const clumps = 12 + Math.floor(r() * 4), centres = [];
  for (let i = 0; i < clumps; i++) {
    const e = ends[i % ends.length], R = .38 + .26 * r(), own = .85 + .3 * r();
    const c = V(e.x * (.75 + .6 * r()) + top.x * .1 + (r() - .5) * 1.1, top.y + .35 + crownH * (.15 + .7 * r()), e.z * (.8 + .5 * r()) + (r() - .5) * .7);
    centres.push([c, R]);
    if (!fine && i % 3) continue; // (the plain form: a third of the clusters, each larger)
    const k = fine ? 1 : 1.55;
    leaf.push(paint(lump(R * k, fine ? 1 : 0, i * 5 + H, .3, 1.15, .7, 1).translate(c.x, c.y, c.z), (x, y) => grey(y, own)));
  }
  if (fine) for (let k = 0; k < 90; k++) { // the sprays: leaf cards standing out of the clusters, outward and up
    const [c, R] = centres[Math.floor(r() * centres.length)], a = r() * 6.283, up = .2 + .7 * r(), out = Math.sqrt(1 - up * up);
    const d = V(Math.cos(a) * out, up, Math.sin(a) * out), at0 = c.clone().addScaledVector(d, R * .5), L = .24 + .14 * r(), w = .2 + .1 * r();
    const side = V(-d.z, 0, d.x).normalize().multiplyScalar(w / 2), tip = at0.clone().addScaledVector(d, L), g = new THREE.BufferGeometry();
    const P = [at0.clone().sub(side), at0.clone().add(side), tip.clone().add(side.clone().multiplyScalar(.35)), tip.clone().sub(side.clone().multiplyScalar(.35))];
    g.setAttribute('position', new THREE.Float32BufferAttribute([...P[0].toArray(), ...P[1].toArray(), ...P[2].toArray(), ...P[0].toArray(), ...P[2].toArray(), ...P[3].toArray()], 3));
    const nrm = d.clone().add(V(0, .4, 0)).normalize(); g.setAttribute('normal', new THREE.Float32BufferAttribute(Array(6).fill(nrm.toArray()).flat(), 3));
    const own = .85 + .3 * r(); leaf.push(paint(g, (x, y) => grey(y, own)));
  }
  return { wood: join(wood), leaf: join(leaf), height: H };
}

// Tied over the rail, pinched at the tie and loose at the grain end. Small channels between the sheaves remain
// even in the coarse rack; close geometry shows a folded back and stray panicles as well as the front of each bunch.
function hangingRice(out, S, r, fine, len, y, depth, long, stagger = 0) {
  const n = Math.max(2, Math.round(len / (fine ? .24 : .40))), pitch = len / n;
  for (let i = 0; i < n; i++) {
    const x = pitch * (i + .5 + .10 * (r() - .5) + (i % 2 ? stagger : -stagger)), h = long * (.86 + .25 * r());
    const drift = pitch * (.23 * (r() - .5)), w = pitch * (.64 + .16 * r()), hue = .83 + .26 * r();
    const neck = V(x,y+.022,0), tie = V(x,y-.10*h,depth*.28), tip = V(x+drift,y-h,depth);
    const stalk = scale(S.rope,1.15*hue), grain = scale(mix(S.riceShade,S.rice,.5+.4*r()),hue);
    const sides = fine ? 5 : 4;
    out.push(paint(limb(neck,tie,w*.13,w*.19,sides,true),stalk));
    out.push(paint(limb(tie,tip,w*.16,w*.45,sides),(_x, yy) => mix(grain,stalk,THREE.MathUtils.smoothstep(yy,y-h*.65,y-h*.27))));
    if (fine) {
      out.push(paint(limb(neck,V(x-drift,y-h*.76,-depth*.8),w*.13,w*.31,4),(_x, yy) => mix(grain,stalk,THREE.MathUtils.smoothstep(yy,y-h*.60,y-h*.23))));
      out.push(paint(limb(V(x,y-.095*h,depth*.28),V(x,y-.13*h,depth*.30),w*.20,w*.20,5,true),S.rope));
      for (const side of [-1,1]) {
        const reach = w * (.38 + .17 * r()), end = V(tip.x+side*reach,tip.y+h*(r()*.18-.07),tip.z+(.5-r())*.11);
        out.push(paint(limb(V(x+side*w*.12,y-h*.39,depth*.55),end,w*.035,w*.085,3,true),scale(grain,.78+r()*.30)));
      }
    }
  }
}

// ---------- the rice hung on a hasa-gi row: one bay, length `len` along x from 0, centred on z = 0 ----------
export function riceBay(look, r, fine, len = 2.5) {
  const S = look.albedo.village, out = [], layers = fine ? 9 : 4, dy = 3.5 / layers;
  for (let k = 0; k < layers; k++) {
    const y = .5 + (k + 1) * dy;
    out.push(paint(limb(V(-.06,y,0),V(len+.06,y,0),.025,.025,fine?5:3),S.bamboo));
    hangingRice(out,S,r,fine,len,y,k%2 ? -.18 : .18,dy*(fine?1.06:1.03),k%2 ? .075 : 0);
  }
  return join(out);
}

// ---------- a free-standing rice rack 稲架掛け, one bay of 2.5 m along x from 0 ----------
export function riceRack(look, r, fine) {
  const S = look.albedo.village, pole = [], rice = [], L = 2.5;
  for (const x of [0, L]) for (const s of [-1, 1]) pole.push(paint(limb(V(x, -.1, s * .45), V(x, 1.9, -s * .12), .03, .025, fine ? 5 : 3), S.bamboo));
  for (const [y,h,z] of [[1.1,.72,-.17],[1.6,.86,.18]]) {
    pole.push(paint(limb(V(-.1,y,0),V(L+.1,y,0),.025,.025,fine?5:3),S.bamboo));
    hangingRice(rice,S,r,fine,L,y,z,h,y>1.2 ? .1 : 0);
  }
  return { pole: join(pole), rice: join(rice) };
}

// ---------- 電柱: a concrete pole 10 m above ground, its crossarm across the street (local x) ----------
export function utilityPole(look, fine) {
  const S = look.albedo.village, out = [paint(cyl(.095, .175, 10, fine ? 10 : 5), (x, y) => mix(S.poleDark, S.pole, .55 + .45 * Math.min(1, y / 2)))];
  out.push(paint(box(1.6, .09, .09).translate(0, 9.35, 0), S.poleDark));
  for (const s of [-.6, .6]) out.push(paint(cyl(.05, .065, .2, fine ? 6 : 4).translate(s, 9.39, 0), S.snow));
  if (fine) {
    for (let y = 2.6; y < 9; y += .45) out.push(paint(box(.3, .03, .03).translate(0, y, 0).rotateY(y * 1.3 % 2 < 1 ? 0 : Math.PI / 2), S.poleDark)); // step bolts
  }
  return join(out);
}

// ---------- 石灯籠: a small garden lantern, 1.6 m ----------
export function stoneLantern(look, r, fine) {
  const S = look.albedo.village, g = S.granite, d = S.graniteDark, t = .92 + .16 * r(), out = [];
  if (!fine) { out.push(paint(cyl(.11, .14, 1.15, 5), scale(g, t)), paint(cyl(.02, .38, .22, 6).translate(0, 1.15, 0), scale(d, t))); return join(out); }
  out.push(paint(cyl(.22, .26, .14, 6), scale(d, t)));                        // 基礎
  out.push(paint(cyl(.1, .12, .72, 6).translate(0, .14, 0), scale(g, t)));     // 竿
  out.push(paint(cyl(.22, .16, .12, 6).translate(0, .86, 0), scale(g, t)));    // 中台
  out.push(paint(box(.3, .3, .3).translate(0, .98, 0), scale(g, t * .95)));    // 火袋
  out.push(paint(box(.16, .14, .32).translate(0, 1.06, 0), S.wire)); // its window, dark
  out.push(paint(cyl(.03, .4, .2, 6).translate(0, 1.28, 0), scale(d, t)));     // 笠
  out.push(paint(lump(.07, 0, 3, .1).translate(0, 1.53, 0), scale(d, t)));    // 宝珠
  return join(out);
}
// 踏み石 and 庭石: a flat stone and a garden rock, each its own shape
export const steppingStone = (look, r) => { const s = .22 + .08 * r(); return paint(lump(s, 1, r() * 9, .14, 1.2 + .3 * r(), .22, 1).translate(0, .03, 0), scale(look.albedo.village.stepStone, .9 + .2 * r())); };
export const gardenRock = (look, r, fine) => { const s = .22 + .14 * r(); return paint(lump(s, fine ? 1 : 0, r() * 9, .3, 1.2, .7, .9).translate(0, s * .35, 0), (x, y) => mix(look.albedo.village.rock, look.albedo.village.granite, THREE.MathUtils.smoothstep(y, 0, s * .9) * .6)); };

// ---------- 仕立て松: a clipped garden pine, a short leaning trunk and flat clouds of needles; h 1.4–2.2 m ----------
export function gardenPine(look, r, fine) {
  const S = look.albedo.village, out = [], h = 1.4 + .8 * r(), lean = (r() - .5) * .5;
  out.push(paint(limb(V(0, -.1, 0), V(lean, h * .8, 0), .1, .06, fine ? 6 : 4), S.hasaBark));
  const n = fine ? 4 + Math.floor(r() * 2) : 2;
  for (let i = 0; i < n; i++) { const t = (i + .5) / n, a = r() * 6.28, R = (.75 - .35 * t) * (.9 + .2 * r()), x = lean * t * 1.1 + Math.cos(a) * .3 * (1 - t), z = Math.sin(a) * .3 * (1 - t), y = h * (.35 + .6 * t);
    out.push(paint(lump(R, fine ? 1 : 0, i * 3 + h, .2, 1, .45, 1).translate(x, y, z), (px, py) => mix(S.shrubDark, S.shrub, THREE.MathUtils.smoothstep(py, y - R * .4, y + R * .4)))); }
  return { geo: join(out), height: h, reach: .8 };
}
// ---------- 雪吊り: the rope umbrella over a garden pine in winter, for a crown `h` high and `reach` wide ----------
export function snowRopes(look, h, reach, fine) {
  const S = look.albedo.village, top = V(0, h * 1.35, 0), out = [paint(cyl(.025, .03, top.y, 4), S.bamboo)], n = fine ? 16 : 8;
  for (let i = 0; i < n; i++) { const a = i * 6.283 / n, foot = V(Math.cos(a) * reach * 1.05, h * .35, Math.sin(a) * reach * 1.05);
    out.push(paint(limb(top, foot, .012, .012, 3), S.rope)); }
  out.push(paint(lump(.05, 0, 1, .1).translate(0, top.y, 0), S.rope));
  return join(out);
}
