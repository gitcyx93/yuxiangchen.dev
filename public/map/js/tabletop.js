import { plateNodes } from './world-detail-nodes.js';
import { installPlateCull } from './tabletop-cull.js';
import { freezeStaticMatrices } from './static-matrices.js';
import { staticTranslations } from './static-translations.js';
// The model art (art.js) as a tabletop toy: the map is a miniature landscape of Japan standing on a table.
//   · the painted part is what the map has made (Niigata and its surroundings, scene.js WORLD);
//   · the rest of Japan is the same land not yet painted: a printed paper map (paper.js, as beyond Niigata's border) on a
//     plate cut to the coastline (data/japan-outline.json, Natural Earth 1:10m, public domain), lying just under the made
//     land so the two join; this part is in the light scene too (buildJapan, there with a coarser relief: it is paper and far
//     off), so the map goes on past the region instead of ending in grey, and the one sea reaches all of Japan (user 11-26);
//   · around it the sea to the frame of a play board, lying on a child's desk among blocks, crayons and a toy train.
// Zoomed all the way out (TABLE.farthest) the whole board is in view. Nothing here is drawn in the classic art; the table
// and its toys only in the whole scene.
import * as THREE from 'three';
import { scene, renderer, camera, controls, P, SURF, SEA, WORLD } from './scene.js';
import { ART, MODEL_FARTHEST } from './art.js';
import { mapViewFar } from './quality.js';
import { assetURL } from './asset-url.js';
import { D } from './data.js';
import { heightAtXZ } from './relief.js';
import { JAPAN_SEA } from './water.js';
import { DAY_UNIFORMS } from './daytime.js';
import { PAPER, PAPER_GLSL } from './paper.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export const TABLE = Object.freeze({ farthest: MODEL_FARTHEST, far: 9000, board: [122.5, 146.5, 30.2, 45.9], rim: 22, thick: 10, plate: .16 });
// (RELIEF_STEP: 3 in the whole scene, about 840 thousand triangles; 6 in the light scene, about 210 thousand)
const RELIEF_STEP = ART.model ? 3 : 6, JOIN = 9, BAND = 12; // RELIEF_STEP: cells of the elevation grid per vertex; JOIN: map units over which the outer heights lean to the made land's
// a child's toy colours: a few clear, friendly ones, none dark
const TOY = { frame: 0xf6c94a, tray: 0xfaf0dc, leg: 0xe9cfa0, mint: 0x8fd4c1, floor: 0xe9e2d6, rug: 0xfbe3b4, rugDot: 0xf7b8a8, red: 0xe9624f, blue: 0x4f9bd8, green: 0x6fbf73, yellowBlock: 0xf6d04d, orange: 0xf29a3f, purple: 0x9a7fd1 };

export async function buildTabletop() {
  if (!ART.mini) return;
  if (ART.model) buildTable();
  await buildJapan();
}
function buildTable() {
  camera.far = mapViewFar(TABLE.far); camera.updateProjectionMatrix(); controls.maxDistance = TABLE.farthest;
  const group = new THREE.Group(); group.name = 'tabletop';
  const [bx0, bz0] = P(TABLE.board[0], TABLE.board[3]), [bx1, bz1] = P(TABLE.board[1], TABLE.board[2]);
  const cx = (bx0 + bx1) / 2, cz = (bz0 + bz1) / 2, w = bx1 - bx0, d = bz1 - bz0;
  // (the sea is the map's own, laid out to the board's rim: world.js)
  // ---- a child's play table ----
  // What makes a thing read as a small child's toy (taken from how play tables and toy-like games are built, not from
  // any one of them): the map lies in a low play table with a raised rim, the kind made so toys do not roll off; every
  // part is thick and round and made of something you can name (painted wood, felt, clay, paper, a crayon); a few
  // clear colours sit on a calm pale ground; things are gathered in little groups and left a bit askew, as a child
  // leaves them; and a child has been here — a crayon drawing, a tower of blocks, a boat sailing the model's sea.
  const soft = (color, roughness = .62) => new THREE.MeshStandardMaterial({ color, roughness });
  const R = TABLE.rim, deskY = SEA - .3 - TABLE.thick;
  // the board the model is built on: a thick rounded slab of painted wood
  const frameMat = soft(TOY.frame, .5);
  const slab = new THREE.Mesh(new RoundedBoxGeometry(w + 2 * R, TABLE.thick, d + 2 * R, 4, 3.5), frameMat);
  // (draw order, lowest first: what lies under something else is drawn after it, so where it is covered it fails the
  // depth test before shading. The sea (world.js, renderOrder 1) and the land over the slab; the slab (1.5) over the
  // tray (1.6); the tray over its legs and the floor (1.7), and over the rug, which lies just above the floor (1.8 for
  // the floor: the rug covers it). Opaque, so the order changes no pixel; the toys, rims and walls stand free (0).)
  slab.position.set(cx, SEA - .3 - TABLE.thick / 2, cz); slab.receiveShadow = true; slab.renderOrder = 1.5; group.add(slab);
  for (const [px, pz, sx, sz] of [[cx, bz0 - R / 2, w + 2 * R, R], [cx, bz1 + R / 2, w + 2 * R, R], [bx0 - R / 2, cz, R, d + 2 * R], [bx1 + R / 2, cz, R, d + 2 * R]]) {
    const rim = new THREE.Mesh(new RoundedBoxGeometry(sx, 9, sz, 5, 4.4), frameMat); rim.position.set(px, SEA + .6, pz); rim.castShadow = rim.receiveShadow = true; group.add(rim);
  }
  // the play table: a tray with a fat rounded rim on four stubby legs
  const TW = w + 2 * R + 760, TD = d + 2 * R + 560, tx = cx + 60, tz = cz + 30, WALL = 54, HIGH = 70;
  const tray = new THREE.Mesh(new RoundedBoxGeometry(TW, 40, TD, 6, 19), new THREE.MeshStandardMaterial({ color: TOY.tray, roughness: .78, map: woodGrain() }));
  tray.position.set(tx, deskY - 20, tz); tray.receiveShadow = true; tray.renderOrder = 1.6; group.add(tray);
  const rimMat = soft(TOY.mint, .5);
  for (const [px, pz, sx, sz] of [[tx, tz - TD / 2, TW + WALL, WALL], [tx, tz + TD / 2, TW + WALL, WALL], [tx - TW / 2, tz, WALL, TD + WALL], [tx + TW / 2, tz, WALL, TD + WALL]]) {
    const wall = new THREE.Mesh(new RoundedBoxGeometry(sx, HIGH + 40, sz, 8, 26), rimMat); wall.position.set(px, deskY - 20 + HIGH / 2, pz); group.add(wall);
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const leg = new THREE.Mesh(new THREE.CapsuleGeometry(62, 380, 8, 20), soft(TOY.leg, .7)); leg.position.set(tx + sx * (TW / 2 - 90), deskY - 290, tz + sz * (TD / 2 - 90)); leg.renderOrder = 1.7; group.add(leg); }
  // the floor: a round rug with big dots on pale boards
  const floorY = deskY - 560;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(40000, 40000).rotateX(-Math.PI / 2), soft(TOY.floor, .9)); floor.position.set(tx, floorY, tz); floor.renderOrder = 1.8; group.add(floor);
  const rug = new THREE.Mesh(new THREE.CircleGeometry(1500, 64).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, map: dotted(TOY.rug, TOY.rugDot) })); rug.position.set(tx - 120, floorY + 1, tz + 90); rug.renderOrder = 1.7; group.add(rug);
  // a soft round shadow under a thing on the table
  const blobTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 4, 32, 32, 31);
    gr.addColorStop(0, 'rgba(90,70,50,.36)'); gr.addColorStop(1, 'rgba(90,70,50,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
  const blobMat = new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false });
  const shadowAt = (x, z, rx, rz = rx, turn = 0) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(rx * 2.6, rz * 2.6).rotateX(-Math.PI / 2), blobMat); m.position.set(x + rx * .12, deskY + .2, z + rz * .1); m.rotation.y = turn; m.renderOrder = 2; group.add(m); };
  const put = (mesh, x, y, z, turn = 0) => { mesh.position.set(x, deskY + y, z); mesh.rotation.y = turn; group.add(mesh); return mesh; };
  const right = bx1 + R, front = bz1 + R, left = bx0 - R, back = bz0 - R;
  // wooden blocks, fat and round-edged: a tower a little askew, and two that fell off it
  const B = 62, block = c => new THREE.Mesh(new RoundedBoxGeometry(B, B, B, 4, 11), soft(c, .55));
  { const x = right + 170, z = cz - 150; shadowAt(x, z, B * .8);
    [[TOY.blue, 0, 0, .1], [TOY.red, 4, -3, .5], [TOY.yellowBlock, -3, 5, -.2]].forEach(([c, ox, oz, t], k) => put(block(c), x + ox, B / 2 + k * B, z + oz, t));
    const roof = new THREE.Mesh(new THREE.ConeGeometry(B * .62, B * .8, 4, 1).rotateY(Math.PI / 4), soft(TOY.green, .55)); put(roof, x - 2, 3 * B + B * .4, z + 3, .3);
    put(block(TOY.orange), x + 120, B / 2, z + 70, .8); shadowAt(x + 120, z + 70, B * .7, B * .7, .8);
    const half = new THREE.Mesh(new THREE.CylinderGeometry(B * .5, B * .5, B, 24), soft(TOY.purple, .55)); put(half, x - 40, B / 2, z + 150, 0); shadowAt(x - 40, z + 150, B * .6); }
  // a stack of rings on a peg
  { const x = right + 250, z = cz + 150, peg = new THREE.Mesh(new THREE.CapsuleGeometry(9, 150, 6, 12), soft(TOY.leg)); put(peg, x, 84, z); shadowAt(x, z, 78);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(70, 76, 14, 32), soft(TOY.tray)); put(base, x, 7, z);
    [[62, TOY.red], [54, TOY.orange], [46, TOY.yellowBlock], [38, TOY.green], [30, TOY.blue]].forEach(([r, c], k) => { const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 15, 14, 36).rotateX(Math.PI / 2), soft(c, .45)); put(ring, x, 28 + k * 27, z); }); }
  // a crayon drawing left on the table, with the crayons that made it
  { const x = cx - 40, z = front + 150, sheet = new THREE.Mesh(new THREE.PlaneGeometry(330, 240).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: drawing(), roughness: .95 }));
    put(sheet, x, .6, z, -.12); shadowAt(x, z, 150, 110, -.12);
    const crayon = c => { const g = new THREE.Group(), body = new THREE.Mesh(new THREE.CapsuleGeometry(10, 84, 6, 14).rotateZ(Math.PI / 2), soft(c, .5)), tip = new THREE.Mesh(new THREE.ConeGeometry(9, 22, 14).rotateZ(-Math.PI / 2), soft(c, .45)),
      wrap = new THREE.Mesh(new THREE.CylinderGeometry(10.6, 10.6, 44, 14).rotateZ(Math.PI / 2), soft(0xfbf5e6, .8)); tip.position.x = 62; wrap.position.x = -10; g.add(body, tip, wrap); return g; };
    for (const [ox, oz, c, t] of [[190, -40, TOY.red, .4], [215, 20, TOY.blue, -.2], [-205, 60, TOY.green, 1.0], [150, 95, TOY.yellowBlock, -.7]]) { put(crayon(c), x + ox, 10, z + oz, t); shadowAt(x + ox, z + oz, 60, 20, t); } }
  // a little wooden train, coming round the corner of the board
  { const train = new THREE.Group(), wheels=[];
    const car = (x, c, cab) => { const g = new THREE.Group(), body = new THREE.Mesh(new RoundedBoxGeometry(80, 34, 48, 4, 12), soft(c, .5)); body.position.y = 32; g.add(body);
      if (cab) { const k = new THREE.Mesh(new RoundedBoxGeometry(36, 38, 46, 4, 12), soft(TOY.red, .5)); k.position.set(-20, 64, 0); const f = new THREE.Mesh(new THREE.CapsuleGeometry(9, 16, 6, 12), soft(TOY.yellowBlock, .5)); f.position.set(22, 62, 0);
        const eyes=staticTranslations(new THREE.SphereGeometry(5,10,8),soft(0x3b3530,.4),[[41,36,11],[41,36,-11]],{name:'table-train-eyes'});
        g.add(k,f,eyes); }
      else { const load = new THREE.Mesh(new THREE.SphereGeometry(20, 16, 12), soft(TOY.yellowBlock, .5)); load.position.y = 56; g.add(load); }
      for (const [wx,wz] of [[-22,26],[22,26],[-22,-26],[22,-26]]) wheels.push([x+wx,14,wz]);
      g.position.x = x; train.add(g); };
    car(0, TOY.blue, true); car(-96, TOY.green, false); car(-192, TOY.orange, false);
    train.add(staticTranslations(new THREE.CylinderGeometry(14,14,10,18).rotateX(Math.PI/2),soft(TOY.red,.5),wheels,{name:'table-train-wheels'}));
    put(train, left - 150, 0, cz + 110, 1.2); shadowAt(left - 185, cz + 20, 170, 54, 1.2); }
  // a ball, and a bath duck that has wandered onto the table
  { const ball = new THREE.Mesh(new THREE.SphereGeometry(52, 28, 18), soft(TOY.red, .4)); put(ball, left - 120, 52, back + 150); shadowAt(left - 120, back + 150, 52);
    const duck = new THREE.Group(), y = soft(TOY.yellowBlock, .4), body = new THREE.Mesh(new THREE.SphereGeometry(40, 20, 16), y), head = new THREE.Mesh(new THREE.SphereGeometry(26, 18, 14), y), beak = new THREE.Mesh(new THREE.ConeGeometry(9, 22, 12).rotateZ(-Math.PI / 2), soft(TOY.orange, .45));
    body.scale.set(1.2, .85, 1); body.position.y = 34; head.position.set(30, 76, 0); beak.position.set(58, 72, 0);
    duck.add(staticTranslations(new THREE.SphereGeometry(4,8,8),soft(0x3b3530,.4),[[48,84,10],[48,84,-10]],{name:'table-duck-eyes'}));
    duck.add(body, head, beak); put(duck, right + 120, 0, front + 90, -2.2); shadowAt(right + 120, front + 90, 50); }
  // a paper boat sailing the model's own sea
  { const boat = new THREE.Group(), hull = new THREE.Mesh(new THREE.CylinderGeometry(9, 5, 6, 4, 1).rotateY(Math.PI / 4), soft(0xfbf5e6, .9)), sail = new THREE.Mesh(new THREE.ConeGeometry(6, 13, 4).rotateY(Math.PI / 4), soft(0xfbf5e6, .9));
    hull.scale.set(1.8, 1, .8); hull.position.y = 3; sail.position.y = 12; boat.add(hull, sail); boat.position.set(...P(134.2, 38.6).flatMap((v, k) => k ? [SEA, v] : [v])); boat.rotation.y = .5; group.add(boat); }
  scene.add(group); freezeStaticMatrices(group,true);
}
// the unpainted rest of Japan: the coastline plate, its relief, and how far the sea is from its coast (water.js JAPAN_SEA)
async function buildJapan() {
  const group = new THREE.Group(); group.name = 'japan'; scene.add(group);
  try {
    const data = await (await fetch(assetURL('data/japan-outline.json'))).json(), shapes = [];
    for (const ring of data.japan) { const s = new THREE.Shape(); ring.forEach(([lon, lat], i) => { const [x, z] = P(lon, lat); if (i) s.lineTo(x, z); else s.moveTo(x, z); }); shapes.push(s); }
    const geometry = new THREE.ExtrudeGeometry(shapes, { depth: TABLE.plate, bevelEnabled: false }).rotateX(Math.PI / 2);
    const material = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, side: THREE.DoubleSide });
    // (inside the made region the made land and its own paper stand: the plate is left out there)
    const [wx0, wz0] = P(WORLD[0], WORLD[3]), [wx1, wz1] = P(WORLD[1], WORLD[2]);
    const rectangle = [wx0, wx1, wz0, wz1];
    material.onBeforeCompile = sh => {
      plateNodes(sh, rectangle, SURF, BAND);
      sh.uniforms.uDayLight = DAY_UNIFORMS.uPaperLight; // (the paper's own share of the day's light: daytime.js)
      sh.vertexShader = 'varying vec2 vPlate; varying float vPlateH;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  { vec4 wp = modelMatrix * vec4( transformed, 1. ); vPlate = wp.xz; vPlateH = wp.y; }');
      sh.fragmentShader = 'varying vec2 vPlate; varying float vPlateH; uniform vec3 uDayLight;\n' + PAPER_GLSL + sh.fragmentShader.replace('#include <opaque_fragment>', `
  // the paper map, lit flat by the day's light only (paper.js), as beyond Niigata's border (ground.js)
  outgoingLight = paperAt( vPlateH - ${SURF.toFixed(3)}, ( vec4( normal, 0. ) * viewMatrix ).xyz, vPlate ) * ${PAPER.light.toFixed(2)} * uDayLight;
  #include <opaque_fragment>`).replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
  // (inside the made region the made land stands. Over a band along its edge the two are dissolved into each other,
  // pixel by pixel, so no line runs where one ends and the other begins)
  { float inDepth = min( min( vPlate.x - ${wx0.toFixed(2)}, ${wx1.toFixed(2)} - vPlate.x ), min( vPlate.y - ${wz0.toFixed(2)}, ${wz1.toFixed(2)} - vPlate.y ) );
    if ( inDepth > 0. ) { float keep = 1. - inDepth / ${BAND.toFixed(1)};
      if ( keep <= 0. || fract( 52.9829189 * fract( dot( floor( gl_FragCoord.xy ), vec2( .06711056, .00583715 ) ) ) ) > keep ) discard; } }`);
    };
    const plate = new THREE.Mesh(geometry, material); plate.position.y = SURF - .01; plate.receiveShadow = true; plate.name = 'japan-plate';
    plate.userData.dissolve = { rectangle, band: BAND }; // (software-scene.js draws the plate with a plain material: the same dissolve, from the same numbers)
    const cull = installPlateCull(scene, renderer, material, rectangle, BAND);
    cull(plate); group.add(plate); freezeStaticMatrices(plate);
    // its relief: the same plaster raised into Japan's mountains (data/japan-relief.png: GSI elevation tiles, about a
    // kilometre a cell), by the curve the made land's heights follow (relief.js metresToHeight), so the unpainted model
    // and the painted one are one landscape. One vertex every RELIEF_STEP cells; the plate above keeps the coastline,
    // and what lies outside it (the sea, and land the outline does not count as Japan) stays under the sea's surface.
    try {
      const meta = await (await fetch(assetURL('data/japan-relief.json'))).json();
      const img = await createImageBitmap(await (await fetch(assetURL('data/japan-relief.png'))).blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
      const W = meta.width, H = meta.height, nx = Math.floor((W - 1) / RELIEF_STEP), nz = Math.floor((H - 1) / RELIEF_STEP);
      const c = document.createElement('canvas'); c.width = nx + 1; c.height = nz + 1; const g = c.getContext('2d', { willReadFrequently: true });
      g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, W, H, 0, 0, nx + 1, nz + 1); img.close?.();
      const level = g.getImageData(0, 0, nx + 1, nz + 1).data;
      // which cells the outline counts as Japan
      const m = document.createElement('canvas'); m.width = nx + 1; m.height = nz + 1; const mg = m.getContext('2d', { willReadFrequently: true });
      const span = meta.step * RELIEF_STEP; mg.fillStyle = '#fff';
      for (const ring of data.japan) { mg.beginPath(); ring.forEach(([lon, lat], i) => { const px = (lon - meta.west) / span, py = (meta.north - lat) / span; if (i) mg.lineTo(px, py); else mg.moveTo(px, py); }); mg.closePath(); mg.fill(); }
      const inside = mg.getImageData(0, 0, nx + 1, nz + 1).data;
      const i0 = 0, i1 = nx, j0 = 0, j1 = nz, mx = nx, mz = nz;
      const scale = D.relief?.demScale ?? 2.75, pos = new Float32Array((mx + 1) * (mz + 1) * 3), index = new Uint32Array(mx * mz * 6);
      for (let j = j0, v = 0; j <= j1; j++) for (let i = i0; i <= i1; i++, v++) { const k = j * (nx + 1) + i;
        const [x, z] = P(meta.west + i * span, meta.north - j * span), e = Math.max(0, level[k * 4] * meta.metresPerLevel - 25);
        const land = inside[k * 4] > 127 && level[k * 4] > 0;
        let h = land ? scale * Math.pow(e / 1000, .75) : -1.2;
        // toward the square the map has made, the heights lean to the made land's own at its edge, so the two meet without a step
        if (land) { const ex = Math.min(Math.max(x, wx0 + .8), wx1 - .8), ez = Math.min(Math.max(z, wz0 + .8), wz1 - .8), out = Math.hypot(x - ex, z - ez) || -1;
          // (inside the square, in the band where the two are dissolved into each other below, it lies on the made land itself)
          if (out <= 0) h = Math.max(0, heightAtXZ(x, z)) + .03;
          else if (out < JOIN) { const t = out / JOIN, wgt = 1 - t * t * (3 - 2 * t); h += (Math.max(0, heightAtXZ(ex, ez)) + .03 - h) * wgt; } }
        pos[v * 3] = x; pos[v * 3 + 1] = h; pos[v * 3 + 2] = z;
      }
      for (let j = 0, q = 0; j < mz; j++) for (let i = 0; i < mx; i++) { const a0 = j * (mx + 1) + i, b0 = a0 + 1, c0 = a0 + mx + 1, d0 = c0 + 1; index.set([a0, c0, b0, b0, c0, d0], q); q += 6; }
      const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); rg.setIndex(new THREE.BufferAttribute(index, 1)); rg.computeVertexNormals();
      // how far each cell of sea is from Japan's coast (two sweeps over the grid), for the sea's shallows beyond the square (water.js JAPAN_SEA)
      { const w1 = nx + 1, h1 = nz + 1, dist = new Float32Array(w1 * h1), cell = P(meta.west + span, 0)[0] - P(meta.west, 0)[0], cellZ = P(0, meta.north - span)[1] - P(0, meta.north)[1], diag = Math.hypot(cell, cellZ);
        for (let q = 0; q < dist.length; q++) dist[q] = inside[q * 4] > 127 && level[q * 4] > 0 ? 0 : 1e6;
        const relax = (q, o, step) => { if (dist[q + o] + step < dist[q]) dist[q] = dist[q + o] + step; };
        for (let j = 0; j < h1; j++) for (let i = 0; i < w1; i++) { const q = j * w1 + i; if (i) relax(q, -1, cell); if (j) { relax(q, -w1, cellZ); if (i) relax(q, -w1 - 1, diag); if (i < w1 - 1) relax(q, -w1 + 1, diag); } }
        for (let j = h1 - 1; j >= 0; j--) for (let i = w1 - 1; i >= 0; i--) { const q = j * w1 + i; if (i < w1 - 1) relax(q, 1, cell); if (j < h1 - 1) { relax(q, w1, cellZ); if (i < w1 - 1) relax(q, w1 + 1, diag); if (i) relax(q, w1 - 1, diag); } }
        const bytes = new Uint8Array(w1 * h1); for (let q = 0; q < bytes.length; q++) bytes[q] = Math.min(255, Math.round(dist[q] / JAPAN_SEA.reach * 255));
        const tex = new THREE.DataTexture(bytes, w1, h1, THREE.RedFormat); tex.magFilter = tex.minFilter = THREE.LinearFilter; tex.needsUpdate = true;
        const [gx0, gz0] = P(meta.west, meta.north), [gx1, gz1] = P(meta.west + nx * span, meta.north - nz * span);
        JAPAN_SEA.grid.value.set(gx0, gz0, gx1 - gx0, gz1 - gz0); JAPAN_SEA.tex.value = tex; }
      const relief = new THREE.Mesh(rg, material); relief.position.y = SURF - .01; relief.receiveShadow = true; relief.name = 'japan-relief'; cull(relief); group.add(relief); freezeStaticMatrices(relief);
    } catch (e) { console.warn('tabletop: the relief of Japan did not load', e); }
  } catch (e) { console.warn('tabletop: the outline of Japan did not load', e); }
}

// a table top's grain: long soft streaks of lighter and darker wood, a few planks wide
function woodGrain() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 512; const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, 512, 512);
  let seed = 11; const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 260; i++) { const y = r() * 512, h = 1 + r() * 5, v = 200 + Math.floor(r() * 55); g.fillStyle = `rgba(${v},${v - 14},${v - 34},${.18 + r() * .3})`; g.fillRect(0, y, 512, h); }
  for (let p = 1; p < 4; p++) { g.fillStyle = 'rgba(150,115,80,.16)'; g.fillRect(0, p * 128, 512, 2); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(10, 10); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
// the pins and names are for the painted land: far above the board they step back so the model is seen whole
let labels = null;
export function updateTabletop(dist) {
  if (!ART.model) return;
  labels ||= document.getElementById('labels'); if (!labels) return;
  const k = 1 - THREE.MathUtils.smoothstep(dist, 260, 420);
  const opacity = k >= 1 ? '' : String(Number(k.toFixed(2))), pointerEvents = k < .3 ? 'none' : '';
  if (labels.style.opacity !== opacity) labels.style.opacity = opacity;
  if (labels.style.pointerEvents !== pointerEvents) labels.style.pointerEvents = pointerEvents;
}

// a rug with big soft dots
function dotted(base, dot) {
  const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d'), hex = v => '#' + v.toString(16).padStart(6, '0');
  g.fillStyle = hex(base); g.fillRect(0, 0, 512, 512); g.fillStyle = hex(dot);
  for (let j = 0; j < 6; j++) for (let i = 0; i < 6; i++) { g.beginPath(); g.arc(43 + i * 85 + (j % 2) * 42, 43 + j * 85, 20, 0, 7); g.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
// a small child's crayon drawing: a sun, a house, a hill, the sea and a boat
function drawing() {
  const c = document.createElement('canvas'); c.width = 660; c.height = 480; const g = c.getContext('2d');
  g.fillStyle = '#fffaf0'; g.fillRect(0, 0, 660, 480); g.lineCap = g.lineJoin = 'round';
  let seed = 5; const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647, wob = v => v + (r() - .5) * 9;
  const scribble = (colour, x0, y0, x1, y1, n = 26) => { g.strokeStyle = colour; g.lineWidth = 9; g.globalAlpha = .8; g.beginPath(); for (let k = 0; k <= n; k++) { const y = y0 + (y1 - y0) * k / n; g.lineTo(wob(k % 2 ? x1 : x0), wob(y)); } g.stroke(); g.globalAlpha = 1; };
  const line = (colour, pts, wide = 10) => { g.strokeStyle = colour; g.lineWidth = wide; g.beginPath(); pts.forEach(([x, y], k) => k ? g.lineTo(wob(x), wob(y)) : g.moveTo(wob(x), wob(y))); g.stroke(); };
  scribble('#6fbf73', 40, 300, 620, 372, 12); scribble('#4f9bd8', 40, 384, 620, 450, 10);
  g.strokeStyle = '#f6c94a'; g.lineWidth = 12; g.beginPath(); g.arc(540, 96, 44, 0, 7); g.stroke(); for (let a = 0; a < 8; a++) line('#f6c94a', [[540 + Math.cos(a * .785) * 60, 96 + Math.sin(a * .785) * 60], [540 + Math.cos(a * .785) * 86, 96 + Math.sin(a * .785) * 86]], 9);
  line('#e9624f', [[150, 300], [150, 190], [290, 190], [290, 300]]); line('#e9624f', [[130, 196], [220, 110], [310, 196]], 12); line('#4f9bd8', [[205, 300], [205, 240], [240, 240], [240, 300]], 8);
  line('#f29a3f', [[400, 410], [470, 410], [455, 432], [415, 432], [400, 410]], 9); line('#f29a3f', [[435, 408], [435, 356], [468, 396]], 8);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
