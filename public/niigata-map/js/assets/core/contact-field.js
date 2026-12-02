// Stage only. Slice rigid shadow casters just above the table and bake the distance to
// those contours. Eaves, crowns and grass never stamp the floor. No second scene copy.
import * as THREE from 'three';

const SLICE = .045, REACH = .30, CELL = .04;
export function bakeFootContacts(root, bounds) {
  if (bounds.isEmpty()) bounds = new THREE.Box3(new THREE.Vector3(), new THREE.Vector3());
  const minX = bounds.min.x - REACH - CELL, minZ = bounds.min.z - REACH - CELL;
  // Leave a clear border for clamped bilinear reads outside the field.
  const sizeX = bounds.max.x - minX + REACH + CELL, sizeZ = bounds.max.z - minZ + REACH + CELL;
  const cell = Math.max(CELL, sizeX / 2048, sizeZ / 2048);
  const w = Math.max(1, Math.ceil(sizeX / cell)), h = Math.max(1, Math.ceil(sizeZ / cell));
  const pixels = new Uint8Array(w * h);
  function stamp(ax, az, bx, bz) {
    const dx = bx - ax, dz = bz - az, sq = dx * dx + dz * dz;
    const x0 = Math.max(0, Math.floor((Math.min(ax,bx)-REACH-minX)/cell)), x1 = Math.min(w-1, Math.ceil((Math.max(ax,bx)+REACH-minX)/cell));
    const z0 = Math.max(0, Math.floor((Math.min(az,bz)-REACH-minZ)/cell)), z1 = Math.min(h-1, Math.ceil((Math.max(az,bz)+REACH-minZ)/cell));
    for (let j=z0; j<=z1; j++) for (let i=x0; i<=x1; i++) {
      const x = minX+(i+.5)*cell-ax, z = minZ+(j+.5)*cell-az;
      const t = sq ? Math.max(0, Math.min(1,(x*dx+z*dz)/sq)) : 0;
      const a = Math.max(0, 1 - Math.sqrt((x-t*dx)**2 + (z-t*dz)**2) / REACH);
      pixels[j*w+i] = Math.max(pixels[j*w+i], Math.round(255 * a*a*(3-2*a)));
    }
  }
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  function slice(one, two, three) {
    const s = (SLICE-one.y)/(two.y-one.y), t = (SLICE-one.y)/(three.y-one.y);
    stamp(one.x+s*(two.x-one.x), one.z+s*(two.z-one.z), one.x+t*(three.x-one.x), one.z+t*(three.z-one.z));
  }
  root.updateWorldMatrix(true, true);
  root.traverse(o => {
    if (!o.castShadow || !o.material?.userData?.contactCaster || o.material.alphaMap) return;
    const {index, attributes:{position:p}} = o.geometry, n = index?.count ?? p.count;
    for (let i=0; i<n; i+=3) {
      a.fromBufferAttribute(p, index ? index.getX(i) : i).applyMatrix4(o.matrixWorld);
      b.fromBufferAttribute(p, index ? index.getX(i+1) : i+1).applyMatrix4(o.matrixWorld);
      c.fromBufferAttribute(p, index ? index.getX(i+2) : i+2).applyMatrix4(o.matrixWorld);
      const A = a.y < SLICE, B = b.y < SLICE, C = c.y < SLICE;
      if (A === B && B === C) continue;
      if (B === C) slice(a,b,c); else if (A === C) slice(b,c,a); else slice(c,a,b);
    }
  });
  const texture = new THREE.DataTexture(pixels, w, h, THREE.RedFormat);
  texture.minFilter = texture.magFilter = THREE.LinearFilter; texture.needsUpdate = true;
  return { texture, uv: new THREE.Vector4(minX, minZ, 1/(w*cell), 1/(h*cell)) };
}
