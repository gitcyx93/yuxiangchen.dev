// A scene's trees, planted where it says: stems [{ x, z, h, kind, tone }] in metres (x, z on the scene's ground, h the
// tree's height, tone 0 … 1 its own shade). The library's own trees, not another kind of tree: the broadleaves are
// tree-round's (flora/trees.js: the same wood, the same leaf cards, the same light), the weeping willow is
// satoyama-trees.js's, the cedar and the pine conifers.js's. A few of each kind are grown (`variants`) and each stem
// draws one of them, turned, scaled to its height and shaded by its tone.
//
// Near and far (b5-scenetrees, as oak-copse.js does it): a broadleaf has its whole wood and every leaf card while it
// stands large on the screen; smaller than that, a few long limbs and one cut-paper spray for every seven cards, on the
// same boughs, in the same colours. Which a tree draws is chosen by its own height in pixels (parts/woodland-lod.js:
// 72 → 126 px, the two crossing by covered area, no fade), in the sun's pass too. Without the far sprays a tree's
// cards fall below a pixel from above or the middle distance and the tree reads bare (b4-crown, Yahiko). The trees are
// batched by square cells of the scene (`cell` metres): a batch whose every tree is outside a level skips that level.
//
// kinds: tree-round's species (broad, kaki, momiji, sakura, keyaki, shii, upright), 'willow' (shidare-yanagi), 'sugi',
// 'matsu' (the garden pine) and 'matsu-tall' (a pine of a castle's grounds or a shore's wood). The conifers keep every
// needle spray at every distance (as Yahiko's cedars do); their batches are culled by cell.
import * as THREE from 'three';
import { defineAsset, buildAsset } from '../core/registry.js';
import { rng } from '../core/context.js';
import { assetMaterial, boughDepth, crownMaterials, organMaterials } from '../core/look.js';
import { Soft, V } from '../parts/soft.js';
import { growTrunk, growTwigs } from '../parts/trunk.js';
import { LeafCrowns, FULL_CROWN } from '../parts/crown.js';
import { clusteredSprays } from '../parts/oak-sprays.js';
import { woodlandLod, oakBand } from '../parts/woodland-lod.js';
import { satoyamaLeaves, leafType } from '../parts/satoyama-leaves.js';
import { willowSwitch, plantAt, tone, mix, tau, up } from '../parts/plant-organs.js';
import { treeForms, broadleafSpecies } from './trees.kinds.js';
import { habits } from './satoyama-trees.kinds.js';
import { crownFor, woodFor, fruitFor } from './trees.js';
import { foliageColour } from './satoyama-trees.js';

export const GROVE_KINDS = [...broadleafSpecies, 'upright', 'willow', 'sugi', 'matsu', 'matsu-tall'];
const BUDGET = 1400000; // the stage's sample (below); a scene's planting is counted by the scene
const evergreen = kind => kind === 'sugi' || kind === 'matsu' || kind === 'matsu-tall';

// One tree of a kind, grown at height h: its parts as { geometry, make(): fresh materials, role, name }. Materials are
// made anew for each batch: woodland-lod.js keeps a batch's view in its material.
function growBroadleaf(ctx, r, kind, h) {
  const C = ctx.look.albedo, form = kind === 'upright' ? treeForms.upright : treeForms[kind];
  const wood = new Soft(), fruit = new Soft(), proxy = new Soft(), leaves = new LeafCrowns(), base = V(0, 0, 0);
  const bark = C.barkBrown, { tips, buds } = woodFor(wood, r, base, h, 1, form, bark);
  if (form.fruit && (ctx.season === 'autumn' || ctx.season === 'winter')) fruitFor(fruit, r, { base, buds }, C.broadleaf, ctx.season === 'winter');
  farWood(proxy, base, h, form, tips, t => tone(bark, .8 + .5 * t));
  // the same crown as one tree-round on the stage (its budget shared out as tree-round shares it for a lone tree)
  crownFor(leaves, r, C, tips, base, h, 1, ctx.season, form, Math.floor((80000 - wood.triangles - fruit.triangles) / 2));
  return { height: h, parts: [
    woodPart(ctx, wood, 'wood', '近处枝干'), woodPart(ctx, proxy, 'far', '远处枝干'),
    ...(fruit.triangles ? [woodPart(ctx, fruit, 'wood', '柿果', { bark: false })] : []),
    ...crownParts(ctx, leaves) ] };
}
function growWillow(ctx, r, h) {
  const C = ctx.look.albedo, form = habits.willow, season = ctx.season, living = season !== 'winter', base = V(0, 0, 0);
  const wood = new Soft(), proxy = new Soft(), bark = mix(C.barkBrown, C.barkPale, .14);
  const tips = growTrunk(wood, r, base, h, 1, form, t => tone(bark, .78 + .40 * t));
  const buds = growTwigs(wood, r, tips, h, form, t => tone(bark, .90 + .40 * t));
  farWood(proxy, base, h, form, tips, t => tone(bark, .78 + .40 * t));
  const c = foliageColour(C, 'willow', season, r), parts = [woodPart(ctx, wood, 'wood', '近处枝干'), woodPart(ctx, proxy, 'far', '远处枝干')];
  if (living) {
    const leaves = new LeafCrowns(satoyamaLeaves());
    leaves.addBoughs(rng(ctx.seed ^ 0x4352), tips, base, h, 1, form, c, form.cards, leafType[form.tile]);
    parts.push(...crownParts(ctx, leaves, false));
  }
  // the hanging switches (satoyama-trees.js specimen): three from every bud; a far tree keeps one in six
  const poses = [], template = willowSwitch(C, c, living, r).geometry();
  for (const [i, p] of buds.entries()) {
    const yaw = Math.atan2(p.z, p.x), radial = Math.hypot(p.x, p.z) / h;
    for (let j = 0; j < 3; j++) { const a = yaw + r.jit(1.14), reach = h * r.range(.065, .16);
      const drop = Math.min((p.y - base.y) * .86, h * r.range(.24, .52) * (.78 + radial));
      poses.push({ matrix: plantAt(p, up, -a, V(reach, drop, r.range(.78, 1.4))), far: (i * 3 + j) % 6 === 0 }); }
  }
  parts.push({ geometry: template, poses, role: 'switches', name: '柳帘', make: () => organMaterials(ctx, 0, true) });
  return { height: h, parts };
}
// The far tree's wood: the trunk to the leader and one limb to each terminal's shoulder (oak-copse.js's proxy).
function farWood(S, base, h, form, tips, bark) {
  const leader = tips[0].position;
  S.tube([base, base.clone().lerp(leader, .56), leader], [h * form.girth * 1.18, h * form.girth * .63, .023], bark, 5);
  for (const tip of tips.slice(1)) {
    const joint = base.clone().lerp(leader, .40), sh = tip.shoulder ?? tip.position;
    S.tube([joint, sh, tip.position], [h * .014, h * .011, .018], bark, 4);
  }
}
function woodPart(ctx, S, role, name, { bark = true } = {}) {
  return { geometry: S.geometry(), role, name, make: () => {
    const surface = assetMaterial(ctx, { albedo: true, sway: 'bough', roughness: .95, bark }), depth = boughDepth(ctx);
    surface.addEventListener('dispose', () => depth.dispose()); return { surface, depth };
  } };
}
// Near cards and far sprays share the boughs, colours and mask cut of oak-copse.js (.29 near, .21 far: the last mip
// of a spray a few pixels tall still draws).
function crownParts(ctx, leaves) {
  const out = [];
  for (const [crowns, role, name, cut] of [[leaves, 'cards', '近处叶片', .29], [clusteredSprays(leaves), 'clusters', '远处叶簇', .21]]) {
    const mesh = crowns.mesh(ctx); if (!mesh) continue;
    const mask = mesh.material.alphaMap; mesh.material.dispose();
    out.push({ geometry: mesh.geometry, role, name, make: () => {
      const m = crownMaterials(ctx, mask); m.surface.alphaTest = m.depth.alphaTest = cut;
      return m;
    } });
  }
  return out;
}
// A conifer from conifers.js as it is: every mesh of it, no level change.
function growConifer(ctx, kind, h, seed) {
  const id = kind === 'sugi' ? 'sugi' : 'matsu', params = kind === 'sugi' ? { height: Math.min(18, Math.max(6, h)) } : { height: Math.min(20, Math.max(2.5, h)), tall: kind === 'matsu-tall' ? 1 : 0 };
  const object = buildAsset(id, params, { ...ctx, seed, heightAt: () => 0, unit: 1 }).object; object.updateMatrixWorld(true);
  const parts = [];
  object.traverse(o => { if (!o.isMesh) return; const geometry = o.geometry.clone().applyMatrix4(o.matrixWorld);
    parts.push({ geometry, role: null, name: o.name, shared: { surface: o.material, depth: o.customDepthMaterial } }); });
  return { height: params.height, parts };
}

// Plant the stems. Returns a Group in metres (multiplied by ctx.unit); its userData.trees counts what was planted.
export function plantGrove(ctx, stems, { variants = 3, cell = 48 } = {}) {
  const group = new THREE.Group(), r = rng(ctx.seed), u = ctx.unit, m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
  const byKind = new Map();
  for (const t of stems) { const kind = GROVE_KINDS.includes(t.kind) ? t.kind : 'broad'; if (!byKind.has(kind)) byKind.set(kind, []); byKind.get(kind).push(t); }
  let trees = 0;
  for (const [kind, list] of byKind) {
    // grown at the median height of its stems, so a stem's scale stays near one (a leaf keeps its size)
    const heights = list.map(t => t.h).sort((a, b) => a - b), h = heights[heights.length >> 1];
    const protos = [];
    for (let v = 0; v < variants; v++) {
      const seed = Math.floor(r() * 2147483647), pr = rng(seed);
      protos.push(evergreen(kind) ? growConifer(ctx, kind, h, seed) : kind === 'willow' ? growWillow({ ...ctx, seed }, pr, h) : growBroadleaf(ctx, pr, kind, h));
    }
    // by cell and variant
    const batches = new Map();
    for (const t of list) {
      const v = Math.floor((t.variant ?? hash(t.x, t.z)) * variants) % variants, key = v + ':' + Math.floor(t.x / cell) + ',' + Math.floor(t.z / cell);
      if (!batches.has(key)) batches.set(key, { v, places: [] });
      const proto = protos[v], k = t.h / proto.height, tone = .88 + .24 * (t.tone ?? hash(t.z, t.x)), y = t.y ?? ctx.heightAt(t.x * u, t.z * u) / u;
      m4.compose(p.set(t.x, y, t.z), q.setFromAxisAngle(Y, hash(t.x * 7, t.z * 3) * tau), s.set(k, k, k));
      batches.get(key).places.push({ matrix: m4.clone(), scale: k, tint: tone });
      trees++;
    }
    for (const { v, places } of batches.values()) for (const part of protos[v].parts) {
      const mesh = part.role === 'switches' ? switchesBatch(part, places, protos[v].height) : batch(part, places);
      if (!mesh) continue;
      mesh.name = treeLabel(kind) + '：' + part.name;
      if (part.role && part.role !== 'switches') woodlandLod(mesh, places, protos[v].height, part.role);
      group.add(mesh);
    }
  }
  group.userData.trees = trees; group.scale.setScalar(u); return group;
}
const hash = (x, z) => { const v = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453; return v - Math.floor(v); };
const LABELS = { broad: '圆冠阔叶', kaki: '柿', momiji: '鸡爪槭', sakura: '樱', keyaki: '榉', shii: '常绿栎', upright: '高瘦榉', willow: '垂柳', sugi: '日本杉', matsu: '庭松', 'matsu-tall': '黑松' };
const treeLabel = kind => LABELS[kind] ?? kind;
function batch(part, places) {
  const { surface, depth } = part.shared ?? part.make();
  const m = new THREE.InstancedMesh(part.geometry, surface, places.length); m.customDepthMaterial = depth;
  surface.userData.contactCaster = false; // (the contact-field baker slices an uninstanced template: no phantom at the origin)
  places.forEach(({ matrix, tint }, i) => { m.setMatrixAt(i, matrix); m.setColorAt(i, new THREE.Color(tint, tint, tint)); });
  m.castShadow = m.receiveShadow = true; m.computeBoundingSphere(); return m;
}
// Every switch of every willow in the batch, one instance each (tree × its socket); a far willow keeps one in six.
function switchesBatch(part, places, height) {
  const { surface, depth } = part.make(), all = [];
  for (const { matrix } of places) for (const pose of part.poses) all.push({ matrix: matrix.clone().multiply(pose.matrix), far: pose.far });
  if (!all.length) return null;
  const m = new THREE.InstancedMesh(part.geometry, surface, all.length); m.customDepthMaterial = depth;
  // the far sixth first: the near ones are added after it while the batch has a willow near enough to show them
  all.sort((a, b) => b.far - a.far); const farCount = all.filter(a => a.far).length;
  all.forEach(({ matrix }, i) => m.setMatrixAt(i, matrix));
  m.castShadow = m.receiveShadow = true; m.computeBoundingSphere();
  const mv = new THREE.Matrix4(), c = new THREE.Vector3(), vp = new THREE.Vector4();
  const choose = (renderer, camera) => {
    mv.multiplyMatrices(camera.matrixWorldInverse, m.matrixWorld);
    const unit = mv.getMaxScaleOnAxis(), pixels = camera.viewport?.w ?? renderer.getViewport(vp).w * renderer.getPixelRatio();
    const half = .5 * pixels * camera.projectionMatrix.elements[5], ortho = !!camera.isOrthographicCamera;
    const near = places.some(({ matrix, scale }) => { c.setFromMatrixPosition(matrix); c.y += .6 * height * scale; c.applyMatrix4(mv);
      return height * scale * unit * half / (ortho ? 1 : Math.max(.001, -c.z)) >= oakBand.far; });
    m.count = near ? all.length : farCount;
  };
  m.onBeforeRender = (r, s, camera) => choose(r, camera); m.onBeforeShadow = (r, o, camera) => choose(r, camera);
  return m;
}

defineAsset({ name: 'tree-grove', label: '成片的树（场景按站位种）', inputs: ['stems', 'cell'], params: {
    kind: { label: '树种（0 圆冠 1 柿 2 鸡爪槭 3 樱 4 榉 5 常绿栎 6 高瘦榉 7 垂柳 8 杉 9 庭松 10 高松）', min: 0, max: GROVE_KINDS.length - 1, step: 1, value: 4 },
    trees: { label: '株数', min: 1, max: 12, step: 1, value: 6 }, spread: { label: '散开（米）', min: 4, max: 40, step: 1, value: 18 },
    variants: { label: '每种长几棵样本', min: 1, max: 3, step: 1, value: 2 } },
  budget: { triangles: BUDGET },
  build({ kind, trees, spread, variants, stems, cell }, ctx) {
    const r = rng(ctx.seed), id = GROVE_KINDS[Math.round(kind)], form = treeForms[id] ?? habits[id], h = form?.height ?? (id === 'sugi' ? 14 : id === 'matsu-tall' ? 13 : 5);
    const list = stems ?? Array.from({ length: Math.round(trees) }, (_, i) => { const a = i * 2.39996 + r.jit(.3), d = spread * Math.sqrt((i + r()) / trees);
      return { x: Math.cos(a) * d, z: Math.sin(a) * d, h: h * r.range(.85, 1.15), kind: id, tone: r() }; });
    return plantGrove(ctx, list, { variants: Math.round(variants), cell: cell ?? 48 });
  } });
