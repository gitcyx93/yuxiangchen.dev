// P5 v2: niigata-art-lab/parts-j4/merge/src/summer-rice.mjs, hill(variant).
// Walk the same 14 blades for both the near edge geometry and the filtered row image.
import * as T from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import { positionGeometry, cameraPosition, attribute, uniform, vec3, sin, smoothstep, varying } from 'three/tsl';
import { rng } from './assets/core/context.js';
import { seasonWeights, WIND } from './season-blend.js';

function hill(variant) {
  let seed = variant * 977 + 6 * 131;
  const rand = () => (seed = (Math.imul(seed ^ (seed >>> 15), 2246822507) + 0x9e3779b9) >>> 0) / 4294967296;
  return Array.from({ length: 14 }, (_, i) => {
    const tall = rand(),
      az = (i / 14) * 6.283 + rand() * 0.5,
      len = 0.45 + 0.38 * tall,
      lean = 0.05 + 0.38 * rand(),
      curl = 0.35 + 0.6 * rand();
    const root = new T.Color(0x213d1b).lerp(new T.Color(0x2e5223), rand());
    const tip = new T.Color(0x45722f).lerp(new T.Color(0x4f7f3a), rand() * 0.6);
    const dx = Math.cos(az),
      dz = Math.sin(az);
    let x = 0,
      y = 0;
    return Array.from({ length: 5 }, (_, j) => {
      const t = j / 4,
        a = lean + curl * t ** 1.6,
        w = 0.006 * (1 - 0.85 * t);
      if (j) {
        x += (Math.sin(a) * len) / 4;
        y += (Math.cos(a) * len) / 4;
      }
      return { x: dx * x, y, z: dz * x, sx: -dz * w, sz: dx * w, c: root.clone().lerp(tip, t) };
    });
  });
}
let sheet;
export function riceRows() {
  if (sheet) return sheet;
  const data = new Uint8Array(256 * 256 * 4),
    random = rng(157),
    plants = [0, 1, 2].map(hill);
  for (let row = 0; row < 8; row++)
    for (let col = 0; col < 13; col++) {
      const phase = random() * 2 * Math.PI,
        u = Math.cos(phase),
        v = Math.sin(phase),
        x0 = row * 32 + 16 + random.jit(1.3),
        z0 = (col * 256) / 13 + random.jit(1.2);
      for (const path of plants[col % 3])
        for (let j = 1; j < path.length; j++)
          for (let n = 0; n < 11; n++) {
            const a = path[j - 1],
              b = path[j],
              t = n * 0.1,
              x = a.x * (1 - t) + b.x * t,
              z = a.z * (1 - t) + b.z * t;
            const h = Math.min(255, Math.round((a.y * (1 - t) + b.y * t) * 330));
            const X = Math.round(x0 + 106.66 * (x * u - z * v)),
              Z = Math.round(z0 + 106.66 * (x * v + z * u));
            for (let i = -1; i <= 1; i++)
              for (let k = -1; k <= 1; k++) {
                const offset = (((Z + k) & 255) * 256 + ((X + i) & 255)) * 4;
                if (h < data[offset]) continue;
                data[offset] = h;
                data[offset + 1] = Math.min(255, b.c.g * 1150);
                data[offset + 2] = 128 + x * 150;
                data[offset + 3] = 255;
              }
          }
    }
  sheet = new T.DataTexture(data, 256, 256);
  sheet.wrapS = sheet.wrapT = T.RepeatWrapping;
  sheet.magFilter = T.LinearFilter;
  sheet.minFilter = T.LinearMipmapLinearFilter;
  sheet.generateMipmaps = true;
  sheet.needsUpdate = true;
  return sheet;
}

// Store the ends of each fitted row, not millions of individual plants. Expand only
// a small ring around the current focus; its outer rows fade before the ring moves.
export function riceEdges(spacing, controls) {
  const cells = new Map(),
    step = 0.25,
    capacity = 4800;
  const roots = new Float32Array(capacity * 4);
  const cell = (x, z) => Math.floor(x / step) + 4096 * Math.floor(z / step);
  function lay(q, at, ground, { along, across, shift }) {
    const turn = shift[0] > 90,
      width = turn ? across : along,
      length = turn ? along : across;
    const offset = turn ? shift[1] : shift[0];
    const first = (Math.ceil((offset + 0.003) / spacing.row - 0.5) + 0.5) * spacing.row - offset;
    for (let i = 0; i < 3; i++) {
      const u = (first + i * spacing.row) / width;
      if (u >= 1 - 0.003 / width) break;
      const [x, z] = at(q, turn ? 0 : u, turn ? u : 0),
        [X, Z] = at(q, turn ? 1 : u, turn ? u : 1);
      const k = cell((x + X) / 2, (z + Z) / 2);
      if (!cells.has(k)) cells.set(k, []);
      cells.get(k).push([x, z, X - x, Z - z, ground(x, z), ground(X, Z), length]);
    }
  }
  function build(scene) {
    if (!cells.size) return;
    const g = new T.InstancedBufferGeometry(),
      positions = [],
      colours = [],
      indices = [];
    for (const blade of hill(1))
      for (let j = 0; j < blade.length; j++) {
        const p = blade[j],
          k = positions.length / 3;
        for (const s of [-1, 1]) {
          positions.push(p.x + s * p.sx, p.y, p.z + s * p.sz);
          colours.push(...p.c.toArray());
        }
        if (j) indices.push(k - 2, k - 1, k, k - 1, k + 1, k);
      }
    g.setIndex(indices);
    g.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
    g.setAttribute('dye', new T.Float32BufferAttribute(colours, 3));
    const hills = new T.InstancedBufferAttribute(roots, 4);
    g.setAttribute('hill', hills);
    g.instanceCount = 0;
    const mat = new MeshBasicNodeMaterial({ side: T.DoubleSide }),
      base = attribute('hill', 'vec4'),
      a = base.w;
    const growth = uniform(1),
      clock = uniform(0),
      focus = uniform(new T.Vector2()),
      radius = uniform(0.42);
    const edge = smoothstep(radius.mul(0.58), radius, base.xz.distance(focus)).oneMinus();
    const size = smoothstep(3.4, 5.9, cameraPosition.distance(base.xyz)).oneMinus().mul(growth).mul(edge);
    const brush = sin(clock.add(base.x.mul(10)).add(base.z.mul(5)))
      .mul(positionGeometry.y.pow(2))
      .mul(0.09);
    const v = positionGeometry,
      turn = vec3(v.x.mul(a.cos()).sub(v.z.mul(a.sin())).add(brush), v.y, v.z.mul(a.cos()).add(v.x.mul(a.sin())));
    mat.positionNode = base.xyz.add(turn.mul(size).mul(spacing.metre));
    mat.colorNode = varying(attribute('dye', 'vec3')).mul(vec3(1.21, 1.14, 0.84));
    const mesh = new T.Mesh(g, mat);
    mesh.name = '稻田 · 近处前三行';
    mesh.frustumCulled = false;
    let lastX = Infinity,
      lastZ = Infinity;
    function refill(x, z) {
      lastX = x;
      lastZ = z;
      const candidates = [];
      for (let i = -3; i <= 3; i++)
        for (let j = -3; j <= 3; j++) {
          const bucket = cells.get(cell(x + i * step, z + j * step));
          if (!bucket) continue;
          for (const row of bucket) {
            const [ax, az, dx, dz] = row;
            const d = Math.max(0, Math.hypot(ax + dx * 0.5 - x, az + dz * 0.5 - z) - Math.hypot(dx, dz) * 0.5);
            if (d < 0.5) candidates.push({ d, row });
          }
        }
      candidates.sort((a, b) => a.d - b.d);
      let n = 0;
      radius.value = 0.42;
      for (const {
        d,
        row: [ax, az, dx, dz, y0, y1, len],
      } of candidates) {
        if (n + Math.ceil(len / spacing.along) > capacity) {
          radius.value = Math.max(0.01, d - 0.065);
          break;
        }
        const random = rng((ax * 100003 + az * 11627) | 0);
        for (let j = 0.004; j < len - 0.004; j += spacing.along) {
          const t = (j + random.jit(0.0004)) / len,
            k = 4 * n++;
          roots[k] = ax + dx * t;
          roots[k + 1] = y0 + (y1 - y0) * t;
          roots[k + 2] = az + dz * t;
          roots[k + 3] = random() * 6.283;
        }
      }
      g.instanceCount = n;
      if (n) {
        hills.clearUpdateRanges();
        hills.addUpdateRange(0, n * 4);
        hills.needsUpdate = true;
      }
    }
    scene.add(mesh);
    return (distance) => {
      growth.value = seasonWeights[1];
      clock.value = WIND.time.value;
      mesh.visible = distance < 6.6 && growth.value > 0.02;
      // Stage the first rows one zoom step ahead; the row envelope is .08
      // larger than its visible part, so no leading edge waits on a refill.
      if (distance >= 8.6 || growth.value <= .02) return;
      const { x, z } = controls.target;
      focus.value.set(x, z);
      if (Math.hypot(x - lastX, z - lastZ) > (mesh.visible ? .055 : .16)) refill(x, z);
      mesh.visible = mesh.visible && g.instanceCount > 0;
    };
  }
  return { lay, build };
}
