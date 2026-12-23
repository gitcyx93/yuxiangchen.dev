import * as THREE from 'three';

const WORLD_SIZE = 40;
const HALF_WORLD = WORLD_SIZE / 2;
const DEFAULT_EXCLUSIONS = [
  { x: -2, z: -4, halfWidth: 3.2, halfDepth: 2.8 },
  { x: -7, z: 2, halfWidth: 2.6, halfDepth: 2.3 },
  { x: 5, z: -2, halfWidth: 2.8, halfDepth: 2.5 },
  { x: 7, z: 5, halfWidth: 2.5, halfDepth: 2.2 },
];
const UP = new THREE.Vector3(0, 1, 0);

export function heightAt(x, z) {
  return 0.16 * Math.sin(x * 0.25) * Math.cos(z * 0.22) + 0.05 * Math.sin(z * 0.8);
}

function seededRandom(seed) {
  let state = (Number.isFinite(seed) ? Math.trunc(seed) : 1) >>> 0;
  if (state === 0) state = 0x6d2b79f5;
  return () => {
    state += 0x6d2b79f5;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function normalizeExclusions(exclusions) {
  if (!Array.isArray(exclusions)) throw new TypeError('exclusions must be an array');
  return exclusions.map((entry, index) => {
    if (!entry || !Number.isFinite(entry.x) || !Number.isFinite(entry.z) ||
        !Number.isFinite(entry.halfWidth) || !Number.isFinite(entry.halfDepth)) {
      throw new TypeError(`exclusions[${index}] must contain finite x, z, halfWidth and halfDepth`);
    }
    return {
      x: entry.x,
      z: entry.z,
      halfWidth: Math.max(0, entry.halfWidth),
      halfDepth: Math.max(0, entry.halfDepth),
    };
  });
}

function smoothstep(a, b, value) {
  const t = THREE.MathUtils.clamp((value - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

export function pathCenterAt(z, exclusions) {
  let center = Math.sin(z * 0.22) * 1.8 + 1.0;
  for (const exclusion of exclusions) {
    const dz = Math.abs(z - exclusion.z);
    const fullWidth = exclusion.halfDepth + 0.24;
    const influence = 2.5;
    let weight = 1 - smoothstep(fullWidth, fullWidth + influence, dz);
    if (weight <= 0) continue;
    const clearance = exclusion.halfWidth + 1.28;
    if (Math.abs(center - exclusion.x) >= clearance) continue;
    const side = center < exclusion.x ? -1 : 1;
    const target = exclusion.x + side * clearance;
    center += (target - center) * weight;
  }
  return center;
}

function roadHalfWidth(z) {
  return 0.93 + 0.075 * Math.sin(z * 1.67) + 0.045 * Math.sin(z * 3.3 + 0.7);
}

function roadDistance(x, z, exclusions) {
  const center = pathCenterAt(z, exclusions);
  const sideWobble = 0.045 * Math.sin(z * 2.25 + x * 1.45) + 0.025 * Math.sin(x * 3.7);
  return Math.abs(x - center + sideWobble);
}

function inExclusion(x, z, exclusions, margin = 0) {
  return exclusions.some((e) => Math.abs(x - e.x) <= e.halfWidth + margin &&
    Math.abs(z - e.z) <= e.halfDepth + margin);
}

function isInBounds(x, z, margin = 0.25) {
  return x >= -HALF_WORLD + margin && x <= HALF_WORLD - margin &&
    z >= -HALF_WORLD + margin && z <= HALF_WORLD - margin;
}

function canPlace(x, z, exclusions, { roadMargin = 0.45, exclusionMargin = 0.12 } = {}) {
  return isInBounds(x, z) && !inExclusion(x, z, exclusions, exclusionMargin) &&
    roadDistance(x, z, exclusions) > roadHalfWidth(z) + roadMargin;
}

function makeGroundTexture() {
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const context = canvas.getContext('2d');
  if (!context) return null;
  const image = context.createImageData(canvas.width, canvas.height);
  let state = 0x4d454144;
  for (let i = 0; i < image.data.length; i += 4) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const grain = 239 + (state >>> 25);
    image.data[i] = grain;
    image.data[i + 1] = grain;
    image.data[i + 2] = grain;
    image.data[i + 3] = 255;
  }
  context.putImageData(image, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.anisotropy = 4;
  return texture;
}

function createGround(exclusions) {
  const segments = 120;
  const positions = [];
  const colors = [];
  const uvs = [];
  const indices = [];
  const grassA = new THREE.Color('#78924f');
  const grassB = new THREE.Color('#6e8846');
  const road = new THREE.Color('#937752');
  const roadEdge = new THREE.Color('#927d55');

  for (let iz = 0; iz <= segments; iz += 1) {
    const z = -HALF_WORLD + WORLD_SIZE * iz / segments;
    for (let ix = 0; ix <= segments; ix += 1) {
      const x = -HALF_WORLD + WORLD_SIZE * ix / segments;
      positions.push(x, heightAt(x, z), z);
      uvs.push(ix / segments, iz / segments);
      const patch = 0.5 + 0.22 * Math.sin(x * 0.51 + Math.sin(z * 0.21)) +
        0.18 * Math.cos(z * 0.39 - x * 0.14);
      const meadow = grassA.clone().lerp(grassB, THREE.MathUtils.clamp(patch, 0, 1));
      const d = roadDistance(x, z, exclusions);
      const w = roadHalfWidth(z);
      const blend = inExclusion(x, z, exclusions) ? 0 : 1 - smoothstep(w - 0.11, w + 0.52, d);
      const edgeTone = road.clone().lerp(roadEdge, smoothstep(w - 0.2, w + 0.35, d));
      meadow.lerp(edgeTone, blend);
      const patchNoise = 0.975 + 0.035 * (0.5 + 0.5 * Math.sin(x * 2.4 + z * 1.8));
      colors.push(meadow.r * patchNoise, meadow.g * patchNoise, meadow.b * patchNoise);
    }
  }

  for (let iz = 0; iz < segments; iz += 1) {
    for (let ix = 0; ix < segments; ix += 1) {
      const a = iz * (segments + 1) + ix;
      const b = a + 1;
      const c = a + segments + 1;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();

  const texture = makeGroundTexture();
  const materialOptions = {
    color: 0xffffff,
    vertexColors: true,
    roughness: 1,
    metalness: 0,
  };
  if (texture) materialOptions.map = texture;
  const material = new THREE.MeshStandardMaterial(materialOptions);
  const ground = new THREE.Mesh(geometry, material);
  ground.name = 'meadow-ground-and-curving-dirt-track';
  ground.receiveShadow = true;
  ground.userData.meadowKind = 'ground';
  return ground;
}

function appendBlade(positions, indices, angle, height, width, lean, offsetX, offsetZ) {
  const s = Math.sin(angle);
  const c = Math.cos(angle);
  const base = positions.length / 3;
  const left = (y, lateral, forward) => [
    offsetX + c * lateral + s * forward,
    y,
    offsetZ - s * lateral + c * forward,
  ];
  const points = [
    left(0, -width * 0.5, 0),
    left(0, width * 0.5, 0),
    left(height * 0.52, -width * 0.22 + lean * 0.35, lean * 0.2),
    left(height * 0.52, width * 0.22 + lean * 0.35, lean * 0.2),
    left(height, lean, lean * 0.55),
  ];
  for (const p of points) positions.push(...p);
  indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2,
    base + 2, base + 3, base + 4);
}

function geometryFromArrays(positions, indices, name) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  geometry.name = name;
  return geometry;
}

function createGrassTuft({ blades, minHeight, maxHeight, minWidth, maxWidth, label }) {
  const positions = [];
  const indices = [];
  const random = seededRandom(label.length * 257 + blades * 13 + Math.round(maxHeight * 1000));
  for (let i = 0; i < blades; i += 1) {
    appendBlade(positions, indices, random() * Math.PI * 2,
      minHeight + random() * (maxHeight - minHeight),
      minWidth + random() * (maxWidth - minWidth),
      (random() - 0.5) * maxHeight * 0.5,
      (random() - 0.5) * 0.085, (random() - 0.5) * 0.085);
  }
  const geometry = geometryFromArrays(positions, indices, label);
  const shading = []; for (let i = 0; i < positions.length / 3; i++) { const k = .38 + .62 * Math.min(1, positions[i * 3 + 1] / maxHeight); shading.push(k, k, k); }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(shading, 3));
  return geometry;
}

function createLeafGeometry() {
  const positions = [0,0,0,-.22,.20,0,-.36,.50,.015,-.24,.78,0,0,1,0,.24,.78,0,.36,.50,.015,.22,.20,0,0,.49,.06];
  const indices = [0,1,8,1,2,8,2,3,8,3,4,8,4,5,8,5,6,8,6,7,8,7,0,8];
  return geometryFromArrays(positions, indices, 'pointed-broadleaf-leaf');
}

function createFlowerGeometry(petalHex = '#fff8e8') {
  const positions = [];
  const colors = [];
  const indices = [];
  const green = new THREE.Color('#64883d');
  const petal = new THREE.Color(petalHex);
  const gold = new THREE.Color('#e5b746');
  const addVertex = (p, color) => {
    positions.push(...p);
    colors.push(color.r, color.g, color.b);
  };
  const base = 0;
  addVertex([0, 0, 0], green); addVertex([0, 0.095, 0], green);
  addVertex([-0.012, 0.04, 0], green); addVertex([0.012, 0.04, 0], green);
  indices.push(base, base + 1, base + 2, base + 2, base + 1, base + 3);
  for (let i = 0; i < 2; i += 1) {
    const side = i === 0 ? -1 : 1;
    const start = positions.length / 3;
    addVertex([side * 0.004, 0.035, 0], green);
    addVertex([side * 0.043, 0.055, 0.008], green);
    addVertex([side * 0.018, 0.066, 0.028], green);
    indices.push(start, start + 1, start + 2);
  }
  const headY = 0.098;
  for (let i = 0; i < 5; i += 1) {
    const angle = (i / 5) * Math.PI * 2;
    const start = positions.length / 3;
    const cx = Math.cos(angle) * 0.035;
    const cz = Math.sin(angle) * 0.035;
    addVertex([0, headY, 0], petal);
    addVertex([cx - Math.sin(angle) * 0.017, headY + 0.002, cz + Math.cos(angle) * 0.017], petal);
    addVertex([cx + Math.cos(angle) * 0.025, headY + 0.003, cz + Math.sin(angle) * 0.025], petal);
    addVertex([cx + Math.sin(angle) * 0.017, headY + 0.002, cz - Math.cos(angle) * 0.017], petal);
    indices.push(start, start + 1, start + 2, start, start + 2, start + 3);
  }
  const center = positions.length / 3;
  addVertex([0, headY + 0.006, 0], gold);
  for (let i = 0; i < 5; i += 1) {
    const a0 = i * Math.PI * 2 / 5;
    const a1 = (i + 1) * Math.PI * 2 / 5;
    const v0 = positions.length / 3;
    addVertex([Math.cos(a0) * 0.011, headY + 0.006, Math.sin(a0) * 0.011], gold);
    const v1 = positions.length / 3;
    addVertex([Math.cos(a1) * 0.011, headY + 0.006, Math.sin(a1) * 0.011], gold);
    indices.push(center, v0, v1);
  }
  const geometry = geometryFromArrays(positions, indices, 'small-five-petal-wildflower');
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return geometry;
}

function createStoneGeometry(random) {
  const geometry = new THREE.IcosahedronGeometry(0.5, 1);
  const position = geometry.getAttribute('position');
  for (let i = 0; i < position.count; i += 1) {
    const length = Math.hypot(position.getX(i), position.getY(i), position.getZ(i)) || 1;
    const variation = 0.84 + random() * 0.28;
    position.setXYZ(i,
      position.getX(i) / length * 0.5 * variation,
      position.getY(i) / length * 0.5 * (0.84 + random() * 0.19),
      position.getZ(i) / length * 0.5 * variation);
  }
  position.needsUpdate = true;
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  geometry.name = 'hand-roughened-meadow-stone';
  return geometry;
}

function makeBatch(group, name, geometry, material, entries, { castShadow = false, receiveShadow = false } = {}) {
  if (entries.length === 0) return null;
  const mesh = new THREE.InstancedMesh(geometry, material, entries.length);
  mesh.name = name;
  mesh.userData.meadowKind = name;
  mesh.castShadow = castShadow;
  mesh.receiveShadow = receiveShadow;
  mesh.instanceMatrix.setUsage(THREE.StaticDrawUsage);
  const matrix = new THREE.Matrix4();
  for (let i = 0; i < entries.length; i += 1) {
    matrix.compose(entries[i].position, entries[i].quaternion, entries[i].scale);
    mesh.setMatrixAt(i, matrix);
    if (entries[i].color) mesh.setColorAt(i, entries[i].color);
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.computeBoundingSphere();
  group.add(mesh);
  return mesh;
}

function addEntry(entries, x, z, yOffset, scale, random, color = null, rotationY = null) {
  const position = new THREE.Vector3(x, heightAt(x, z) + yOffset, z);
  const quaternion = new THREE.Quaternion().setFromAxisAngle(UP, rotationY ?? random() * Math.PI * 2);
  const scalar = typeof scale === 'number' ? new THREE.Vector3(scale, scale, scale) : scale;
  entries.push({ position, quaternion, scale: scalar, color });
}

function placeAtGrassCell(x, z, exclusions, random, { roadMargin = -0.05, exclusionMargin = 0 } = {}) {
  if (!isInBounds(x, z, 0.14) || inExclusion(x, z, exclusions, exclusionMargin)) return false;
  const edge = roadDistance(x, z, exclusions) - roadHalfWidth(z) - roadMargin;
  const border = 1 - smoothstep(17.8, 19.7, Math.max(Math.abs(x), Math.abs(z)));
  return random() < smoothstep(-0.24, 0.52, edge) * border;
}

function makePatchCenters(random, exclusions, spacing, filterRoad = true) {
  const centers = [];
  for (let z = -18.3; z <= 18.3; z += spacing) {
    for (let x = -18.3; x <= 18.3; x += spacing) {
      const px = x + (random() - 0.5) * spacing * 0.72;
      const pz = z + (random() - 0.5) * spacing * 0.72;
      if (!isInBounds(px, pz, 1.2) || inExclusion(px, pz, exclusions, 0.5)) continue;
      if (filterRoad && roadDistance(px, pz, exclusions) < roadHalfWidth(pz) + 1.65) continue;
      centers.push({ x: px, z: pz });
    }
  }
  return centers;
}

function createMossMesh(group, centers) {
  const positions = [];
  const colors = [];
  const indices = [];
  const baseColor = new THREE.Color('#536e38');
  for (const patch of centers) {
    const { x, z, radiusX, radiusZ, seed } = patch;
    const centerIndex = positions.length / 3;
    positions.push(x, heightAt(x, z) + 0.012, z);
    const colorCenter = baseColor.clone().multiplyScalar(0.88 + (seed % 10) * 0.014);
    colors.push(colorCenter.r, colorCenter.g, colorCenter.b);
    const steps = 16;
    for (let i = 0; i < steps; i += 1) {
      const angle = i * Math.PI * 2 / steps;
      const edge = 0.78 + 0.22 * Math.sin(angle * 3 + seed);
      const px = x + Math.cos(angle) * radiusX * edge;
      const pz = z + Math.sin(angle) * radiusZ * edge;
      positions.push(px, heightAt(px, pz) + 0.012, pz);
      const tone = baseColor.clone().multiplyScalar(0.78 + 0.22 * Math.sin(angle * 2 + seed));
      colors.push(tone.r, tone.g, tone.b);
      const next = centerIndex + 1 + ((i + 1) % steps);
      indices.push(centerIndex, centerIndex + 1 + i, next);
    }
  }
  if (positions.length === 0) return null;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({
    color: 0xffffff, vertexColors: true, roughness: 1, side: THREE.DoubleSide,
  }));
  mesh.name = 'subtle-mossy-understory-patches';
  mesh.userData.meadowKind = 'moss-patches';
  mesh.receiveShadow = true;
  group.add(mesh);
  return mesh;
}

function createMushroomCapGeometry() {
  const geometry = new THREE.SphereGeometry(1, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2);
  geometry.name = 'small-mushroom-cap';
  return geometry;
}

function addUprightEntry(entries, x, z, yOffset, scale, random, color, direction = null) {
  const position = new THREE.Vector3(x, heightAt(x, z) + yOffset, z);
  const quaternion = direction ? new THREE.Quaternion().setFromUnitVectors(UP, direction.clone().normalize()) :
    new THREE.Quaternion().setFromAxisAngle(UP, random() * Math.PI * 2);
  const scalar = typeof scale === 'number' ? new THREE.Vector3(scale, scale, scale) : scale;
  entries.push({ position, quaternion, scale: scalar, color });
}

export function createMeadow(options = {}) {
  const seed = options.seed ?? 1;
  const exclusions = normalizeExclusions(options.exclusions === undefined ? DEFAULT_EXCLUSIONS : options.exclusions);
  const random = seededRandom(seed);
  const group = new THREE.Group();
  group.name = 'procedural-continuous-meadow';
  group.userData.worldSize = WORLD_SIZE;
  group.userData.seed = seed;
  group.userData.exclusions = exclusions.map((e) => ({ ...e }));
  group.add(createGround(exclusions));

  const grassGeometry = createGrassTuft({ blades: 10, minHeight: 0.08, maxHeight: 0.22,
    minWidth: 0.008, maxWidth: 0.018, label: 'dense-low-grass-carpet' });
  const lowGrass = [];
  const step = 0.14;
  for (let z = -19.55; z <= 19.55; z += step) {
    for (let x = -19.55; x <= 19.55; x += step) {
      const px = x + (random() - 0.5) * step * 0.76;
      const pz = z + (random() - 0.5) * step * 0.76;
      if (!placeAtGrassCell(px, pz, exclusions, random, { roadMargin: -0.045, exclusionMargin: 0.1 })) continue;
      const tint = new THREE.Color().setHSL(0.245 + random() * 0.035, 0.40 + random() * 0.15, 0.24 + random() * 0.10);
      addEntry(lowGrass, px, pz, 0.005, {
        x: 0.72 + random() * 0.62,
        y: (0.75 + random() * 0.85) * (0.35 + 0.65 * smoothstep(-0.2, 0.65, roadDistance(px, pz, exclusions) - roadHalfWidth(pz))),
        z: 0.72 + random() * 0.62,
      }, random, tint);
    }
  }
  const grassMaterial = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.95, side: THREE.DoubleSide });
  makeBatch(group, 'continuous-short-grass-tufts', grassGeometry, grassMaterial, lowGrass, { receiveShadow: true });

  const patchCenters = makePatchCenters(random, exclusions, 4.3);
  const mediumGrassGeometry = createGrassTuft({ blades: 6, minHeight: 0.28, maxHeight: 0.58,
    minWidth: 0.014, maxWidth: 0.032, label: 'mid-height-grass-clumps' });
  const mediumGrass = [];
  const shrubCenters = [];
  const fernCenters = [];
  const rockCenters = [];
  const mossPatches = [];
  for (const patch of patchCenters) {
    const shrubsHere = 1 + Math.floor(random() * 3);
    for (let i = 0; i < shrubsHere; i += 1) {
      const angle = random() * Math.PI * 2;
      const radius = random() * 1.55;
      const x = patch.x + Math.cos(angle) * radius;
      const z = patch.z + Math.sin(angle) * radius;
      if (!canPlace(x, z, exclusions, { roadMargin: 1.1, exclusionMargin: 1.2 })) continue;
      shrubCenters.push({ x, z, scale: 0.72 + random() * 0.52, colorSeed: random() });
      const moss = random() < 0.62;
      if (moss) mossPatches.push({ x, z, radiusX: 0.34 + random() * 0.28,
        radiusZ: 0.32 + random() * 0.28, seed: Math.floor(random() * 20) });
    }
    if (random() < 0.66) {
      const count = 1 + Math.floor(random() * 3);
      for (let i = 0; i < count; i += 1) {
        const angle = random() * Math.PI * 2;
        const radius = random() * 1.45;
        const x = patch.x + Math.cos(angle) * radius;
        const z = patch.z + Math.sin(angle) * radius;
        if (canPlace(x, z, exclusions, { roadMargin: 0.82, exclusionMargin: 0.92 })) fernCenters.push({ x, z });
      }
    }
    if (random() < 0.82) {
      const count = 2 + Math.floor(random() * 4);
      for (let i = 0; i < count; i += 1) {
        const angle = random() * Math.PI * 2;
        const radius = random() * 1.75;
        const x = patch.x + Math.cos(angle) * radius;
        const z = patch.z + Math.sin(angle) * radius;
        if (canPlace(x, z, exclusions, { roadMargin: 0.28, exclusionMargin: 0.15 })) rockCenters.push({ x, z });
      }
    }
    for (let i = 0; i < 90; i += 1) {
      const angle = random() * Math.PI * 2;
      const radius = random() * 2.55;
      const x = patch.x + Math.cos(angle) * radius;
      const z = patch.z + Math.sin(angle) * radius;
      if (!canPlace(x, z, exclusions, { roadMargin: 0.2, exclusionMargin: 0.2 })) continue;
      if (random() < 0.25) continue;
      addEntry(mediumGrass, x, z, 0.006, {
        x: 0.72 + random() * 0.58,
        y: 0.7 + random() * 0.8,
        z: 0.72 + random() * 0.58,
      }, random, new THREE.Color().setHSL(0.22 + random() * 0.055, 0.32 + random() * 0.15, 0.29 + random() * 0.12));
    }
  }
  makeBatch(group, 'mid-height-grass-clumps', mediumGrassGeometry, grassMaterial, mediumGrass, { receiveShadow: true });

  const leafGeometry = createLeafGeometry();
  const shrubLeafEntries = [];
  const shrubStemEntries = [];
  const branchGeometry = new THREE.CylinderGeometry(0.008, 0.016, 1, 5);
  branchGeometry.name = 'fine-woody-stem';
  const greenPalette = ['#355c32', '#47713a', '#587d40', '#6b8846'];
  const shrubLeafColors = greenPalette.map((hex) => new THREE.Color(hex));
  for (const shrub of shrubCenters) {
    const scale = shrub.scale;
    const branches = 7 + Math.floor(random() * 4);
    for (let branch = 0; branch < branches; branch += 1) {
      const angle = (branch / branches) * Math.PI * 2 + (random() - 0.5) * 0.45;
      const length = (0.35 + random() * 0.42) * scale;
      const lean = 0.18 + random() * 0.25;
      const top = new THREE.Vector3(Math.cos(angle) * length, 0.38 * scale + random() * 0.2,
        Math.sin(angle) * length);
      const base = new THREE.Vector3(0, 0.08, 0);
      const delta = top.clone().sub(base);
      const stemPosition = new THREE.Vector3(shrub.x, heightAt(shrub.x, shrub.z), shrub.z).add(base.clone().add(top).multiplyScalar(0.5));
      const stemDirection = delta.clone().normalize();
      shrubStemEntries.push({ position: stemPosition, quaternion: new THREE.Quaternion().setFromUnitVectors(UP, stemDirection),
        scale: new THREE.Vector3(1, delta.length(), 1), color: new THREE.Color('#57442b') });
      const leavesPerBranch = 18 + Math.floor(random() * 10);
      for (let leaf = 0; leaf < leavesPerBranch; leaf += 1) {
        const t = 0.22 + (leaf / leavesPerBranch) * 0.82;
        const side = random() < 0.5 ? -1 : 1;
        const lx = shrub.x + top.x * t + Math.cos(angle + side * 1.05) * 0.12 * scale;
        const lz = shrub.z + top.z * t + Math.sin(angle + side * 1.05) * 0.12 * scale;
        const ly = heightAt(lx, lz) + top.y * t + 0.1 * scale;
        const outward = new THREE.Vector3(Math.cos(angle + side * 0.85),
          (random() - 0.35) * 0.65, Math.sin(angle + side * 0.85)).normalize();
        const quaternion = new THREE.Quaternion().setFromUnitVectors(UP, outward);
        quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(UP, random() * Math.PI * 2));
        const tint = shrubLeafColors[Math.floor(random() * shrubLeafColors.length)].clone();
        const leafScale = 0.10 + random() * 0.10;
        shrubLeafEntries.push({ position: new THREE.Vector3(lx, ly, lz), quaternion,
          scale: new THREE.Vector3(0.16 + random() * 0.08, leafScale, 0.14 + random() * 0.08), color: tint });
      }
    }
    if (random() < 0.32) {
      shrub.flowering = true;
    }
  }
  const shrubLeafMaterial = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, side: THREE.DoubleSide });
  const shrubStemMaterial = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1 });
  makeBatch(group, 'distinct-pointed-shrub-leaves', leafGeometry, shrubLeafMaterial, shrubLeafEntries, { castShadow: true, receiveShadow: true });
  makeBatch(group, 'woody-sprays-inside-shrubs', branchGeometry, shrubStemMaterial, shrubStemEntries, { castShadow: true });

  const fernLeafEntries = [];
  const fernStemEntries = [];
  const fernRachis = new THREE.CylinderGeometry(0.006, 0.012, 1, 4);
  fernRachis.name = 'arching-fern-rib';
  const fernPalette = ['#42693a', '#527a40', '#638644'];
  const fernColors = fernPalette.map((hex) => new THREE.Color(hex));
  for (const fern of fernCenters) {
    const frondCount = 6 + Math.floor(random() * 3);
    for (let frond = 0; frond < frondCount; frond += 1) {
      const angle = frond / frondCount * Math.PI * 2 + random() * 0.25;
      const length = 0.48 + random() * 0.27;
      const direction = new THREE.Vector3(Math.cos(angle), 0, Math.sin(angle));
      const end = new THREE.Vector3(fern.x + direction.x * length, heightAt(fern.x, fern.z) + 0.28 + random() * 0.12,
        fern.z + direction.z * length);
      const start = new THREE.Vector3(fern.x, heightAt(fern.x, fern.z) + 0.035, fern.z);
      const delta = end.clone().sub(start);
      fernStemEntries.push({ position: start.clone().add(end).multiplyScalar(0.5),
        quaternion: new THREE.Quaternion().setFromUnitVectors(UP, delta.clone().normalize()),
        scale: new THREE.Vector3(1, delta.length(), 1), color: new THREE.Color('#3d6238') });
      const tangent = new THREE.Vector3(-direction.z, 0, direction.x);
      for (let row = 1; row <= 8; row += 1) {
        const t = row / 9;
        const reach = Math.sin(t * Math.PI) * (0.12 + random() * 0.05);
        const centerX = fern.x + direction.x * length * t;
        const centerZ = fern.z + direction.z * length * t;
        const centerY = heightAt(centerX, centerZ) + 0.035 + 0.24 * Math.sin(t * Math.PI * 0.76);
        for (const side of [-1, 1]) {
          const lx = centerX + tangent.x * reach * side;
          const lz = centerZ + tangent.z * reach * side;
          const leafDirection = new THREE.Vector3(direction.x * 0.62 + tangent.x * side * 0.55,
            0.18 + random() * 0.16, direction.z * 0.62 + tangent.z * side * 0.55).normalize();
          fernLeafEntries.push({ position: new THREE.Vector3(lx, centerY, lz),
            quaternion: new THREE.Quaternion().setFromUnitVectors(UP, leafDirection),
            scale: new THREE.Vector3(0.11 + random() * 0.04, 0.15 + random() * 0.08, 0.11),
            color: fernColors[Math.floor(random() * fernColors.length)] });
        }
      }
    }
  }
  makeBatch(group, 'pinnate-fern-leaflets', leafGeometry, shrubLeafMaterial, fernLeafEntries, { castShadow: true, receiveShadow: true });
  makeBatch(group, 'arching-fern-ribs', fernRachis, shrubStemMaterial, fernStemEntries, { castShadow: true });

  const whiteFlowerGeometry = createFlowerGeometry();
  const purpleFlowerGeometry = createFlowerGeometry('#b79ace');
  const whiteFlowerMaterial = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true,
    roughness: 0.8, side: THREE.DoubleSide });
  const purpleFlowerMaterial = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true,
    roughness: 0.8, side: THREE.DoubleSide });
  const whiteFlowers = [];
  const purpleFlowers = [];
  const flowerCenters = makePatchCenters(random, exclusions, 3.0, false);
  for (const patch of flowerCenters) {
    const laneDistance = roadDistance(patch.x, patch.z, exclusions);
    if (laneDistance < roadHalfWidth(patch.z) + 0.38 || inExclusion(patch.x, patch.z, exclusions, 0.15)) continue;
    const kind = random();
    if (kind < 0.18) continue;
    const count = kind < 0.69 ? 36 + Math.floor(random() * 48) : 18 + Math.floor(random() * 25);
    for (let i = 0; i < count; i += 1) {
      const angle = random() * Math.PI * 2;
      const radius = Math.sqrt(random()) * (kind < 0.69 ? 1.05 : 0.64);
      const x = patch.x + Math.cos(angle) * radius;
      const z = patch.z + Math.sin(angle) * radius;
      if (!canPlace(x, z, exclusions, { roadMargin: 0.36, exclusionMargin: 0.08 })) continue;
      const scale = 0.55 + random() * 0.82;
      addEntry(kind < 0.69 ? whiteFlowers : purpleFlowers, x, z, 0.008,
        new THREE.Vector3(scale, scale, scale), random);
    }
  }
  makeBatch(group, 'small-white-wildflowers-in-patches', whiteFlowerGeometry, whiteFlowerMaterial, whiteFlowers, { receiveShadow: true });
  makeBatch(group, 'violet-wildflowers-in-patches', purpleFlowerGeometry, purpleFlowerMaterial, purpleFlowers, { receiveShadow: true });

  const stoneRandom = seededRandom((Number.isFinite(seed) ? Math.trunc(seed) : 1) ^ 0x52a71);
  const stoneGeometry = createStoneGeometry(stoneRandom);
  const stonePalette = ['#88877b', '#a09985', '#756f64', '#b0a78d'].map((hex) => new THREE.Color(hex));
  const stones = [];
  for (const center of rockCenters) {
    const count = 1 + Math.floor(random() * 3);
    for (let i = 0; i < count; i += 1) {
      const angle = random() * Math.PI * 2;
      const radius = random() * 0.5;
      const x = center.x + Math.cos(angle) * radius;
      const z = center.z + Math.sin(angle) * radius;
      if (!canPlace(x, z, exclusions, { roadMargin: 0.42, exclusionMargin: 0.42 })) continue;
      const width = 0.22 + random() * 0.36;
      const color = stonePalette[Math.floor(random() * stonePalette.length)].clone();
      const position = new THREE.Vector3(x, heightAt(x, z) + width * 0.37, z);
      const quaternion = new THREE.Quaternion().setFromAxisAngle(UP, random() * Math.PI * 2);
      stones.push({ position, quaternion, scale: new THREE.Vector3(width * (0.8 + random() * 0.5),
        width * (0.55 + random() * 0.35), width * (0.8 + random() * 0.45)), color });
    }
  }
  const stoneMaterial = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, flatShading: true });
  makeBatch(group, 'scattered-rough-stones', stoneGeometry, stoneMaterial, stones, { castShadow: true, receiveShadow: true });

  const mossCenters = mossPatches.concat(rockCenters.filter((_, i) => i % 5 === 0).map(({ x, z }, i) => ({
    x, z, radiusX: 0.22 + (i % 3) * 0.05, radiusZ: 0.19 + (i % 2) * 0.06, seed: i + 3,
  })));
  createMossMesh(group, mossCenters);

  const mushroomCaps = [];
  const mushroomStems = [];
  const capGeometry = createMushroomCapGeometry();
  const stemGeometry = new THREE.CylinderGeometry(0.018, 0.025, 0.1, 6);
  stemGeometry.name = 'tiny-mushroom-stem';
  for (const patch of patchCenters) {
    if (random() > 0.2) continue;
    const count = 2 + Math.floor(random() * 3);
    for (let i = 0; i < count; i += 1) {
      const x = patch.x + (random() - 0.5) * 0.8;
      const z = patch.z + (random() - 0.5) * 0.8;
      if (!canPlace(x, z, exclusions, { roadMargin: 0.55, exclusionMargin: 0.25 })) continue;
      const size = 0.6 + random() * 0.55;
      addUprightEntry(mushroomStems, x, z, 0.05 * size, new THREE.Vector3(size, size, size), random,
        new THREE.Color('#e8dfc8'));
      addUprightEntry(mushroomCaps, x, z, 0.115 * size, new THREE.Vector3(0.075 * size, 0.047 * size, 0.075 * size), random,
        new THREE.Color(random() < 0.55 ? '#a85539' : '#bd9560'));
    }
  }
  const mushroomStemMaterial = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95 });
  const mushroomCapMaterial = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, flatShading: true });
  makeBatch(group, 'tiny-understory-mushroom-stems', stemGeometry, mushroomStemMaterial, mushroomStems, { castShadow: true });
  makeBatch(group, 'tiny-understory-mushroom-caps', capGeometry, mushroomCapMaterial, mushroomCaps, { castShadow: true });

  let triangleCount = 0;
  let instancedCount = 0;
  let drawCalls = 0;
  group.traverse((object) => {
    if (!object.isMesh) return;
    const geometryTriangles = object.geometry.index ? object.geometry.index.count / 3 :
      object.geometry.getAttribute('position').count / 3;
    const instances = object.isInstancedMesh ? object.count : 1;
    triangleCount += geometryTriangles * instances;
    if (object.isInstancedMesh) instancedCount += object.count;
    if (Array.isArray(object.material)) drawCalls += object.material.length;
    else drawCalls += 1;
  });
  group.userData.meadowStats = {
    triangleCount,
    drawCalls,
    instancedObjects: instancedCount,
    objectCounts: {
      lowGrassTufts: lowGrass.length,
      mediumGrassClumps: mediumGrass.length,
      shrubLeaflets: shrubLeafEntries.length,
      shrubStems: shrubStemEntries.length,
      fernLeaflets: fernLeafEntries.length,
      fernRibs: fernStemEntries.length,
      whiteFlowers: whiteFlowers.length,
      purpleFlowers: purpleFlowers.length,
      stones: stones.length,
      mushrooms: mushroomCaps.length,
      plantClusters: patchCenters.length,
    },
  };
  return group;
}

export const meadowDefaults = Object.freeze({ worldSize: WORLD_SIZE, defaultExclusions: DEFAULT_EXCLUSIONS.map((e) => Object.freeze({ ...e })) });
