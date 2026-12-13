// Choose a clear view of a selected landmark without flattening the terrain.
// Coordinates and heightAt are in the same rendered map space. Angles are radians.
export function terrainClearance(from, to, heightAt, clearance = .08) {
  const horizontal = Math.hypot(from[0] - to[0], from[2] - to[2]);
  const count = Math.max(24, Math.min(256, Math.ceil(horizontal / .1)));
  let lowest = Infinity;
  for (let i = 0; i < count; i++) {
    // Include the camera, but leave the final point inside the selected model alone.
    const t = i / count;
    const x = from[0] + (to[0] - from[0]) * t;
    const z = from[2] + (to[2] - from[2]) * t;
    const y = from[1] + (to[1] - from[1]) * t;
    const ground = heightAt(x, z);
    if (!Number.isFinite(ground)) return -Infinity;
    lowest = Math.min(lowest, y - ground - clearance);
  }
  return lowest;
}

export function chooseTerrainView({ target, distance, phi, theta, heightAt, minPhi = .2, positionFor }) {
  const position = positionFor || ((p, a) => [
    target[0] + distance * Math.sin(p) * Math.sin(a),
    target[1] + distance * Math.cos(p),
    target[2] + distance * Math.sin(p) * Math.cos(a)
  ]);
  const candidates = [];
  for (const turn of [0, -Math.PI / 6, Math.PI / 6, -Math.PI / 3, Math.PI / 3]) {
    for (const lift of [0, .12, .24, .4, .6, 1]) {
      const p = Math.max(minPhi, phi - lift);
      candidates.push({ phi: p, theta: theta + turn, cost: Math.abs(p - phi) + Math.abs(turn) * .45 });
    }
  }
  candidates.sort((a, b) => a.cost - b.cost);
  let best = null;
  for (const candidate of candidates) {
    const from = position(candidate.phi, candidate.theta);
    const clearance = terrainClearance(from, target, heightAt);
    const result = { ...candidate, position: from, clearance, clear: clearance >= 0 };
    if (result.clear) return result;
    if (!best || clearance > best.clearance) best = result;
  }
  return best;
}
