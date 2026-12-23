// Asset: a meadow. Grass as the art reference grows it (docs/art-baseline "草地"): tufts laid evenly, never bunched and
// never leaving bald spots; one kind of grass, the variety all in each tuft's size (most short, a few tall) and tone
// over broad drifts of yellow-green and deep green; blades dark at the root and light at the tip, lit by the ground's
// normal so the whole reads as one soft surface; bending in ctx.wind. It keeps off whatever ctx.keepOff names (a
// house's floor, a yard, a path), growing shorter toward it instead of stopping at a line. Small flowers stand in
// drifts where the grass is long. In metres, a disc round the origin.
import * as THREE from 'three';
import { rng, grassCover } from '../core/context.js';
import { defineAsset } from '../core/registry.js';
import { assetMaterial, meadowPigments, enableGrassShadow } from '../core/look.js';
import { Soft, place, V } from '../parts/soft.js';
import { GrassLod, meadowEdge, meadowWash, groundTurfLod } from './grass-far.js';
import { clumpGeometry } from '../parts/clump.js';

const tone = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
const wave = (x, z) => .5 + .25 * Math.sin(x * .21 + 1.3 * Math.sin(z * .17)) + .25 * Math.sin(z * .33 - x * .12 + 2);
const TRIANGLE_BUDGET = 760000; // the sparse blades (the far points' source and the field's shadow) and the flowers
const CLUMP_BUDGET = 9000000;   // the dense near clumps, drawn as instances
const CLUMP_SPACING = .28;      // metres between clumps on a full field: thick enough that no soil shows between them
const CLUMP_VARIANTS = 3;


const BLADES_PER_TUFT = 7;
const FLOWER_TRIANGLES = 6 + 80; // three-sided stalk, Soft.ball head

function addFlower(surface, { foot, tip, color, edge }, stemColor) {
  surface.root = foot.y;
  surface.tube([foot, tip], [.006*edge, .004*edge], () => stemColor, 3);
  surface.ball(place(foot.x, tip.y, foot.z), .035*edge, .022*edge, .035*edge, color);
}

defineAsset({ name: 'grass', label: '草地', params: { radius: { label: '半径（米）', min: 2, max: 34, step: 1, value: 8 }, step: { label: '丛距（米）', min: .45, max: 1.2, step: .05, value: .6 }, height: { label: '草高（米）', min: .15, max: .9, step: .05, value: .42 }, flowers: { label: '花', min: 0, max: 1, step: .05, value: .5 }, lod: { label: '按像素换档', min: 0, max: 1, step: 1, value: 1 }, clump: { label: '近处每丛叶数（0 只用稀叶）', min: 0, max: 64, step: 4, value: 36 } }, budget: { triangles: TRIANGLE_BUDGET + CLUMP_BUDGET },
  inputs:['turf', 'plantingStock'], // the host terrain already paints the unresolved meadow everywhere
  build({ radius, step, height, flowers, lod, clump, turf, plantingStock }, ctx) { const r = rng(ctx.seed), C = ctx.look.albedo, S = new Soft(), u = ctx.unit, season = ctx.season;
    const leafR = rng(ctx.seed), slopes = [], F = new Soft();
    const {root,tip,mean}=meadowPigments(ctx);
    // A host with its own ground/planting mask can instance this same metre-high near clump.
    const nearClump = i => clumpGeometry(ctx.seed * 31 + i, { blades: clump, root, tip });
    if (plantingStock) return new THREE.Mesh(nearClump(0), assetMaterial(ctx, { albedo: true, sway: true, grass: true, roughness: .85, side: THREE.DoubleSide }));
    const blooms = season === 'winter' ? [] : [[.8, .8, .74], [.85, .7, .2], [.6, .35, .7]];
    const cloud = lod ? new GrassLod() : null;
    const maskRng = rng(ctx.seed ^ 0x49ad), cover = (x, z) => grassCover(ctx.keepOff(x * u, z * u));
    const wash = cloud && !turf && meadowWash(ctx, radius, cover, mean);
    const bladeBudget = TRIANGLE_BUDGET - (wash ? wash.geometry.index.count / 3 : 0);
    // One tuft per grid point at most. Keep their spacing and use fewer joints per blade on a dense field.
    const maxTufts = (Math.ceil(2 * radius / step) + 1) ** 2;
    const bladeSegments = Math.min(3, Math.floor(bladeBudget / (maxTufts * BLADES_PER_TUFT * 2)));
    const maxTriangles = maxTufts * (BLADES_PER_TUFT * bladeSegments * 2 + FLOWER_TRIANGLES);
    const pendingFlowers = maxTriangles > bladeBudget ? [] : null;
    const clumpTris = clump * 6, sub = clump ? Math.max(1, Math.floor(step / Math.max(CLUMP_SPACING, Math.sqrt(Math.PI * radius * radius * clumpTris / CLUMP_BUDGET)))) : 0;
    const clumpRng = rng(ctx.seed ^ 0x2c1b), clumps = Array.from({ length: CLUMP_VARIANTS }, () => ({ m: [], tuft: [], edge: [], slope: [], tone: [] }));
    const mat = new THREE.Matrix4(), quat = new THREE.Quaternion(), UPY = V(0, 1, 0);
    // Reserve the ordinary meadow first. Dense wall strips only spend spare blade triangles.
    let extraLeft = Math.floor((bladeBudget - (pendingFlowers ? maxTufts * BLADES_PER_TUFT * bladeSegments * 2 : maxTriangles)) / (2 * bladeSegments));
    for (let gz = -radius; gz <= radius; gz += step) for (let gx = -radius; gx <= radius; gx += step) {
      const x = gx + r.jit(step * .42), z = gz + r.jit(step * .42), q = r(), turn = r() * 6.283, own = r(); if (x * x + z * z > radius * radius) continue;
      const centre = cover(x, z);
      const y = ctx.heightAt(x * u, z * u) / u, drift = wave(x, z), size = .55 + 1.3 * q * q, h = height * size * (.8 + .5 * drift); S.root = y;
      const d = .25 * u, X = x * u, Z = z * u;
      const dx = (ctx.heightAt(X + d, Z) - ctx.heightAt(X - d, Z)) / (2 * d);
      const dz = (ctx.heightAt(X, Z + d) - ctx.heightAt(X, Z - d)) / (2 * d);
      const edge = cloud ? meadowEdge(x, z, radius, true) : 1, k = .95 + .1 * own;
      cloud?.tuft(x, y, z, Math.max(.01, edge * (.42 * size + .35 * h)), meadowEdge(x, z, radius));
      for (let b = 0; b < BLADES_PER_TUFT * (centre.density > 1 && extraLeft > 0 ? 2 : 1); b++) {
        const extra = b >= BLADES_PER_TUFT, rand = extra ? maskRng : r;
        const bx = x + rand.jit(.2) * size, bz = z + rand.jit(.2) * size, mask = cover(bx, bz);
        const angle = turn + b * .9 + rand.jit(.3), bh = h * rand.range(.6, 1.1), width = .05 + .03 * rand(), lean = .1 + .4 * rand(), arch = .5 + .9 * rand();
        const shade = leafR.range(.87, 1.13);
        if (!mask.height || maskRng() < mask.remove || (extra && maskRng() >= mask.density - 1)) continue;
        const foot = V(bx,y,bz), len = bh * mask.height * edge, wid = width * edge, low = tone(root,k), high = tone(tip,k*shade);
        S.blade(foot, angle, len, wid, { lean, arch, segs: bladeSegments, root:low, tip:high, own: 1 });
        cloud?.blade(foot, S, wid, len, low, high, dx, dz);
        for (let i = 0; i < bladeSegments * 6; i++) slopes.push(dx, dz);
        if (extra) extraLeft--;
      }
      cloud?.finishTuft(S.pos.length / 3);
      // The dense near grass: sub × sub clumps over this tuft's cell, each its own height, turn and tone. They share the
      // tuft's LOD anchor, so they hand off to exactly the points its sparse blades leave.
      for (let i = 0; i < sub * sub; i++) {
        const cx = gx + ((i % sub) + .5) / sub * step - step / 2 + clumpRng.jit(step / sub * .45), cz = gz + (Math.floor(i / sub) + .5) / sub * step - step / 2 + clumpRng.jit(step / sub * .45);
        if (cx * cx + cz * cz > radius * radius) continue;
        const mask = cover(cx, cz); if (!mask.height || clumpRng() < mask.remove) continue;
        const e = cloud ? meadowEdge(cx, cz, radius, true) : 1, ch = height * (.55 + 1.1 * clumpRng() ** 1.5) * (.8 + .5 * wave(cx, cz)) * mask.height * e;
        if (ch < .02) continue;
        const v = clumps[Math.floor(clumpRng() * CLUMP_VARIANTS)], w = clumpRng.range(.75, 1.15) * Math.sqrt(e) * Math.min(1.2, Math.max(.35, ch / height)); // keep the clump's shape: shorter grass is a smaller clump, not a flattened one
        mat.compose(V(cx, ctx.heightAt(cx * u, cz * u) / u, cz), quat.setFromAxisAngle(UPY, clumpRng() * 6.283), V(w, ch, w));
        v.m.push(...mat.elements); v.tuft.push(x, y, z, Math.max(.01, edge * (.42 * size + .35 * h))); v.edge.push(Math.round(meadowEdge(x, z, radius) * 255)); v.slope.push(dx, dz);
        const k2 = clumpRng.range(.9, 1.1) * k; v.tone.push(k2, k2, k2);
      }
      if (blooms.length && flowers > 0 && centre.remove < .5 && centre.height > .5 && r() < flowers * .16 * (.3 + drift)) { const fc = blooms[Math.floor(wave(x * 3 + 9, z * 3) * 2.999)], fh = h * centre.height * edge * r.range(.9, 1.3); // a flower: a thin stalk, a small head
        const flower = { edge, foot: V(x, y, z), tip: V(x + r.jit(.04), y + fh, z + r.jit(.04)), color: tone(fc, r.range(.85, 1.15)) };
        if (pendingFlowers) pendingFlowers.push(flower);
        else addFlower(F, flower, C.stem);
      }
    }
    if (pendingFlowers) {
      // If all the blooms fit, keep every one. Otherwise sample evenly through the field's planting order.
      const count = Math.min(pendingFlowers.length, Math.floor((bladeBudget - S.triangles) / FLOWER_TRIANGLES));
      for (let i = 0; i < count; i++) {
        const index = Math.floor((i + .5) * pendingFlowers.length / count);
        addFlower(F, pendingFlowers[index], C.stem);
      }
    }
    const geometry = S.geometry(), options = { albedo: true, sway: true, side: THREE.DoubleSide };
    geometry.setAttribute('aGroundSlope', new THREE.Float32BufferAttribute(slopes, 2));
    const m = new THREE.Mesh(geometry, cloud ? cloud.material(ctx, geometry) : assetMaterial(ctx, { ...options, grass: true }));
    if (cloud) {
      if (wash) { m.add(wash); m.userData.fieldPaint=wash.userData.fieldPaint; wash.material.userData.maxTuft=cloud.maxDiameter; }
      m.add(cloud.points(ctx, geometry)); cloud.cullRemoteBlades(m);
      m.userData.maxTuft = cloud.maxDiameter;
    }
    if (clump) { // the dense clumps; the sparse blades above stay as the far points' source and the field's shadow
      clumps.forEach((v, i) => { const n = v.m.length / 16; if (!n) return;
        const g = nearClump(i), I = (a, k, T = Float32Array) => new THREE.InstancedBufferAttribute(new T(a), k, T === Uint8Array);
        g.setAttribute('aTuft', I(v.tuft, 4)); g.setAttribute('aFieldEdge', I(v.edge, 1, Uint8Array)); g.setAttribute('aGroundSlope', I(v.slope, 2));
        const mesh = new THREE.InstancedMesh(g, cloud ? cloud.clumpMaterial(ctx) : assetMaterial(ctx, { ...options, grass: true }), n);
        mesh.material.roughness = .85; // a whole field of thin blades: the sun's glint off .55 washes a backlit meadow to cream
        mesh.instanceMatrix.array.set(v.m); mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(v.tone), 3);
        mesh.receiveShadow = true; mesh.name = '草丛'; mesh.computeBoundingSphere(); mesh.computeBoundingBox(); cloud?.cullRemoteBlades(mesh); m.add(mesh); });
      // The sparse blades no longer show in colour: they only cast the field's (thin) shadow.
      m.material.colorWrite = false; m.material.depthWrite = false;
    }
    if (F.triangles) { // Petals and stems keep their original lighting and colour.
      const flowers = new THREE.Mesh(F.geometry(), assetMaterial(ctx, { ...options, roughness: 1 }));
      flowers.receiveShadow = true; m.add(flowers);
    }
    enableGrassShadow(m, ctx); // blades only: the flowers child keeps its own (no) shadow
    m.receiveShadow = true; m.scale.setScalar(u);
    if (turf && cloud) groundTurfLod(m,radius,cloud.centres);
    return m; } });
