// 地标在地面上的那一侧朝 +z。硬件、软形和同一模具的翻件分开收批，最后一次换算米。
import * as THREE from 'three';
import { assetMaterial } from '../core/look.js';
import { rng } from '../core/context.js';
import { Pieces, IDENTITY, at } from './pieces.js';
import { Soft } from './soft.js';

export function upland(ctx) {
  const group = new THREE.Group(), hard = new Pieces(), soft = new Soft();
  const box = (x, y, z, w, h, d, c, ...turn) => hard.box(at(IDENTITY, x, y, z, ...turn), w, h, d, c);
  function repeat(part, poses, options = {}) {
    if (!poses.length) return;
    const mesh = new THREE.InstancedMesh(part.geometry(), assetMaterial(ctx, { albedo: true, ...options }), poses.length);
    poses.forEach((pose, i) => mesh.setMatrixAt(i, pose));
    group.add(mesh);
  }
  function finish() {
    for (const part of [hard, soft]) if (part.pos.length) group.add(new THREE.Mesh(part.geometry(), assetMaterial(ctx, { albedo: true })));
    group.children.forEach(m => { m.castShadow = m.receiveShadow = true; });
    group.scale.setScalar(ctx.unit);
    return group;
  }
  const ground = (x,z) => ctx.heightAt(x*ctx.unit,z*ctx.unit)/ctx.unit;
  return { C: ctx.look.albedo, r: rng(ctx.seed), hard, soft, box, repeat, finish, ground };
}
