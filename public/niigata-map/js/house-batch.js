import { BufferGeometry, Frustum, InstancedBufferAttribute, InstancedMesh, Matrix4, Mesh, Sphere, Vector4 } from 'three';
import { modelWorldMatrix } from 'three/tsl';

const CELL = 20, CACHE_SIZE = 8;
const TILE_MATRIX = ['aHouseTileX', 'aHouseTileY', 'aHouseTileZ', 'aHouseTileOrigin'];
const HOUSE_PAGE = Symbol('house submission page');
const schema = a => [a.itemSize, a.normalized, a.meshPerAttribute, a.array.constructor.name];
const fieldsOf = mesh => Object.entries(mesh.geometry.attributes).filter(([, a]) => a.isInstancedBufferAttribute);

export function housePageKey(proto, mesh, shadow) {
  const u = mesh.userData;
  return JSON.stringify([proto.id, mesh.material.id, mesh.customDepthMaterial?.id, mesh.customDistanceMaterial?.id,
    fieldsOf(mesh).map(([k, a]) => [k, ...schema(a)]).sort(([a], [b]) => a.localeCompare(b)),
    mesh.instanceColor && schema(mesh.instanceColor), u.tier, u.fade, u.nearSwap, u.shrink, u.roofSnowCap,
    mesh.layers.mask, shadow, mesh.receiveShadow, mesh.renderOrder,
    Math.floor(mesh.position.x / CELL), Math.floor(mesh.position.z / CELL)]);
}

export function skipRoofCap(mesh, view, main, scene, snow) {
  return view === main && view.layers.mask === 1 && !scene.overrideMaterial && !mesh.castShadow &&
    mesh.userData.roofSnowCap && snow <= .02;
}

// Keep the original (tile translation × local instance matrix) in both passes. Folding the tile translation into
// matrix[3] changes the rounding of both clip positions and instanceOrigin() (used by city masks and near-swap).
// Three r186's mediump model-view node uses this same modelWorldMatrix uniform. Only page builders redirect it.
export function installTileTransform(backend) {
  const create = backend.createNodeBuilder;
  if (!create) return () => {};
  const wrap = backend.createNodeBuilder = function (object, renderer) {
    const b = create.call(this, object, renderer);
    if (!object?.geometry?.hasAttribute(TILE_MATRIX[3])) return b;
    const property = b.getPropertyName;
    b.getPropertyName = function (node, stage = this.shaderStage) {
      if (stage === 'vertex' && node.node === modelWorldMatrix.uniformNode) {
        const columns = TILE_MATRIX.map(name => {
          const input = this.geometry.hasAttribute('mapPacked_' + name) ? 'mapPacked_' + name : name;
          return property.call(this, this.getAttribute(input, 'vec4'), stage);
        });
        return `mat4x4<f32>(${columns.join(',')})`;
      }
      return property.call(this, node, stage);
    };
    return b;
  };
  return () => { if (backend.createNodeBuilder === wrap) backend.createNodeBuilder = create; };
}

function payload(mesh) {
  return { id: mesh.id, count: mesh.count, position: mesh.position.clone(), bound: mesh.boundingSphere.clone().translate(mesh.position),
    matrix: mesh.instanceMatrix.array, color: mesh.instanceColor, fields: fieldsOf(mesh) };
}

function copyStream(example, n) {
  return new InstancedBufferAttribute(new example.array.constructor(n * example.itemSize), example.itemSize, example.normalized, example.meshPerAttribute);
}

function makePage(bucket, ids, matrixAttribute) {
  const { root, proto } = bucket, sources = ids.map(i => bucket.tiles[i]), first = sources[0];
  const geometry = proto.clone(), n = sources.reduce((count, t) => count + t.count, 0);
  const page = new InstancedMesh(geometry, root.material, 0);
  page.count = n; page.instanceMatrix = matrixAttribute(new Float32Array(n * 16));
  page.instanceColor = first.color && copyStream(first.color, n);
  const fields = first.fields.map(([key, source]) => { const a = copyStream(source, n); geometry.setAttribute(key, a); return a; });
  const multipleOrigins = sources.some(t => !first.position.equals(t.position));
  const tileMatrix = multipleOrigins ? TILE_MATRIX.map(name => {
    const array = new Float32Array(n * 4);
    geometry.setAttribute(name, new InstancedBufferAttribute(array, 4)); return array;
  }) : null;
  if (!tileMatrix) page.position.copy(first.position);
  page.boundingSphere = new Sphere().makeEmpty();
  let offset = 0;
  for (const t of sources) {
    page.instanceMatrix.array.set(t.matrix, offset * 16);
    if (page.instanceColor) page.instanceColor.array.set(t.color.array, offset * t.color.itemSize);
    for (let j = 0; j < fields.length; j++) {
      const key = first.fields[j][0], source = t.fields.find(([name]) => name === key)[1];
      fields[j].array.set(source.array, offset * source.itemSize);
    }
    if (tileMatrix) for (let i = offset; i < offset + t.count; i++) {
      const base = i * 4;
      tileMatrix[0][base] = tileMatrix[1][base + 1] = tileMatrix[2][base + 2] = tileMatrix[3][base + 3] = 1;
      t.position.toArray(tileMatrix[3], base);
    }
    page.boundingSphere.union(t.bound); offset += t.count;
  }
  page.boundingSphere.center.sub(page.position);
  Object.assign(page.userData, root.userData);
  page.customDepthMaterial = root.customDepthMaterial; page.customDistanceMaterial = root.customDistanceMaterial;
  page.receiveShadow = root.receiveShadow; page.renderOrder = root.renderOrder;
  page.frustumCulled = false; // the original tile spheres have already been tested against this pass's frustum
  page.updateMatrixWorld(true); page.matrixAutoUpdate = false;
  return page;
}

// A static-submit page stays outside the scene. Source meshes remain the selection and shadow authority.
export function makeStaticPrototypePage(proto, meshes, matrixAttribute) {
  const tiles = meshes.map(payload);
  return makePage({ root: meshes[0], proto, tiles }, tiles.map((_, i) => i), matrixAttribute);
}

// A scene entry owns the layer/shadow state and the union of its logical tile bounds. The renderer projects an
// immutable page for the actual tile subset requested by each pass. Main and sun may use different pages without
// overwriting a buffer referenced by a pending GPU command. No old tile meshes are retained or traversed.
export function installHousePages({ renderer, scene, camera, shadowCamera, matrixAttribute, register, invalidate, snow, batch = true }) {
  if (!renderer.isWebGPURenderer || !renderer.backend?.isWebGPUBackend) return null;
  let mainList;
  const projectColour = renderer._projectObject;
  renderer._projectObject = function (object, view, group, list, clipping) {
    if (object === scene && view === camera) mainList = this.getMRT?.() ? null : list;
    if (object.userData.roofSnowCap && list === mainList && skipRoofCap(object, view, camera, scene, snow())) return;
    return projectColour.call(this, object, view, group, list, clipping);
  };
  // The capture gate is stricter than the draw budget. Keep the page path opt-in until the
  // whole-map comparison against the unbatched build is byte-identical, not just the same-tab control.
  if (!batch || renderer.highPrecision) return { add: () => false, setShadow() {} };
  const buckets = new Map();
  const frustum = new Frustum(), projection = new Matrix4(), sortPoint = new Vector4();
  let epoch = 0;
  const project = projectColour;
  installTileTransform(renderer.backend);
  let disposed = [];
  function retire(page) { if (page) disposed.push(page); }
  function drain() {
    for (const page of disposed) {
      page.geometry.dispose();
      page.dispose();
      renderer._attributes.delete(page.instanceMatrix);
      if (page.instanceColor) renderer._attributes.delete(page.instanceColor);
    }
    disposed = [];
  }
  renderer._projectObject = function (object, view, group, list, clipping) {
    if (object === scene) {
      if (view === camera) { drain(); epoch++; mainList = this.getMRT?.() ? null : list; }
      projection.multiplyMatrices(view.projectionMatrix, view.matrixWorldInverse);
      frustum.setFromProjectionMatrix(projection, view.coordinateSystem, view.reversedDepth);
    }
    if (object.userData.roofSnowCap && list === mainList && skipRoofCap(object, view, camera, scene, snow())) return;
    const bucket = object[HOUSE_PAGE];
    if (!bucket) return project.call(this, object, view, group, list, clipping);
    if (!object.visible || !object.layers.test(view.layers) || (view === shadowCamera && !object.castShadow) ||
        (!view.isArrayCamera && !frustum.intersectsSphere(object.boundingSphere))) return;
    const ids = [];
    const sort = [];
    for (let i = 0; i < bucket.tiles.length; i++) {
      const t = bucket.tiles[i];
      if (view.isArrayCamera || frustum.intersectsSphere(t.bound)) {
        const p = bucket.proto.boundingSphere.center, x = t.position;
        const z = sortPoint.set(p.x + x.x, p.y + x.y, p.z + x.z, 1).applyMatrix4(projection).z;
        sort.push({ i, z, id: t.id });
      }
    }
    if (!sort.length) return;
    sort.sort((a, b) => a.z - b.z || a.id - b.id);
    ids.push(...sort.map(t => t.i));
    function submit(selected, anchor) {
      const key = selected.join(',');
      let entry = bucket.pages.get(key);
      if (!entry) {
        entry = { page: makePage(bucket, selected, matrixAttribute), epoch };
        bucket.pages.set(key, entry);
      } else {
        bucket.pages.delete(key); bucket.pages.set(key, entry); entry.epoch = epoch;
      }
      const page = entry.page;
      page.layers.mask = object.layers.mask; page.castShadow = object.castShadow;
      project.call(renderer, page, view, group, list, clipping);
      // Retain the original opaque sort position and tie-breaker for each submitted page.
      const item = list?.opaque?.at(-1);
      if (item?.object === page) { item.z = anchor.z; item.id = anchor.id; }
    }
    // Keep the stock per-tile world uniform in depth/auxiliary passes: regrouping there can shift
    // depth24plus samples despite identical source matrices. Neither path brings back scene-tree leaves.
    if (view === camera && list === mainList && !scene.overrideMaterial) submit(ids, sort[0]);
    else for (const t of sort) submit([t.i], t);
    if (bucket.pages.size > CACHE_SIZE) for (const [oldKey, old] of bucket.pages) {
      if (old.epoch === epoch) break; // still potentially in a pending pass's render list
      bucket.pages.delete(oldKey); retire(old.page);
      if (bucket.pages.size <= CACHE_SIZE) break;
    }
  };

  return {
    add(proto, mesh, shadow) {
      if (mesh.userData.tier !== 'always' || mesh.userData.fade !== 1 || !mesh.userData.fixedFadeSource ||
          mesh.userData.midSide !== undefined || mesh.userData.nearSwap === 'fine' || !mesh.instanceMatrix.isStorageInstancedBufferAttribute ||
          mesh.material.transparent || mesh.material.depthWrite === false) return false;
      const key = housePageKey(proto, mesh, shadow);
      if (!proto.boundingSphere) proto.computeBoundingSphere();
      let bucket = buckets.get(key);
      if (!bucket) {
        const root = new Mesh(new BufferGeometry(), mesh.material);
        root.boundingSphere = new Sphere().makeEmpty();
        root.castShadow = mesh.castShadow; root.receiveShadow = mesh.receiveShadow; root.layers.mask = mesh.layers.mask;
        root.customDepthMaterial = mesh.customDepthMaterial; root.customDistanceMaterial = mesh.customDistanceMaterial;
        root.renderOrder = mesh.renderOrder;
        const { delays, ...meta } = mesh.userData;
        Object.assign(root.userData, meta);
        root.updateMatrixWorld(true); root.matrixAutoUpdate = false;
        root[HOUSE_PAGE] = bucket = { root, proto, shadow, tiles: [], pages: new Map() }; buckets.set(key, bucket);
        scene.add(root); register(root);
      }
      const tile = payload(mesh);
      bucket.tiles.push(tile);
      bucket.root.boundingSphere.union(tile.bound);
      if (shadow) invalidate();
      return true;
    },
    setShadow(on) {
      for (const bucket of buckets.values()) if (bucket.shadow) bucket.root.castShadow = on;
      invalidate();
    },
  };
}
