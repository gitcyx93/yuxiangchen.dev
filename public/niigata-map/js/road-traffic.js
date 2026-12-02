import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rngFor } from './random.js';
import { sampleRoad } from './road-network.js';

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const modulo = (x, n) => ((x % n) + n) % n;
const PAINT = [0xf1eee4, 0xf1eee4, 0xc4c8c7, 0x788a91, 0x39464d, 0xb95240, 0x507c92];

// Every car on a lane follows the same travel-time profile. Braking into a bend therefore
// preserves the queue instead of making independently random cars pass through one another.
export function buildDriveProfile(route) {
  const maximum = route.kind === 'expressway' ? .055 : .033;
  const step = .065, count = Math.max(2, Math.ceil(route.length / step));
  const distance = new Float64Array(count + 1), velocity = new Float64Array(count + 1), time = new Float64Array(count + 1);
  const before = {}, after = {};
  for (let i = 0; i <= count; i++) {
    const s = route.length * i / count;
    distance[i] = s;
    sampleRoad(route, s - .09, 0, before); sampleRoad(route, s + .09, 0, after);
    const bend = Math.acos(clamp(before.tx * after.tx + before.tz * after.tz, -1, 1));
    velocity[i] = maximum * clamp(1 / (1 + bend * 2.8), .34, 1);
  }
  const acceleration = .016;
  for (let i = 1; i <= count; i++) velocity[i] = Math.min(velocity[i], Math.sqrt(velocity[i - 1] ** 2 + 2 * acceleration * (distance[i] - distance[i - 1])));
  for (let i = count - 1; i >= 0; i--) velocity[i] = Math.min(velocity[i], Math.sqrt(velocity[i + 1] ** 2 + 2 * acceleration * (distance[i + 1] - distance[i])));
  for (let i = 1; i <= count; i++) time[i] = time[i - 1] + 2 * (distance[i] - distance[i - 1]) / (velocity[i - 1] + velocity[i]);
  return { route, distance, velocity, time, duration: time[count], period: time[count] + (route.closed ? 0 : 4),
    tunnels: (route.sections || []).filter(section => section.structure === 'tunnel') };
}

function lowerInterval(values, value) {
  let lo = 0, hi = values.length - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (values[mid] <= value) lo = mid; else hi = mid; }
  return lo;
}

export function driveDistance(profile, seconds) {
  const t = clamp(seconds, 0, profile.duration), i = lowerInterval(profile.time, t);
  const dt = t - profile.time[i], span = profile.time[i + 1] - profile.time[i];
  const acceleration = (profile.velocity[i + 1] - profile.velocity[i]) / span;
  return profile.distance[i] + profile.velocity[i] * dt + .5 * acceleration * dt * dt;
}

export function createRoadFleet(routes) {
  const fleet = [];
  for (const route of routes) {
    const highway = route.kind === 'expressway';
    if ((!highway && route.kind !== 'national') || route.length < (highway ? 1.4 : 5.5)) continue;
    // Choose one physical size for the whole route. A bend can narrow the road,
    // but it must never make a passing car visibly shrink and grow.
    let roadWidth = Infinity;
    for (let i = 0; i < route.points.length; i++) {
      const point = route.points[i], previous = route.points[i - 1];
      if (point.structure !== 'tunnel' || (previous && previous.structure !== 'tunnel')) roadWidth = Math.min(roadWidth, point.halfWidth ?? route.halfWidth);
    }
    if (!Number.isFinite(roadWidth)) continue;
    const width = Math.min(highway ? .022 : .014, roadWidth * .65);
    if (width < (highway ? .010 : .0075)) continue;
    const profile = buildDriveProfile(route), rng = rngFor('road-cars-v2', route.id, route.points[0].x.toFixed(4), route.points[0].z.toFixed(4));
    const count = Math.max(1, Math.floor(route.length / (highway ? 2.3 : 5.5)));
    for (const direction of [1, -1]) {
      const offset = rng();
      for (let i = 0; i < count; i++) {
        const r = rng(), kind = width >= .0125 ? (r < .10 ? 'truck' : r < .14 ? 'van' : 'car') : 'car';
        fleet.push({ profile, direction, phase: (i + offset) / count * profile.period,
          kind, paint: PAINT[Math.floor(rng() * PAINT.length)],
          width,
          distant: highway && rng() < .24 });
      }
    }
  }
  return fleet;
}

// Returned position is the tyre contact point on the exact road cross-section used by its mesh.
export function vehiclePose(vehicle, seconds, out = {}) {
  const { profile, direction } = vehicle, route = profile.route;
  const elapsed = modulo(seconds + vehicle.phase, profile.period);
  const travelled = driveDistance(profile, Math.min(elapsed, profile.duration));
  const s = direction > 0 ? travelled : route.length - travelled;
  sampleRoad(route, s, -direction * route.halfWidth * .5, out);
  out.tx *= direction; out.ty *= direction; out.tz *= direction;
  out.distance = s;
  const endFade = route.closed ? 1 : smooth(0, Math.min(.15, route.length * .12), Math.min(s, route.length - s));
  let portalFade = 1;
  for (const section of profile.tunnels) portalFade = Math.min(portalFade, smooth(0, vehicle.width * 2, Math.max(section.start - s, s - section.end, 0)));
  out.visibility = elapsed <= profile.duration && !out.tunnel && out.visible !== false ? endFade * portalFade * (typeof out.visible === 'number' ? out.visible : 1) : 0;
  return out;
}

function paintGeometry(geometry, color, paint) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  if (g !== geometry) geometry.dispose();
  g.deleteAttribute('uv');
  const c = new THREE.Color(color), count = g.attributes.position.count, colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) { colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  g.setAttribute('aBodyPaint', new THREE.BufferAttribute(new Float32Array(count).fill(paint ? 1 : 0), 1));
  return g;
}

// The three silhouettes have their own wheelbase and cab; long vehicles are not stretched cars.
export function vehicleGeometry(kind = 'car') {
  const pieces = [];
  const box = (w, h, d, x, y, z, color = 0xffffff, painted = true) => {
    const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z); pieces.push(paintGeometry(g, color, painted));
  };
  const prism = (bottomWidth, topWidth, bottomY, topY, bottomRear, bottomFront, topRear, topFront, color, painted) => {
    const vertices = [[-bottomWidth / 2, bottomY, bottomRear], [bottomWidth / 2, bottomY, bottomRear], [bottomWidth / 2, bottomY, bottomFront], [-bottomWidth / 2, bottomY, bottomFront],
      [-topWidth / 2, topY, topRear], [topWidth / 2, topY, topRear], [topWidth / 2, topY, topFront], [-topWidth / 2, topY, topFront]];
    const faces = [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 3, 7, 6, 3, 6, 2, 0, 4, 7, 0, 7, 3, 1, 2, 6, 1, 6, 5];
    const positions = [];
    for (let i = 0; i < faces.length; i += 3) positions.push(...vertices[faces[i]], ...vertices[faces[i + 2]], ...vertices[faces[i + 1]]);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3)); g.computeVertexNormals();
    pieces.push(paintGeometry(g, color, painted));
  };
  let axles, front, rear;
  if (kind === 'truck') {
    front = 1.5; rear = -1.5; axles = [-1.0, 1.0];
    box(.84, .14, 2.86, 0, .29, 0, 0x343b3b, false);
    box(.98, .98, 1.85, 0, .88, -.52, 0xe1ddd1, false);
    box(1.01, .055, 1.9, 0, 1.39, -.52, 0xf0eee7, false);
    prism(.96, .88, .38, 1.0, .47, 1.49, .51, 1.32, 0xffffff, true);
    prism(.91, .83, .76, .98, .52, 1.45, .54, 1.3, 0x304854, false);
    box(.90, .05, .84, 0, 1.03, .92);
  } else if (kind === 'van') {
    front = 1.22; rear = -1.22; axles = [-.79, .79];
    prism(.98, .88, .28, .61, rear, front, rear + .05, front - .05, 0xffffff, true);
    prism(.89, .79, .59, 1.05, -1.14, .91, -1.1, .65, 0xffffff, true);
    prism(.897, .80, .65, .96, -.98, .925, -.96, .70, 0x344b56, false);
    box(.82, .06, 1.75, 0, 1.05, -.21);
    box(.91, .31, .045, 0, .80, -.2);
  } else {
    front = 1.08; rear = -1.08; axles = [-.69, .68];
    prism(.98, .85, .27, .55, rear, front, rear + .08, front - .09, 0xffffff, true);
    prism(.83, .65, .54, .92, -.71, .53, -.43, .26, 0x2d4652, false);
    box(.67, .045, .72, 0, .93, -.085);
    box(.79, .26, .035, 0, .70, -.20);
  }
  for (const z of axles) for (const side of [-1, 1]) {
    const wheel = new THREE.CylinderGeometry(.19, .19, .15, 12); wheel.rotateZ(Math.PI / 2); wheel.translate(side * .45, .19, z);
    pieces.push(paintGeometry(wheel, 0x24292a, false));
    const hub = new THREE.CylinderGeometry(.088, .088, .157, 8); hub.rotateZ(Math.PI / 2); hub.translate(side * .45, .19, z);
    pieces.push(paintGeometry(hub, 0xaaaead, false));
  }
  box(.72, .065, .05, 0, .29, front, 0x6a7271, false);
  box(.72, .065, .05, 0, .29, rear, 0x6a7271, false);
  for (const x of [-.30, .30]) {
    box(.19, .10, .035, x, .43, front + .005, 0xfff0c0, false);
    box(.15, .085, .035, x, .43, rear - .005, 0xb6372b, false);
  }
  const merged = mergeGeometries(pieces); pieces.forEach(p => p.dispose());
  merged.computeBoundingBox(); merged.computeBoundingSphere();
  return merged;
}

function vehicleMaterial(depth = false) {
  const material = depth ? new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }) : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .72, metalness: .04, flatShading: true });
  material.onBeforeCompile = shader => {
    shader.vertexShader = 'attribute float aTrafficVisibility; varying float vTrafficVisibility;\n' + (depth ? '' : 'attribute float aBodyPaint; attribute vec3 aTrafficPaint; varying vec3 vTrafficPaint; varying float vBodyPaint;\n') + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvTrafficVisibility = aTrafficVisibility;\n' + (depth ? '' : 'vBodyPaint = aBodyPaint; vTrafficPaint = aTrafficPaint;'));
    shader.fragmentShader = 'varying float vTrafficVisibility;\n' + (depth ? '' : 'varying vec3 vTrafficPaint; varying float vBodyPaint;\n') + shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader.replace('void main() {', 'void main() {\nif (vTrafficVisibility < 1.0 && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) >= vTrafficVisibility) discard;');
    if (!depth) shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= mix(vec3(1.0), vTrafficPaint, vBodyPaint);');
  };
  material.customProgramCacheKey = () => 'road-vehicles-v2-' + depth;
  return material;
}

export function createRoadTraffic({ routes, scene, camera, clearance = () => 1 }) {
  const fleet = createRoadFleet(routes), batches = [], position = new THREE.Vector3(), forward = new THREE.Vector3();
  const right = new THREE.Vector3(), up = new THREE.Vector3(), normal = new THREE.Vector3(0, 1, 0), frame = new THREE.Matrix4();
  const quaternion = new THREE.Quaternion(), scale = new THREE.Vector3(), matrix = new THREE.Matrix4(), pose = {};
  for (const kind of ['car', 'van', 'truck']) {
    const list = fleet.filter(car => car.kind === kind); if (!list.length) continue;
    const geometry = vehicleGeometry(kind), visibility = new THREE.InstancedBufferAttribute(new Float32Array(list.length), 1);
    const paint = new Float32Array(list.length * 3), color = new THREE.Color();
    for (let i = 0; i < list.length; i++) color.set(list[i].paint).toArray(paint, i * 3);
    visibility.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('aTrafficVisibility', visibility); geometry.setAttribute('aTrafficPaint', new THREE.InstancedBufferAttribute(paint, 3));
    const mesh = new THREE.InstancedMesh(geometry, vehicleMaterial(), list.length);
    mesh.customDepthMaterial = vehicleMaterial(true); mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.name = 'road-vehicles-' + kind; mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = true; mesh.visible = false;
    scene.add(mesh); batches.push({ mesh, list, visibility });
  }
  return {
    fleet, meshes: batches.map(b => b.mesh),
    update(seconds) {
      for (const { mesh, list, visibility } of batches) {
        let visible = false;
        for (let i = 0; i < list.length; i++) {
          const vehicle = list[i]; vehiclePose(vehicle, seconds, pose);
          position.set(pose.x, pose.y, pose.z);
          const distance = camera.position.distanceTo(position), highway = vehicle.profile.route.kind === 'expressway';
          const far = highway ? (vehicle.distant ? 58 : 38) : 23, near = highway ? (vehicle.distant ? 30 : 20) : 12;
          let alpha = pose.visibility * (1 - smooth(near, far, distance));
          if (alpha > .001) alpha *= smooth(0, .09, clearance(pose.x, pose.z));
          visibility.setX(i, alpha); visible ||= alpha > .001;
          if (alpha <= .001) { matrix.makeScale(0, 0, 0); mesh.setMatrixAt(i, matrix); continue; }
          forward.set(pose.tx, pose.ty, pose.tz).normalize();
          normal.set(pose.upx ?? 0, pose.upy ?? 1, pose.upz ?? 0);
          right.crossVectors(normal, forward).normalize(); up.crossVectors(forward, right).normalize();
          frame.makeBasis(right, up, forward); quaternion.setFromRotationMatrix(frame);
          scale.setScalar(vehicle.width); matrix.compose(position, quaternion, scale); mesh.setMatrixAt(i, matrix);
        }
        mesh.visible = visible; mesh.instanceMatrix.needsUpdate = true; visibility.needsUpdate = true;
      }
    },
    inspect(seconds = 0) {
      return { vehicles: fleet.length, batches: batches.length, routes: new Set(fleet.map(c => c.profile.route.id)).size,
        sample: fleet.slice(0, 12).map(car => ({ kind: car.kind, road: car.profile.route.id, direction: car.direction, width: car.width, ...vehiclePose(car, seconds) })) };
    },
  };
}
