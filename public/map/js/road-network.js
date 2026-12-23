import { ART } from './art.js';
// Shared, world-space road centre lines and deck heights for the surface and its traffic.
// Source structure boundaries are retained: a tunnel follows its portals, not the mountain above it.
const EPS = 1e-8;
// The model (art.js, a trial 11-19): roads are narrower. Their width is fixed on the ground while the houses shrink to a
// fifth as the camera comes down (scale-law.js houseScale), so close up a local road was wider than a house is long.
// MODEL_ROAD of the width keeps a local road about two thirds of a close house's length; from afar it is a thinner line.
const MODEL_ROAD = .5, roadModel = typeof ART !== 'undefined' && ART.model ? MODEL_ROAD : 1;
// (exported: the half widths, for the lamps on the road, route-look.js roadLampRows)
export const DEFAULT_WIDTH = { expressway: .038 * roadModel, national: .021 * roadModel, local: .014 * roadModel };
const DEFAULT_LIFT = { expressway: .006, national: .005, local: .004 };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const mixPoint = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t,
  ...(Number.isFinite(a.sourceS) && Number.isFinite(b.sourceS) ? { sourceS: a.sourceS + (b.sourceS - a.sourceS) * t } : {}) });
const structureOf = s => s === 'bridge' || s === 'tunnel' ? s : 'surface';
const kindOf = k => k === 'road' ? 'national' : (k in DEFAULT_WIDTH ? k : 'national');

function sourceFeatures(transport) {
  if (transport.roadFeatures?.length) return transport.roadFeatures;
  return ['expressways', 'roads', 'localRoads'].flatMap((key, tier) =>
    (transport[key] || []).map((points, i) => ({ id: `${key}-${i}`, kind: ['expressway', 'national', 'local'][tier], structure: 'surface', points })));
}

function joinedLines(features, project, tolerance) {
  const edges = [];
  for (const feature of features) {
    const points = [];
    for (const coordinate of feature.points || []) {
      const projected = project(...coordinate), p = { x: projected[0], z: projected[1] };
      if (!Number.isFinite(p.x) || !Number.isFinite(p.z)) continue;
      if (!points.length || distance(points.at(-1), p) > EPS) points.push(p);
    }
    if (points.length < 2) continue;
    edges.push({ id: edges.length, sourceId: feature.id, kind: kindOf(feature.kind), structure: structureOf(feature.structure), level: Number(feature.level) || 0,
      rnkWidth: Number.isFinite(feature.rnkWidth) ? feature.rnkWidth : null, points });
  }
  const ends = [], buckets = new Map(), parent = [];
  const find = i => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
  let snappedEndpoints = 0;
  for (const edge of edges) for (const side of [0, 1]) {
    const p = side ? edge.points.at(-1) : edge.points[0], adjacent = side ? edge.points.at(-2) : edge.points[1];
    const length = distance(p, adjacent), dx = (p.x - adjacent.x) / length, dz = (p.z - adjacent.z) / length;
    const i = ends.length, end = { edge, side, p, dx, dz, i }; ends.push(end); parent.push(i);
    const bx = Math.floor(p.x / tolerance), bz = Math.floor(p.z / tolerance);
    for (let x = bx - 1; x <= bx + 1; x++) for (let z = bz - 1; z <= bz + 1; z++) {
      for (const j of buckets.get(`${edge.kind}:${x}:${z}`) || []) {
        const other = ends[j], gap = distance(p, other.p);
        if (gap > tolerance) continue;
        if (edge === other.edge && edge.points.length < 4) continue;
        // Exact feature seams can change bridge/tunnel level. Two nearby, separately elevated roads cannot.
        if (edge.level !== other.edge.level && edge.structure === other.edge.structure) continue;
        if (gap > tolerance * .3) {
          const gx = (other.p.x - p.x) / gap, gz = (other.p.z - p.z) / gap;
          if (dx * other.dx + dz * other.dz > -.8 || dx * gx + dz * gz < .9 || other.dx * gx + other.dz * gz > -.9) continue;
        }
        const a = find(i), b = find(j);
        if (a !== b) { parent[a] = b; if (gap > EPS) snappedEndpoints++; }
      }
    }
    const key = `${edge.kind}:${bx}:${bz}`;
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(i);
  }
  const nodes = new Map();
  for (const end of ends) {
    const id = find(end.i);
    if (!nodes.has(id)) nodes.set(id, { id, x: 0, z: 0, kind: end.edge.kind, ends: [] });
    const node = nodes.get(id); node.ends.push(end); node.x += end.p.x; node.z += end.p.z;
    end.edge[ end.side ? 'endNode' : 'startNode' ] = node;
  }
  for (const node of nodes.values()) {
    node.x /= node.ends.length; node.z /= node.ends.length;
    for (const end of node.ends) { end.p.x = node.x; end.p.z = node.z; }
  }
  const used = new Set(), lines = [];
  // Start at real ends/junctions before visiting the interior of a chain; isolated loops come last.
  const orderedEdges = edges.toSorted((a, b) => Number(b.startNode.ends.length !== 2 || b.endNode.ends.length !== 2) - Number(a.startNode.ends.length !== 2 || a.endNode.ends.length !== 2));
  for (const first of orderedEdges) {
    if (used.has(first.id)) continue;
    let edge = first, forward = first.startNode.ends.length !== 2 || first.endNode.ends.length === 2;
    const startNode = forward ? first.startNode : first.endNode;
    const points = [], segments = [], sourceIds = [];
    let endNode = startNode;
    while (edge && !used.has(edge.id)) {
      used.add(edge.id); sourceIds.push(edge.sourceId ?? edge.id);
      const ordered = forward ? edge.points : edge.points.toReversed();
      if (!points.length) points.push({ ...ordered[0] });
      for (let i = 1; i < ordered.length; i++) {
        if (distance(points.at(-1), ordered[i]) <= EPS) continue;
        points.push({ ...ordered[i] }); segments.push({ structure: edge.structure, level: edge.level, rnkWidth: edge.rnkWidth });
      }
      endNode = forward ? edge.endNode : edge.startNode;
      if (endNode.ends.length !== 2) break;
      const next = endNode.ends.find(e => !used.has(e.edge.id));
      if (!next) break;
      edge = next.edge; forward = next.side === 0;
    }
    if (points.length > 1) lines.push({ kind: first.kind, points, segments, startNode, endNode, sourceIds, closed: startNode === endNode });
  }
  return { lines, nodes, sourceCount: edges.length, snappedEndpoints };
}

function collapseParallelCarriageways(lines) {
  const groups = new Map(), removed = new Set(), replacements = new Map(), incidents = new Map(), movedNodes = new Map(); let pairs = 0, retainedBranches = 0;
  const pieces = line => {
    const result = []; let start = 0;
    for (let i = 1; i <= line.segments.length; i++) {
      const a = line.segments[start], b = line.segments[i];
      if (b && a.structure === b.structure && a.level === b.level) continue;
      const points = line.points.slice(start, i + 1), along = [0];
      for (let k = 1; k < points.length; k++) along.push(along.at(-1) + distance(points[k - 1], points[k]));
      result.push({ ...a, points, along, length: along.at(-1) }); start = i;
    }
    return result;
  };
  const at = (part, fraction) => {
    const s = part.length * fraction; let lo = 0, hi = part.points.length - 1;
    while (lo + 1 < hi) { const m = (lo + hi) >> 1; if (part.along[m] <= s) lo = m; else hi = m; }
    return mixPoint(part.points[lo], part.points[hi], (s - part.along[lo]) / Math.max(EPS, part.along[hi] - part.along[lo]));
  };
  const register = candidate => {
    const l = candidate.line, key = [l.startNode.id, l.endNode.id].sort((a, b) => a - b).join(':');
    if (!groups.has(key)) groups.set(key, []); groups.get(key).push(candidate);
  };
  const oriented = (line, startNode) => line.startNode === startNode ? line : { ...line, points: line.points.toReversed(), segments: line.segments.toReversed(), startNode: line.endNode, endNode: line.startNode };
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i]; if (l.kind !== 'expressway' || l.closed) continue;
    register({ line: l, indices: [i] });
    for (const node of [l.startNode, l.endNode]) {
      if (!incidents.has(node.id)) incidents.set(node.id, { node, indices: [] });
      incidents.get(node.id).indices.push(i);
    }
  }
  // One carriageway may have a single slip-road node while the other passes straight
  // through. Treat that two-piece side as a candidate, retaining its branch after merging.
  for (const { node, indices } of incidents.values()) {
    if (indices.length !== 3) continue;
    for (let i = 0; i < indices.length; i++) for (let j = i + 1; j < indices.length; j++) {
      const first = oriented(lines[indices[i]], lines[indices[i]].startNode === node ? lines[indices[i]].endNode : lines[indices[i]].startNode);
      const second = oriented(lines[indices[j]], node);
      if (first.startNode === second.endNode) continue;
      const firstLength = first.points.slice(1).reduce((s, p, k) => s + distance(first.points[k], p), 0);
      register({ indices: [indices[i], indices[j]], line: { ...first, points: [...first.points, ...second.points.slice(1)],
        segments: [...first.segments, ...second.segments], endNode: second.endNode,
        sourceIds: [...first.sourceIds, ...second.sourceIds], middle: { node, distance: firstLength } } });
    }
  }
  for (const candidates of groups.values()) for (let aIndex = 0; aIndex < candidates.length; aIndex++) {
    const ac = candidates[aIndex]; if (ac.indices.length !== 1) continue;
    const ai = ac.indices[0]; if (removed.has(ai) || replacements.has(ai)) continue;
    const a = ac.line, ap = pieces(a), al = ap.reduce((s, p) => s + p.length, 0);
    for (let bIndex = aIndex + 1; bIndex < candidates.length; bIndex++) {
      const bc = candidates[bIndex]; if (bc.indices.some(i => i === ai || removed.has(i) || replacements.has(i))) continue;
      const originalB = bc.line, reverse = a.startNode !== originalB.startNode, b = oriented(originalB, a.startNode);
      const bp = pieces(b), bl = bp.reduce((s, p) => s + p.length, 0);
      if (ap.length !== bp.length || Math.max(al, bl) > Math.min(al, bl) * 1.08) continue;
      let compatible = true;
      for (let j = 0; j < ap.length && compatible; j++) {
        if (ap[j].structure !== bp[j].structure || ap[j].level !== bp[j].level) { compatible = false; break; }
        const count = Math.max(2, Math.ceil(Math.max(ap[j].length, bp[j].length) / .02));
        for (let k = 0; k <= count; k++) if (distance(at(ap[j], k / count), at(bp[j], k / count)) > DEFAULT_WIDTH.expressway) { compatible = false; break; }
      }
      if (!compatible) continue;
      const points = [], segments = [], middleDistance = b.middle ? (reverse ? bl - b.middle.distance : b.middle.distance) : null;
      let bAlong = 0, middleIndex = -1;
      for (let j = 0; j < ap.length; j++) {
        const count = Math.max(2, Math.ceil(Math.max(ap[j].length, bp[j].length) / .012));
        const section = { structure: ap[j].structure, level: ap[j].level,
          rnkWidth: Math.max(ap[j].rnkWidth ?? 2, bp[j].rnkWidth ?? 2) >= 2 ? 4 : 2 };
        const middleFraction = middleDistance !== null && middleDistance >= bAlong - EPS && middleDistance <= bAlong + bp[j].length + EPS ? clamp((middleDistance - bAlong) / bp[j].length, 0, 1) : null;
        const fractions = Array.from({ length: count + 1 }, (_, k) => k / count);
        if (middleFraction !== null && !fractions.some(t => Math.abs(t - middleFraction) < EPS)) fractions.push(middleFraction);
        fractions.sort((x, y) => x - y);
        for (const fraction of fractions) {
          if (j && fraction === 0) { if (middleFraction === 0) middleIndex = points.length - 1; continue; }
          points.push(mixPoint(at(ap[j], fraction), at(bp[j], fraction), .5));
          if (points.length > 1) segments.push(section);
          if (middleFraction !== null && Math.abs(fraction - middleFraction) < EPS) middleIndex = points.length - 1;
        }
        bAlong += bp[j].length;
      }
      const merged = { ...a, points, segments, sourceIds: [...a.sourceIds, ...b.sourceIds] };
      if (b.middle && middleIndex > 0 && middleIndex < points.length - 1) {
        const node = b.middle.node, p = points[middleIndex]; movedNodes.set(node.id, p);
        replacements.set(ai, [
          { ...merged, id: `${a.sourceIds[0]}:a`, points: points.slice(0, middleIndex + 1), segments: segments.slice(0, middleIndex), endNode: node },
          { ...merged, id: `${a.sourceIds[0]}:b`, points: points.slice(middleIndex), segments: segments.slice(middleIndex), startNode: node },
        ]); retainedBranches++;
      } else replacements.set(ai, [merged]);
      for (const bi of bc.indices) removed.add(bi); pairs++; break;
    }
  }
  const result = lines.flatMap((line, i) => removed.has(i) ? [] : (replacements.get(i) || [line]));
  for (const line of result) for (const [node, index] of [[line.startNode, 0], [line.endNode, line.points.length - 1]]) {
    const moved = movedNodes.get(node.id); if (!moved) continue;
    node.x = moved.x; node.z = moved.z; line.points[index] = { ...moved };
  }
  return { lines: result, pairs, retainedBranches };
}

function simplifyPoints(points, tolerance) {
  if (points.length < 3) return points;
  const keep = new Set([0, points.length - 1]), pending = [[0, points.length - 1]];
  while (pending.length) {
    const [first, last] = pending.pop(), a = points[first], b = points[last], dx = b.x - a.x, dz = b.z - a.z, length2 = dx * dx + dz * dz;
    let farthest = tolerance * tolerance, index = -1;
    for (let i = first + 1; i < last; i++) {
      const p = points[i], t = length2 ? clamp(((p.x - a.x) * dx + (p.z - a.z) * dz) / length2, 0, 1) : 0;
      const error2 = (p.x - a.x - dx * t) ** 2 + (p.z - a.z - dz * t) ** 2;
      if (error2 > farthest) { farthest = error2; index = i; }
    }
    if (index >= 0) { keep.add(index); pending.push([first, index], [index, last]); }
  }
  // A small closed loop still needs a shape, even when it fits inside one exaggerated road width.
  if (keep.size === 2 && distance(points[0], points.at(-1)) < EPS) return points;
  return [...keep].sort((a, b) => a - b).map(i => points[i]);
}

function generalizedLine(line, halfWidth) {
  let sourceS = 0;
  const source = line.points.map((p, i) => {
    if (i) sourceS += distance(line.points[i - 1], p);
    return { ...p, sourceS };
  });
  const changes = [];
  for (let i = 0; i < line.segments.length; i++) {
    const section = line.segments[i], previous = changes.at(-1);
    if (!previous || section.structure !== previous.structure || section.level !== previous.level || section.rnkWidth !== previous.rnkWidth) changes.push({ ...section, sourceS: source[i].sourceS });
  }
  // Generalize the centre line before placing structure transitions. A five-metre bridge
  // fragment must not force a hundred-metre-wide map road into a five-metre turn radius.
  const points = simplifyPoints(source, halfWidth * .4);
  let index = 0;
  const segments = points.slice(0, -1).map(p => {
    while (index + 1 < changes.length && changes[index + 1].sourceS <= p.sourceS) index++;
    return changes[index];
  });
  return { ...line, points, segments, changes };
}

// sharp(x, z): true where a corner keeps close to its source (a scene that lays its own roads: near-scenes.js ownRoads)
function roundedLine(line, halfWidth, step, sharp = null) {
  const { points, segments } = line, result = [];
  const append = (p, section) => {
    const last = result.at(-1);
    if (last && distance(last, p) <= EPS) { last.structure = section.structure; last.level = section.level; last.rnkWidth = section.rnkWidth; return; }
    result.push({ ...p, structure: section.structure, level: section.level, rnkWidth: section.rnkWidth });
  };
  const straightTo = (p, section) => {
    const a = result.at(-1);
    if (!a) { append(p, section); return; }
    const count = Math.max(1, Math.ceil(distance(a, p) / step));
    a.structure = section.structure; a.level = section.level;
    for (let j = 1; j <= count; j++) append(mixPoint(a, p, j / count), section);
  };
  append(points[0], segments[0]);
  for (let i = 1; i < points.length - 1; i++) {
    const a = points[i - 1], p = points[i], b = points[i + 1], before = segments[i - 1], after = segments[i];
    const la = distance(a, p), lb = distance(p, b);
    const cosine = ((p.x - a.x) * (b.x - p.x) + (p.z - a.z) * (b.z - p.z)) / (la * lb);
    const sine = Math.sqrt(Math.max(0, (1 - cosine) / 2)), cosine2 = Math.max(.001, (1 + cosine) / 2);
    const targetCut = halfWidth * 2.1 * sine / cosine2;
    const corridorCut = halfWidth * 3 / Math.max(.1, Math.sqrt(Math.max(0, 1 - cosine * cosine)));
    const cut = Math.min(targetCut, corridorCut, la * .45, lb * .45, sharp?.(p.x, p.z) ? halfWidth * .6 : Infinity);
    // Rounding stays inside the drawn road corridor; structure boundaries are mapped onto it below.
    if (cosine > .999 || cosine < -.9999 || cut < .0002) {
      straightTo(p, before); result.at(-1).structure = after.structure; result.at(-1).level = after.level; continue;
    }
    const enter = mixPoint(p, a, cut / la), leave = mixPoint(p, b, cut / lb);
    straightTo(enter, before);
    const count = Math.max(5, Math.ceil(2 * cut / Math.min(step, halfWidth * .35)));
    for (let j = 1; j <= count; j++) {
      const t = j / count, u = 1 - t;
      append({ x: u * u * enter.x + 2 * u * t * p.x + t * t * leave.x, z: u * u * enter.z + 2 * u * t * p.z + t * t * leave.z,
        sourceS: u * u * enter.sourceS + 2 * u * t * p.sourceS + t * t * leave.sourceS }, before);
    }
  }
  straightTo(points.at(-1), segments.at(-1));
  const mapped = [], changes = line.changes || [], first = changes[0];
  if (!first) return result;
  let current = 0;
  for (let i = 0; i < result.length - 1; i++) {
    const a = result[i], b = result[i + 1];
    while (current + 1 < changes.length && changes[current + 1].sourceS <= a.sourceS + EPS) current++;
    mapped.push({ ...a, structure: changes[current].structure, level: changes[current].level, rnkWidth: changes[current].rnkWidth });
    while (current + 1 < changes.length && changes[current + 1].sourceS < b.sourceS - EPS) {
      const section = changes[++current], t = (section.sourceS - a.sourceS) / (b.sourceS - a.sourceS);
      mapped.push({ ...mixPoint(a, b, t), structure: section.structure, level: section.level, rnkWidth: section.rnkWidth });
    }
  }
  const last = result.at(-1);
  while (current + 1 < changes.length && changes[current + 1].sourceS <= last.sourceS + EPS) current++;
  mapped.push({ ...last, structure: changes[current].structure, level: changes[current].level, rnkWidth: changes[current].rnkWidth });
  return mapped;
}

function setFrames(points, closed = false, frameSpan = .015) {
  let along = 0;
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    if (i) along += distance(points[i - 1], p);
    p.s = along;
  }
  const at = (distanceAlong) => {
    const s = closed && along > 0 ? ((distanceAlong % along) + along) % along : clamp(distanceAlong, 0, along);
    let lo = 0, hi = points.length - 1;
    while (lo + 1 < hi) { const middle = (lo + hi) >> 1; if (points[middle].s <= s) lo = middle; else hi = middle; }
    const a = points[lo], b = points[hi], t = (s - a.s) / Math.max(EPS, b.s - a.s);
    return { ...mixPoint(a, b, t), y: Number.isFinite(a.y) && Number.isFinite(b.y) ? a.y + (b.y - a.y) * t : 0 };
  };
  for (const p of points) {
    // A structure split can be micrometres from a curve vertex. Sampling by arc length,
    // instead of by neighbouring array indices, gives both samples the same smooth frame.
    const a = at(p.s - frameSpan), b = at(p.s + frameSpan), norm = distance(a, b) || 1;
    p.tx = (b.x - a.x) / norm; p.tz = (b.z - a.z) / norm;
    p.nx = -p.tz; p.nz = p.tx;
    p.ty = (b.y - a.y) / norm;
  }
  return along;
}

function limitWidths(points, standardWidth) {
  for (const p of points) p.halfWidth = Math.min(p.halfWidth ?? p.targetHalfWidth ?? standardWidth, p.targetHalfWidth ?? standardWidth);
  // Keep the outer verge moving forward too. On a truly tight hairpin, width yields
  // smoothly to the source curve instead of folding the inside lane over itself.
  for (let pass = 0; pass < 24; pass++) {
    for (let i = 1; i < points.length; i++) points[i].halfWidth = Math.min(points[i].halfWidth, points[i - 1].halfWidth + (points[i].s - points[i - 1].s) * .2);
    for (let i = points.length - 2; i >= 0; i--) points[i].halfWidth = Math.min(points[i].halfWidth, points[i + 1].halfWidth + (points[i + 1].s - points[i].s) * .2);
    let changed = false;
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1], b = points[i], dx = b.x - a.x, dz = b.z - a.z, length2 = dx * dx + dz * dz;
      const offset = Math.abs((b.nx * b.halfWidth - a.nx * a.halfWidth) * dx + (b.nz * b.halfWidth - a.nz * a.halfWidth) * dz);
      if (offset * 1.48 > length2 * .80 && offset > EPS * EPS) {
        const factor = length2 * .78 / (offset * 1.48);
        a.halfWidth *= factor; b.halfWidth *= factor; changed = true;
      }
    }
    if (!changed) break;
  }
}

function crossSlopes(points, heightAt, halfWidth) {
  const length = points.at(-1).s, approach = Math.max(.09, halfWidth * 3), rate = .9;
  for (const p of points) {
    const width = p.halfWidth ?? halfWidth;
    const left = heightAt(p.x - p.nx * width, p.z - p.nz * width);
    const right = heightAt(p.x + p.nx * width, p.z + p.nz * width);
    const t = clamp(Math.min(p.s, length - p.s) / approach, 0, 1);
    // A modest crossfall follows the slope; graph junctions remain level so that
    // separate roads meet on one apron. The road bed supplies the remaining fill.
    p.crossSlope = clamp((right - left) / Math.max(EPS, 2 * width), -.18, .18) * t * t * (3 - 2 * t);
  }
  // Terrain triangles can change gradient abruptly. Limit bank changes by
  // distance so neither the pavement nor the car body snaps between faces.
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i], change = (b.s - a.s) * rate;
    b.crossSlope = clamp(b.crossSlope, a.crossSlope - change, a.crossSlope + change);
  }
  points.at(-1).crossSlope = 0;
  for (let i = points.length - 2; i >= 0; i--) {
    const a = points[i], b = points[i + 1], change = (b.s - a.s) * rate;
    a.crossSlope = clamp(a.crossSlope, b.crossSlope - change, b.crossSlope + change);
  }
}

function structureBanks(points, sections) {
  for (const section of sections) {
    if (section.structure === 'surface') continue;
    const start = points[section.startIndex], end = points[section.endIndex], length = section.end - section.start;
    for (let i = section.startIndex + 1; i < section.endIndex; i++) {
      const p = points[i], t = (p.s - section.start) / Math.max(EPS, length);
      p.crossSlope = start.crossSlope + (end.crossSlope - start.crossSlope) * t;
    }
  }
}

function sectionsOf(points) {
  const sections = [];
  for (let i = 0; i < points.length - 1; i++) {
    const p = points[i], previous = sections.at(-1);
    if (previous && previous.structure === p.structure && previous.level === p.level) {
      previous.endIndex = i + 1; previous.end = points[i + 1].s;
    } else sections.push({ structure: p.structure, level: p.level, start: p.s, end: points[i + 1].s, startIndex: i, endIndex: i + 1 });
  }
  return sections;
}

function structureProfile(points, sections) {
  for (const section of sections) {
    const start = points[section.startIndex], end = points[section.endIndex], span = section.end - section.start;
    if (section.structure === 'surface' || span <= EPS) continue;
    const y0 = start.y, y1 = end.y;
    for (let i = section.startIndex + 1; i < section.endIndex; i++) {
      const p = points[i], t = (p.s - section.start) / span, chordY = y0 + (y1 - y0) * t;
      p.y = section.structure === 'tunnel' ? chordY : Math.max(p.y, chordY + Math.sin(Math.PI * t) * Math.min(.025, span * .04));
    }
  }
}

function profile(line, options) {
  const { heightAt, baseY, roadLift, widths, step } = options, halfWidth = widths[line.kind] ?? DEFAULT_WIDTH[line.kind];
  const lift = typeof roadLift === 'function' ? roadLift(line.kind) : (typeof roadLift === 'number' ? roadLift : DEFAULT_LIFT[line.kind]);
  const camber = line.kind === 'expressway' ? .0012 : .0009;
  let points = roundedLine(generalizedLine(line, halfWidth), halfWidth, step, options.sharp);
  const rankWidths = line.kind === 'expressway' ? [.24, .36, .65, .84, 1] : [.43, .57, .76, 1, 1];
  for (const p of points) p.targetHalfWidth = halfWidth * (p.rnkWidth === null || p.rnkWidth === undefined ? 1 : rankWidths[clamp(p.rnkWidth, 0, 4)]);
  setFrames(points, line.closed, halfWidth * .8);
  limitWidths(points, halfWidth);
  crossSlopes(points, heightAt, halfWidth);
  const ground = (p, nx = p.nx, nz = p.nz) => {
    let h = -Infinity;
    const width = p.halfWidth ?? halfWidth;
    for (const side of [-1, -.5, 0, .5, 1]) {
      const offset = width * side;
      h = Math.max(h, heightAt(p.x + nx * offset, p.z + nz * offset) - (p.crossSlope ?? 0) * offset);
    }
    return baseY + h + lift;
  };
  // A short chord can cross a visible ridge even when its endpoints are both on the surface.
  const refined = [];
  const split = (a, b, depth) => {
    const midpoint = { ...mixPoint(a, b, .5), halfWidth: (a.halfWidth + b.halfWidth) / 2,
      crossSlope: (a.crossSlope + b.crossSlope) / 2 }, len = distance(a, b), nx = -(b.z - a.z) / len, nz = (b.x - a.x) / len;
    const y = ground(midpoint, nx, nz);
    if (a.structure === 'surface' && depth < 4 && len > .0025 && Math.abs(y - (a.y + b.y) * .5) > .002) {
      const m = { ...midpoint, y, structure: a.structure, level: a.level, rnkWidth: a.rnkWidth,
        targetHalfWidth: (a.targetHalfWidth + b.targetHalfWidth) / 2, nx, nz };
      split(a, m, depth + 1); split(m, b, depth + 1);
    } else refined.push(a);
  };
  for (const point of points) point.y = ground(point);
  for (let i = 0; i < points.length - 1; i++) split(points[i], points[i + 1], 0);
  refined.push(points.at(-1)); points = refined;
  const length = setFrames(points, line.closed, halfWidth * .8);
  limitWidths(points, halfWidth);
  crossSlopes(points, heightAt, halfWidth);
  const sections = sectionsOf(points);
  structureBanks(points, sections);
  for (const point of points) point.y = ground(point);
  for (const section of sections) {
    if (section.structure !== 'tunnel') continue;
    section.startPortal = section.startIndex > 0 ? points[section.startIndex - 1].structure !== 'tunnel' : line.startNode.ends.some(e => e.edge.structure !== 'tunnel');
    section.endPortal = section.endIndex < points.length - 1 ? points[section.endIndex].structure !== 'tunnel' : line.endNode.ends.some(e => e.edge.structure !== 'tunnel');
  }
  structureProfile(points, sections);
  setFrames(points, line.closed, halfWidth * .8);
  return { id: `road-${line.kind}-${line.id ?? line.sourceIds[0]}`, kind: line.kind, halfWidth, camber,
    points, length, closed: line.closed, sections, sourceIds: line.sourceIds,
    startNode: line.startNode.id, endNode: line.endNode.id };
}

export function buildRoadNetwork(transport, {
  project = (x, z) => [x, z], heightAt = () => 0, baseY = 0, roadLift,
  widths = DEFAULT_WIDTH, step = .02, snapTolerance = .002, sharp = null,
} = {}) {
  const joined = joinedLines(sourceFeatures(transport || {}), project, snapTolerance);
  const simplified = collapseParallelCarriageways(joined.lines);
  const routes = simplified.lines.map(line => profile(line, { heightAt, baseY, roadLift, widths, step, sharp }));
  const ends = new Map();
  for (const route of routes) for (const side of [0, 1]) {
    const nodeId = side ? route.endNode : route.startNode;
    if (!ends.has(nodeId)) ends.set(nodeId, []);
    ends.get(nodeId).push({ route, point: side ? route.points.at(-1) : route.points[0] });
  }
  const junctions = [];
  for (const [nodeId, connections] of ends) {
    const node = joined.nodes.get(nodeId);
    if (node.ends.length < 3) continue;
    const y = Math.max(...connections.map(c => c.point.y)), width = Math.max(...connections.map(c => c.point.halfWidth));
    for (const c of connections) c.point.y = y;
    junctions.push({ id: nodeId, x: node.x, y, z: node.z, kind: node.kind, degree: node.ends.length,
      halfWidth: width, routeIds: connections.map(c => c.route.id) });
  }
  for (const route of routes) {
    // A portal at a junction uses that junction's deck height, including its longitudinal approach.
    structureProfile(route.points, route.sections);
    setFrames(route.points, route.closed, route.halfWidth * .8);
    limitWidths(route.points, route.halfWidth);
  }
  // The shared apron joins different road widths. A narrow slip road must not pinch
  // an otherwise wide motorway down to its own width at every interchange.
  for (const node of junctions) node.halfWidth = Math.max(...ends.get(node.id).map(c => c.point.halfWidth));
  return { routes, junctions, stats: { sourceFeatures: joined.sourceCount, routes: routes.length,
    joinedFeatures: joined.sourceCount - routes.length, snappedEndpoints: joined.snappedEndpoints, parallelPairs: simplified.pairs, retainedBranches: simplified.retainedBranches,
    points: routes.reduce((n, r) => n + r.points.length, 0), junctions: junctions.length,
    structures: routes.reduce((counts, route) => { for (const s of route.sections) counts[s.structure]++; return counts; }, { surface: 0, bridge: 0, tunnel: 0 }) } };
}

export function roadSurfaceHeight(route, point, lateralOffset = 0) {
  const width = point.halfWidth ?? route.halfWidth, side = Math.min(1, Math.abs(lateralOffset) / Math.max(EPS, width));
  return point.y + (point.crossSlope ?? 0) * lateralOffset - route.camber * (width / route.halfWidth) * side * side;
}

export function sampleRoad(route, distanceAlong, laneOffset = 0, out = {}) {
  const { points, length } = route;
  const s = route.closed && length > 0 ? ((distanceAlong % length) + length) % length : clamp(distanceAlong, 0, length);
  let lo = 0, hi = points.length - 1;
  while (lo + 1 < hi) { const middle = (lo + hi) >> 1; if (points[middle].s <= s) lo = middle; else hi = middle; }
  const a = points[lo], b = points[hi], t = clamp((s - a.s) / Math.max(EPS, b.s - a.s), 0, 1);
  const side = laneOffset / route.halfWidth, aw = a.halfWidth ?? route.halfWidth, bw = b.halfWidth ?? route.halfWidth;
  let tx = a.tx + (b.tx - a.tx) * t, tz = a.tz + (b.tz - a.tz) * t;
  const norm = Math.hypot(tx, tz) || 1; tx /= norm; tz /= norm;
  out.s = s; out.tx = tx; out.tz = tz; out.ty = a.ty + (b.ty - a.ty) * t; out.nx = -tz; out.nz = tx;
  out.halfWidth = aw + (bw - aw) * t; out.widthScale = out.halfWidth / route.halfWidth;
  out.x = (a.x + a.nx * aw * side) * (1 - t) + (b.x + b.nx * bw * side) * t;
  out.z = (a.z + a.nz * aw * side) * (1 - t) + (b.z + b.nz * bw * side) * t;
  out.y = roadSurfaceHeight(route, a, aw * side) * (1 - t) + roadSurfaceHeight(route, b, bw * side) * t;
  out.crossSlope = (a.crossSlope ?? 0) * (1 - t) + (b.crossSlope ?? 0) * t;
  const lateralSlope = out.crossSlope - 2 * route.camber * clamp(side, -1, 1) / route.halfWidth;
  const upx = out.tz * lateralSlope - out.tx * out.ty, upz = -out.tx * lateralSlope - out.tz * out.ty;
  const upLength = Math.hypot(upx, 1, upz);
  out.upx = upx / upLength; out.upy = 1 / upLength; out.upz = upz / upLength;
  out.structure = a.structure; out.level = a.level; out.tunnel = a.structure === 'tunnel'; out.bridge = a.structure === 'bridge';
  return out;
}
