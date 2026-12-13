import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const HOUSE_BOUNDS = Object.freeze({
  stoneTall: Object.freeze({ min: Object.freeze({ x: -3.72, y: 0, z: -1.90 }), max: Object.freeze({ x: 2.36, y: 6.04, z: 2.48 }), width: 6.08, height: 6.04, depth: 4.38 }),
  cottage: Object.freeze({ min: Object.freeze({ x: -2.28, y: 0, z: -1.90 }), max: Object.freeze({ x: 2.75, y: 3.84, z: 2.22 }), width: 5.03, height: 3.84, depth: 4.12 }),
  timber: Object.freeze({ min: Object.freeze({ x: -2.45, y: 0, z: -1.91 }), max: Object.freeze({ x: 2.35, y: 4.70, z: 2.30 }), width: 4.80, height: 4.70, depth: 4.21 }),
});

const MATERIALS = {
  stone: { roughness: 0.94 }, mortar: { roughness: 0.98 }, foundation: { roughness: 0.98 },
  plaster: { roughness: 0.95 }, wood: { roughness: 0.91 }, darkWood: { roughness: 0.94 },
  slate: { roughness: 0.84 }, clay: { roughness: 0.9 }, roofUnderlay: { roughness: 0.95 },
  dark: { roughness: 0.92 }, glass: { roughness: 0.42, metalness: 0.04 }, iron: { roughness: 0.62, metalness: 0.22 },
  planter: { roughness: 0.95 },
};

const PALETTES = {
  stone: [0x85877f, 0x929187, 0x777c78, 0x9a988c, 0x828681, 0x89877e, 0xa09a8d],
  mortar: [0x535752, 0x5a5b54, 0x4c524e],
  foundation: [0x676b64, 0x71736b, 0x5b625e],
  plaster: [0xb6ad91, 0xc1b89b, 0xa9a58f],
  wood: [0x594638, 0x66503b, 0x725a40, 0x524333, 0x806646],
  darkWood: [0x39352b, 0x464034, 0x51483a],
  slate: [0x4c5962, 0x596671, 0x65717a, 0x46515b, 0x727b80],
  clay: [0x963f29, 0xa64a2f, 0xb35435, 0x87402f, 0xc1613b],
  roofUnderlay: [0x343b3b, 0x41413a, 0x4d4239],
  dark: [0x292e2b, 0x35342f],
  glass: [0x526a70, 0x64777a, 0x394e55],
  iron: [0x897146, 0x9b8052],
  planter: [0x76583a, 0x80633f],
};

const BOX_GEOMETRY = new THREE.BoxGeometry(1, 1, 1);
const ROUND_GEOMETRIES = {
  stone: new RoundedBoxGeometry(1, 1, 1, 1, 0.055),
  roofTile: new RoundedBoxGeometry(1, 1, 1, 1, 0.075),
};
const RIDGE_GEOMETRY = new THREE.CylinderGeometry(0.13, 0.13, 0.48, 8, 1);
const SHAPE_GEOMETRIES = { box: BOX_GEOMETRY, stone: ROUND_GEOMETRIES.stone, roofTile: ROUND_GEOMETRIES.roofTile, ridge: RIDGE_GEOMETRY };
const MATERIAL_CACHE = new Map();

function materialFor(kind) {
  if (!MATERIAL_CACHE.has(kind)) {
    const material = new THREE.MeshStandardMaterial({ color: 0xffffff, ...MATERIALS[kind], side: THREE.DoubleSide });
    material.name = 'building-' + kind;
    MATERIAL_CACHE.set(kind, material);
  }
  return MATERIAL_CACHE.get(kind);
}

function seededRandom(seed) {
  let state = (typeof seed === 'number' ? seed : String(seed).split('').reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 0)) >>> 0;
  if (!state) state = 0x6d2b79f5;
  return () => {
    state += 0x6d2b79f5;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function sample(rng, list) {
  return list[Math.floor(rng() * list.length)];
}

class HouseBuilder {
  constructor(seed) {
    this.group = new THREE.Group();
    this.rng = seededRandom(seed);
    this.buckets = new Map();
  }

  add(kind, position, size, rotation = [0, 0, 0], color = sample(this.rng, PALETTES[kind])) {
    this.addShape('box', kind, position, size, rotation, color);
  }

  addShape(shape, kind, position, size, rotation = [0, 0, 0], color = sample(this.rng, PALETTES[kind])) {
    const key = `${shape}:${kind}`;
    if (!this.buckets.has(key)) this.buckets.set(key, { shape, kind, items: [] });
    this.buckets.get(key).items.push({ position, size, rotation, color });
  }

  addGable(width, height, y, z, color, back = false) {
    const shape = new THREE.Shape();
    shape.moveTo(-width / 2, 0);
    shape.lineTo(width / 2, 0);
    shape.lineTo(0, height);
    shape.closePath();
    const geometry = new THREE.ShapeGeometry(shape);
    const mesh = new THREE.Mesh(geometry, materialFor('plaster'));
    mesh.position.set(0, y, z);
    if (back) mesh.rotation.y = Math.PI;
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    const c = new THREE.Color(color);
    mesh.material = new THREE.MeshStandardMaterial({ color: c, roughness: 0.96, side: THREE.DoubleSide });
    this.group.add(mesh);
  }

  addBeamBetween(kind, x1, y1, x2, y2, z, width, depth, color) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    this.add(kind, [(x1 + x2) / 2, (y1 + y2) / 2, z], [Math.hypot(dx, dy), width, depth], [0, 0, Math.atan2(dy, dx)], color);
  }

  finish() {
    const dummy = new THREE.Object3D();
    for (const { shape, kind, items } of this.buckets.values()) {
      const mesh = new THREE.InstancedMesh(SHAPE_GEOMETRIES[shape], materialFor(kind), items.length);
      mesh.name = `${kind}-${shape}-instances`;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      for (let i = 0; i < items.length; i++) {
        const { position, size, rotation, color } = items[i];
        dummy.position.set(...position);
        dummy.rotation.set(...rotation);
        dummy.scale.set(...size);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
        mesh.setColorAt(i, new THREE.Color(color));
      }
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingBox();
      mesh.computeBoundingSphere();
      this.group.add(mesh);
    }
    this.group.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(this.group);
    this.group.userData.bounds = {
      min: { x: bounds.min.x, y: bounds.min.y, z: bounds.min.z },
      max: { x: bounds.max.x, y: bounds.max.y, z: bounds.max.z },
      width: bounds.max.x - bounds.min.x,
      height: bounds.max.y - bounds.min.y,
      depth: bounds.max.z - bounds.min.z,
    };
    const stats = { triangles: 0, batches: 0, meshes: 0 };
    this.group.traverse((object) => {
      if (!object.isMesh) return;
      const geometry = object.geometry;
      const triangleCount = geometry.index ? geometry.index.count / 3 : geometry.attributes.position.count / 3;
      stats.triangles += triangleCount * (object.isInstancedMesh ? object.count : 1);
      stats.meshes++;
      if (object.isInstancedMesh) stats.batches++;
    });
    this.group.userData.renderBudget = { triangles: Math.ceil(stats.triangles), instancedBatches: stats.batches, drawCalls: stats.meshes };
    return this.group;
  }
}

function addMasonryFace(builder, { centerX, centerZ, baseY, width, depth, height, axis, side, openings = [] }) {
  const random = builder.rng;
  const span = axis === 'z' ? width : depth;
  const wallPlane = axis === 'z' ? centerZ + side * (depth / 2 + 0.035) : centerX + side * (width / 2 + 0.035);
  const firstY = baseY + 0.16;
  const courseStep = 0.3;
  const rows = Math.ceil((height - 0.16) / courseStep);
  for (let row = 0; row < rows; row++) {
    const y = firstY + row * courseStep;
    const blockHeight = Math.min(0.265, height - (y - baseY) + 0.04) * (0.93 + random() * 0.09);
    if (blockHeight < 0.12) continue;
    const yBottom = y - blockHeight / 2;
    const yTop = y + blockHeight / 2;
    let intervals = [[-span / 2 + 0.025, span / 2 - 0.025]];
    for (const opening of openings) {
      if (yTop <= opening.y - opening.height / 2 || yBottom >= opening.y + opening.height / 2) continue;
      const cutMin = opening.offset - opening.width / 2 - 0.035;
      const cutMax = opening.offset + opening.width / 2 + 0.035;
      intervals = intervals.flatMap(([a, b]) => {
        if (cutMax <= a || cutMin >= b) return [[a, b]];
        const parts = [];
        if (cutMin > a) parts.push([a, cutMin]);
        if (cutMax < b) parts.push([cutMax, b]);
        return parts;
      });
    }
    for (const [start, end] of intervals) {
      let cursor = start + (row % 2 ? 0.08 + random() * 0.1 : 0);
      if (cursor >= end) cursor = start;
      while (cursor < end - 0.13) {
        const remain = end - cursor;
        let blockWidth = Math.min(0.38 + random() * 0.22, remain);
        if (remain - blockWidth < 0.17) blockWidth = remain;
        if (blockWidth < 0.16) break;
        const xAlong = cursor + blockWidth / 2;
        const bx = axis === 'z' ? centerX + xAlong : centerX + side * (width / 2 + 0.035);
        const bz = axis === 'z' ? centerZ + side * (depth / 2 + 0.035) : centerZ + xAlong;
        const stoneDepth = 0.145 + random() * 0.045;
        const size = axis === 'z' ? [blockWidth, blockHeight, stoneDepth] : [stoneDepth, blockHeight, blockWidth];
        builder.addShape('stone', 'stone', [bx, y, bz], size, [0, 0, 0], sample(random, PALETTES.stone));
        cursor += blockWidth + 0.035;
      }
    }
  }
}

function addMasonry(builder, options) {
  const { centerX, centerZ, width, depth, height, baseY = 0, frontOpenings = [], rearOpenings = [] } = options;
  builder.add('mortar', [centerX, baseY + height / 2, centerZ], [width, height, depth]);
  const faces = [
    { axis: 'z', side: 1, openings: frontOpenings },
    { axis: 'z', side: -1, openings: rearOpenings },
    { axis: 'x', side: 1, openings: [] },
    { axis: 'x', side: -1, openings: [] },
  ];
  for (const face of faces) addMasonryFace(builder, { ...options, baseY, ...face });
  builder.add('foundation', [centerX, baseY + 0.09, centerZ], [width + 0.18, 0.18, depth + 0.18]);
}

function addWindow(builder, { x, y, surfaceZ, openingWidth = 1.02, openingHeight = 0.94, sillKind = 'stone' }) {
  const frameZ = surfaceZ + 0.115;
  const glassZ = surfaceZ + 0.045;
  const glassW = 0.4;
  const glassH = openingHeight - 0.26;
  builder.add('dark', [x, y, glassZ], [glassW + 0.11, glassH + 0.1, 0.045], [0, 0, 0], 0x262b29);
  builder.add('glass', [x, y, glassZ + 0.029], [glassW, glassH, 0.025], [0, 0, 0], sample(builder.rng, PALETTES.glass));
  builder.add('darkWood', [x, y, frameZ], [0.065, openingHeight - 0.12, 0.12]);
  builder.add('darkWood', [x, y + openingHeight / 2 - 0.05, frameZ], [openingWidth - 0.14, 0.08, 0.12]);
  builder.add('darkWood', [x, y - openingHeight / 2 + 0.05, frameZ], [openingWidth - 0.14, 0.08, 0.12]);
  for (const side of [-1, 1]) {
    const shutterX = x + side * (openingWidth / 2 - 0.16);
    for (let board = 0; board < 2; board++) {
      builder.add('wood', [shutterX + (board - 0.5) * 0.105, y, frameZ + 0.045], [0.095, openingHeight - 0.23, 0.045]);
    }
    for (const barY of [-0.26, 0.25]) {
      builder.add('darkWood', [shutterX, y + barY, frameZ + 0.073], [0.22, 0.055, 0.045]);
    }
    builder.add('darkWood', [x + side * (openingWidth / 2 - 0.09), y, frameZ], [0.075, openingHeight - 0.12, 0.13]);
  }
  builder.add(sillKind === 'stone' ? 'stone' : 'wood', [x, y - openingHeight / 2 - 0.075, surfaceZ + 0.12], [openingWidth + 0.2, 0.13, 0.29]);
}

function addDoor(builder, { x, y, surfaceZ, width = 0.84, height = 1.48 }) {
  const z = surfaceZ + 0.09;
  builder.add('dark', [x, y, surfaceZ - 0.025], [width - 0.12, height - 0.08, 0.06], [0, 0, 0], 0x302b23);
  for (let i = 0; i < 5; i++) {
    const plankW = (width - 0.2) / 5 - 0.018;
    const plankX = x - (width - 0.2) / 2 + plankW / 2 + i * (plankW + 0.018);
    builder.add('wood', [plankX, y, z], [plankW, height - 0.16, 0.09]);
  }
  for (const side of [-1, 1]) builder.add('darkWood', [x + side * (width / 2 - 0.025), y, z + 0.04], [0.12, height + 0.05, 0.16]);
  builder.add('darkWood', [x, y + height / 2 + 0.04, z + 0.04], [width + 0.1, 0.13, 0.16]);
  builder.add('darkWood', [x, y - height / 2 + 0.06, z + 0.04], [width - 0.12, 0.08, 0.14]);
  builder.add('darkWood', [x - 0.05, y, z + 0.09], [0.11, height - 0.22, 0.06]);
  builder.add('iron', [x + width * 0.28, y, z + 0.12], [0.075, 0.075, 0.055]);
  builder.add('foundation', [x, 0.07, surfaceZ + 0.27], [width + 0.32, 0.14, 0.38]);
  builder.add('foundation', [x, 0.19, surfaceZ + 0.55], [width + 0.46, 0.14, 0.34]);
}

function addRoof(builder, { centerX = 0, centerZ = 0, eaveY, peakY, bodyWidth, bodyDepth, material = 'slate', overhangX = 0.24, overhangZ = 0.2 }) {
  const half = bodyWidth / 2 + overhangX;
  const rise = peakY - eaveY;
  const slopeLength = Math.hypot(half, rise);
  const angle = Math.atan2(rise, half);
  const roofCenterY = (eaveY + peakY) / 2;
  const roofDepth = bodyDepth + overhangZ * 2;
  const woodColor = 0x463b2e;
  for (const side of [-1, 1]) {
    const rotationZ = side === -1 ? angle : -angle;
    const roofCenterX = centerX + side * half / 2;
    builder.add('roofUnderlay', [roofCenterX, roofCenterY, centerZ], [slopeLength, 0.105, roofDepth], [0, 0, rotationZ], material === 'clay' ? 0x503e32 : 0x343c40);
    const roofKind = material;
    const tileWidth = material === 'clay' ? 0.34 : 0.33;
    const tileDepth = 0.31;
    const acrossStep = tileWidth * 0.91;
    const rowStep = tileDepth * 0.88;
    const acrossCount = Math.ceil((slopeLength - 0.13) / acrossStep);
    const rowCount = Math.floor((roofDepth - 0.22) / rowStep) + 1;
    const baseZ = centerZ - ((rowCount - 1) * rowStep) / 2;
    for (let row = 0; row < rowCount; row++) {
      const stagger = row % 2 ? acrossStep * 0.48 : 0;
      for (let col = 0; col < acrossCount; col++) {
        let u = -slopeLength / 2 + 0.08 + col * acrossStep + stagger;
        if (u > slopeLength / 2 - 0.1) u -= acrossStep * 0.48;
        const normalOffset = 0.09 + col * 0.003 + row * 0.0005;
        const x = roofCenterX + u * Math.cos(rotationZ) - normalOffset * Math.sin(rotationZ);
        const y = roofCenterY + u * Math.sin(rotationZ) + normalOffset * Math.cos(rotationZ);
        const color = new THREE.Color(sample(builder.rng, PALETTES[roofKind])).lerp(new THREE.Color(roofKind === 'clay' ? 0xa94f34 : 0x566572), 0.5).getHex();
        builder.addShape('roofTile', roofKind, [x, y, baseZ + row * rowStep], [tileWidth, 0.09, tileDepth], [0, 0, rotationZ], color);
      }
    }
    const beamCount = Math.max(5, Math.round(roofDepth / 0.58));
    for (let i = 0; i < beamCount; i++) {
      const z = centerZ - roofDepth / 2 + (i + 0.5) * roofDepth / beamCount;
      builder.add('darkWood', [roofCenterX, roofCenterY - 0.055, z], [slopeLength + 0.04, 0.115, 0.1], [0, 0, rotationZ], woodColor);
    }
  }
  for (const side of [-1, 1]) {
    const x = centerX + side * half;
    builder.add('wood', [x, eaveY - 0.03, centerZ], [0.16, 0.2, roofDepth + 0.08], [0, 0, 0], 0x4b3d2e);
    for (const zSide of [-1, 1]) {
      const z = centerZ + zSide * (bodyDepth / 2 + overhangZ * 0.45);
      const x1 = centerX;
      const y1 = peakY - 0.015;
      const x2 = centerX + side * half;
      const y2 = eaveY - 0.02;
      builder.addBeamBetween('wood', x1, y1, x2, y2, z, 0.12, 0.13, 0x594332);
    }
  }
  const capCount = Math.max(3, Math.ceil(roofDepth / 0.47));
  for (let i = 0; i < capCount; i++) {
    const z = centerZ - ((capCount - 1) * 0.47) / 2 + i * 0.47;
    builder.addShape('ridge', material, [centerX, peakY + 0.06, z], [1, 1, 1], [Math.PI / 2, 0, 0], sample(builder.rng, PALETTES[material]));
  }
}

function addTimberGable(builder, { width, eaveY, peakY, z, color = 0x504332, centerX = 0 }) {
  const h = peakY - eaveY;
  builder.addGable(width, h, eaveY, z, 0xb7ad91, false);
  builder.addGable(width, h, eaveY, -z, 0xb7ad91, true);
  for (const faceZ of [z + 0.035, -z - 0.035]) {
    builder.add('darkWood', [centerX, eaveY + 0.055, faceZ], [width, 0.12, 0.11], [0, 0, 0], color);
    builder.addBeamBetween('darkWood', centerX - width / 2, eaveY + 0.07, centerX, peakY - 0.05, faceZ, 0.105, 0.11, color);
    builder.addBeamBetween('darkWood', centerX + width / 2, eaveY + 0.07, centerX, peakY - 0.05, faceZ, 0.105, 0.11, color);
    builder.add('darkWood', [centerX, (eaveY + peakY) / 2, faceZ], [0.1, h * 0.88, 0.11], [0, 0, 0], color);
    const smallY = eaveY + h * 0.4;
    builder.addBeamBetween('wood', centerX - width * 0.4, smallY, centerX - width * 0.1, eaveY + h * 0.2, faceZ + 0.015, 0.075, 0.1, 0x715a3c);
    builder.addBeamBetween('wood', centerX + width * 0.4, smallY, centerX + width * 0.1, eaveY + h * 0.2, faceZ + 0.015, 0.075, 0.1, 0x715a3c);
  }
}

function addChimney(builder, { x, z, baseY, height = 1.28, width = 0.56, depth = 0.58 }) {
  addMasonry(builder, { centerX: x, centerZ: z, width, depth, height: height - 0.13, baseY, frontOpenings: [] });
  builder.add('foundation', [x, baseY + height - 0.11, z], [width + 0.24, 0.16, depth + 0.24]);
  builder.add('dark', [x, baseY + height - 0.02, z], [width * 0.42, 0.035, depth * 0.43], [0, 0, 0], 0x242927);
}

function createStoneTall(builder) {
  const width = 4.25;
  const depth = 3.45;
  const lowerHeight = 2.12;
  const front = depth / 2;
  const lowerOpenings = [
    { offset: -1.26, y: 1.13, width: 1.02, height: 0.92 },
    { offset: 1.26, y: 1.13, width: 1.02, height: 0.92 },
    { offset: 0, y: 0.78, width: 0.9, height: 1.48 },
  ];
  addMasonry(builder, { centerX: 0, centerZ: 0, width, depth, height: lowerHeight, frontOpenings: lowerOpenings });
  addWindow(builder, { x: -1.26, y: 1.13, surfaceZ: front });
  addWindow(builder, { x: 1.26, y: 1.13, surfaceZ: front });
  addDoor(builder, { x: 0, y: 0.78, surfaceZ: front });

  const upperWidth = 3.36;
  const upperDepth = 2.82;
  const upperBase = 2.12;
  const upperHeight = 1.58;
  const upperFront = upperDepth / 2;
  builder.add('plaster', [0, upperBase + upperHeight / 2, 0], [upperWidth, upperHeight, upperDepth], [0, 0, 0], 0xb2a88c);
  const dark = 0x443b2e;
  for (const x of [-upperWidth / 2 + 0.04, -1.08, 0, 1.08, upperWidth / 2 - 0.04]) {
    builder.add('darkWood', [x, upperBase + upperHeight / 2, upperFront + 0.055], [0.13, upperHeight + 0.06, 0.14], [0, 0, 0], dark);
  }
  for (const y of [upperBase + 0.12, upperBase + upperHeight - 0.1]) {
    builder.add('darkWood', [0, y, upperFront + 0.06], [upperWidth + 0.06, 0.15, 0.15], [0, 0, 0], dark);
  }
  builder.addBeamBetween('wood', -upperWidth / 2 + 0.12, upperBase + 0.2, -0.75, upperBase + 0.72, upperFront + 0.08, 0.09, 0.13, 0x624d35);
  builder.addBeamBetween('wood', upperWidth / 2 - 0.12, upperBase + 0.2, 0.75, upperBase + 0.72, upperFront + 0.08, 0.09, 0.13, 0x624d35);
  for (const x of [-0.93, 0.93]) {
    const opening = { offset: x, y: 2.92, width: 0.88, height: 0.94 };
    addWindow(builder, { x, y: opening.y, surfaceZ: upperFront + 0.04, openingWidth: opening.width, openingHeight: opening.height, sillKind: 'wood' });
  }
  for (const x of [-0.87, 0.87]) {
    builder.add('planter', [x, 2.39, upperFront + 0.25], [0.76, 0.12, 0.24]);
  }
  const peak = 5.53;
  addTimberGable(builder, { width: upperWidth, eaveY: upperBase + upperHeight, peakY: peak, z: upperDepth / 2 + 0.015, color: dark });
  addRoof(builder, { eaveY: upperBase + upperHeight, peakY: peak, bodyWidth: upperWidth, bodyDepth: upperDepth, overhangX: 0.35, overhangZ: 0.24, material: 'slate' });

  const annex = { x: -2.22, z: 0.28, width: 2.18, depth: 2.72, height: 1.82 };
  const annexFront = annex.z + annex.depth / 2;
  const annexOpen = [{ offset: -0.18, y: 1.05, width: 0.9, height: 0.86 }];
  addMasonry(builder, { centerX: annex.x, centerZ: annex.z, width: annex.width, depth: annex.depth, height: annex.height, frontOpenings: annexOpen });
  addWindow(builder, { x: annex.x - 0.18, y: 1.05, surfaceZ: annexFront, openingWidth: 0.9, openingHeight: 0.86 });
  addRoof(builder, { centerX: annex.x, centerZ: annex.z, eaveY: annex.height, peakY: 2.83, bodyWidth: annex.width, bodyDepth: annex.depth, overhangX: 0.18, overhangZ: 0.18, material: 'clay' });
  addChimney(builder, { x: 1.22, z: -0.65, baseY: 4.55, height: 1.48, width: 0.53, depth: 0.58 });
}

function createCottage(builder) {
  const width = 3.58;
  const depth = 2.92;
  const height = 2.1;
  const front = depth / 2;
  const openings = [
    { offset: -1.12, y: 1.18, width: 0.88, height: 0.92 },
    { offset: -0.08, y: 1.16, width: 0.82, height: 0.92 },
    { offset: 1.12, y: 0.74, width: 0.76, height: 1.42 },
  ];
  addMasonry(builder, { centerX: 0, centerZ: 0, width, depth, height, frontOpenings: openings });
  addWindow(builder, { x: -1.12, y: 1.18, surfaceZ: front, openingWidth: 0.88, openingHeight: 0.92 });
  addWindow(builder, { x: -0.08, y: 1.16, surfaceZ: front, openingWidth: 0.82, openingHeight: 0.92 });
  addDoor(builder, { x: 1.12, y: 0.74, surfaceZ: front, width: 0.76, height: 1.42 });
  const peak = 3.48;
  addTimberGable(builder, { width, eaveY: height, peakY: peak, z: front + 0.01, color: 0x514231 });
  addRoof(builder, { eaveY: height, peakY: peak, bodyWidth: width, bodyDepth: depth, overhangX: 0.25, overhangZ: 0.2, material: 'clay' });

  const leanTo = { x: 1.65, z: -0.05, width: 1.48, depth: 2.02, height: 1.45 };
  addMasonry(builder, { centerX: leanTo.x, centerZ: leanTo.z, width: leanTo.width, depth: leanTo.depth, height: leanTo.height });
  addRoof(builder, { centerX: leanTo.x, centerZ: leanTo.z, eaveY: leanTo.height, peakY: 2.16, bodyWidth: leanTo.width, bodyDepth: leanTo.depth, overhangX: 0.16, overhangZ: 0.14, material: 'slate' });
  addChimney(builder, { x: -0.95, z: -0.62, baseY: 2.65, height: 1.18, width: 0.48, depth: 0.48 });
}

function createTimber(builder) {
  const width = 3.82;
  const depth = 3.1;
  const foundationHeight = 0.62;
  const wallHeight = 2.12;
  const front = depth / 2;
  addMasonry(builder, { centerX: 0, centerZ: 0, width, depth, height: foundationHeight });
  builder.add('plaster', [0, foundationHeight + wallHeight / 2, 0], [width, wallHeight, depth], [0, 0, 0], 0xb2a78a);
  const upperFront = front + 0.045;
  const frameColor = 0x473a2a;
  for (const x of [-width / 2 + 0.06, -1.22, 0, 1.22, width / 2 - 0.06]) {
    builder.add('darkWood', [x, foundationHeight + wallHeight / 2, upperFront], [0.15, wallHeight + 0.1, 0.14], [0, 0, 0], frameColor);
  }
  for (const y of [foundationHeight + 0.1, foundationHeight + wallHeight - 0.08]) {
    builder.add('darkWood', [0, y, upperFront], [width + 0.08, 0.16, 0.15], [0, 0, 0], frameColor);
  }
  builder.addBeamBetween('wood', -width / 2 + 0.12, foundationHeight + 0.18, -0.68, foundationHeight + 0.74, upperFront + 0.03, 0.105, 0.13, 0x71583a);
  builder.addBeamBetween('wood', width / 2 - 0.12, foundationHeight + 0.18, 0.68, foundationHeight + 0.74, upperFront + 0.03, 0.105, 0.13, 0x71583a);
  for (let i = 0; i < 5; i++) {
    const x = -width / 2 + 0.45 + i * 0.73;
    if (Math.abs(x) < 0.48) continue;
    builder.add('wood', [x, foundationHeight + wallHeight / 2, upperFront + 0.045], [0.045, wallHeight - 0.35, 0.045], [0, 0, 0], sample(builder.rng, [0x917955, 0x806d4e, 0x9a8058]));
  }
  const openings = [
    { offset: -1.12, y: 1.73, width: 0.9, height: 0.91 },
    { offset: 1.12, y: 1.73, width: 0.9, height: 0.91 },
  ];
  for (const opening of openings) addWindow(builder, { x: opening.offset, y: opening.y, surfaceZ: upperFront, openingWidth: opening.width, openingHeight: opening.height, sillKind: 'wood' });
  addDoor(builder, { x: 0, y: 0.74, surfaceZ: front, width: 0.88, height: 1.42 });
  const peak = 4.26;
  addTimberGable(builder, { width, eaveY: foundationHeight + wallHeight, peakY: peak, z: front + 0.015, color: frameColor });
  addRoof(builder, { eaveY: foundationHeight + wallHeight, peakY: peak, bodyWidth: width, bodyDepth: depth, overhangX: 0.3, overhangZ: 0.22, material: 'slate' });
  addChimney(builder, { x: 1.1, z: -0.62, baseY: 3.35, height: 1.34, width: 0.49, depth: 0.52 });
}

export { HOUSE_BOUNDS };

/** Create a self-contained, root-at-grade house; its entrance faces +Z. */
export function createHouse({ variant = 'stoneTall', seed = 1 } = {}) {
  if (!Object.hasOwn(HOUSE_BOUNDS, variant)) {
    throw new RangeError(`Unknown house variant: ${variant}`);
  }
  const builder = new HouseBuilder(seed);
  if (variant === 'stoneTall') createStoneTall(builder);
  else if (variant === 'cottage') createCottage(builder);
  else createTimber(builder);
  const house = builder.finish();
  house.name = `house-${variant}`;
  house.userData.variant = variant;
  house.userData.seed = seed;
  return house;
}
