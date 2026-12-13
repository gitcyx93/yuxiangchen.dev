// Arrival spaces sit beside the landmark and fade as one named part.
export function addSiteContext(id, g, { THREE, M, add, box, cyl, house, part, snowRoof }) {
  if (!['yahiko', 'bijin', 'okutadami'].includes(id)) return null;
  const p = part(g, 'site-context');
  p.name = 'site-context';
  const asphalt = M(0x8c918b), paving = M(0xd4cbbb), stone = M(0xb1ac9d);
  const timber = M(0x785a3f), roof = snowRoof || M(0x46525e), cream = M(0xece7db);
  const glass = M(0x637f89, { roughness: .38 }), ink = M(0x41494b);

  function group(x = 0, y = 0, z = 0, ry = 0) {
    const o = new THREE.Group();
    o.position.set(x, y, z); o.rotation.y = ry; p.add(o);
    return o;
  }
  function surface(parent, points, material, y = .018) {
    const shape = new THREE.Shape();
    points.forEach(([x, z], i) => i ? shape.lineTo(x, -z) : shape.moveTo(x, -z));
    shape.closePath();
    const geo = new THREE.ShapeGeometry(shape); geo.rotateX(-Math.PI / 2);
    return add(parent, geo, material, 0, y, 0);
  }
  function beam(parent, a, b, width, material) {
    const start = new THREE.Vector3(...a), end = new THREE.Vector3(...b);
    const direction = end.clone().sub(start), length = direction.length();
    const mesh = add(parent, new THREE.BoxGeometry(width, length, width), material);
    mesh.position.copy(start).add(end).multiplyScalar(.5);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.divideScalar(length));
    return mesh;
  }
  function ribbon(points, width, material, support = false) {
    const curve = new THREE.CatmullRomCurve3(points.map(a => new THREE.Vector3(...a)), false, 'centripetal');
    const samples = curve.getPoints(points.length * 6), left = [], right = [], faces = [], walls = [];
    samples.forEach((v, i) => {
      const before = samples[Math.max(0, i - 1)], after = samples[Math.min(samples.length - 1, i + 1)];
      const dx = after.x - before.x, dz = after.z - before.z, k = width / (2 * Math.hypot(dx, dz));
      left.push([v.x - dz * k, v.y, v.z + dx * k]);
      right.push([v.x + dz * k, v.y, v.z - dx * k]);
    });
    for (let i = 0; i < samples.length - 1; i++) {
      faces.push(...left[i], ...left[i + 1], ...right[i], ...right[i], ...left[i + 1], ...right[i + 1]);
      if (support) for (const edge of [left, right]) {
        const a = edge[i], b = edge[i + 1], c = [b[0], 0, b[2]], d = [a[0], 0, a[2]];
        if (edge === left) walls.push(...a, ...d, ...b, ...b, ...d, ...c);
        else walls.push(...a, ...b, ...d, ...b, ...c, ...d);
      }
    }
    const mesh = vertices => {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
      geo.computeVertexNormals(); return geo;
    };
    add(p, mesh(faces), material);
    if (support) add(p, mesh(walls), M(0xa3a18f));
    return { left, right };
  }
  function rail(points, height = .09) {
    points.forEach(([x, y, z]) => cyl(p, .006, .007, height, ink, x, y, z, 5));
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1], b = points[i];
      beam(p, [a[0], a[1] + height, a[2]], [b[0], b[1] + height, b[2]], .009, ink);
    }
  }
  function car(parent, x, z, color, ry = 0) {
    const o = new THREE.Group(); o.position.set(x, .019, z); o.rotation.y = ry; parent.add(o);
    box(o, .077, .025, .15, M(color), 0, .018, 0);
    box(o, .06, .027, .076, glass, 0, .043, -.008);
    box(o, .062, .008, .063, M(color), 0, .07, -.01);
    for (const sx of [-.041, .041]) for (const sz of [-.047, .047]) {
      const wheel = add(o, new THREE.CylinderGeometry(.015, .015, .012, 6), ink, sx, .023, sz);
      wheel.rotation.z = Math.PI / 2;
    }
    box(o, .052, .009, .006, cream, 0, .027, .077);
  }
  function parking(x, z, ry = 0) {
    const o = group(x, 0, z, ry); o.name = 'parking';
    surface(o, [[-.30, -.24], [.30, -.24], [.34, -.18], [.34, .18], [.25, .24], [-.28, .24], [-.34, .17], [-.34, -.18]], asphalt);
    for (let i = 0; i <= 4; i++) box(o, .006, .003, .22, cream, -.28 + i * .14, .019, -.08);
    box(o, .57, .003, .006, cream, 0, .019, -.19);
    // Curbs stop before the drive aisle; the parking court has an open mouth.
    box(o, .55, .015, .025, stone, 0, .005, -.246);
    box(o, .025, .015, .30, stone, -.341, .005, -.035);
    car(o, -.21, -.08, 0xe3dfd2); car(o, .07, -.08, 0x647e8b);
    return o;
  }
  function shop(x, z, width = .34) {
    const o = house(p, { w: width, d: .26, h: .19, rh: .12, wall: cream, roof, x, z, y: .018 });
    box(o, .075, .13, .012, timber, -.09, .018, .137);
    box(o, .13, .085, .012, glass, .06, .055, .138);
    box(o, width + .025, .02, .10, M(0x738a70), 0, .17, .17);
    box(o, .14, .04, .012, timber, .02, .135, .145);
    return o;
  }

  if (id === 'yahiko') {
    // The original court ends at z=.575; the pedestrian approach joins it below the torii.
    ribbon([[-1.18, .016, 1.18], [-.55, .018, 1.21], [.25, .018, 1.20], [1.03, .018, 1.16], [1.44, .016, 1.26]], .17, asphalt);
    ribbon([[-1.11, .026, 1.06], [-.55, .027, 1.07], [0, .027, 1.06], [.63, .027, 1.04]], .09, paving);
    ribbon([[0, .027, 1.06], [0, .028, .84], [0, .052, .58], [0, .058, .47]], .20, paving);
    surface(p, [[-.28, .94], [.28, .94], [.24, .70], [-.22, .70]], paving, .028);
    parking(1.02, .79);
    ribbon([[1.03, .019, 1.18], [1.02, .019, 1.04], [1.02, .019, .95]], .18, asphalt);
    ribbon([[.72, .025, .80], [.47, .027, .82], [.10, .028, .83]], .085, paving);
    shop(-.52, .84); shop(-.96, .82, .32);
    // A few bollards protect the arrival forecourt without closing the shrine entrance.
    for (const x of [-.24, .24]) cyl(p, .014, .017, .07, stone, x, .028, 1.02, 6);
    box(p, .07, .15, .035, timber, -.30, .025, .70);
    box(p, .052, .065, .006, cream, -.30, .092, .721);
  }

  if (id === 'bijin') {
    // Existing beech trunks occupy |x|<.9, |z|<.7. Everything built stays outside that grove.
    ribbon([[-1.08, .014, 1.64], [-.48, .017, 1.62], [.25, .017, 1.62], [.87, .017, 1.60], [1.18, .014, 1.70]], .14, asphalt);
    parking(.72, 1.30);
    ribbon([[.72, .018, 1.60], [.72, .018, 1.50]], .17, asphalt);
    ribbon([[.37, .023, 1.37], [.15, .024, 1.33], [-.04, .021, 1.14], [-.10, .017, .93], [-.07, .015, .74]], .105, paving);
    surface(p, [[-.83, 1.08], [-.32, 1.08], [-.29, 1.50], [-.87, 1.50]], M(0xbdb5a0), .013);
    const stall = group(-.58, .016, 1.24); stall.name = 'produce-stall';
    for (const x of [-.18, .18]) for (const z of [-.11, .11]) box(stall, .018, .22, .018, timber, x, 0, z);
    house(stall, { w: .40, d: .28, h: .017, rh: .12, y: .22, wall: timber, roof });
    box(stall, .37, .035, .20, timber, 0, .10, .045);
    for (const [x, color] of [[-.12, 0x72915c], [0, 0xb5a256], [.12, 0xb16a49]]) {
      box(stall, .095, .035, .14, M(0xaa895f), x, .135, .045);
      for (const dz of [.01, .075]) cyl(stall, .025, .022, .022, M(color), x, .17, dz, 5);
    }
    box(stall, .18, .052, .014, cream, 0, .175, .151);
    // The upright entrance marker sits on the open side of the short woodland path.
    box(p, .055, .32, .047, timber, .07, .018, .85);
    box(p, .032, .18, .006, cream, .07, .13, .877);
    box(p, .14, .015, .07, timber, .07, .337, .85);
    box(p, .16, .025, .065, timber, -.27, .10, .98);
    for (const x of [-.33, -.21]) box(p, .02, .10, .055, timber, x, .01, .98);
  }

  if (id === 'okutadami') {
    // Tailwater stays within x<.43, z>.54. Arrival is on the downstream right bank.
    ribbon([[1.70, .014, 1.61], [1.39, .018, 1.54], [1.02, .018, 1.49], [.72, .018, 1.54]], .16, asphalt);
    parking(.93, 1.20);
    ribbon([[1.00, .019, 1.49], [.95, .019, 1.39]], .17, asphalt);
    const service = house(p, { w: .27, d: .30, h: .19, rh: .095, x: 1.47, z: 1.16, y: .02, wall: cream, roof });
    service.name = 'dam-service-building';
    box(service, .21, .065, .014, glass, 0, .085, .157);
    box(service, .31, .025, .11, roof, 0, .17, .183);
    ribbon([[1.32, .027, 1.39], [1.31, .027, 1.20], [1.32, .03, 1.03]], .10, paving);
    // A narrow retained ramp hugs the outside of the abutment, clear of the reservoir and outlet.
    const ramp = ribbon([[1.32, .03, 1.03], [1.40, .13, .83], [1.43, .36, .62], [1.39, .61, .44], [1.29, .82, .29]], .15, paving, true);
    const upper = ribbon([[1.29, .82, .29], [1.08, .88, .27], [.94, .84, .25], [.81, .755, .245]], .135, paving, true);
    rail(ramp.right.filter((_, i) => i % 5 === 0 || i === ramp.right.length - 1), .085);
    rail(upper.right.filter((_, i) => i % 5 === 0 || i === upper.right.length - 1), .085);
    box(p, .25, .125, .20, stone, 1.065, .75, .25);
    rail([[.94, .875, .15], [1.06, .875, .15], [1.19, .875, .15]], .085);
    // Three shallow entrance steps finish the paved path at the service building.
    for (let i = 0; i < 3; i++) box(p, .17, .012, .035, stone, 1.47, .015 + i * .008, 1.37 - i * .03);
  }
  return p;
}
