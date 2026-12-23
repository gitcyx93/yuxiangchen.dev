// Models of the ordinary sights (data/sights.json). A sight with a builder under its own id gets that; the others get
// the model of their `type` until they have one. Museums, exhibition halls and aquariums are one type; shrines and
// temples are one type. Symbols, not portraits, drawn like every other place: what sets a sight apart from what a
// destination is known by is only that it does not grow from afar (scale-law.js sightGrow).
// Each returns the model's height, like the builders there.
import { TREE, natureTreeMaterial } from './trees.js';
import { ART } from './art.js';
import { landmarkCrown } from './assets/parts/landmark-crown.js';
import { SPOT_GROW_MIN, fineSightMetre } from './scale-law.js';
import { hasFineSight, layFine } from './sight-fine.js';
import { riverValley } from './sights/valley.js';
import { sightCardTrees } from './near-trees.js';
import { SAITO_ON, SAITO_SCENE, LOT as SAITO_LOT, POND as SAITO_POND, BUILDINGS as SAITO_BUILDINGS, GATE as SAITO_GATE, TREES as SAITO_TREE_LIST, groundAt as saitoGround } from './saito-villa.js';
import { G as SAITO_G } from './piece-build.js';
const SAITO_TREES = SAITO_TREE_LIST.map(t => ({ ...t, y: saitoGround(t.x, t.z) }));
export function sightModels({ THREE, M, add, box, cyl, ball, disc, house, prism, person, steam, riverMat, poolMat, treeMats, sakuraMat, near, fineSeasonal }) {
  const white = M(0xf6f1e7), roof = M(0x46525e), wood = M(0x8a5a3b), dark = M(0x5b3e2b), stone = M(0x9a9488), red = M(0xd8402f);
  const glass = M(0x6aafc7, { roughness: .28 }), pale = M(0xe3ccb0), rock = M(0x8f8576), lawn = M(0x9cc97a);
  const broad = (g, x, z, s = 1, i = 0) => { const leaf = natureTreeMaterial(treeMats[i % 2]), m = new THREE.Mesh(TREE.broad, near.far(leaf)); near.tree(g, x, z, s * 1.3, 0, leaf, [m]); m.position.set(x, 0, z); m.scale.setScalar(s); m.castShadow = m.receiveShadow = true; g.add(m); };
  const cedar = (g, x, z, s = 1, y = 0) => { const leaf = natureTreeMaterial(treeMats[1]), m = new THREE.Mesh(TREE.cedar, near.far(leaf)); near.conifer(g, .2 * s, .72 * s, 0, x, y, z, leaf, [m]); m.position.set(x, y, z); m.scale.setScalar(s); m.castShadow = m.receiveShadow = true; g.add(m); };
  const grey = M(0xb9b4a6), black = M(0x2f3336), thatch = M(0x8a7350), vermilion = M(0xd8452f), cream = M(0xefe6d2), water = poolMat;
  // What is a symbol from afar and a thing up close (sight-near.js): the far form keeps its plain shape under near.far(),
  // the close-up form is marked beside it. Roofs, walls, stone and paving need no mark: they are read from the boxes.
  const flowerTree = (g, x, z, s, c) => { const trunk=cyl(g, .03 * s, .04 * s, .22 * s, near.far(wood), x, 0, z, 5), crown=ball(g, .2 * s, near.far(M(c)), x, .34 * s, z, 7); near.tree(g, x, z, s, c, null, [trunk,crown]); };
  const green = (g, r, x = 0, z = 0, sx = 1, sz = 1) => { disc(g, r, near.far(lawn), x, .012, z, sx, sz); near.lawn(g, r * sx, r * sz, x, z); };
  const hill = (g, rt, rb, h, mat, x, y, z, seg) => { cyl(g, rt, rb, h, near.far(mat), x, y, z, seg); near.mound(g, rt, rb, h, x, y, z); };
  const bush = (g, r, c, x, y, z) => { const b = ball(g, r, near.far(M(c)), x, y, z, 6); near.shrub(g, r, c, x, y, z); return b; };
  // a cherry is in flower in spring only: its crown is the map's cherry colour (seasons.js sakura), like the yard trees'
  const cherry = (g, x, z, s = 1) => { if (!sakuraMat) return flowerTree(g, x, z, s, 0xf4b6c8); const stem=cyl(g,.03*s,.04*s,.22*s,near.far(wood),x,0,z,5), crown=ART.model?add(g,landmarkCrown(3),near.far(sakuraMat),x,.34*s,z):ball(g,.2*s,near.far(sakuraMat),x,.34*s,z,7); if(ART.model)crown.scale.set(.24*s,.18*s,.22*s);near.tree(g,x,z,s,0,sakuraMat,[stem,crown]); }, maple = (g, x, z, s = 1) => flowerTree(g, x, z, s, 0xd9602b);
  // A sight rebuilt from the asset library (art review 12-11, sight-fine.js): this is its form from afar, the same
  // layout as plain blocks on its yard (gravel: the land's own ground, site-ground.js; or a lawn); spotmodels.js puts
  // the library's own buildings and trees in its place up close.
  const fine = (g, id) => layFine(id, g, { add, box, cyl, prism, ball, seasonal: fineSeasonal, gravel: M(0xcbc3ad), water: riverMat, crown: near.far(sakuraMat || M(0xf4b6c8)), bark: near.far(wood), pine: near.far(natureTreeMaterial(treeMats[1])),
    lawn: (g, w, d, x, z) => green(g, 1, x, z, w / 2, d / 2) }, fineSightMetre() / (g.scale.x * SPOT_GROW_MIN));
  const boulder = (g, x, z, r, y = 0, c = rock) => ball(g, r, c, x, y + r * .5, z, 6);
  const group = (g, x = 0, y = 0, z = 0, ry = 0) => { const p = new THREE.Group(); p.position.set(x, y, z); p.rotation.y = ry; g.add(p); return p; };
  const hip = (g, w, d, h, mat, x, y, z) => { const r = add(g, new THREE.ConeGeometry(.72, h, 4), mat, x, y + h / 2, z); r.rotation.y = Math.PI / 4; r.scale.set(w, 1, d); return r; };
  const archBridge = (g, len, mat, x, y, z, ry = 0) => { const b = add(g, prism([[-len / 2, 0], [-len / 4, .06], [0, .08], [len / 4, .06], [len / 2, 0], [len / 2, -.03], [0, .045], [-len / 2, -.03]], .1), mat, x, y, z); b.rotation.y = ry; return b; };
  const kura = (g, x, z, ry = 0, s = 1) => { const k = group(g, x, 0, z, ry); box(k, .34 * s, .12 * s, .26 * s, black); box(k, .34 * s, .2 * s, .26 * s, white, 0, .12 * s, 0); add(k, prism([[-.2 * s, 0], [0, .13 * s], [.2 * s, 0]], .3 * s), roof, 0, .32 * s, 0); return k; };
  const lantern = (g, x, z) => { cyl(g, .03, .04, .16, stone, x, 0, z, 6); box(g, .09, .06, .09, pale, x, .16, z); box(g, .13, .025, .13, stone, x, .22, z);
    near.add(g, K => { K.box(.11, .022, .11, 0, 0, 0, 0x8d877b); K.cyl(.005, .1, .05, 0, .245, 0, 0x8d877b, 4); K.cyl(.012, .016, .02, 0, .295, 0, 0x7d776c, 6);
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) K.box(dx ? .004 : .05, .036, dx ? .05 : .004, dx * .046, .172, dz * .046, 0x6b665c); }, x, 0, z); };
  const torii = (g, z, w = .5, h = .52) => {
    for (const x of [-w / 2, w / 2]) cyl(g, .028, .034, h, red, x, 0, z, 8);
    box(g, w + .22, .05, .06, red, 0, h, z); box(g, w + .06, .035, .045, red, 0, h - .12, z);
    near.add(g, K => { // black feet, the black cap lifting at its ends, the wedges and the tablet
      const black = 0x2b2b2b, k = h / .52;
      for (const x of [-w / 2, w / 2]) { K.cyl(.036 * k, .042 * k, .06 * k, x, 0, 0, black, 8); K.box(.022 * k, .05 * k, .075 * k, x, h - .128, 0, 0xa82f24); }
      K.box(w + .26, .02 * k, .085, 0, h + .05, 0, black);
      for (const sx of [-1, 1]) K.box(.09 * k, .02 * k, .085, sx * (w / 2 + .13 + .03 * k), h + .058, 0, black, 0, 0, sx * .28);
      K.box(.075 * k, .1 * k, .02, 0, h - .1, .034, 0x3b3632); K.box(.05 * k, .075 * k, .024, 0, h - .0875, .034, 0xc69a55);
    }, 0, 0, z);
  };
  const worship = (g, shrine) => {
    box(g, .34, .015, .8, pale, 0, 0, .38);
    if (shrine) torii(g, .72);
    else { for (const x of [-.2, .2]) box(g, .06, .34, .06, wood, x, 0, .72); add(g, prism([[-.4, 0], [0, .14], [.4, 0]], .26), roof, 0, .34, .72); }
    box(g, .8, .08, .56, stone, 0, 0, -.2);
    box(g, .62, .24, .4, wood, 0, .08, -.2);
    const r = add(g, prism([[-.52, 0], [-.34, .09], [0, .3], [.34, .09], [.52, 0]], .62), roof, 0, .32, -.2); r.castShadow = true;
    box(g, .26, .2, .02, dark, 0, .08, .005); box(g, .5, .02, .16, wood, 0, .06, .1);
    // (b3-spots 12-09) the hall's frame seen from afar: posts along its front, the eave's dark soffit, the ridge's cap and
    // steps up to the veranda — without them it read as a box under a lid [est]
    for (let i = 0; i < 5; i++) box(g, .022, .24, .022, dark, -.3 + i * .15, .08, .0);
    box(g, .98, .022, .6, dark, 0, .3, -.2); box(g, .03, .03, .64, roof, 0, .615, -.2);
    for (let i = 0; i < 3; i++) box(g, .26, .02 * (3 - i), .045, stone, 0, 0, .19 + i * .045);
    lantern(g, -.3, .36); lantern(g, .3, .36);
    cedar(g, -.62, -.3, .95); cedar(g, .62, -.34, 1.05); cedar(g, -.5, .12, .7);
    return .75;
  };
  return {
    // a museum, an exhibition hall, an aquarium: a long public building with a glass front, a canopy and a forecourt
    hall(g) {
      box(g, 1.5, .02, 1.1, pale, 0, 0, .1);
      box(g, 1.1, .34, .6, white, 0, .02, -.1); box(g, 1.18, .05, .68, roof, 0, .36, -.1);
      box(g, .5, .22, .5, white, -.2, .41, -.12); box(g, .56, .04, .56, roof, -.2, .63, -.12);
      box(g, .78, .2, .02, glass, .08, .08, .205);
      box(g, .4, .03, .2, roof, .08, .3, .3); for (const x of [-.09, .25]) cyl(g, .015, .015, .28, stone, x, .02, .38, 6);
      cyl(g, .012, .012, .5, stone, .62, .02, .42, 5); box(g, .14, .09, .012, red, .7, .42, .42);
      broad(g, -.6, .42, .5); person(g, .3, .5, 0x2b8fd6); person(g, .42, .56, 0xffd23f);
      return .7;
    },
    // a shrine or a temple: a gate, the hall under a wide roof, lanterns and tall cedars
    shrine(g) { return worship(g, true); },
    // (a temple is the same type with the same hall; it has a roofed gate where a shrine has its red one)
    temple(g) { return worship(g, false); },
    // a waterfall: a rock wall, the white water down it, the pool below and the stream leaving it
    ...(hasFineSight('naena_falls') ? { naena_falls: g => fine(g, 'naena_falls') } : {}),
    falls(g) {
      box(g, .9, .95, .34, rock, 0, 0, -.3); box(g, .42, .7, .36, rock, -.55, 0, -.22); box(g, .4, .56, .34, rock, .56, 0, -.2);
      box(g, .2, .96, .03, M(0xeaf6fb, { roughness: .35 }), 0, .02, -.115); box(g, .1, .96, .035, M(0xcfeaf6, { roughness: .35 }), .03, .02, -.11);
      disc(g, .36, poolMat, 0, .03, .14, 1, .8); box(g, .16, .025, .5, riverMat, .1, .005, .58);
      for (const [x, z] of [[-.34, .2], [.36, .08], [-.2, .46]]) ball(g, .08, rock, x, .04, z, 6);
      steam(g, 0, .12, .0, 2);
      cedar(g, -.62, .3, .7); broad(g, .6, .42, .55, 1);
      return 1.05;
    },
    // a view: a lookout deck with a rail and a signboard, and someone looking
    view(g) {
      box(g, .78, .05, .54, wood, 0, .2, 0); for (const [x, z] of [[-.33, -.21], [.33, -.21], [-.33, .21], [.33, .21]]) cyl(g, .025, .03, .2, dark, x, 0, z, 6);
      for (let i = 0; i < 3; i++) box(g, .16, .04, .12, wood, .47 + i * .1, .12 - i * .06, .14);
      for (const z of [-.26, .26]) { box(g, .78, .02, .02, dark, 0, .4, z); for (let x = -.36; x < .37; x += .18) cyl(g, .012, .012, .16, dark, x, .25, z, 5); }
      box(g, .02, .02, .54, dark, -.38, .4, 0); for (const z of [-.13, .13]) cyl(g, .012, .012, .16, dark, -.38, .25, z, 5);
      cyl(g, .014, .014, .2, stone, -.2, .25, -.16, 5); box(g, .07, .05, .1, stone, -.2, .45, -.16);
      person(g, .05, -.08, 0xff5a5f, .25); person(g, .2, .04, 0x3c9a5a, .25);
      cyl(g, .014, .014, .46, dark, .62, 0, -.2, 5); box(g, .24, .14, .02, white, .62, .34, -.2);
      return .6;
    },
    // a garden or a park: a pond with an arched bridge, a gate, a lantern and trees in flower
    garden(g) {
      green(g, .66, 0, 0, 1.15, .9);
      disc(g, .3, poolMat, .08, .03, .06, 1.3, .8);
      const b = add(g, prism([[-.22, 0], [-.11, .07], [0, .095], [.11, .07], [.22, 0], [.2, -.02], [0, .06], [-.2, -.02]], .1), red, .08, .035, .06); b.rotation.y = Math.PI / 2;
      for (const x of [-.14, .14]) cyl(g, .02, .024, .3, wood, -.5 + x, 0, .46, 6); box(g, .42, .04, .1, roof, -.5, .3, .46);
      lantern(g, .5, .3);
      broad(g, -.5, -.3, .62); broad(g, .46, -.34, .72, 1); broad(g, -.12, -.5, .5); broad(g, .62, .0, .46, 1);
      person(g, -.3, .2, 0x8b5cf6);
      return .62;
    },
    // a hot-spring quarter: an inn of two floors, a lesser one beside it, and an open bath steaming
    onsen(g) {
      house(g, { w: .62, d: .44, h: .42, wall: 0xf6f1e7, roof: 0x46525e, rh: .2, x: -.22, z: -.16 });
      box(g, .64, .03, .5, dark, -.22, .2, -.16);
      house(g, { w: .4, d: .34, h: .24, wall: 0x8a5a3b, roof: 0x46525e, rh: .16, x: .36, z: -.2 });
      box(g, .16, .12, .015, red, -.22, .02, .068);
      for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI * 2; ball(g, .06, rock, .3 + Math.cos(a) * .24, .03, .34 + Math.sin(a) * .17, 6); }
      disc(g, .2, poolMat, .3, .05, .34, 1.15, .8); steam(g, .3, .1, .34, 3); steam(g, -.3, .66, -.16, 2);
      lantern(g, -.5, .34);
      return .72;
    },
    // ---------- sights with a model of their own, by id ----------
    // Kitazawa flotation plant: the concrete terraces stepping up the hillside, overgrown, and the round thickener
    kitazawa(g) {
      if (hasFineSight('kitazawa')) return fine(g, 'kitazawa'); // (art3 sights 12-13: rebuilt from the asset library)
      const conc = M(0xb9b4a6), ivy = M(0x6f9a52), shade = M(0x4a4a46);
      green(g, .95, 0, .2, 1.2, .8);
      for (let i = 0; i < 5; i++) {
        const w = 1.5 - i * .12, y = i * .17, z = -.05 - i * .2;
        box(g, w, .17, .22, conc, 0, y, z);
        for (let x = -w / 2 + .12; x < w / 2 - .05; x += .2) box(g, .1, .11, .012, shade, x, y + .02, z + .112); // the open bays
        if (i % 2) box(g, w * .4, .03, .2, ivy, (i - 2) * .16, y + .17, z); else box(g, .26, .12, .03, ivy, -w / 2 + .2 + i * .2, y + .03, z + .12);
      }
      box(g, .3, .5, .26, conc, .62, 0, -.3); box(g, .06, .3, .06, conc, .62, .5, -.3);
      cyl(g, .3, .32, .12, conc, -.62, 0, .46, 24); cyl(g, .25, .25, .125, shade, -.62, 0, .46, 24); cyl(g, .03, .03, .2, conc, -.62, 0, .46, 6);
      person(g, .1, .5, 0xff5a5f); person(g, .24, .58, 0x2b8fd6);
      return 1.0;
    },
    // Teradomari aquarium: the eight-sided hall standing in the sea on its piles, reached by a footbridge
    teradomari_aquarium(g) {
      if (hasFineSight('teradomari_aquarium')) return fine(g, 'teradomari_aquarium'); // (art3 sights 12-13: rebuilt from the asset library, sight-fine.js; ?sightfine=off: the old one)
      for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; cyl(g, .03, .03, .16, stone, .1 + Math.cos(a) * .3, 0, Math.sin(a) * .3, 6); }
      cyl(g, .42, .42, .04, stone, .1, .14, 0, 8);
      cyl(g, .36, .38, .3, white, .1, .18, 0, 8); cyl(g, .385, .385, .09, glass, .1, .27, 0, 8);
      cyl(g, .12, .42, .14, M(0x3f7fa8), .1, .48, 0, 8); cyl(g, .1, .12, .08, white, .1, .62, 0, 8);
      box(g, .62, .03, .12, pale, -.6, .14, 0); for (const x of [-.8, -.55]) cyl(g, .02, .02, .14, stone, x, 0, 0, 5);
      box(g, .3, .02, .5, pale, -1.0, 0, 0); person(g, -.7, 0, 0xffd23f, .17);
      return .8;
    },
    // Benten-iwa: the rock in the sea off Nou, its red bridge from the shore, the small shrine and the light on top
    benten_iwa(g) {
      if (hasFineSight('benten_iwa')) return fine(g, 'benten_iwa');
      ball(g, .34, rock, .2, .1, 0, 7).scale.set(1.2, .9, 1); ball(g, .22, rock, .46, .08, .12, 6); ball(g, .2, rock, .02, .3, -.06, 6); ball(g, .14, rock, .5, .02, -.2, 6);
      add(g, prism([[-.42, 0], [-.2, .07], [0, .09], [.2, .07], [.42, 0], [.42, -.03], [0, .05], [-.42, -.03]], .09), red, -.42, .1, .04);
      for (const x of [-.78, -.62, -.46, -.3, -.14]) cyl(g, .012, .012, .08, red, x, .13, .08, 4);
      box(g, .3, .03, .4, pale, -.98, 0, .04);
      { const gate = new THREE.Group(); gate.position.set(-.02, .12, .04); gate.rotation.y = Math.PI / 2; g.add(gate); torii(gate, 0, .14, .2); }
      house(g, { w: .16, d: .14, h: .1, wall: 0xd8402f, roof: 0x46525e, rh: .08, x: .16, z: -.04, y: .42 });
      cyl(g, .03, .04, .22, white, .36, .36, .0, 8); cyl(g, .045, .045, .05, red, .36, .58, 0, 8);
      return .95;
    },
    // ---------- gardens and parks ----------
    shoun_sanso(g) { // a hillside garden of maples round a pond, a tea house above it
      if (hasFineSight('shoun_sanso')) return fine(g, 'shoun_sanso'); // (art3 sights 12-13: rebuilt from the asset library, sight-fine.js; ?sightfine=off: the old one)
      green(g, .7, 0, 0, 1.15, .9); disc(g, .26, water, .1, .03, .2, 1.3, .8); archBridge(g, .4, vermilion, .1, .04, .2, Math.PI / 2);
      house(g, { w: .36, d: .28, h: .16, wall: 0x8a5a3b, roof: 0x46525e, rh: .12, x: -.3, z: -.3 }); lantern(g, .46, .4);
      maple(g, -.56, .1, .9); maple(g, .5, -.2, 1); maple(g, .1, -.46, .8); maple(g, -.2, .46, .7); cedar(g, .62, .22, .6);
      return .6;
    },
    yahiko_park(g) { // the red moon-viewing bridge over the maple ravine, and the old tunnel mouth
      if (hasFineSight('yahiko_park')) return fine(g, 'yahiko_park'); // (art3 sights 12-13: rebuilt from the asset library, sight-fine.js; ?sightfine=off: the old one)
      box(g, 1.3, .14, .34, lawn, 0, 0, -.42); box(g, 1.3, .14, .34, lawn, 0, 0, .42); box(g, .9, .02, .3, water, 0, .01, 0);
      archBridge(g, .66, vermilion, 0, .2, 0, Math.PI / 2); for (const z of [-.3, .3]) for (const x of [-.05, .05]) cyl(g, .014, .014, .12, vermilion, x, .14, z, 5);
      box(g, .22, .24, .2, grey, -.56, 0, -.4); box(g, .12, .15, .21, black, -.56, 0, -.4);
      maple(g, -.2, -.46, 1); maple(g, .34, -.42, .85); maple(g, .5, .44, 1); maple(g, -.4, .46, .8); maple(g, .05, .5, .6);
      return .62;
    },
    shimizu_en(g) { // a strolling garden: the pond, a thatched pavilion on its edge, stepping stones
      if (hasFineSight('shimizu_en')) return fine(g, 'shimizu_en'); // (art3 sights 12-13: rebuilt from the asset library, sight-fine.js; ?sightfine=off: the old one)
      green(g, .72, 0, 0, 1.15, .9); disc(g, .4, water, 0, .03, .05, 1.35, .8);
      box(g, .3, .14, .24, wood, -.42, .02, -.28); hip(g, .34, .3, .2, thatch, -.42, .16, -.28);
      for (let i = 0; i < 4; i++) cyl(g, .04, .04, .02, stone, .16 + i * .1, .04, .12 - i * .07, 7);
      lantern(g, .5, .32); cedar(g, .6, -.3, .7); broad(g, -.6, .26, .6); broad(g, .2, -.5, .55, 1); boulder(g, -.1, .44, .07);
      return .58;
    },
    uonuma_no_sato(g) { // dark gabled halls set in a green fold of rice country, and the snow store
      if (hasFineSight('uonuma_no_sato')) return fine(g, 'uonuma_no_sato');
      green(g, .85, 0, 0, 1.15, .85);
      house(g, { w: .56, d: .3, h: .2, wall: 0x2f3336, roof: 0x2f3336, rh: .2, x: -.3, z: -.2, ry: .2 });
      house(g, { w: .4, d: .26, h: .18, wall: 0x8a5a3b, roof: 0x2f3336, rh: .16, x: .32, z: -.3, ry: -.2 });
      box(g, .3, .16, .22, white, .3, 0, .3); add(g, prism([[-.17, 0], [0, .1], [.17, 0]], .24), M(0xf4f7fa), .3, .16, .3);
      for (let i = 0; i < 4; i++) box(g, .5, .012, .05, M(0xd9c26a), -.3, .02, .22 + i * .09);
      broad(g, .7, .1, .55); broad(g, -.74, .1, .5, 1);
      return .5;
    },
    muramatsu_park(g) { // cherry trees over a lawn round a stone monument
      if (hasFineSight('muramatsu_park')) return fine(g, 'muramatsu_park'); // (art3 sights 12-13: rebuilt from the asset library, sight-fine.js; ?sightfine=off: the old one)
      green(g, .8, 0, 0, 1.1, .9); box(g, .12, .34, .08, stone, 0, .04, 0); box(g, .22, .04, .16, stone, 0, 0, 0);
      for (let i = 0; i < 7; i++) { const a = i / 7 * Math.PI * 2 + .3; cherry(g, Math.cos(a) * .58, Math.sin(a) * .46, .85 + (i % 3) * .1); }
      person(g, .2, .22, 0x2b8fd6); person(g, -.24, .18, 0xffd23f);
      return .6;
    },
    kamoyama_park(g) { // a wooded hill of snow camellias behind a shrine gate, and the long slide
      if (hasFineSight('kamoyama_park')) return fine(g, 'kamoyama_park'); // (art3 sights 12-13: rebuilt from the asset library, sight-fine.js; ?sightfine=off: the old one)
      hill(g, .5, .8, .26, lawn, 0, 0, -.1, 10); torii(g, .62, .26, .3);
      for (const [x, z] of [[-.4, .2], [.36, .26], [-.1, -.3], [.3, -.3], [-.5, -.24]]) { bush(g, .12, 0x3f7d46, x, .32, z); ball(g, .03, vermilion, x + .06, .4, z + .06, 5); ball(g, .03, vermilion, x - .07, .36, z + .08, 5); }
      const s = box(g, .08, .02, .6, M(0xffd23f), .62, .14, .2); s.rotation.x = .42; cedar(g, 0, -.1, .8, .26);
      return .7;
    },
    echigo_hillside_park(g) { // the white bouncing domes, rows of flowers and a wide lawn
      if (hasFineSight('echigo_hillside_park')) return fine(g, 'echigo_hillside_park');
      green(g, .9, 0, 0, 1.15, .85);
      for (const [x, z, r] of [[-.3, -.2, .2], [-.02, -.26, .26], [.26, -.18, .18]]) ball(g, r, white, x, 0, z, 10).scale.y = .7;
      [0xe2483d, 0xffd23f, 0xf4a3c0, 0x8b5cf6, 0xff9f1c].forEach((c, i) => box(g, .8, .03, .06, M(c), .1, .012, .2 + i * .08));
      person(g, -.5, .2, 0xff5a5f); person(g, -.6, .32, 0x2b8fd6); broad(g, .78, -.2, .6);
      return .45;
    },
    kasugayama_castle(g) { // the castle hill: wooded earthworks stepping up, the shrine at its foot and the lord's statue
      if (hasFineSight('kasugayama_castle')) return fine(g, 'kasugayama_castle'); // (art3 sights 12-13: rebuilt from the asset library, sight-fine.js; ?sightfine=off: the old one)
      hill(g, .62, .86, .2, lawn, 0, 0, -.1, 9); hill(g, .4, .56, .18, M(0x86b866), 0, .2, -.14, 8); hill(g, .2, .32, .16, lawn, 0, .38, -.18, 7);
      box(g, .1, .14, .08, stone, 0, .54, -.18); cyl(g, .012, .012, .3, wood, .12, .54, -.18, 4); box(g, .1, .14, .01, white, .18, .7, -.18);
      box(g, .1, .1, .1, stone, .5, 0, .46); person(g, .5, .46, 0x4a5560, .1);
      torii(g, .62, .22, .26); cedar(g, -.5, -.2, .8); cedar(g, .46, -.3, .7); broad(g, -.3, .16, .5);
      return .86;
    },
    yukyuzan_park(g) { // the little white keep that is the local museum, among the cherry trees
      if (hasFineSight('yukyuzan_park')) return fine(g, 'yukyuzan_park'); // (as settaya below; ?sightfine=off: the old one)
      green(g, .8, 0, 0, 1.1, .9); box(g, .5, .14, .4, stone, 0, 0, -.12);
      box(g, .38, .16, .3, white, 0, .14, -.12); hip(g, .42, .34, .1, roof, 0, .3, -.12); box(g, .26, .14, .2, white, 0, .38, -.12); hip(g, .3, .24, .12, roof, 0, .52, -.12);
      cherry(g, -.56, .1); cherry(g, .56, .06, .9); cherry(g, -.3, .44, .8); cherry(g, .34, .46, 1); cherry(g, .62, -.34, .7);
      return .7;
    },
    // ---------- halls and houses ----------
    // 旧齋藤家別邸: laid out as its close-up scene is (saito-villa.js), at the size the scene is drawn when the model
    // is at its nearest size, so the two forms change places without the place moving or changing its bulk or its
    // roofs: the black-fenced lot along 白壁通, the two-storey house, the annex and the kura in echelon, the pond at the
    // dune's foot, the slope and its height with the black pines. With the close-up scene on, all of it is the far form.
    saito_villa(g) {
      if (!SAITO_ON && hasFineSight('saito_villa')) return fine(g, 'saito_villa');
      const F = SAITO_ON ? near.far : m => m, u = SAITO_SCENE.metre / (g.scale.x * SPOT_GROW_MIN), p = group(g, 0, 0, 0, SAITO_SCENE.turn);
      const slab = (x0, x1, z0, z1, y0, y1, mat) => box(p, (x1 - x0) * u, (y1 - y0) * u, (z1 - z0) * u, F(mat), (x0 + x1) / 2 * u, y0 * u, (z0 + z1) / 2 * u);
      const lawnM = M(0x8bb45c), mossM = M(0x76984c), fenceM = M(0x26221f), roofM = M(0x5d6268), wallM = M(0x5d4532), kuraM = M(0xebe7dc), pineM = M(0x34512f), barkM = M(0x4c3b30), waterM = M(0x3f5d55);
      const { x0, x1, z0, z1 } = SAITO_LOT;
      slab(x0, x1, -25, z1, 0, SAITO_G, lawnM); slab(x0, x1, -44, -25, 0, SAITO_G + 2.6, mossM); slab(x0, x1, z0, -44, 0, SAITO_G + 5.6, mossM);
      disc(p, SAITO_POND.rx * u, F(waterM), SAITO_POND.x * u, (SAITO_G + .05) * u, SAITO_POND.z * u, 1, SAITO_POND.rz / SAITO_POND.rx);
      slab(x0, x1, z1 - .17, z1 + .17, SAITO_G, SAITO_G + 2.6, M(0xeeebe3)); // (the white wall along 白壁通, black board fences round the rest)
      for (const [a, b, c, d] of [[x1 - .15, x1 + .15, z0, z1], [x0 - .15, x0 + .15, z0, z1], [x0, x1, z0 - .15, z0 + .15]]) slab(a, b, c, d, SAITO_G, SAITO_G + 2.1, fenceM);
      for (const b of SAITO_BUILDINGS) {
        const [w, d] = b.rot ? [b.D, b.W] : [b.W, b.D], kura = b.style === 'kura', top = b.top + (b.storeys === 2 ? 0 : 0);
        box(p, w * u, (top - b.ground) * u, d * u, F(kura ? kuraM : wallM), b.x * u, b.ground * u, b.z * u);
        if (b.id === 'porch' || b.id === 'corridor') continue;
        const rise = b.rise + .25, rw = (w + 2 * b.eave) * u, rd = (d + 2 * b.eave) * u;
        if (kura) add(p, prism([[-rd / 2, 0], [0, rise * u], [rd / 2, 0]], b.rot ? rd : rw), F(roofM), b.x * u, top * u, b.z * u).rotation.y = b.rot ? 0 : Math.PI / 2;
        else { const r = hip(p, 1, 1, rise * u, F(roofM), b.x * u, top * u, b.z * u); r.scale.set(rw, 1, rd); }
        if (b.storeys === 2) { const r = hip(p, 1, 1, .2 * u, F(roofM), b.x * u, (b.ground + b.h0 + b.h1 + .3) * u, b.z * u); r.scale.set((w + 3) * u, 1, (d + 3.4) * u); }
      }
      box(p, (SAITO_GATE.w + 2.4) * u, 1.2 * u, 3.6 * u, F(roofM), SAITO_GATE.x * u, (SAITO_G + 3.1) * u, (SAITO_GATE.z - .5) * u);
      let tallest = 0;
      for (const t of SAITO_TREES) {
        const y = t.y * u, h = t.h * u; tallest = Math.max(tallest, t.y + t.h);
        cyl(p, h * .03, h * .045, h * .55, F(barkM), t.x * u, y, t.z * u, 5);
        if(ART.model){
          const round=t.file==='tree_pineRoundD';
          const mat=round?pineM:natureTreeMaterial(treeMats[t.file==='tree_plateau'?0:1]);
          add(p,landmarkCrown(round?7:1),F(mat),t.x*u,y+h*.66,t.z*u).scale.set(.33*h,.34*h,.33*h);
        } else if (t.file === 'tree_pineRoundD') for (const [f, r] of [[.55, .22], [.75, .2], [.92, .13]]) ball(p, r * h, F(pineM), t.x * u + Math.sin(f * 9 + t.x) * h * .06, y + f * h, t.z * u, 7).scale.y = .42;
        else ball(p, h * .33, F(natureTreeMaterial(treeMats[t.file === 'tree_plateau' ? 0 : 1])), t.x * u, y + h * .62, t.z * u, 7);
      }
      return tallest * u + .05;
    },
    hoppo_bunka(g) { // a great landlord's house: the long main roof, the gate, a white storehouse and the wisteria trellis
      if (hasFineSight('hoppo_bunka')) return fine(g, 'hoppo_bunka'); // (art review 12-11: rebuilt from the asset library)
      box(g, 1.0, .2, .44, cream, -.1, 0, -.22); add(g, prism([[-.58, 0], [-.3, .16], [0, .26], [.3, .16], [.58, 0]], .52), roof, -.1, .2, -.22);
      for (let x = -.5; x < .31; x += .16) box(g, .1, .12, .012, dark, x, .04, .005);
      kura(g, .62, -.2, 0, 1); box(g, .26, .2, .1, wood, -.1, 0, .56); add(g, prism([[-.2, 0], [0, .1], [.2, 0]], .16), roof, -.1, .2, .56);
      for (const [x, z] of [[.36, .2], [.7, .2], [.36, .46], [.7, .46]]) cyl(g, .012, .012, .2, wood, x, 0, z, 4); box(g, .42, .03, .34, M(0xa78bd0), .53, .2, .33);
      cedar(g, -.72, -.1, .8); broad(g, -.56, .4, .5);
      return .6;
    },
    furusato_mura(g) { // two big halls of local goods either side of a flower garden, and the look-out tower
      if (hasFineSight('furusato_mura')) return fine(g, 'furusato_mura'); // (art3 sights 12-13: rebuilt from the asset library, sight-fine.js; ?sightfine=off: the old one)
      box(g, 1.5, .02, 1.0, pale, 0, 0, .05);
      box(g, .6, .22, .44, cream, -.42, .02, -.2); add(g, prism([[-.34, 0], [0, .16], [.34, 0]], .48), M(0xb5533c), -.42, .24, -.2);
      box(g, .5, .26, .4, white, .42, .02, -.22); box(g, .52, .16, .02, glass, .42, .08, -.015); box(g, .56, .04, .46, roof, .42, .28, -.22);
      cyl(g, .05, .06, .6, white, .02, .02, -.3, 8); cyl(g, .1, .1, .08, glass, .02, .56, -.3, 8); cyl(g, .12, .02, .08, roof, .02, .64, -.3, 8);
      [0xe2483d, 0xffd23f, 0xf4a3c0].forEach((c, i) => disc(g, .1, M(c), -.2 + i * .22, .03, .32));
      person(g, .5, .34, 0x2b8fd6); person(g, -.46, .4, 0xff9f1c);
      return .75;
    },
    fossa_magna_museum(g) { // a low modern museum on its hill, with a great block of green jade at the door
      if (hasFineSight('fossa_magna_museum')) return fine(g, 'fossa_magna_museum'); // (art3 sights 12-13: rebuilt from the asset library, sight-fine.js; ?sightfine=off: the old one)
      green(g, .8, 0, 0, 1.15, .85); box(g, .9, .22, .46, grey, 0, .02, -.18); box(g, .96, .04, .52, roof, 0, .24, -.18);
      box(g, .5, .16, .02, glass, .1, .06, .055); cyl(g, .2, .2, .3, grey, -.42, .02, -.1, 12); cyl(g, .22, .22, .03, roof, -.42, .32, -.1, 12);
      ball(g, .14, M(0x4fae8a, { roughness: .35 }), .44, .1, .34, 6).scale.set(1.2, .8, 1); box(g, .3, .04, .24, stone, .44, 0, .34);
      person(g, .1, .36, 0xff5a5f); broad(g, -.7, .3, .5);
      return .45;
    },
    nishimikawa_gold_park(g) { // the gold-panning hall: troughs of water with gold in the sand, under the hill the gold came from
      if (hasFineSight('nishimikawa_gold_park')) return fine(g, 'nishimikawa_gold_park'); // (art3 sights 12-13: rebuilt from the asset library, sight-fine.js; ?sightfine=off: the old one)
      hill(g, .3, .56, .3, M(0x86b866), -.46, 0, -.36, 7); box(g, .7, .2, .36, cream, .16, .02, -.24); add(g, prism([[-.4, 0], [0, .14], [.4, 0]], .4), roof, .16, .22, -.24);
      box(g, .22, .1, .012, M(0xe7b64d), .16, .1, -.05);
      for (let i = 0; i < 3; i++) { box(g, .5, .06, .12, wood, .1, 0, .2 + i * .16); box(g, .46, .01, .09, water, .1, .06, .2 + i * .16); ball(g, .015, M(0xf2c84b), -.02 + i * .1, .075, .2 + i * .16, 5); }
      person(g, .44, .28, 0x2b8fd6); person(g, -.22, .36, 0xffd23f);
      return .5;
    },
    // ---------- shrines and temples ----------
    koryu_shrine(g) { // a red gate, then the long steep stone stair up to the hall on the height
      if (hasFineSight('koryu_shrine')) return fine(g, 'koryu_shrine');
      hill(g, .5, .78, .5, M(0x86b866), 0, 0, -.2, 8);
      for (let i = 0; i < 8; i++) box(g, .16, .06, .07, stone, 0, i * .06, .5 - i * .07);
      torii(g, .62, .3, .34);
      box(g, .36, .16, .26, wood, 0, .5, -.24); add(g, prism([[-.3, 0], [-.18, .06], [0, .18], [.18, .06], [.3, 0]], .4), roof, 0, .66, -.24); box(g, .1, .06, .02, vermilion, 0, .58, -.1);
      cedar(g, -.4, -.1, .8, .3); cedar(g, .42, 0, .7); cedar(g, -.56, .3, .6);
      return .95;
    },
    hotokusan_inari(g) { // the great vermilion-and-white hall rising in tiers above its stair, seen from far across the fields
      if (hasFineSight('hotokusan_inari')) return fine(g, 'hotokusan_inari'); // (art3 sights 12-13: rebuilt from the asset library, sight-fine.js; ?sightfine=off: the old one)
      box(g, 1.0, .12, .7, stone, 0, 0, -.1); for (let i = 0; i < 3; i++) box(g, .3, .04, .08, stone, 0, i * .04, .34 - i * .08);
      box(g, .8, .22, .5, white, 0, .12, -.14); for (let x = -.34; x < .35; x += .17) box(g, .03, .22, .02, vermilion, x, .12, .115);
      hip(g, .9, .62, .14, vermilion, 0, .34, -.14); box(g, .5, .18, .34, white, 0, .46, -.14); hip(g, .62, .46, .14, vermilion, 0, .64, -.14);
      box(g, .26, .14, .2, white, 0, .76, -.14); hip(g, .36, .3, .16, vermilion, 0, .9, -.14); cyl(g, .012, .012, .12, M(0xe7b64d), 0, 1.06, -.14, 5);
      torii(g, .62, .34, .36);
      return 1.15;
    },
    saifukuji(g) { // the founder's hall under its heavy thatch, inside the open frame that keeps the snow off it; the main hall beside
      if (hasFineSight('saifukuji')) return fine(g, 'saifukuji'); // (art3 sights 12-13: rebuilt from the asset library, sight-fine.js; ?sightfine=off: the old one)
      box(g, .46, .2, .4, wood, -.24, .04, -.14); hip(g, .56, .5, .3, thatch, -.24, .24, -.14);
      for (const [x, z] of [[-.56, -.44], [.08, -.44], [-.56, .16], [.08, .16]]) cyl(g, .018, .018, .62, grey, x, 0, z, 5); box(g, .72, .025, .68, M(0xd6e4e7, { roughness: .3 }), -.24, .62, -.14);
      box(g, .44, .18, .32, cream, .44, .02, -.2); add(g, prism([[-.3, 0], [-.16, .06], [0, .16], [.16, .06], [.3, 0]], .4), roof, .44, .2, -.2);
      lantern(g, -.02, .4); cedar(g, .7, .2, .8); cedar(g, -.7, .26, .7);
      return .75;
    },
    untoan(g) { // the red gate, the stone-paved approach under the cedars, and the hall at its end
      if (hasFineSight('untoan')) return fine(g, 'untoan'); // (art3 sights 12-13: rebuilt from the asset library, sight-fine.js; ?sightfine=off: the old one)
      box(g, .16, .012, .8, stone, 0, 0, .3);
      for (const x of [-.14, .14]) box(g, .05, .26, .05, vermilion, x, 0, .64); add(g, prism([[-.3, 0], [0, .12], [.3, 0]], .22), roof, 0, .26, .64); box(g, .32, .05, .1, vermilion, 0, .21, .64);
      box(g, .6, .2, .36, wood, 0, .04, -.3); add(g, prism([[-.44, 0], [-.26, .08], [0, .24], [.26, .08], [.44, 0]], .5), roof, 0, .24, -.3);
      for (const z of [.4, .12, -.02]) { cedar(g, -.3, z, .9); cedar(g, .3, z + .06, 1); }
      return .8;
    },
    myosenji(g) { // the five-storied pagoda among cedars, and the hall
      if (hasFineSight('myosenji')) return fine(g, 'myosenji'); // (art3 sights 12-13: rebuilt from the asset library, sight-fine.js; ?sightfine=off: the old one)
      box(g, .34, .04, .34, stone, -.2, 0, -.1);
      for (let i = 0; i < 5; i++) { const w = .2 - i * .022; box(g, w, .1, w, wood, -.2, .04 + i * .17, -.1); hip(g, w + .2, w + .2, .07, roof, -.2, .14 + i * .17, -.1); }
      cyl(g, .008, .008, .16, M(0xe7b64d), -.2, .9, -.1, 4);
      box(g, .4, .16, .28, wood, .4, .02, -.2); add(g, prism([[-.28, 0], [0, .14], [.28, 0]], .34), thatch, .4, .18, -.2);
      cedar(g, -.6, .1, .9); cedar(g, .1, -.5, 1); cedar(g, .7, .2, .7); lantern(g, .1, .36);
      return 1.1;
    },
    // ---------- streets and hot springs ----------
    settaya(g) { // the brewers' quarter: black-and-white storehouses, a brick chimney and the great wooden vats
      // (art review 12-11) rebuilt from the asset library: this is its form from afar, the same layout as plain blocks
      // (sight-fine.js); spotmodels.js puts the library's own buildings in its place up close. ?sightfine=off: the old one.
      if (hasFineSight('settaya')) return fine(g, 'settaya');
      box(g, 1.4, .012, .24, pale, 0, 0, .44);
      kura(g, -.46, -.1, 0, 1.2); kura(g, .0, -.16, 0, 1); kura(g, .44, -.08, Math.PI / 2, 1.1);
      cyl(g, .04, .06, .7, near.far(M(0xb5533c)), .7, 0, -.34, 6);
      near.add(g, K => { // the brick chimney: a square base, the round stack in courses with iron bands, a sooty lip
        const brick = new THREE.Color(0xb5533c); K.box(.16, .09, .16, 0, 0, 0, 0x9c4a36); K.box(.18, .018, .18, 0, .09, 0, 0xb9b2a6);
        for (let i = 0, n = 26; i < n; i++) { const y = .108 + i * (.57 / n), r = .058 - i * .018 / n; K.cyl(r - .0015, r, .57 / n * (i % 2 ? .98 : .86), 0, y, 0, brick.clone().multiplyScalar(i % 2 ? .92 + K.rnd() * .1 : 1.02 + K.rnd() * .1), 12); }
        for (const y of [.26, .44, .6]) K.cyl(.058 - (y - .108) / .57 * .018 + .003, .058 - (y - .108) / .57 * .018 + .003, .008, 0, y, 0, 0x4a4743, 12);
        K.cyl(.046, .042, .022, 0, .678, 0, 0x5a3a30, 12); K.cyl(.036, .036, .006, 0, .7, 0, 0x2a2624, 12);
      }, .7, 0, -.34);
      for (const x of [-.2, .06]) { cyl(g, .09, .08, .16, wood, x, 0, .26, 10); cyl(g, .095, .095, .015, black, x, .11, .26, 10); }
      person(g, .4, .46, 0x2b8fd6);
      return .75;
    },
    tsubame_onsen(g) { // a mountain spring: a milk-white open bath among the rocks, inns stacked up the slope behind
      if (hasFineSight('tsubame_onsen')) return fine(g, 'tsubame_onsen'); // (art3 sights 12-13: rebuilt from the asset library, sight-fine.js; ?sightfine=off: the old one)
      box(g, 1.2, .16, .4, M(0x86b866), 0, 0, -.42); house(g, { w: .36, d: .26, h: .24, wall: 0x8a5a3b, roof: 0x46525e, rh: .14, x: -.3, z: -.42, y: .16 });
      house(g, { w: .3, d: .24, h: .2, wall: 0xf6f1e7, roof: 0x46525e, rh: .12, x: .26, z: -.4, y: .16 });
      for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2; boulder(g, .1 + Math.cos(a) * .3, .22 + Math.sin(a) * .2, .07); }
      disc(g, .26, M(0xe9f1ee, { roughness: .4 }), .1, .05, .22, 1.15, .78); steam(g, .1, .12, .22, 3);
      cedar(g, -.6, .1, .7); cedar(g, .66, .0, .8);
      return .7;
    },
    matsunoyama_onsen(g) { // a narrow street of wooden inns in deep-snow hills, steam over the roofs
      if (hasFineSight('matsunoyama_onsen')) return fine(g, 'matsunoyama_onsen'); // (art3 sights 12-13: rebuilt from the asset library, sight-fine.js; ?sightfine=off: the old one)
      box(g, 1.3, .012, .2, pale, 0, 0, .3);
      [[-.46, .34, .34], [-.06, .4, .42], [.4, .36, .3]].forEach(([x, w, h], i) => { house(g, { w, d: .36, h, wall: i === 1 ? 0xf6f1e7 : 0x8a5a3b, roof: 0x46525e, rh: .16, x, z: -.06 }); box(g, w + .02, .02, .1, dark, x, h * .5, .16); });
      box(g, .14, .1, .012, vermilion, -.06, .02, .125); steam(g, -.06, .66, -.06, 2); steam(g, .4, .52, -.06, 2); lantern(g, .66, .3);
      hill(g, .5, .7, .2, M(0x86b866), .1, 0, -.52, 7);
      return .72;
    },
    senami_onsen(g) { // the steaming derrick where the hot water first burst out, and the hotels facing the evening sea
      if (hasFineSight('senami_onsen')) return fine(g, 'senami_onsen'); // (art3 sights 12-13: rebuilt from the asset library, sight-fine.js; ?sightfine=off: the old one)
      for (const [x, z] of [[-.1, -.1], [.1, -.1], [-.1, .1], [.1, .1]]) { const l = cyl(g, .012, .012, .56, grey, -.4 + x * .5, 0, .1 + z * .5, 4); l.rotation.set(-z * .9, 0, x * .9); }
      box(g, .14, .02, .14, grey, -.4, .5, .1); steam(g, -.4, .6, .1, 3); disc(g, .18, water, -.4, .03, .1);
      box(g, .5, .5, .26, cream, .3, 0, -.24); for (let i = 0; i < 4; i++) box(g, .44, .03, .01, glass, .3, .1 + i * .1, -.105); box(g, .54, .03, .3, roof, .3, .5, -.24);
      box(g, .3, .3, .24, white, -.16, 0, -.3); box(g, .34, .03, .28, roof, -.16, .3, -.3);
      return .7;
    },
    // ---------- views ----------
    arakawa_gorge(g) { // the suspension footbridge over the river, the gorge sides in autumn colour
      if (hasFineSight('arakawa_gorge')) return riverValley(g, 'arakawa_gorge', fine, box, riverMat);
      box(g, .5, .02, 1.2, riverMat, 0, .005, 0); box(g, .36, .2, 1.2, M(0x86b866), -.46, 0, 0); box(g, .36, .2, 1.2, M(0x86b866), .46, 0, 0);
      box(g, .9, .02, .07, vermilion, 0, .3, 0);
      for (const x of [-.36, .36]) { for (const z of [-.04, .04]) cyl(g, .012, .012, .3, vermilion, x, .2, z, 5); box(g, .03, .02, .12, vermilion, x, .5, 0); }
      for (const z of [-.04, .04]) { const c = add(g, prism([[-.36, .3], [-.18, .12], [0, .06], [.18, .12], [.36, .3], [.36, .29], [0, .05], [-.36, .29]], .008), vermilion, 0, .2, z); c.castShadow = true; }
      maple(g, -.5, -.36, .9); maple(g, .5, .3, 1); maple(g, -.48, .34, .7); maple(g, .46, -.4, .8); person(g, .1, 0, 0x2b8fd6, .31);
      return .72;
    },
    akiyamago(g) { // thatched farmhouses on a shelf of fields under the valley wall
      if (hasFineSight('akiyamago')) return fine(g, 'akiyamago');
      box(g, 1.3, .7, .3, rock, 0, 0, -.5); box(g, .5, .9, .32, rock, -.5, 0, -.48); box(g, 1.3, .1, .8, M(0x86b866), 0, 0, .06);
      for (const [x, z, s] of [[-.3, 0, 1], [.34, .14, .85]]) { box(g, .34 * s, .14 * s, .26 * s, cream, x, .1, z); hip(g, .44 * s, .36 * s, .28 * s, thatch, x, .1 + .14 * s, z); }
      box(g, .4, .012, .2, M(0xd9c26a), .1, .1, .36); maple(g, -.6, .3, .7); cedar(g, .62, -.2, .7, .1);
      return .9;
    },
    uramakihata_gorge(g) { // a stream between rock walls hundreds of metres high, boulders in its bed
      if (hasFineSight('uramakihata_gorge')) return fine(g, 'uramakihata_gorge');
      box(g, .3, .02, 1.2, riverMat, 0, .005, 0);
      for (const sd of [-1, 1]) { box(g, .34, 1.0, .9, rock, sd * .4, 0, -.1); box(g, .3, .7, .5, M(0x7d7465), sd * .48, 0, .44); box(g, .2, .5, .3, rock, sd * .3, 0, .2); bush(g, .14, 0x4f7a4c, sd * .44, 1.02, -.2); }
      boulder(g, .02, .3, .08); boulder(g, -.06, -.1, .06); boulder(g, .08, .54, .05); person(g, .02, .5, 0xff5a5f);
      return 1.05;
    },
    yagigahana(g) { // the pale cliff standing over the river bend, woods on its top
      if (hasFineSight('yagigahana')) return riverValley(g, 'yagigahana', fine, box, riverMat, sightCardTrees);
      box(g, 1.3, .02, .36, riverMat, 0, .005, .34);
      box(g, .8, .9, .3, M(0xcfc6b2), 0, 0, -.14); box(g, .3, .7, .3, M(0xc2b8a2), -.5, 0, -.1); box(g, .26, .5, .28, M(0xcfc6b2), .5, 0, -.08);
      for (let i = 0; i < 4; i++) box(g, .02, .5 + i * .08, .012, M(0xa99f8a), -.24 + i * .16, .1, .012);
      for (const [x, y] of [[-.2, .9], [.1, .9], [.3, .9], [-.5, .7], [.5, .5]]) bush(g, .13, 0x4f7a4c, x, y + .06, -.14);
      box(g, 1.3, .06, .2, lawn, 0, 0, .1); cedar(g, -.6, .1, .5); person(g, .3, .12, 0xffd23f, .06);
      return 1.0;
    },
    shiori_pass(g) { // a mountain pass at dawn: cloud pouring over the ridge like a waterfall
      if (hasFineSight('shiori_pass')) return fine(g, 'shiori_pass');
      const hill = M(0x5f8f55); ball(g, .5, hill, -.4, 0, -.2, 8).scale.set(1, .9, .8); ball(g, .46, hill, .46, 0, -.24, 8).scale.set(1, 1, .8); ball(g, .34, hill, .04, 0, -.2, 8).scale.set(1.3, .6, .8);
      const cloud = M(0xffffff, { roughness: 1 });
      for (const [x, y, z, r] of [[-.1, .26, -.26, .16], [.1, .24, -.1, .15], [.02, .16, .06, .14], [.12, .09, .2, .13], [-.04, .04, .34, .14], [.2, .3, -.3, .13]]) ball(g, r, cloud, x, y, z, 7).scale.y = .6;
      box(g, .5, .012, .1, grey, -.4, 0, .44); cyl(g, .012, .012, .22, wood, -.6, 0, .34, 4); box(g, .16, .08, .012, white, -.6, .16, .34); person(g, -.44, .36, 0xff5a5f);
      return .6;
    },
    manjojiki(g) { // a wide rock shelf at the sea's edge, shallow pools on it holding the sky
      if (hasFineSight('manjojiki')) return fine(g, 'manjojiki');
      const slab = M(0x8a8478);
      for (const [x, z, w, d, ry] of [[-.3, -.1, .7, .5, .2], [.3, .1, .8, .56, -.15], [-.1, .4, .6, .36, .5], [.5, -.34, .4, .3, .1]]) { const s = box(g, w, .04, d, slab, x, 0, z); s.rotation.y = ry; }
      for (const [x, z, r] of [[-.3, -.1, .14], [.34, .12, .18], [-.06, .4, .1]]) disc(g, r, M(0xbfe3f2, { roughness: .15 }), x, .045, z, 1.3, .8);
      person(g, .1, -.1, 0xff5a5f, .04); person(g, .5, .3, 0x2b8fd6, .04);
      return .3;
    },
    oyashirazu(g) { // sheer cliffs dropping into the sea, the road in its concrete gallery at their foot
      if (hasFineSight('oyashirazu')) return fine(g, 'oyashirazu');
      box(g, 1.3, 1.0, .34, rock, 0, 0, -.36); box(g, .5, .8, .3, M(0x7d7465), -.44, 0, -.14); box(g, .44, .6, .26, rock, .5, 0, -.12);
      box(g, 1.2, .1, .14, grey, 0, .1, .08); for (let x = -.54; x < .55; x += .12) box(g, .02, .1, .14, grey, x, 0, .08);
      for (const x of [-.3, 0, .3]) bush(g, .13, 0x4f7a4c, x, 1.02, -.36);
      boulder(g, -.3, .36, .07); boulder(g, .26, .4, .09); boulder(g, .5, .3, .05);
      return 1.1;
    },
    sasagamine(g) { // a highland pasture: fence, cattle, white birches, the spring
      if (hasFineSight('sasagamine')) return fine(g, 'sasagamine');
      green(g, .9, 0, 0, 1.15, .85);
      for (let x = -.6; x < .61; x += .2) { cyl(g, .012, .012, .12, wood, x, 0, .36, 4); } box(g, 1.24, .012, .012, wood, 0, .09, .36); box(g, 1.24, .012, .012, wood, 0, .05, .36);
      for (const [x, z, c] of [[-.3, 0, 0xf6f1e7], [.1, -.16, 0x2f3336], [.4, .1, 0xf6f1e7]]) { box(g, .16, .08, .08, M(c), x, .05, z); box(g, .05, .05, .06, M(c), x + .1, .1, z); }
      for (const [x, z] of [[-.66, -.3], [-.5, -.42], [.6, -.36]]) { cyl(g, .018, .022, .4, white, x, 0, z, 5); bush(g, .14, 0x8cc063, x, .46, z); }
      disc(g, .08, water, .66, .03, .2);
      return .6;
    },
    kamomegahana(g) { // the cape look-out: a deck over the sea, and the fence hung with heart-shaped wishes
      box(g, .9, .2, .6, M(0x86b866), 0, 0, -.1); box(g, .5, .04, .36, wood, 0, .2, .1);
      for (let x = -.24; x < .25; x += .12) cyl(g, .01, .01, .14, dark, x, .24, .27, 4); box(g, .5, .015, .015, dark, 0, .38, .27);
      for (let i = 0; i < 5; i++) box(g, .05, .05, .01, M(0xf06a9b), -.2 + i * .1, .3, .28).rotation.z = Math.PI / 4;
      box(g, .16, .05, .08, wood, -.1, .24, -.06); person(g, .06, .06, 0xff5a5f, .24); person(g, .16, .08, 0x2b8fd6, .24); cedar(g, -.34, -.24, .5, .2);
      return .62;
    },
    echigo_nanaura(g) { // the coast road threading a rock tunnel between strange sea rocks
      if (hasFineSight('echigo_nanaura')) return fine(g, 'echigo_nanaura');
      box(g, 1.3, .03, .16, grey, 0, .02, .1); box(g, .4, .4, .36, rock, 0, 0, .1); box(g, .14, .12, .37, black, 0, .03, .1);
      box(g, 1.3, .3, .3, M(0x86b866), 0, 0, -.3);
      boulder(g, -.5, .42, .12); boulder(g, -.3, .5, .07); boulder(g, .46, .44, .14); ball(g, .1, rock, .46, .26, .44, 6);
      box(g, .1, .05, .06, M(0xe2483d), -.4, .05, .1);
      return .5;
    },
    yamakoshi(g) { // terraces stepping down a hillside: rice on some, carp ponds on others
      if (hasFineSight('yamakoshi')) return fine(g, 'yamakoshi');
      for (let i = 0; i < 5; i++) {
        const w = 1.2 - i * .16, y = i * .08, z = .36 - i * .17;
        box(g, w, .08, .2, M(0x7da85a), 0, y, z);
        if (i % 2) { box(g, w * .7, .012, .13, water, -.06, y + .08, z); ball(g, .02, vermilion, -.2, y + .095, z, 5); ball(g, .02, white, .1, y + .095, z + .02, 5); }
        else box(g, w * .8, .012, .13, M(0xcfd86a), 0, y + .08, z);
      }
      house(g, { w: .24, d: .2, h: .12, wall: 0x8a5a3b, roof: 0x46525e, rh: .1, x: .3, z: -.5, y: .4 }); cedar(g, -.4, -.5, .6, .4);
      return .7;
    },
    yajima_kyojima(g) { // two islets in a still cove, joined by a red arched bridge; a tub boat below
      ball(g, .3, rock, -.36, .04, 0, 7).scale.set(1.1, .7, 1); ball(g, .24, rock, .42, .04, .06, 7).scale.set(1, .7, .9);
      bush(g, .16, 0x4f7a4c, -.36, .26, 0); bush(g, .12, 0x4f7a4c, .42, .22, .06);
      archBridge(g, .5, vermilion, .04, .16, .04);
      cyl(g, .08, .07, .07, wood, .06, 0, .4, 10); person(g, .06, .4, 0x2b5d8a, .04);
      return .5;
    },
    futatsugame(g) { // two humps like turtles lying off a spit of sand
      if (hasFineSight('futatsugame')) return fine(g, 'futatsugame');
      const s = box(g, .9, .02, .2, M(0xf0dcae), -.2, 0, .2); s.rotation.y = .5;
      ball(g, .36, rock, .16, 0, -.16, 8).scale.set(1.3, .7, 1); ball(g, .26, rock, .62, 0, .02, 8).scale.set(1.2, .7, 1);
      ball(g, .3, M(0x6f9a52), .16, .1, -.16, 7).scale.set(1.2, .6, .9); ball(g, .2, M(0x6f9a52), .62, .08, .02, 7).scale.set(1.1, .6, .9);
      person(g, -.4, .3, 0xffd23f);
      return .4;
    },
    sado_nanaura(g) { // the wedded rocks, bound by a rope, on a coast known for its sunsets
      if (hasFineSight('sado_nanaura')) return fine(g, 'sado_nanaura');
      ball(g, .3, rock, -.24, .16, 0, 7).scale.set(.8, 1.5, .8); ball(g, .22, rock, .26, .1, .04, 7).scale.set(.8, 1.3, .8);
      const r = box(g, .46, .02, .02, cream, .02, .42, .02); r.rotation.z = -.2; for (let i = 0; i < 3; i++) box(g, .02, .06, .01, white, -.1 + i * .12, .36 - i * .024, .03);
      boulder(g, -.56, .26, .08); boulder(g, .56, .3, .06); box(g, .3, .012, .2, M(0xf0dcae), 0, 0, .44);
      return .7;
    },
    // an old street: a row of town houses front to the road, lattice below, a shop curtain at each door
    // 塩沢宿 牧之通り: its own street of snow-country town houses (sight-fine.js); the other streets keep the generic one
    bokushi_dori: hasFineSight('bokushi_dori') ? g => fine(g, 'bokushi_dori') : undefined, // (off: by its type, the street below)
    street(g) {
      box(g, 1.5, .012, .26, pale, 0, 0, .36);
      [[-.5, .44, .3, 0x3d4852], [-.02, .5, .36, 0x46525e], [.5, .46, .32, 0x4a4038]].forEach(([x, w, h, c], i) => {
        house(g, { w, d: .46, h, wall: i === 1 ? 0xf6f1e7 : 0x5b3e2b, roof: c, rh: .17, x, z: -.08 });
        box(g, w + .04, .025, .2, roof, x, h * .62, .22).rotation.x = .22; // the covered walk along the front
        box(g, w * .42, .1, .012, M([0x2b5d8a, 0x8a2b3a, 0x2f6b4a][i]), x, h * .62 - .12, .155);
        for (const sx of [-1, 1]) cyl(g, .012, .012, h * .62, dark, x + sx * (w / 2), 0, .3, 5);
      });
      person(g, .2, .4, 0x2b8fd6); person(g, -.36, .44, 0xff9f1c);
      return .6;
    }
  };
}
