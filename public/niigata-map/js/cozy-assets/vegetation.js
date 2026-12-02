import * as THREE from 'three';

const UP = new THREE.Vector3(0, 1, 0);
const LEAF_PALETTE = [0x344d2a, 0x405d30, 0x4e7037, 0x5e8040, 0x718d49, 0x829950];
const BARK_PALETTE = [0x493b2e, 0x594634, 0x68513a, 0x755b40];
const FLOWER_PALETTE = [0xf7f0df, 0xfff8ea, 0xf4e7df, 0xf2d9db, 0xe8d9bd];

class Random {
  constructor(seed) {
    const text = String(seed);
    let state = 2166136261;
    for (let i = 0; i < text.length; i += 1) {
      state ^= text.charCodeAt(i);
      state = Math.imul(state, 16777619);
    }
    this.state = state >>> 0 || 0x6d2b79f5;
  }

  next() {
    let value = (this.state += 0x6d2b79f5);
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  }

  range(min, max) {
    return min + (max - min) * this.next();
  }

  pick(values) {
    return values[Math.floor(this.next() * values.length)];
  }
}

class GeometryBuilder {
  constructor() {
    this.positions = [];
    this.colors = [];
    this.indices = [];
  }

  addVertex(position, color) {
    this.positions.push(position.x, position.y, position.z);
    this.colors.push(color.r, color.g, color.b);
    return this.positions.length / 3 - 1;
  }

  addTriangle(a, b, c) {
    this.indices.push(a, b, c);
  }

  toGeometry() {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    geometry.setIndex(this.indices);
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    return geometry;
  }
}

function colorFrom(hex, multiplier = 1) {
  return new THREE.Color(hex).multiplyScalar(multiplier);
}

function normalizedOr(vector, fallback = UP) {
  return vector.lengthSq() > 1e-10 ? vector.normalize() : fallback.clone();
}

function randomUnit(random) {
  const y = random.range(-1, 1);
  const angle = random.range(0, Math.PI * 2);
  const radius = Math.sqrt(Math.max(0, 1 - y * y));
  return new THREE.Vector3(Math.cos(angle) * radius, y, Math.sin(angle) * radius);
}

function addLeaf(builder, base, direction, length, width, random, palette, shade) {
  const axis = normalizedOr(direction.clone());
  const reference = Math.abs(axis.dot(UP)) > 0.88 ? new THREE.Vector3(0, 0, 1) : UP;
  const side = normalizedOr(new THREE.Vector3().crossVectors(axis, reference), new THREE.Vector3(1, 0, 0));
  const normal = normalizedOr(new THREE.Vector3().crossVectors(side, axis), new THREE.Vector3(0, 0, 1));
  const chosen = colorFrom(random.pick(palette), shade * random.range(0.9, 1.12));
  const stations = [0, 0.28, 0.67, 1];
  const widths = [0, 0.77, 0.68, 0];
  const indices = [];
  const phase = random.range(0, Math.PI * 2);
  const bend = random.range(-0.07, 0.07) * length;
  const leafVertices = [];

  for (let row = 0; row < stations.length; row += 1) {
    const t = stations[row];
    const rowWidth = width * widths[row] * random.range(0.9, 1.1);
    const center = base.clone()
      .addScaledVector(axis, t * length)
      .addScaledVector(side, Math.sin(t * Math.PI) * bend)
      .addScaledVector(normal, Math.sin(t * Math.PI) * length * 0.045);
    for (let column = -1; column <= 1; column += 1) {
      const serration = column === 0 ? 0 : Math.sin(phase + row * 2.4 + column) * width * 0.035;
      const point = center.clone()
        .addScaledVector(side, column * rowWidth + serration)
        .addScaledVector(normal, column === 0 ? length * 0.018 : -length * 0.008);
      const localLight = column === 0 ? 1.16 : (column === -1 ? 0.93 : 1.04);
      const color = chosen.clone().multiplyScalar(localLight * random.range(0.96, 1.04));
      leafVertices.push(builder.addVertex(point, color));
    }
  }

  for (let row = 0; row < stations.length - 1; row += 1) {
    for (let column = 0; column < 2; column += 1) {
      const a = leafVertices[row * 3 + column];
      const b = leafVertices[row * 3 + column + 1];
      const c = leafVertices[(row + 1) * 3 + column];
      const d = leafVertices[(row + 1) * 3 + column + 1];
      builder.addTriangle(a, c, b);
      builder.addTriangle(b, c, d);
    }
  }
}

function addFlower(builder, center, normal, random) {
  const flowerNormal = normalizedOr(normal.clone());
  const tangent = normalizedOr(new THREE.Vector3().crossVectors(flowerNormal, Math.abs(flowerNormal.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : UP));
  const bitangent = normalizedOr(new THREE.Vector3().crossVectors(flowerNormal, tangent));
  const size = random.range(0.050, 0.075);
  const color = colorFrom(random.pick(FLOWER_PALETTE), random.range(0.92, 1.08));
  const centerColor = colorFrom(random.next() < 0.7 ? 0xe6c574 : 0xd7a85c, random.range(0.9, 1.1));

  for (let petal = 0; petal < 5; petal += 1) {
    const angle = petal * (Math.PI * 2 / 5) + random.range(-0.12, 0.12);
    const radial = tangent.clone().multiplyScalar(Math.cos(angle)).addScaledVector(bitangent, Math.sin(angle));
    const cross = normalizedOr(new THREE.Vector3().crossVectors(flowerNormal, radial));
    const petalRoot = center.clone().addScaledVector(flowerNormal, size * 0.1);
    const shoulder = petalRoot.clone().addScaledVector(radial, size * 0.54).addScaledVector(flowerNormal, size * 0.11);
    const tip = petalRoot.clone().addScaledVector(radial, size).addScaledVector(flowerNormal, size * 0.04);
    const left = shoulder.clone().addScaledVector(cross, size * 0.28);
    const right = shoulder.clone().addScaledVector(cross, -size * 0.28);
    const i0 = builder.addVertex(petalRoot, color.clone().multiplyScalar(0.96));
    const i1 = builder.addVertex(left, color.clone().multiplyScalar(1.02));
    const i2 = builder.addVertex(tip, color.clone().multiplyScalar(random.range(0.97, 1.08)));
    const i3 = builder.addVertex(right, color.clone().multiplyScalar(1.04));
    builder.addTriangle(i0, i1, i2);
    builder.addTriangle(i0, i2, i3);
  }

  const centerIndex = builder.addVertex(center.clone().addScaledVector(flowerNormal, size * 0.18), centerColor);
  const centerRing = [];
  for (let i = 0; i < 5; i += 1) {
    const angle = i * Math.PI * 2 / 5;
    const point = center.clone()
      .addScaledVector(tangent, Math.cos(angle) * size * 0.19)
      .addScaledVector(bitangent, Math.sin(angle) * size * 0.19)
      .addScaledVector(flowerNormal, size * 0.16);
    centerRing.push(builder.addVertex(point, centerColor.clone().multiplyScalar(random.range(0.95, 1.05))));
  }
  for (let i = 0; i < centerRing.length; i += 1) {
    builder.addTriangle(centerIndex, centerRing[i], centerRing[(i + 1) % centerRing.length]);
  }
}

function addTube(builder, points, radii, random, palette, sides = 8, clampToGround = false) {
  if (points.length < 2) return;
  const rings = [];
  for (let i = 0; i < points.length; i += 1) {
    const before = points[Math.max(0, i - 1)];
    const after = points[Math.min(points.length - 1, i + 1)];
    const tangent = normalizedOr(after.clone().sub(before));
    const reference = Math.abs(tangent.dot(UP)) > 0.92 ? new THREE.Vector3(1, 0, 0) : UP;
    const axisA = normalizedOr(new THREE.Vector3().crossVectors(tangent, reference), new THREE.Vector3(0, 0, 1));
    const axisB = normalizedOr(new THREE.Vector3().crossVectors(tangent, axisA), new THREE.Vector3(1, 0, 0));
    const ring = [];
    const radius = Math.max(0.008, radii[i]);
    for (let sideIndex = 0; sideIndex < sides; sideIndex += 1) {
      const angle = sideIndex / sides * Math.PI * 2;
      const wobble = 1 + Math.sin(angle * 3 + i * 0.7) * 0.045 + random.range(-0.025, 0.025);
      const point = points[i].clone()
        .addScaledVector(axisA, Math.cos(angle) * radius * wobble)
        .addScaledVector(axisB, Math.sin(angle) * radius * wobble);
      if (clampToGround) point.y = Math.max(0, point.y);
      const bark = colorFrom(random.pick(palette), random.range(0.84, 1.18));
      ring.push(builder.addVertex(point, bark));
    }
    rings.push(ring);
  }
  for (let row = 0; row < rings.length - 1; row += 1) {
    for (let sideIndex = 0; sideIndex < sides; sideIndex += 1) {
      const next = (sideIndex + 1) % sides;
      const a = rings[row][sideIndex];
      const b = rings[row][next];
      const c = rings[row + 1][sideIndex];
      const d = rings[row + 1][next];
      builder.addTriangle(a, b, c);
      builder.addTriangle(b, d, c);
    }
  }
  const start = points[0].clone();
  const end = points[points.length - 1].clone();
  if (clampToGround) {
    start.y = Math.max(0, start.y);
    end.y = Math.max(0, end.y);
  }
  const startCenter = builder.addVertex(start, colorFrom(palette[0]));
  const endCenter = builder.addVertex(end, colorFrom(palette[1]));
  for (let sideIndex = 0; sideIndex < sides; sideIndex += 1) {
    const next = (sideIndex + 1) % sides;
    builder.addTriangle(startCenter, rings[0][next], rings[0][sideIndex]);
    builder.addTriangle(endCenter, rings[rings.length - 1][sideIndex], rings[rings.length - 1][next]);
  }
}

function makeCurvedBranch(start, end, radius, random, barkBuilder, sides = 8) {
  const delta = end.clone().sub(start);
  const length = delta.length();
  if (length < 0.08) return;
  const direction = delta.clone().normalize();
  const reference = Math.abs(direction.dot(UP)) > 0.9 ? new THREE.Vector3(1, 0, 0) : UP;
  const bendAxis = normalizedOr(new THREE.Vector3().crossVectors(direction, reference), new THREE.Vector3(0, 0, 1));
  const bend = random.range(-0.14, 0.14) * Math.min(1, length);
  const control = start.clone().lerp(end, 0.48).addScaledVector(bendAxis, bend).addScaledVector(UP, random.range(-0.08, 0.12));
  const samples = Math.max(4, Math.ceil(length * 3.8));
  const points = [];
  const radii = [];
  for (let i = 0; i <= samples; i += 1) {
    const t = i / samples;
    const inv = 1 - t;
    const point = start.clone().multiplyScalar(inv * inv)
      .addScaledVector(control, 2 * inv * t)
      .addScaledVector(end, t * t);
    points.push(point);
    radii.push(radius * (0.12 + 0.88 * Math.pow(1 - t, 0.9)) * random.range(0.97, 1.03));
  }
  addTube(barkBuilder, points, radii, random, BARK_PALETTE, sides);
}

function createTrunk(random, barkBuilder) {
  const points = [];
  const radii = [];
  const trunkHeight = 4.12 + random.range(-0.18, 0.16);
  const leanX = random.range(-0.28, 0.28);
  const leanZ = random.range(-0.24, 0.24);
  for (let i = 0; i <= 18; i += 1) {
    const t = i / 18;
    points.push(new THREE.Vector3(
      leanX * t + Math.sin(t * Math.PI * 1.6) * 0.12,
      trunkHeight * t,
      leanZ * t + Math.sin(t * Math.PI * 1.3 + 0.4) * 0.1,
    ));
    radii.push((0.39 * (1 - 0.79 * t)) * (1 + Math.sin(i * 0.92) * 0.025));
  }
  addTube(barkBuilder, points, radii, random, BARK_PALETTE, 11, true);
  return { points, trunkHeight };
}

function pointOnTrunk(points, fraction) {
  const position = Math.max(0, Math.min(points.length - 1, fraction * (points.length - 1)));
  const index = Math.floor(position);
  const next = Math.min(points.length - 1, index + 1);
  return points[index].clone().lerp(points[next], position - index);
}

const CANOPY_LAYOUT = [
  [0.02, 5.16, -0.02, 0.82, 0.72, 0.84],
  [-0.87, 4.77, 0.02, 0.97, 0.78, 0.91],
  [0.91, 4.76, -0.14, 1.00, 0.78, 0.93],
  [-1.53, 4.12, -0.04, 0.91, 0.78, 0.88],
  [1.48, 4.08, 0.15, 0.94, 0.77, 0.91],
  [-0.39, 3.96, 0.79, 1.02, 0.83, 0.84],
  [0.48, 3.91, -0.84, 0.98, 0.81, 0.85],
  [-0.98, 3.43, 0.08, 0.80, 0.68, 0.80],
  [1.00, 3.46, -0.17, 0.82, 0.68, 0.79],
];

function buildCanopy(random, leafBuilder, flowerBuilder, barkBuilder, species) {
  const yaw = random.range(-0.45, 0.45);
  const yawRotation = new THREE.Matrix4().makeRotationY(yaw);
  const clusters = CANOPY_LAYOUT.map((layout) => {
    const [x, y, z, rx, ry, rz] = layout;
    const center = new THREE.Vector3(
      x + random.range(-0.2, 0.2),
      y + random.range(-0.13, 0.13),
      z + random.range(-0.18, 0.18),
    ).applyMatrix4(yawRotation);
    return {
      center,
      rx: rx * random.range(0.91, 1.09),
      ry: ry * random.range(0.92, 1.08),
      rz: rz * 1.3 * random.range(0.91, 1.09),
    };
  });

  const { points: trunkPoints } = createTrunk(random, barkBuilder);
  // Exposed, tapering roots spread from the root collar rather than ending in a flat cut.
  const rootCount = 5 + Math.floor(random.next() * 2);
  const rootYaw = random.range(0, Math.PI * 2);
  for (let i = 0; i < rootCount; i += 1) {
    const angle = rootYaw + i * Math.PI * 2 / rootCount + random.range(-0.28, 0.28);
    const length = random.range(0.72, 1.18);
    const points = [
      new THREE.Vector3(Math.cos(angle) * 0.16, 0.22, Math.sin(angle) * 0.16),
      new THREE.Vector3(Math.cos(angle) * length * 0.48, 0.105, Math.sin(angle) * length * 0.48),
      new THREE.Vector3(Math.cos(angle) * length * 0.82, 0.045, Math.sin(angle) * length * 0.82),
      new THREE.Vector3(Math.cos(angle) * length, 0.018, Math.sin(angle) * length),
    ];
    addTube(barkBuilder, points, [0.19, 0.12, 0.065, 0.018], random, BARK_PALETTE, 8, true);
  }

  // Each foliage lobe has a real limb reaching into it; smaller crooked twigs fork from the limbs.
  for (let index = 0; index < clusters.length; index += 1) {
    const cluster = clusters[index];
    const anchorFraction = Math.max(0.48, Math.min(0.92, (cluster.center.y - 0.6) / 4.2));
    const anchor = pointOnTrunk(trunkPoints, anchorFraction);
    const endpoint = cluster.center.clone().add(new THREE.Vector3(random.range(-0.12, 0.12), random.range(-0.12, 0.12), random.range(-0.12, 0.12)));
    makeCurvedBranch(anchor, endpoint, random.range(0.145, 0.205), random, barkBuilder, 8);
    const direction = endpoint.clone().sub(anchor).normalize();
    const lateral = normalizedOr(new THREE.Vector3().crossVectors(direction, UP), new THREE.Vector3(1, 0, 0));
    for (let twig = 0; twig < 3; twig += 1) {
      const t = random.range(0.47, 0.83);
      const twigStart = anchor.clone().lerp(endpoint, t);
      const side = twig % 2 === 0 ? 1 : -1;
      const twigEnd = cluster.center.clone()
        .addScaledVector(lateral, side * random.range(0.32, 0.68))
        .add(new THREE.Vector3(random.range(-0.22, 0.22), random.range(-0.25, 0.27), random.range(-0.28, 0.28)));
      makeCurvedBranch(twigStart, twigEnd, random.range(0.052, 0.082), random, barkBuilder, 7);
    }
  }
  const leaderBase = pointOnTrunk(trunkPoints, 0.91);
  makeCurvedBranch(leaderBase, new THREE.Vector3(random.range(-0.18, 0.18), 5.45 + random.range(-0.12, 0.14), random.range(-0.16, 0.16)), 0.105, random, barkBuilder, 8);

  for (const cluster of clusters) {
    const volume = cluster.rx * cluster.ry * cluster.rz;
    const leafCount = Math.round(310 + volume * 690);
    for (let leafIndex = 0; leafIndex < leafCount; leafIndex += 1) {
      const normal = randomUnit(random);
      const radial = random.next() < 0.72
        ? random.range(0.68, 1.1)
        : Math.cbrt(random.next()) * 0.9;
      const base = cluster.center.clone().add(new THREE.Vector3(
        normal.x * cluster.rx * radial,
        normal.y * cluster.ry * radial,
        normal.z * cluster.rz * radial,
      ));
      const outward = normalizedOr(new THREE.Vector3(normal.x / cluster.rx, normal.y / cluster.ry, normal.z / cluster.rz));
      const axis = normalizedOr(outward.multiplyScalar(random.range(0.28, 0.58))
        .add(randomUnit(random).multiplyScalar(random.range(0.35, 0.72)))
        .addScaledVector(UP, random.range(0.08, 0.33)));
      const shade = 0.73 + radial * 0.25 + Math.max(0, outward.y) * 0.12;
      addLeaf(leafBuilder, base, axis, random.range(0.145, 0.235), random.range(0.047, 0.085), random, LEAF_PALETTE, shade);
    }

    if (species === 'blossom') {
      const patchCount = Math.round(40 + volume * 56);
      for (let patch = 0; patch < patchCount; patch += 1) {
        const normal = randomUnit(random);
        const radial = random.range(0.88, 1.08);
        const surface = cluster.center.clone().add(new THREE.Vector3(
          normal.x * cluster.rx * radial,
          normal.y * cluster.ry * radial,
          normal.z * cluster.rz * radial,
        ));
        const flowerNormal = normalizedOr(new THREE.Vector3(normal.x / cluster.rx, normal.y / cluster.ry, normal.z / cluster.rz));
        const bloomCount = 2 + Math.floor(random.next() * 4);
        for (let bloom = 0; bloom < bloomCount; bloom += 1) {
          const center = surface.clone()
            .addScaledVector(flowerNormal, random.range(0.035, 0.11))
            .add(new THREE.Vector3(random.range(-0.1, 0.1), random.range(-0.1, 0.1), random.range(-0.1, 0.1)));
          addFlower(flowerBuilder, center, flowerNormal, random);
        }
      }
    }
  }

  return clusters;
}

function addMesh(group, geometryBuilder, material, name) {
  const geometry = geometryBuilder.toGeometry();
  if (geometry.getAttribute('position').count === 0) {
    geometry.dispose();
    return;
  }
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = name;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);
}

/**
 * Builds a deterministic, metre-scaled broadleaf tree with rooted trunk geometry and a layered leaf canopy.
 * The nominal height is clamped to the village scale range (5–7 m); foliage and bark use merged meshes.
 * @param {{species?: 'broadleaf'|'blossom', seed?: number|string, height?: number}} options
 * @returns {THREE.Group}
 */
export function createTree({ species = 'broadleaf', seed = 1, height = 6 } = {}) {
  if (species !== 'broadleaf' && species !== 'blossom') {
    throw new RangeError(`Unknown tree species: ${species}`);
  }
  if (!Number.isFinite(Number(height))) {
    throw new TypeError('Tree height must be a finite number');
  }
  const targetHeight = THREE.MathUtils.clamp(Number(height), 5, 7);
  const random = new Random(seed);
  const bark = new GeometryBuilder();
  const leaves = new GeometryBuilder();
  const flowers = new GeometryBuilder();
  const group = new THREE.Group();
  group.name = `${species}-tree`;
  group.userData.species = species;
  group.userData.seed = seed;
  group.userData.height = targetHeight;
  buildCanopy(random, leaves, flowers, bark, species);

  const barkMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.94, metalness: 0 });
  const leafMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0, side: THREE.DoubleSide });
  const flowerMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0, side: THREE.DoubleSide });
  addMesh(group, bark, barkMaterial, 'bark-and-branches');
  addMesh(group, leaves, leafMaterial, 'leaf-clusters');
  if (species === 'blossom') addMesh(group, flowers, flowerMaterial, 'white-pink-blossoms');

  // The mesh data is authored around a ~6.15 m crown and scaled to the requested total height.
  group.scale.y = targetHeight / 6.15;
  group.userData.drawCalls = group.children.length;
  group.userData.triangles = group.children.reduce((sum, mesh) => sum + mesh.geometry.index.count / 3, 0);
  return group;
}

/** Convenience alias for scenes that group low vegetation through the same module. */
export function createShrub({ species = 'broadleaf', seed = 1, height = 1.15 } = {}) {
  const shrub = createTree({ species, seed, height: 5 });
  const scale = Number.isFinite(Number(height)) ? Math.max(0.2, Number(height)) / 5 : 0.23;
  shrub.scale.set(scale, shrub.scale.y * scale, scale);
  shrub.name = `${species}-shrub`;
  shrub.userData.height = Math.max(0.2, Number(height) || 1.15);
  return shrub;
}
