import * as THREE from 'three';
import { roadSurfaceHeight, sampleRoad } from './road-network.js';

const MAX_INDEX_RANGES = 8;
// Only large immutable road pages can afford more than one resident view.
// Use spare space in the existing index, never a second GPU allocation.
const WINDOW_MIN_INDICES = 32768, MAX_WINDOW_PIECES = 4096;

export function discardUploadedRanges(attribute, renderer) {
  // Three r186 clears ranges after writes, but mapped-at-creation uploads the
  // whole array without clearing them. Only retire those ranges if its recorded
  // version is current; otherwise all ranges are still potentially pending.
  const attributes = renderer?._attributes;
  if (attribute.updateRanges.length && attributes?.has?.(attribute) &&
      attributes.get(attribute).version === attribute.version) attribute.clearUpdateRanges();
}

// One scratch per device, not another atlas per road or field page. A
// WebGPU copy may not read and write the same GPUBuffer. Stage every source
// before writing any destination, even for overlapping moves or permutations.
const relocationScratch = new WeakMap();
function moveResidentIndices(renderer, index, moves, count) {
  const backend = renderer?.backend, device = backend?.device;
  if (!backend?.isWebGPUBackend || !device || count < WINDOW_MIN_INDICES || count > 4194304 || moves.length > 256) return false;
  const attrs = renderer._attributes;
  if (!attrs?.has(index) || attrs.get(index).version !== index.version) return false;
  const gpu = backend.get(index).buffer;
  if (!gpu || gpu.size < index.array.byteLength || (gpu.usage & 12) !== 12) return false;
  let tmp = relocationScratch.get(device);
  if (!tmp || tmp.size < count * 4) {
    tmp?.destroy();
    tmp = device.createBuffer({ label: 'map/visible-index-scratch', size: 2 ** Math.ceil(Math.log2(count * 4)),
      usage: GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST });
    relocationScratch.set(device, tmp);
  }
  const enc = device.createCommandEncoder({ label: index.name });
  let offset = 0;
  for (const m of moves) {
    enc.copyBufferToBuffer(gpu, m.src * 4, tmp, offset, m.count * 4);
    offset += m.count * 4;
  }
  offset = 0;
  for (const m of moves) {
    enc.copyBufferToBuffer(tmp, offset, gpu, m.dst * 4, m.count * 4);
    offset += m.count * 4;
  }
  device.queue.submit([enc.finish()]);
  return true;
}

// Keep the default usage: Three's WebGPU uploader also writes DynamicDrawUsage
// attributes on unchanged versions.
export function visibleIndex(geometry, capacity, pieces, eligible = () => true, renderer, retainWindow = false, appendOnly = false) {
  const index = new THREE.BufferAttribute(new Uint32Array(capacity), 1);
  index.name = appendOnly ? 'map/road-index' : 'map/field-index';
  geometry.setIndex(index);
  geometry.setDrawRange(0, 0);
  geometry.boundingSphere = new THREE.Sphere();
  let previous = [], spare = [];
  // Retained windows can reuse an exact resident sequence and extend its
  // unchanged prefix in place. Physical entries still form a page from 0.
  let packed = [], starts = [], packedCount = 0;
  const multiple = retainWindow && appendOnly && capacity >= 2 * WINDOW_MIN_INDICES;
  // Both call sites own immutable, disjoint piece indices. On large pages
  // compare piece identities and offsets, not millions of individual words.
  const resident = retainWindow && capacity >= 262144 ? new Map() : null;
  const lastFrustum = new THREE.Frustum(), array = index.array;
  let lastRevision, initialized = 0, scanned = 0;
  return (frustum, revision = 0) => {
    const sameView = lastRevision === revision && lastFrustum.planes.every((p, i) => p.equals(frustum.planes[i]));
    if (sameView && (!appendOnly || scanned === pieces.length)) return previous.length > 0;
    // Streamed road pages keep all prior pieces immutable. A changed gate,
    // frustum or newly allocated index always starts at the beginning.
    const resume = sameView && appendOnly && scanned < pieces.length;
    if (!sameView) {
      lastRevision = revision;
      lastFrustum.copy(frustum);
    }
    // A moving frustum often selects the same pieces. Only write the changed
    // suffix during selection; copy the prefix once we know the list changed.
    const oldLength = previous.length, next = resume ? previous : spare;
    let selected = resume ? oldLength : 0, matched = selected;
    for (let i = resume ? scanned : 0; i < pieces.length; i++) {
      const piece = pieces[i];
      if (!eligible(piece) || !frustum.intersectsSphere(piece.sphere)) continue;
      if (matched === selected && piece === previous[selected]) matched++;
      else next[selected] = piece;
      selected++;
    }
    scanned = pieces.length;
    if (matched === selected && selected === oldLength) return selected > 0;
    const storage = retainWindow ? packed : previous;
    if (!resume) {
      next.length = selected;
      for (let i = 0; i < matched; i++) next[i] = previous[i];
      spare = previous;
      previous = next;
    }
    // On append the prior bounds already contain exactly the old sequence,
    // in the same union order. Extend them even if the index must move to 0.
    const bounds = geometry.boundingSphere;
    if (!resume) bounds.makeEmpty();
    let first = retainWindow && selected ? packed.indexOf(next[0]) : -1;
    if (multiple && first >= 0) {
      // A zoom reversal can find the same leading piece more than once.
      // Use the longest exact sequence, not a hash or a camera approximation.
      // Streaming resumes from the actual draw start, not another copy.
      let longest = 0;
      for (let j = first; j >= 0; j = packed.indexOf(next[0], j + 1)) {
        if (resume) {
          if (starts[j] === geometry.drawRange.start) { first = j; break; }
          continue;
        }
        let k = 1;
        while (k < selected && next[k] === packed[j + k]) k++;
        if (k > longest) { longest = k; first = j; }
        if (k === selected) break;
      }
    }
    let base = first < 0 ? 0 : first, drawStart = first < 0 ? 0 : starts[first];
    let count = resume ? geometry.drawRange.count : 0;
    let prefix = resume ? oldLength : 0, offset = drawStart + count;
    for (let i = prefix; i < selected; i++) {
      const piece = next[i];
      count += piece.indices.length;
      bounds.union(piece.sphere);
      if (i === prefix && (retainWindow ? piece === packed[base + i] : i < matched)) {
        prefix++;
        offset = drawStart + count;
      }
    }
    if (base > 0 && drawStart + count > capacity) {
      // The retained start no longer fits. Compare against the page origin instead.
      base = drawStart = prefix = offset = 0;
      while (prefix < selected && next[prefix] === packed[prefix]) offset += next[prefix++].indices.length;
    }
    if (prefix === selected) {
      geometry.setDrawRange(drawStart, count);
      return count > 0;
    }

    // A different first tile can otherwise move megabytes of unchanged
    // road data in both passes. Preserve the old run only for a large,
    // nearly complete replacement. Small suffix edits still patch in place.
    if (multiple && offset < packedCount && count >= WINDOW_MIN_INDICES &&
        (offset - drawStart) * 4 <= count && packedCount + count <= capacity &&
        packed.length + selected <= MAX_WINDOW_PIECES) {
      drawStart = offset = packedCount;
      base = packed.length;
      prefix = 0;
    }
    const prefixEnd = offset;
    const dirty = [];
    let collapsed = false;
    function mark(start, end) {
      const last = dirty[dirty.length - 1];
      if (collapsed || (last && last.start + last.count === start)) last.count = end - last.start;
      // On large pages these runs can straddle megabytes already relocated
      // on the GPU. Cap only after the relocation path has been chosen.
      else if (dirty.length === MAX_INDEX_RANGES && !resident) {
        dirty[0].count = end - dirty[0].start;
        dirty.length = 1;
        collapsed = true;
      } else dirty.push({ start, count: end - start });
    }

    // Skip identical pieces at the same offsets, including an aligned suffix.
    let suffix = next.length, old = retainWindow ? packed.length : oldLength;
    const drawEnd = drawStart + count;
    if (drawEnd === (retainWindow ? packedCount : geometry.drawRange.count)) {
      while (suffix > prefix && old > base + prefix && next[suffix - 1] === storage[old - 1]) {
        suffix--;
        old--;
      }
    }
    const moves = [];
    let moveCount = 0, cursor = base + prefix;
    if (resident) {
      resident.clear();
      for (let i = 0; i < packed.length; i++) resident.set(packed[i], starts[i]);
    }
    for (let i = prefix; i < suffix; i++) {
      const src = next[i].indices;
      if (resident) {
        while (cursor < packed.length && starts[cursor] < offset) cursor++;
        if (starts[cursor] !== offset || packed[cursor] !== next[i]) {
          array.set(src, offset);
          const from = resident.get(next[i]);
          if (from === undefined) mark(offset, offset + src.length);
          else {
            const last = moves[moves.length - 1];
            if (last && last.src + last.count === from && last.dst + last.count === offset) last.count += src.length;
            else moves.push({ src: from, dst: offset, count: src.length });
            moveCount += src.length;
          }
        }
        offset += src.length;
        continue;
      }
      // Compare overlapping data at their destination, including a previously
      // initialized tail. Newly initialized entries are dirty even if zero.
      const overlap = Math.min(src.length, Math.max(0, initialized - offset));
      let run = -1;
      for (let j = 0; j < overlap; j++) {
        if (array[offset + j] !== src[j]) {
          array[offset + j] = src[j];
          if (run < 0) run = offset + j;
        } else if (run >= 0) {
          mark(run, offset + j);
          run = -1;
        }
      }
      if (overlap < src.length) {
        array.set(overlap ? src.subarray(overlap) : src, offset + overlap);
        if (run < 0) run = offset + overlap;
      }
      offset += src.length;
      if (run >= 0) mark(run, offset);
    }
    initialized = Math.max(initialized, drawEnd);
    if (retainWindow) {
      // Keep the resident prefix before this window. New pieces rewrite only
      // the changed tail at its existing offsets; if it cannot fit, pack at 0.
      packed.length = starts.length = base + prefix;
      let start = prefixEnd;
      for (let i = prefix; i < next.length; i++) {
        packed.push(next[i]); starts.push(start); start += next[i].indices.length;
      }
      packedCount = drawEnd;
    }
    geometry.setDrawRange(drawStart, count);
    let relocated = false;
    if (moveCount) {
      discardUploadedRanges(index, renderer);
      if (!index.updateRanges.length && moveResidentIndices(renderer, index, moves, moveCount)) {
        relocated = true;
        // New pieces still follow Three's normal upload path. When everything
        // was already resident the queue has consumed the whole new version.
        if (!dirty.length) {
          index.needsUpdate = true;
          renderer._attributes.get(index).version = index.version;
        }
      } else {
        // First use, pending uploads, WebGL or scratch limit: merge the moved
        // regions with new data below. The CPU index is always authoritative.
        for (const m of moves) dirty.push({ start: m.dst, count: m.count });
      }
    }
    if (dirty.length) {
      discardUploadedRanges(index, renderer);
      // mark() already emits sorted, disjoint, bounded runs.
      if (!index.updateRanges.length && (relocated ? dirty.length <= 64 : !moveCount && dirty.length <= MAX_INDEX_RANGES)) {
        for (const { start, count } of dirty) index.addUpdateRange(start, count);
        index.needsUpdate = true;
        return count > 0;
      }
      // The selection can change multiple times before Three consumes the
      // ranges. Merge with pending work, including any currently hidden tail.
      const ranges = index.updateRanges.concat(dirty).sort((a, b) => a.start - b.start);
      const merged = [];
      for (const range of ranges) {
        const last = merged[merged.length - 1], end = range.start + range.count;
        if (last && range.start <= last.start + last.count) last.count = Math.max(last.start + last.count, end) - last.start;
        else merged.push({ ...range });
      }
      index.clearUpdateRanges();
      if (merged.length > MAX_INDEX_RANGES) {
        const first = merged[0], last = merged[merged.length - 1];
        index.addUpdateRange(first.start, last.start + last.count - first.start);
      } else for (const { start, count } of merged) index.addUpdateRange(start, count);
      index.needsUpdate = true;
    }
    return count > 0;
  };
}

const TILE = 4;
const PARTS = ['surface', 'shoulder', 'bed', 'stone', 'rail', 'dark', 'apron', 'strip'];
// (redo-road 4) the expressway from afar (roads.js ROAD_FAR): its paving as one band, one quad across and one every
// STRIP_STEP along (three of the route's .02 steps; on the tightest bends the chord is off the curve by well under a
// pixel from where it is shown), without the embankment, walls and kerbs that are under a pixel there
const STRIP_STEP = .06;
const BASE_DEPTH = { expressway: .010, national: .008, local: .006 };
const BRIDGE_DEPTH = { expressway: .022, national: .018, local: .014 };
const halfWidth = (route, p) => p.halfWidth ?? route.halfWidth;
const point = (route, p, side, lift = 0) => ({
  x: p.x + p.nx * halfWidth(route, p) * side,
  y: roadSurfaceHeight(route, p, halfWidth(route, p) * side) + lift,
  z: p.z + p.nz * halfWidth(route, p) * side
});
const buffer = () => ({ position: [], coord: [], paint: [] });
// A tile that is not wanted now: everything written to it is dropped.
const nowhere = { push() {} }, SINK = { sink: true, ...Object.fromEntries(PARTS.map(part => [part, { position: nowhere, coord: nowhere, paint: nowhere }])) };
function boundsSink(bounds) {
  const position = { push(...values) {
    for (let i = 0; i < values.length; i += 3) {
      const x = Math.fround(values[i]), y = Math.fround(values[i + 1]), z = Math.fround(values[i + 2]);
      bounds.min.x=Math.min(bounds.min.x,x);bounds.min.y=Math.min(bounds.min.y,y);bounds.min.z=Math.min(bounds.min.z,z);
      bounds.max.x=Math.max(bounds.max.x,x);bounds.max.y=Math.max(bounds.max.y,y);bounds.max.z=Math.max(bounds.max.z,z);
    }
  } };
  return Object.fromEntries(PARTS.map(part => [part, { position, coord: nowhere, paint: nowhere }]));
}
const ZERO_UV = [[0, 0], [0, 0], [0, 0]];
function triangle(b, a, c, d, uv = ZERO_UV, paint = 1) {
  b.position.push(a.x, a.y, a.z, c.x, c.y, c.z, d.x, d.y, d.z);
  b.coord.push(uv[0][0], uv[0][1], uv[1][0], uv[1][1], uv[2][0], uv[2][1]);
  b.paint.push(paint, paint, paint);
}
function quad(b, a, c, d, e, uv, paint = 1) {
  triangle(b, a, c, d, uv && [uv[0], uv[1], uv[2]], paint);
  triangle(b, d, c, e, uv && [uv[2], uv[1], uv[3]], paint);
}
function* geometry(b, weld = false) {
  if (!b.position.length) return null;
  yield 'geometry';
  const g = new THREE.BufferGeometry();
  if (weld) {
    // Vertices equal to 1e-7 in position, coordinate and paint share one index. Integer hashing with an exact
    // comparison gives the same result as a text key per vertex, at a fraction of the startup time.
    const n = b.paint.length, q = new Float64Array(n * 6), indices = new Uint32Array(n);
    for (let i = 0; i < n; i++) {
      const o = i * 6;
      q[o] = Math.round(b.position[i * 3] * 1e7); q[o + 1] = Math.round(b.position[i * 3 + 1] * 1e7); q[o + 2] = Math.round(b.position[i * 3 + 2] * 1e7);
      q[o + 3] = Math.round(b.coord[i * 2] * 1e7); q[o + 4] = Math.round(b.coord[i * 2 + 1] * 1e7); q[o + 5] = Math.round(b.paint[i] * 1e7);
      if ((i + 1) % 256 === 0) yield 'quantize';
    }
    let size = 16; while (size < n * 2) size *= 2;
    const slots = new Int32Array(size).fill(-1), first = [], vertices = buffer();
    for (let i = 0; i < n; i++) {
      const o = i * 6; let h = 0;
      for (let k = 0; k < 6; k++) h = Math.imul(h ^ q[o + k], 0x9E3779B1) ^ (h >>> 15);
      let slot = h & (size - 1), index = -1;
      for (;;) {
        const found = slots[slot];
        if (found < 0) break;
        const f = first[found] * 6;
        if (q[f] === q[o] && q[f + 1] === q[o + 1] && q[f + 2] === q[o + 2] && q[f + 3] === q[o + 3] && q[f + 4] === q[o + 4] && q[f + 5] === q[o + 5]) { index = found; break; }
        slot = (slot + 1) & (size - 1);
      }
      if (index < 0) {
        index = first.length; slots[slot] = index; first.push(i);
        vertices.position.push(b.position[i * 3], b.position[i * 3 + 1], b.position[i * 3 + 2]);
        vertices.coord.push(b.coord[i * 2], b.coord[i * 2 + 1]); vertices.paint.push(b.paint[i]);
      }
      indices[i] = index;
      if ((i + 1) % 256 === 0) yield 'weld';
    }
    b = vertices; g.setIndex(new THREE.BufferAttribute(indices, 1));
  }
  yield 'attributes';
  const position = new THREE.Float32BufferAttribute(b.position.length, 3);
  const coord = new THREE.Float32BufferAttribute(b.coord.length, 2), paint = new THREE.Float32BufferAttribute(b.paint.length, 1);
  g.setAttribute('position', position); g.setAttribute('aRoadCoord', coord); g.setAttribute('aRoadPaint', paint);
  for (let i = 0; i < paint.count; i++) {
    position.setXYZ(i, b.position[i * 3], b.position[i * 3 + 1], b.position[i * 3 + 2]);
    coord.setXY(i, b.coord[i * 2], b.coord[i * 2 + 1]); paint.setX(i, b.paint[i]);
    if ((i + 1) % 512 === 0) yield 'attributes';
  }
  yield 'normals';
  const normal = new THREE.BufferAttribute(new Float32Array(position.count * 3), 3);
  g.setAttribute('normal', normal);
  const pA = new THREE.Vector3(), pB = new THREE.Vector3(), pC = new THREE.Vector3();
  const nA = new THREE.Vector3(), nB = new THREE.Vector3(), nC = new THREE.Vector3(), cb = new THREE.Vector3(), ab = new THREE.Vector3();
  const index = g.index, count = index ? index.count : position.count;
  // Keep Three's accumulation order and float rounding, including repeated indices in degenerate triangles.
  for (let i = 0; i < count; i += 3) {
    const a = index ? index.getX(i) : i, c = index ? index.getX(i + 1) : i + 1, d = index ? index.getX(i + 2) : i + 2;
    pA.fromBufferAttribute(position, a); pB.fromBufferAttribute(position, c); pC.fromBufferAttribute(position, d);
    cb.subVectors(pC, pB); ab.subVectors(pA, pB); cb.cross(ab);
    if (index) {
      nA.fromBufferAttribute(normal, a); nB.fromBufferAttribute(normal, c); nC.fromBufferAttribute(normal, d);
      nA.add(cb); nB.add(cb); nC.add(cb);
      normal.setXYZ(a, nA.x, nA.y, nA.z); normal.setXYZ(c, nB.x, nB.y, nB.z); normal.setXYZ(d, nC.x, nC.y, nC.z);
    } else {
      normal.setXYZ(a, cb.x, cb.y, cb.z); normal.setXYZ(c, cb.x, cb.y, cb.z); normal.setXYZ(d, cb.x, cb.y, cb.z);
    }
    if ((i + 3) % 384 === 0) yield 'normals';
  }
  const vector = new THREE.Vector3(); g.boundingBox = new THREE.Box3();
  for (let i = 0; i < position.count; i++) {
    vector.fromBufferAttribute(normal, i).normalize(); normal.setXYZ(i, vector.x, vector.y, vector.z);
    g.boundingBox.expandByPoint(vector.fromBufferAttribute(position, i));
    if ((i + 1) % 512 === 0) yield 'normalize';
  }
  normal.needsUpdate = true; g.boundingSphere = new THREE.Sphere();
  g.boundingBox.getCenter(g.boundingSphere.center); let radiusSq = 0;
  for (let i = 0; i < position.count; i++) {
    vector.fromBufferAttribute(position, i); radiusSq = Math.max(radiusSq, g.boundingSphere.center.distanceToSquared(vector));
    if ((i + 1) % 512 === 0) yield 'bounds';
  }
  g.boundingSphere.radius = Math.sqrt(radiusSq);
  return g;
}

// All horizontal road vertices use the same cross-section as the cars. Only the
// outer verge falls back to the terrain; a hillside cannot fold up a traffic lane.
// The roads can be made a tile at a time (roads.js builds the local roads only where the camera comes close):
//   wanted(kind, key)  false leaves that tile out; it is then listed in the result's `later`, key → its routes
//   routes             the routes to walk, in the network's order
//   deferredTile       replay a collected tile without scanning the entire network again
// A tile comes out the same whichever call makes it: its triangles depend only on its routes and their order.
// painted(route): this road's stretches on the ground are painted into the ground (road-paint.js), not built: only its
// bridges and tunnel portals are made here. Its footprints are reported all the same (the woods keep clear of it).
export function* iterateRoadGeometry(network, { heightAt = () => 0, baseY = 0, onFootprint, wanted = null, deferredTile = null, routes = deferredTile?.routes ?? network.routes, collectBounds = false, collectLater = true, painted = null } = {}) {
  const onGround = (route, structure) => structure === 'surface' && !!painted?.(route);
  const tiles = new Map(), later = new Map(), boundsTargets = new Map();
  const routeById = deferredTile ? deferredTile.routeById : new Map();
  // The complete bounds pass sees every route before any tile can replay it.
  // Keep only nonempty ranges, not outlines or terrain-dependent geometry.
  const bendRanges = deferredTile?.bendRanges ?? (collectBounds ? new Map() : null);
  let walking = null;
  const stats = { surfaceSegments: 0, tunnelSegments: 0, bridgeSegments: 0, portals: 0, piers: 0, junctions: 0, compactBends: 0, closedSections: 0 };
  const at = (kind, x, z, junction = null) => {
    const key = `${kind}:${Math.floor(x / TILE)},${Math.floor(z / TILE)}`;
    if (wanted && !wanted(kind, key)) {
      if (!collectLater && !collectBounds) return SINK;
      if (!later.has(key)) {
        later.set(key, { kind, x: (Math.floor(x / TILE) + .5) * TILE, z: (Math.floor(z / TILE) + .5) * TILE, routes: new Set() });
        if (collectBounds) {
          const entry = later.get(key);
          entry.bendRanges = bendRanges;
          const bounds = entry.bounds = new THREE.Box3();
          boundsTargets.set(key, boundsSink(bounds));
        }
      }
      const entry = later.get(key);
      // One walk in network order: the Set preserves first visits, even when
      // a route leaves a tile and returns. Junctions follow in their own order.
      if (walking) entry.routes.add(walking);
      if (junction) {
        (entry.junctions ??= []).push(junction);
        entry.routeById = routeById; // a junction can reference roads outside this tile
      }
      return collectBounds ? boundsTargets.get(key) : SINK;
    }
    if (!tiles.has(key)) tiles.set(key, { key, kind, ...Object.fromEntries(PARTS.map(part => [part, buffer()])) });
    return tiles.get(key);
  };
  const local = (p, x, y, z) => ({ x: p.x + p.nx * x + p.tx * z,
    y: p.y + y + (p.crossSlope || 0) * x + (p.ty || 0) * z, z: p.z + p.nz * x + p.tz * z });
  function box(target, p, width, height, length, x, y, z) {
    const corners = [-1, 1].flatMap(sx => [-1, 1].flatMap(sy => [-1, 1].map(sz => local(p, x + sx * width / 2, y + sy * height / 2, z + sz * length / 2))));
    for (const [a, b, c, d] of [[0, 1, 2, 3], [4, 6, 5, 7], [0, 4, 1, 5], [2, 3, 6, 7], [0, 2, 4, 6], [1, 5, 3, 7]]) quad(target, corners[a], corners[c], corners[b], corners[d]);
  }
  function guard(target, route, a, b, side) {
    const aw = point(route, a, side * 1.16, .014), bw = point(route, b, side * 1.16, .014);
    quad(target, aw, bw, { ...aw, y: aw.y + .008 }, { ...bw, y: bw.y + .008 });
    const first = Math.ceil(a.s / .10) * .10;
    if (first <= b.s) {
      const p = sampleRoad(route, first);
      box(target, p, .003, .021, .003, side * halfWidth(route, p) * 1.16, .007, 0);
    }
  }
  function portal(route, section, index, direction) {
    const p = { ...route.points[index] };
    p.tx *= direction; p.tz *= direction; p.nx = -p.tz; p.nz = p.tx;
    p.ty *= direction; p.crossSlope = (p.crossSlope || 0) * direction;
    // Set the facade just outside the mapped portal, with a short bore behind it.
    p.x += p.tx * .018; p.y += p.ty * .018; p.z += p.tz * .018;
    const tile = at(route.kind, p.x, p.z), width = halfWidth(route, p) * 1.12;
    if (tile.sink) { stats.portals++; return; }
    const wall = route.kind === 'expressway' ? .015 : .011, rise = width * .86, leg = width * .56;
    const arch = (w, r, foot) => {
      const outline = [[-w, foot]];
      for (let i = 0; i <= 12; i++) { const angle = Math.PI - Math.PI * i / 12; outline.push([Math.cos(angle) * w, leg + Math.sin(angle) * r]); }
      outline.push([w, foot]); return outline;
    };
    const inner = arch(width, rise, -.004), outer = arch(width + wall, rise + wall, -.010);
    for (let i = 1; i < inner.length; i++) {
      const [ix, iy] = inner[i - 1], [jx, jy] = inner[i], [ox, oy] = outer[i - 1], [px, py] = outer[i];
      quad(tile.stone, local(p, ix, iy, 0), local(p, jx, jy, 0), local(p, ox, oy, 0), local(p, px, py, 0));
      quad(tile.stone, local(p, ox, oy, 0), local(p, px, py, 0), local(p, ox, oy, -.04), local(p, px, py, -.04));
      quad(tile.dark, local(p, ix, iy, -.002), local(p, ix, iy, -.06), local(p, jx, jy, -.002), local(p, jx, jy, -.06));
      triangle(tile.dark, local(p, 0, leg * .6, -.058), local(p, ix, iy, -.058), local(p, jx, jy, -.058));
    }
    triangle(tile.dark, local(p, 0, leg * .6, -.058), local(p, width, -.004, -.058), local(p, -width, -.004, -.058));
    // A short darkened continuation sits inside the mouth; no road is drawn over the mountain.
    quad(tile.surface, local(p, -width, -.003, .02), local(p, -width, -.003, -.06), local(p, width, -.003, .02), local(p, width, -.003, -.06), [[-1, 0], [-1, .08], [1, 0], [1, .08]], 0);
    stats.portals++;
  }

  const terrain = p => baseY + heightAt(p.x, p.z);
  const depthOf = (route, structure) => (structure === 'bridge' ? BRIDGE_DEPTH : BASE_DEPTH)[route.kind];
  const wall = (target, au, bu, al, bl, side) => {
    if (side > 0) quad(target, au, al, bu, bl, undefined, 0);
    else quad(target, au, bu, al, bl, undefined, 0);
  };
  // the lip past the paving's edge, as a share of the half width: an expressway's is narrow (redo-road 3: its paved
  // shoulder is the paving outside the white edge line; the lip is the grass verge before the slope)
  const lipOf = route => route.kind === 'expressway' ? 1.04 : 1.10;
  function crossSection(route, p, structure) {
    const depth = depthOf(route, structure), width = halfWidth(route, p), sides = {}, lip = lipOf(route);
    for (const side of [-1, 1]) {
      const edge = point(route, p, side), bevel = point(route, p, side * lip, -.002), base = point(route, p, side * lip, -depth);
      let foot = base, retaining = false;
      if (structure !== 'bridge') {
        const drop = Math.max(0, base.y - terrain(base));
        const k = THREE.MathUtils.smoothstep(drop, width * .4, width * .9);
        const spread = Math.max(width * .4, Math.min(width * 1.4, drop * 2));
        const reach = (width * lip + spread) * (1 - k) + width * (lip + .14) * k;
        foot = { x: p.x + p.nx * reach * side, y: 0, z: p.z + p.nz * reach * side };
        // The fill continues below the actual terrain, so its visible face has a
        // real contact edge even on a steep valley side.
        foot.y = Math.min(base.y - .002, terrain(foot) - .005);
        retaining = k > .5;
      }
      sides[side] = { edge, bevel, base, foot, retaining };
    }
    const floor = { x: p.x, y: p.y - depth, z: p.z };
    if (structure !== 'bridge') floor.y = Math.min(floor.y, terrain(floor) - .005);
    return { sides, floor, depth };
  }
  function endCap(route, p, structure, direction) {
    const tile = at(route.kind, p.x, p.z); if (tile.sink) return;
    const c = crossSection(route, p, structure), left = c.sides[-1], right = c.sides[1];
    const polygon = [right.foot, c.floor, left.foot, left.base, left.bevel,
      ...[-1, -.5, 0, .5, 1].map(side => point(route, p, side)), right.bevel, right.base];
    const center = { x: p.x, y: (p.y + c.floor.y) / 2, z: p.z };
    for (let i = 0; i < polygon.length; i++) {
      const a = polygon[i], b = polygon[(i + 1) % polygon.length];
      if (Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) < 1e-9) continue;
      if (direction > 0) triangle(tile.bed, center, a, b, undefined, 0);
      else triangle(tile.bed, center, b, a, undefined, 0);
    }
  }
  function* hull(points) {
    const sorted = points.toSorted((a, b) => a.x - b.x || a.z - b.z);
    const cross = (a, b, c) => (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x);
    const lower = [], upper = [];
    let count = 0;
    for (const p of sorted) { while (lower.length > 1 && cross(lower.at(-2), lower.at(-1), p) <= 0) lower.pop(); lower.push(p); if (++count % 256 === 0) yield 'bend-hull'; }
    for (const p of sorted.toReversed()) { while (upper.length > 1 && cross(upper.at(-2), upper.at(-1), p) <= 0) upper.pop(); upper.push(p); if (++count % 256 === 0) yield 'bend-hull'; }
    return [...lower.slice(0, -1), ...upper.slice(0, -1)];
  }
  function* scanBends(route) {
    const points = route.points, ranges = [];
    let first = -1;
    for (let i = 0; i <= points.length; i++) {
      if (i && i % 256 === 0) yield 'bend-scan';
      const p = points[i], narrow = p && p.structure !== 'tunnel' && halfWidth(route, p) < (p.targetHalfWidth ?? route.halfWidth) * .18;
      if (narrow && first < 0) first = i;
      if (first < 0 || (narrow && i < points.length - 1 && points[i + 1].structure === p.structure)) continue;
      let start = first, end = narrow ? i : i - 1;
      const margin = (points[first].targetHalfWidth ?? route.halfWidth) * .55, structure = points[first].structure;
      while (start && points[start - 1].structure === structure && points[first].s - points[start - 1].s < margin) start--;
      while (end < points.length - 1 && points[end + 1].structure === structure && points[end + 1].s - points[narrow ? i : i - 1].s < margin) end++;
      const previous = ranges.at(-1);
      if (previous && previous.structure === structure && previous.end >= start) previous.end = end;
      else ranges.push({ start, end, structure });
      first = -1;
    }
    if (ranges.length) bendRanges?.set(route, ranges);
    return ranges;
  }
  function* compactBends(route) {
    const ranges = deferredTile?.bendRanges ? bendRanges.get(route) : (yield* scanBends(route));
    if (!ranges?.length) return;
    const points = route.points;
    for (const { start, end, structure } of ranges) {
      if (end <= start) continue;
      yield 'bend';
      const rim = [];
      for (let i = start; i <= end; i++) {
        const p = points[i], width = Math.max(halfWidth(route, p), (p.targetHalfWidth ?? route.halfWidth) * .42);
        for (const side of [-1, 1]) rim.push({ x: p.x + p.nx * width * side, z: p.z + p.nz * width * side });
        if ((i - start + 1) % 256 === 0) yield 'bend-rim';
      }
      const outline = yield* hull(rim); if (outline.length < 3) continue;
      onFootprint?.(outline);
      if (onGround(route, structure)) { stats.compactBends++; continue; }
      const middle = { x: outline.reduce((s, p) => s + p.x, 0) / outline.length, z: outline.reduce((s, p) => s + p.z, 0) / outline.length };
      const tile = at(route.kind, middle.x, middle.z);
      if (tile.sink) { stats.compactBends++; continue; }
      function* surfaceAt(q) {
        let nearest = Infinity, s = points[start].s;
        for (let i = start; i < end; i++) {
          const a = points[i], b = points[i + 1], dx = b.x - a.x, dz = b.z - a.z;
          const t = THREE.MathUtils.clamp(((q.x - a.x) * dx + (q.z - a.z) * dz) / Math.max(1e-12, dx * dx + dz * dz), 0, 1);
          const error = (q.x - a.x - dx * t) ** 2 + (q.z - a.z - dz * t) ** 2;
          if (error < nearest) { nearest = error; s = a.s + (b.s - a.s) * t; }
          if ((i - start + 1) % 256 === 0) yield 'bend-height';
        }
        const p = sampleRoad(route, s), lateral = (q.x - p.x) * p.nx + (q.z - p.z) * p.nz;
        let y = roadSurfaceHeight(route, p, lateral) + .001;
        if (structure !== 'bridge') y = Math.max(y, terrain(q) + .003);
        return { ...q, y };
      }
      const top = []; for (const p of outline) top.push(yield* surfaceAt(p));
      const center = yield* surfaceAt(middle);
      const bottom = p => ({ ...p, y: structure === 'bridge' ? p.y - depthOf(route, structure) : Math.min(p.y - depthOf(route, structure), terrain(p) - .005) });
      const feet = top.map(bottom), floor = bottom(center);
      for (let i = 0; i < top.length; i++) {
        const next = (i + 1) % top.length;
        triangle(tile.apron, center, top[next], top[i], undefined, 0);
        quad(tile.apron, top[i], top[next], feet[i], feet[next], undefined, 0);
        triangle(tile.apron, floor, feet[i], feet[next], undefined, 0);
        if ((i + 1) % 32 === 0) yield 'bend-faces';
      }
      stats.compactBends++;
    }
  }

  let segments = 0;
  for (const route of routes) {
    yield 'route';
    const rows = [1, .5, 0, -.5, -1]; walking = route;
    let stripFrom = null, stripTile = null;
    const strip = (from, to, target) => quad(target.strip, point(route, from, 1), point(route, to, 1), point(route, from, -1), point(route, to, -1),
      [[1, from.s], [1, to.s], [-1, from.s], [-1, to.s]], 1);
    for (let i = 0; i < route.points.length - 1; i++) {
      if (i && i % 256 === 0) yield 'segment-scan';
      const a = route.points[i], b = route.points[i + 1], structure = a.structure;
      if (structure === 'tunnel') {
        if (stripFrom && stripFrom !== a) strip(stripFrom, a, stripTile);
        stripFrom = null; stats.tunnelSegments++; continue;
      }
      const tile = at(route.kind, (a.x + b.x) / 2, (a.z + b.z) / 2);
      if (route.kind === 'expressway') {
        // one band per tile: a new tile closes the band so far in the tile it began in
        if (tile !== stripTile || !stripFrom) { if (stripFrom && stripFrom !== a) strip(stripFrom, a, stripTile); stripFrom = a; stripTile = tile; }
        if (b.s - stripFrom.s >= STRIP_STEP - 1e-9 || i + 2 >= route.points.length) { strip(stripFrom, b, tile); stripFrom = b; }
      }
      if (tile.sink && !onFootprint) continue; // a later call for one tile: the rest of the route costs nothing
      const ca = crossSection(route, a, structure), cb = crossSection(route, b, structure);
      // Planting uses the actual bed edges, including asymmetrical hillside fill.
      onFootprint?.([ca.sides[-1].foot, ca.sides[1].foot, cb.sides[1].foot, cb.sides[-1].foot]);
      if (tile.sink || onGround(route, structure)) { stats.surfaceSegments++; if (structure === 'bridge') stats.bridgeSegments++; continue; }
      const junctionFade = Math.min(1, Math.min(a.s, route.length - b.s) / Math.max(.03, route.halfWidth * 1.6));
      for (let j = 1; j < rows.length; j++) {
        const u = rows[j - 1], v = rows[j];
        quad(tile.surface, point(route, a, u), point(route, b, u), point(route, a, v), point(route, b, v), [[u, a.s], [u, b.s], [v, a.s], [v, b.s]], junctionFade);
      }
      const bridge = structure === 'bridge';
      for (const side of [-1, 1]) {
        const sa = ca.sides[side], sb = cb.sides[side];
        wall(tile.shoulder, sa.edge, sb.edge, sa.bevel, sb.bevel, side);
        wall(tile.bed, sa.bevel, sb.bevel, sa.base, sb.base, side);
        if (!bridge) wall(sa.retaining || sb.retaining ? tile.bed : tile.shoulder, sa.base, sb.base, sa.foot, sb.foot, side);
        const fromA = side > 0 ? sa.foot : ca.floor, toA = side > 0 ? ca.floor : sa.foot;
        const fromB = side > 0 ? sb.foot : cb.floor, toB = side > 0 ? cb.floor : sb.foot;
        quad(tile.bed, fromA, toA, fromB, toB, undefined, 0);
        if (bridge || Math.max(sa.edge.y - terrain(sa.edge), sb.edge.y - terrain(sb.edge)) > .030) guard(tile.rail, route, a, b, side);
      }
      stats.surfaceSegments++;
      if (bridge) stats.bridgeSegments++;
      if (++segments % 8 === 0) yield 'segments';
    }
    // A tiny service loop cannot carry full-width offset lanes. Its connected
    // outline becomes one grounded, closed road base, shown only in close views.
    yield* compactBends(route);
    for (const section of route.sections || []) {
      yield 'section';
      if (section.structure !== 'tunnel' && !onGround(route, section.structure)) {
        endCap(route, route.points[section.startIndex], section.structure, -1);
        endCap(route, route.points[section.endIndex], section.structure, 1);
        stats.closedSections++;
      }
      if (section.structure === 'bridge') {
        const length = section.end - section.start;
        if (length < .10) continue;
        const count = Math.max(1, Math.floor(length / .28));
        for (let i = 0; i < count; i++) {
          if (i && i % 8 === 0) yield 'piers';
          const p = sampleRoad(route, section.start + length * (i + .5) / count), tile = at(route.kind, p.x, p.z);
          const deckBottom = -depthOf(route, 'bridge'), pierWidth = halfWidth(route, p) * 1.18;
          let foot = Infinity;
          for (const x of [-pierWidth / 2, pierWidth / 2]) for (const z of [-.0075, .0075]) {
            const corner = local(p, x, 0, z);
            foot = Math.min(foot, terrain(corner) - (p.crossSlope || 0) * x - (p.ty || 0) * z - .012);
          }
          const height = p.y + deckBottom - foot;
          if (height < .008) continue;
          box(tile.stone, p, pierWidth, height, .015, 0, deckBottom - height / 2, 0);
          stats.piers++;
        }
      } else if (section.structure === 'tunnel') {
        if (section.startPortal ?? section.startIndex > 0) portal(route, section, section.startIndex, -1);
        if (section.endPortal ?? section.endIndex < route.points.length - 1) portal(route, section, section.endIndex, 1);
      }
    }
  }
  walking = null;
  if (!deferredTile) {
    let indexed = 0;
    for (const route of network.routes) { routeById.set(route.id, route); if (++indexed % 256 === 0) yield 'route-index'; }
  }
  let scanned = 0;
  for (const node of (deferredTile ?? network).junctions || []) {
    if (++scanned % 32 === 0) yield 'junction-scan';
    if (node.degree < 3) continue;
    const tile = at(node.kind, node.x, node.z, node);
    if (tile.sink && !onFootprint) continue;
    const radius = node.halfWidth * 1.05, c = { x: node.x, y: node.y + .0008, z: node.z };
    const endOf = id => { const r = routeById.get(id); return { r, section: r.startNode === node.id ? r.sections[0] : r.sections.at(-1) }; };
    const bridge = node.routeIds.every(id => endOf(id).section.structure === 'bridge');
    // (a junction of painted roads on the ground is painted too: each road's end is rounded off there, road-paint.js)
    if (painted && node.routeIds.every(id => { const { r, section } = endOf(id); return onGround(r, section.structure); })) {
      onFootprint?.(Array.from({ length: 16 }, (_, i) => ({ x: c.x + Math.cos(Math.PI * i / 8) * radius, y: c.y, z: c.z + Math.sin(Math.PI * i / 8) * radius })));
      stats.junctions++; continue;
    }
    const bottom = p => ({ ...p, y: bridge ? p.y - BRIDGE_DEPTH[node.kind] : Math.min(p.y - BASE_DEPTH[node.kind], terrain(p) - .005) });
    const floor = bottom(c), outline = [];
    for (let i = 0; i < 16; i++) {
      const a = Math.PI * 2 * i / 16, b = Math.PI * 2 * (i + 1) / 16;
      const pa = { x: c.x + Math.cos(a) * radius, y: c.y, z: c.z + Math.sin(a) * radius }, pb = { x: c.x + Math.cos(b) * radius, y: c.y, z: c.z + Math.sin(b) * radius };
      const fa = bottom(pa), fb = bottom(pb);
      outline.push(pa);
      triangle(tile.surface, c, pb, pa, undefined, 0);
      quad(tile.bed, pa, pb, fa, fb, undefined, 0);
      triangle(tile.bed, floor, fa, fb, undefined, 0);
    }
    onFootprint?.(outline);
    stats.junctions++;
    yield 'junction';
  }
  const built = [];
  for (const tile of tiles.values()) {
    const output = { key: tile.key, kind: tile.kind };
    for (const name of PARTS) output[name] = yield* geometry(tile[name], name === 'surface' || name === 'shoulder' || name === 'bed' || name === 'strip');
    built.push(output);
  }
  return { stats, later, tiles: built };
}

export function buildRoadGeometry(network, options) {
  const work = iterateRoadGeometry(network, options); let result;
  do { result = work.next(); } while (!result.done);
  return result.value;
}
