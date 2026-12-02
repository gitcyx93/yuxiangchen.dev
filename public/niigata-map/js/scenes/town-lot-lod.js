// The same drawing oscillates a little less near its threshold with modest screen-space hysteresis.
// Use the largest repeated module that could visibly change: 27.2 cm tile pitch or 42 cm standing seam.
// The farthest point on an angled lot is not representative: use the lot's nearest camera-space depth.
export const LOT_MODULE = Object.freeze({ tile: .272, city: .42 });
export function perspectiveDepth(lot, eye, target) {
  const x = target[0] - eye[0], y = target[1] - eye[1], z = target[2] - eye[2], n = Math.hypot(x,y,z);
  if (!n) return 0;
  const a=x/n, b=y/n, c=z/n, theta=lot.ry ?? 0, cs=Math.cos(theta), sn=Math.sin(theta);
  const h=lot.H ?? 0, dx=lot.cx-eye[0], dy=lot.y+h/2-eye[1], dz=lot.cz-eye[2];
  const width=(lot.W ?? 0)/2+1, depth=(lot.D ?? 0)/2+1; // eaves and a projected strip in front of the wall
  return dx*a+dy*b+dz*c - Math.abs(a*cs-c*sn)*width - Math.abs(b)*h/2 - Math.abs(a*sn+c*cs)*depth;
}
export function lotFull(lot, eye, target, focalPx, wasFull) {
  if (!lot.mass) return true;
  const depth=perspectiveDepth(lot,eye,target);
  if (depth<=0 || !(focalPx>0)) return true;
  const seed = Math.imul(lot.seed ?? lot.id, 2654435761) >>> 0;
  const edge=1.66 + seed/4294967296*.28 - (wasFull ? .08 : 0);
  return (lot.house ? LOT_MODULE.tile : LOT_MODULE.city) * focalPx / depth >= edge;
}

// Emission and accumulated snow belong to the original detailed records, including their exact positions.
export const keepTownPieceInMiddle = (pm, i) => pm[i * 4 + 1] > 0 || pm[i * 4 + 2] > 0;

// Carry wall membership across a spatial split. Unrecognized records stay visible rather than vanishing.
export function townSliceRuns(bands, offset, count, start) {
  const out = []; let cursor = offset;
  const end = offset + count;
  for (const {id, data} of bands) {
    const first = Math.max(offset, data.start), last = Math.min(end, data.start + data.size);
    if (last <= first) continue;
    if (first > cursor) out.push({lot:-1,start:start+cursor-offset,size:first-cursor});
    out.push({lot:id,start:start+first-offset,size:last-first});
    cursor = last;
  }
  if (cursor < end) out.push({lot:-1,start:start+cursor-offset,size:end-cursor});
  return out;
}

// Keep only the drawn lots at the front of each shared GPU buffer. Unlike hiding
// the instances in a vertex shader, reducing mesh.count skips their vertex work.
// The sources are immutable for the lifetime of the block, so returning to a lot
// restores every attribute exactly, including its light, season and shadow data.
export function lotRuns(rows, attrs) {
  const source = attrs.map(attribute => ({ attribute, original: attribute.array.slice() }));
  let last = [];
  return active => {
    if (rows.every(({ lot }, i) => last[i] === !!active[lot])) return null;
    last = rows.map(({ lot }) => !!active[lot]);
    let count = 0;
    for (let i = 0; i < rows.length; i++) if (last[i]) {
      const { start, size } = rows[i];
      for (const { attribute, original } of source) {
        const s = attribute.itemSize;
        attribute.array.set(original.subarray(start * s, (start + size) * s), count * s);
      }
      count += size;
    }
    if (count) for (const { attribute } of source) {
      attribute.clearUpdateRanges(); attribute.addUpdateRange(0, count * attribute.itemSize);
      attribute.needsUpdate = true;
    }
    return count;
  };
}
