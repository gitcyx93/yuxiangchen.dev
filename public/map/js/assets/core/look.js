// Shared asset colours and materials, plus the asset stage's lighting presets.
// Target: docs/art-baseline/README.md (Tiny Glade's warm key light, cool coloured shadows, soft hand-made forms).
// Colours are sRGB hex. Seasonal colours are [spring, summer, autumn, winter].
import * as THREE from 'three';
import { applyBark } from '../parts/bark.js';
import { waterMaterial } from './water-optics.js';
import { SunLight } from 'three/addons/lights/SunLight.js';
import { makeStageShadows } from './stage-shadows.js';

export const LOOK = {
  colors: {
    stone: ['#918a79', '#77776c', '#a29a88', '#827c71', '#787d79'],
    riverStone: ['#888b88', '#a8a79a', '#716e64', '#aaa28e', '#787c7b', '#8e8074'],
    moss: { spring: '#7d9a4a', summer: '#5f7f3c', autumn: '#7c7a3e', winter: '#6b6f52' },
    grass: { spring: '#8fb35a', summer: '#6f9a45', autumn: '#8d9149', winter: '#8c8a6a' },
    // Hasa-gi: DESIGN-PARTS spring/summer/autumn; bare winter retains the kit's original twig tint.
    hasagi: [0x4f6737, 0x4a5b3d, 0x67695e, 0xb3aa9c],
    soil: '#7a6248',
    snow: '#f4f6fa',
  },
  // Linear albedo of built things (not sRGB hex: pieces are coloured per vertex, and three takes vertex colours as
  // linear). Dark and grey on purpose: in the reference the materials are quiet and the warmth is the light's
  // (docs/art-baseline: wood about .07, tile .06, plaster .4). Tune a building's colour here, not in the asset.
  // #139 WebGPU house material settings. Both node and native paths bind
  // these as data; the shared shader only describes how they combine.
  houseShade: {
    boardDefault: [.45,.31,.18], wallDefault: [.91,.87,.79],
    snow: [.93,.95,.97], snowStart: .02, snowFull: .7, roofFrost: .5,
    wallSnow: [.55,.85,1.35,1], landmarkSnow: [.45,.8,1.35,1],
    lamp: [1,.58,.22,1.1], lampRules: [.01,.03,.34,70],
    tileAA: [.3,.7,0,0], tileWave: [.13,.04,.2,.78], tileSeam: [.04,.22,.1,0],
    tilePaint: [.9,.2,.94,.2], tileEave: [.42,.82,0,0],
  },
  albedo: {
    // The ordinary village house on the map (houses.js, house-models.js, mid-houses.js, piece-build.js), as the design
    // sets it (niigata-art-lab scene-desc/DESIGN.md 「三、颜色」, user's j1 choice 12-02): silver-grey glazed tile, warm
    // white plaster or a pale mortar (one or the other per house), deep timber only on small faces, the engawa's glass
    // a bright band in a brown aluminium frame, a large pale gravel yard, a concrete-block wall; rust at most twice a
    // block. These are the design's sRGB values written in linear light (the map's house colours are chosen under the
    // map's own light: houses.js takes them as they are, no gain). Dark things are only the tile and the cedars.
    house: {
      tile: [.1221, .1441, .1812], tileLit: [.4233, .4678, .5271], tileShade: [.0595, .0723, .0953], // #626A76 · lit #AEB6C0 · shade #454C57
      plaster: [.8469, .7913, .6724], mortar: [.6867, .5711, .3813],                                  // #EDE6D6 · #D8C7A6
      woodDeep: [.0704, .0423, .0284], woodOld: [.1022, .0844, .0685], glassFrame: [.147, .1022, .0648], // #4B3A2F · #5A524A · #6B5A48
      glassSky: [.4851, .5972, .7011], gravel: [.624, .5776, .491], lane: [.3325, .314, .2747],          // the summer sky's top #B9CBDA · #CFC8BA · #9C988F
      block: [.4851, .4621, .402], rust: [.3231, .1022, .0423],                                        // a concrete block wall #B9B5AA (japan-look) · #9A5A3A
    },
    // The village's small things laid by rule across the map (js/village-props.js, built by parts/village-bits.js), in
    // linear light like `house` above and used as they are under the map's light. Sources: niigata-art-lab
    // japan-community/DESIGN-PARTS.md (hasa-gi bark #6A6052 with pale flecks #9A9488, its crown by season #4F6737 /
    // #4A5B3D / #67695E) and scene-desc/DESIGN.md 「三、颜色」 (rice #D2A94A, snow lit #F3F2EE, shade #C8D1DB); the rest
    // are 估 (estimated): a pale concrete pole #B4B1A8, the wire #2A2D2F, granite #A8A49A, a stepping stone #9A958A, a
    // garden rock #847E72, straw rope #C8B27A, a weathered bamboo pole #B9A77A, a clipped garden pine #4A6340.
    village: {
      hasaBark: [.1441, .117, .0844], hasaFleck: [.3231, .2961, .2462],
      pole: [.4564, .4397, .3916], poleDark: [.2918, .2789, .2462], wire: [.0232, .0262, .0284],
      granite: [.3916, .3712, .3231], graniteDark: [.2623, .2462, .2086], stepStone: [.3231, .3005, .2542], rock: [.2307, .2086, .1683],
      rope: [.5776, .4452, .1946], bamboo: [.4851, .3864, .1946], rice: [.6445, .3968, .0685], riceShade: [.3515, .2159, .0437],
      shrub: [.0685, .1248, .0513], shrubDark: [.0368, .0723, .0307], snow: [.896, .888, .855], snowShade: [.5776, .6376, .7084],
    },
    // The places' landmark models (spotmodels.js, sight-models.js through spot-look.js), in the same convention as
    // `house`: design sRGB values written in linear light, taken as they are under the map's light (no gain). Their tile,
    // white plaster, deep wood, glass and gravel are the house's; what only a landmark has is here. All [est] (b3-spots
    // 12-09, no photo measured): one notch less saturated than a photo, one notch lighter (DESIGN.md 「三、颜色」 规矩).
    spot: {
      vermilion: [.552, .0953, .0497], vermilionShade: [.2705, .0437, .0273],  // 丹塗り of a torii, a bridge's rails #C4573F · #8E3B2E
      copper: [.2122, .3663, .2961], copperShade: [.1119, .2159, .1683],       // a shrine's verdigris copper roof (緑青) #7FA394 · #5E8072
      woodAged: [.2542, .1779, .117], woodBlack: [.0482, .0409, .0343],        // weathered plain timber (素木) #8A7560 · black boards (下見板) #3E3934
      stone: [.3916, .3564, .2918], stoneShade: [.2159, .1946, .1559], stonePale: [.5841, .5395, .4452], // a castle's walls, paving, lanterns #A8A193 · #807A6E · corner stones #C9C2B2
      rock: [.2705, .2423, .1981], sand: [.7305, .6308, .4342], concrete: [.5972, .5711, .5089],        // cliffs and sea rocks #8E877B · a beach #DED0B0 · a dam, a viaduct #CBC7BD
      gold: [.5841, .3763, .0782], sign: [.0497, .1144, .1946],                // a keep's gilt fish (鯱) #C9A54F · a station's blue sign #3F5F7A
      // (redesign 12-12) what the far landmarks built from the library have that nothing else has: Naeba's hotel, GALA's
      // station and the gondolas (buildings/resort.js, props/ropeway.js), Nagaoka's launch rack and paper firework
      // (props/harbor.js firework-sign). Each is the colour those models were already drawn in on the map (their toy hex
      // through spot-look.js spotTone, the toy hex after #), so moving them into the library changed no colour.
      hotelWall: [.7758, .7084, .5776], hotelBand: [.305, .3712, .4342], hotelCap: [.2918, .1119, .0823], // a ski hotel's cream wall #F3EAD6, window bands #9AA9B6, brick-red parapet caps #A8523C
      glassDeep: [.0307, .0467, .0648], glassBand: [.1248, .2051, .2874], roofBlue: [.1356, .2502, .3864], poolBlue: [.04, .17, .23], // a cabin's dark glazing #2F3D4A · a hall's glass band #5F7D96 · GALA's barrel roof #3F8CCF · the aquarium's dolphin pool, near the map's own sea (12-23: in the hot spring's emerald it read as a lawn) [est]
      cabinOrange: [.5333, .3005, .1022], trainBand: [.1779, .3185, .4452],                               // GALA's gondola cabins #FF9F1C · the Shinkansen's blue band #4F9FD8
      mortar: [.2502, .2874, .3419], mortarHoop: [.1119, .1329, .159], mortarMouth: [.0242, .0273, .0319], // a launch mortar's steel #8792A0, its hoops #5D6670, its mouth #2A2E33
      paperPole: [.3515, .2502, .1559],                                                                   // the paper firework's pole #B08A5E
      // the paper firework: the design language's three warm colours (.pdl/game/tokens.json #C8683C, #D6C26B, #ECDCB4) as drawn
      paper: [[.3613, .1812, .1248], [.4621, .4125, .2232], [.6867, .6308, .4969]],
    },
    wood: [.068, .06, .044], woodPale: [.2, .15, .09], woodGrey: [.12, .115, .1], bark: [.05, .04, .03],
    barkBrown: [.09, .065, .045], barkPale: [.29, .265, .225], barkRoot: [.052, .036, .019],
    plaster: [.5, .49, .4], plasterWhite: [.62, .62, .56], paper: [.6, .57, .46], dark: [.012, .011, .01], glass: [.02, .028, .035],
    tile: [.075, .078, .082], tileWarm: [.1, .075, .06], stone: [.2, .19, .17], moss: [.07, .1, .035], slate: [.035, .037, .042],
    // Faded paint on galvanized roofing; aged sheet copper on the worship hall.
    totanRed: [.24,.068,.045], totanBlue: [.055,.115,.155], totanBrown: [.145,.087,.052], shrineCopper: [.085,.13,.115],
    thatch: [.16, .124, .07], thatchCut: [.27, .22, .13], thatchOld: [.07, .066, .055],
    // living things: white and toki-pink feathers, beaks and legs, a duck's browns; leaves, plumes and petals
    feather: [.78, .78, .74], tokiPink: [.86, .56, .5], tokiFace: [.6, .05, .03], beak: [.5, .36, .06], beakDark: [.03, .03, .03], leg: [.05, .05, .045], duck: [.2, .13, .07], duckHead: [.03, .09, .05],
    leaf: [.1, .16, .05], leafPale: [.2, .26, .09], crown: [.1, .17, .045], crownSun: [.24, .3, .07], grassRoot: [.045, .075, .02], grassBlade: [.13, .2, .05], grassSun: [.27, .31, .08], yard: [.34, .2, .1], soilPacked: [.25, .19, .13], soilWorn: [.17, .13, .09], plume: [.6, .54, .4], stem: [.1, .16, .05], spiderLily: [.55, .03, .02], hydrangea: [.2, .27, .6], hydrangeaPink: [.5, .25, .5],
    // Satoyama animals: hand-picked linear pigments (not sampled from the game).
    fauna: { ivory: [.74,.67,.49], snow: [.82,.78,.68], ginger: [.49,.195,.048], chestnut: [.245,.093,.032],
      ink: [.024,.021,.019], slate: [.041,.049,.058], teal: [.025,.08,.071], buff: [.43,.32,.19],
      comb: [.54,.043,.032], salmon: [.51,.24,.17], ochre: [.54,.31,.068], lacquer: [.72,.091,.035],
      gold: [.68,.41,.075], poolBed: [.052,.101,.078], poolShelf: [.113,.157,.121], membrane: [.43,.49,.44], rim: [.21,.19,.12], sulphur: [.79,.72,.29] },
    crownAutumn: [.42, .2, .04],
    // rice paddies: seedlings in spring water, deep green rice, gold rice and its heads, cut stubble, the mud floor,
    // the water's own (dark) body under its reflection, the concrete of an irrigation channel
    riceYoung: [.12, .22, .05], riceRoot: [.03, .06, .02], riceGreen: [.075, .17, .035], riceSun: [.16, .27, .05],
    riceGold: [.38, .29, .07], riceGoldRoot: [.16, .14, .05], riceHead: [.46, .34, .09], stubble: [.24, .19, .1],
    paddyMud: [.075, .058, .042], paddyWater: [.018, .026, .03], concrete: [.3, .29, .27],
    // Still water, the substrate seen through it and freshwater plants. Absorption is per metre.
    water: { absorption: [1.75,.83,.50], body: [.055,.17,.14], zenith: [.38,.64,1.04], ice: [.36,.54,.56],
      silt: [.164,.119,.072], sand: [.32,.253,.15], wet: [.099,.078,.049], shingle: [.32,.30,.245],
      pad: [.091,.194,.077], padBack: [.25,.134,.071], autumnPadTint: [1.19,.85,.71], reed: [.17,.235,.075], reedDry: [.39,.274,.124],
      silk: [.51,.39,.235], petal: [.82,.73,.65], blush: [.56,.26,.27], pollen: [.67,.38,.066] },
    // Own seasonal pairs in linear light. Pick once per tree; flowers are petals, not pink leaf pigment.
    broadleaf: {
      kaki: { spring: [[.18,.30,.06],[.28,.35,.09]], summer: [[.085,.17,.044],[.17,.24,.057]], autumn: [[.46,.088,.026],[.64,.35,.055]] },
      momiji: { spring: [[.21,.26,.06],[.32,.32,.09]], summer: [[.066,.15,.047],[.15,.23,.060]], autumn: [[.31,.018,.025],[.53,.043,.025]] },
      sakura: { spring: [[.72,.43,.48],[.88,.63,.65]], summer: [[.10,.19,.06],[.19,.25,.076]], autumn: [[.29,.065,.038],[.45,.14,.043]] },
      keyaki: { spring: [[.16,.29,.06],[.27,.36,.082]], summer: [[.085,.16,.045],[.19,.24,.060]], autumn: [[.35,.14,.042],[.50,.25,.055]] },
      // the evergreen oak (shii, kashi) keeps one dark pair all year: satoyama's camellia and hedge greens [est]
      shii: { spring: [[.052,.12,.061],[.078,.153,.067]], summer: [[.052,.12,.061],[.078,.153,.067]], autumn: [[.052,.12,.061],[.078,.153,.067]], winter: [[.046,.108,.058],[.07,.138,.064]] },
      persimmon: [.64,.148,.019], calyx: [.16,.13,.043],
    },
    satoyama: {
      // Linear pigments, paired by species (new leaf / summer / autumn). Light supplies the warmth.
      ginkgo: [[.23,.34,.065],[.13,.23,.048],[.82,.69,.029]],
      ume: [[.22,.31,.09],[.095,.18,.063],[.42,.26,.069]],
      kuri: [[.19,.29,.078],[.081,.16,.049],[.38,.225,.059]],
      willow: [[.28,.37,.09],[.16,.255,.085],[.44,.34,.10]],
      konara: [[.23,.31,.097],[.115,.19,.062],[.43,.245,.075]],
      kunugi: [[.19,.28,.075],[.084,.157,.046],[.32,.152,.051]],
      camellia: [.052,.12,.061], azalea: [.105,.184,.064], hedge: [.078,.153,.067],
      cinnabar: [.51,.030,.044], plumWhite: [.96,.97,1.0], plumRose: [.68,.021,.055],
      pollen: [.74,.43,.067], azaleaRose: [.66,.12,.23], throat: [.39,.05,.112],
      burr: [.27,.34,.079], husk: [.22,.13,.053], chestnut: [.18,.069,.026], litter: [.55,.32,.047],
    },
    sugiNeedle: [.027, .087, .054], sugiLight: [.056, .132, .063], sugiBark: [.145, .064, .041],
    pineNeedle: [.038, .108, .057], pineLight: [.088, .155, .057], pineChar: [.059, .055, .045], pineRusset: [.25, .105, .059],
    groveLeaf: [.052, .174, .067], groveLight: [.118, .244, .089],
    culmJade: [.037, .314, .163], culmStraw: [.386, .354, .089], culmBloom: [.55, .72, .63],
    stoneStudyWater: [.085, .22, .20], // translucent survey wash, only for the stone test stand
    mossVelvet: [.19, .28, .072], fernFrond: [.16, .30, .081],
    vetchPink: [.51, .14, .29], dandelionGold: [.73, .43, .045], dayflowerBlue: [.10, .19, .61], bractIvory: [.72, .70, .57],
    // a sunflower (flora/sunflower.js): its rays from a clear yellow to a deeper orange-yellow at the disc, the seed disc
    // a dark brown [est, after photographs of 津南ひまわり広場 in August; linear; r2 12-12 the rays clearer and lighter, the
    // first .85/.66 read as ripening rice from the map]
    sunflowerRay: [.9, .73, .02], sunflowerRayDeep: [.86, .6, .02], sunflowerDisc: [.09, .045, .02],
    // a castle: stones of the walls in their warm and grey, the pale long corner stones; the red tile of Aizu (赤瓦: an
    // iron glaze, a muted brick red going to maroon, not lacquer); the gilt of the ridge's fish (鯱); the lacquer red of a bridge's rails
    stoneWarm: [.34, .26, .18], stoneCool: [.25, .22, .18], stonePale: [.44, .38, .3], tileRed: [.14, .055, .055], gold: [.5, .33, .06], lacquer: [.36, .05, .03], // (stone and tile measured on Commons 若松城（鶴ヶ城）20220917-P1003471: the walls' stone a warm beige, lit about 198/173/146; the roofs a dark maroon, about 106/85/94)
    // (art3 sights 12-13) what the places rebuilt from the library have that nothing before had, under the map's gain of 2
    // like the rest of this table. Each is the colour the old toy model drew that thing in (its hex through spot-look.js
    // spotTone, halved for the gain) where it had one; [est] where it did not, after photographs as remembered.
    //   the gold mine: Doyu's split rock, ochre with paler and darker strata (old #b7814f); a headframe's oxide-red
    //   steel and a cart's dark iron [est]; old concrete gone grey with rain streaks, and the ivy over Kitazawa's ruins
    //   (old #b9b4a6, #6f9a52); a thickener's standing water [est]
    mineRock: [.21, .13, .07], mineRockPale: [.3, .21, .12], mineRockDark: [.1, .068, .05], ironRed: [.13, .05, .033], iron: [.07, .07, .072],
    concreteOld: [.25, .24, .22], concreteStain: [.12, .115, .1], ivy: [.07, .13, .04], thickWater: [.045, .07, .055],
    //   a temple: keyaki and cypress gone grey-brown (素木) [est]; the spire's bronze, dark with verdigris [est]
    templeWood: [.13, .095, .065], templeWoodDark: [.055, .04, .03], bronze: [.05, .07, .06],
    //   an inn and a modern hall: an inn's dark-stained timber and its lit shoji; pale cladding panels; a curtain wall's
    //   glass reflecting the sky (old #6aafc7 glass, darker: a hall's glass is seen from outside in daylight) [est]
    brick: [.17, .052, .03], // an old brewery chimney's fired brick, a dull red-brown (#9C5A44, halved for the gain), not the persimmon it was drawn in: that read orange (art3 12-13) [est]
    onsenEmerald: [.03, .26, .17], // Tsukioka's emerald-green water (old #2fd6a8 through spotTone, halved for the gain) [est]
    innWood: [.09, .055, .035], shoji: [.6, .57, .47], panel: [.48, .47, .44], panelWarm: [.5, .44, .36], curtain: [.06, .11, .15], mullion: [.2, .21, .22],
    //   a market's striped awnings: the red and white, the blue and white of the fish market's stalls (old #d8402f, #2b8fd6 through spotTone) [est]
    awningRed: [.38, .06, .04], awningBlue: [.05, .14, .3], awningWhite: [.62, .6, .55],
    // people and their things: skin and hair; indigo work clothes (藍染め), a vendor's happi coat and headband, a tourist's
    // bright jacket; the red felt of a teahouse bench (緋毛氈) and its parasol (野点傘); a stall's cloth awning; dried
    // persimmons (干し柿) hung under the eaves in autumn; char-grilled fish on skewers round a fire
    skin: [.55, .36, .25], hair: [.03, .025, .02], indigo: [.03, .045, .11], indigoPale: [.12, .17, .3], happi: [.06, .12, .3], headband: [.75, .73, .68],
    jacketRed: [.5, .08, .05], jacketYellow: [.6, .42, .06], jacketGreen: [.08, .22, .1], jeans: [.06, .08, .15], felt: [.5, .03, .03], awning: [.62, .58, .48],
    catGinger: [.5, .22, .06], catWhite: [.75, .73, .68], catGrey: [.18, .17, .16],
    // the ground of a trip's place (ground/patch.js): lighter than the built things', as the map's own ground is light
    gRoad: [.37, .29, .17], gGravel: [.3, .26, .17], gEarth: [.26, .19, .09], gGrass: [.15, .155, .056], gGrassSun: [.21, .21, .075], gField: [.3, .22, .08], gWater: [.08, .14, .15], gStoneEdge: [.23, .21, .17], // (the scenes' ground as measured on the photos, js/scenes/ouchijuku.js LOOK, as albedo under the map's gain of 2)
    lantern: [.6, .06, .03], glow: [1, .55, .2], noren: [.04, .06, .16], steel: [.35, .35, .34], bowl: [.6, .58, .52],
    persimmon: [.72, .2, .02], fish: [.4, .32, .2], ember: [.9, .3, .04], ash: [.18, .17, .16],
    // a shop's front (photos of Ouchi-juku): white boards and banners lettered in black, a faded red or indigo nobori,
    // a sign's dark board; the dodan-tsutsuji's autumn red, a box-hedge's dark green; a glazed pot
    banner: [.7, .68, .6], ink: [.02, .02, .02], noboriRed: [.48, .07, .04], noboriBlue: [.05, .09, .26], noboriYellow: [.62, .45, .06], signBoard: [.09, .06, .04],
    shrubRed: [.34, .055, .03], shrubOrange: [.5, .16, .03], shrubGreen: [.05, .1, .03], pot: [.16, .09, .06],
    red: [.42, .06, .03], straw: [.45, .34, .12], cloth: [.03, .05, .14], earth: [.2, .13, .07], bamboo: [.2, .24, .08], lamp: [.9, .5, .14],
    // Sika deer (ニホンジカ, Yahiko's deer park, props/deer.js) [est, no photo measured]: the summer coat a red-brown with
    // white dapples (鹿の子斑), the winter coat a dull grey-brown without them; the white rump (尻の白斑), the antler's
    // bone, the dark nose, eyes and hooves. Under the map's gain of 2, as the other living things.
    deer: { summer: [.25, .1, .042], winter: [.13, .1, .075], belly: [.42, .3, .19], dapple: [.6, .56, .48], rump: [.72, .7, .64], antler: [.36, .29, .19], nose: [.025, .02, .018] },
  },
  // Light by time of day. sun: direction it shines from (not normalised); shade: the sky's colour in the shadows;
  // bounce: the ground's colour from below. Warm key, cool shade, so a shadow is coloured, never grey.
  light: {
    morning: { sun: [-6, 3.6, 5], sunColor: '#ffd9a6', sunPower: 3.6, shade: '#b4c2d8', shadePower: 1.05, bounce: '#b08a52', fill: { horizon: .32, ground: .28 }, exposure: 1.0, sky: '#cfe0ef' }, // (after the reference: a low warm sun, and shade that is warm from the ground's bounce, not blue)
    noon:    { sun: [-2, 9, 3], sunColor: '#fff3df', sunPower: 3.2, shade: '#a9c0e4', shadePower: 1.0, bounce: '#86774f', exposure: .95, sky: '#d6e6f3' },
    dusk:    { sun: [-8, 2.2, 3], sunColor: '#ffb877', sunPower: 2.6, shade: '#7f86c4', shadePower: 1.0, bounce: '#7a5c44', fill: { horizon: .22, ground: .24 }, exposure: 1.05, sky: '#e9c7a9' },
    night:   { sun: [3, 6, -4], sunColor: '#9fb3ff', sunPower: .35, shade: '#3a4a86', shadePower: .9, bounce: '#2b2b3a', exposure: 1.2, sky: '#1d2747' },
  },
};

export const seasonColor = (table, season) => table[season] ?? table.summer;

// A hand-set lattice of moisture values, not an image from the reference. Interpolate it at two
// scales on a mirrored 128 m tile. Keep the same field across pieces regardless of the plant seed.
let grassDye;
function meadowDye() {
  if (!grassDye) {
    const rows = ['59627a4d', 'af7415ba', '38d95c73', '5b2d9284', '9431ebc2', '67db83a9', 'ad472d51', '438b716c'];
    const data = Uint8Array.from(rows.join(''), c => parseInt(c, 16) * 17);
    grassDye = new THREE.DataTexture(data, 8, 8, THREE.RedFormat);
    grassDye.magFilter = grassDye.minFilter = THREE.LinearFilter;
    grassDye.wrapS = grassDye.wrapT = THREE.MirroredRepeatWrapping;
    grassDye.needsUpdate = true;
  }
  return grassDye;
}

// The physical viewport being drawn (device pixels, including a render target). WebGPURenderer has no
// getCurrentViewport: there the target's size, or the canvas viewport times the pixel ratio (b4-crown: the meadow's
// onBeforeRender threw on the native renderer and the grass was not drawn).
export function physicalViewport(renderer, v) {
  if (renderer.getCurrentViewport) return renderer.getCurrentViewport(v);
  const target = renderer.getRenderTarget?.();
  return target ? v.set(0, 0, target.width, target.height) : renderer.getViewport(v).multiplyScalar(renderer.getPixelRatio());
}

// Used by the blade/point vertices and by the stage ground between unresolved tufts.
export const meadowPixels = Object.freeze({ far: 5, near: 10 });
// Area-weighted pigment of an unresolved ribbon: broad dark foot, narrow light tip.
// Terrain and living grass must use the SAME seasonal mix, before snow, dye and lighting.
export function meadowPigments(ctx) {
  const C=ctx.look.albedo, dry=ctx.season==='winter'?.8:ctx.season==='autumn'?.45:0;
  const base=new THREE.Color(seasonColor(ctx.look.colors.grass,ctx.season)).toArray().map((v,i)=>v+(C.plume[i]-v)*dry);
  const root=C.grassRoot.map(v=>v*.45),tip=base.map(v=>v*1.5);
  return {root,tip,mean:root.map((v,i)=>v+(tip[i]-v)*.38)};
}
const grassTint = `uniform sampler2D uGrassDye;
  vec3 tuftDye(vec2 metres, float contrast) {
    vec2 uvDye = metres / 128. + vec2(.52,.54);
    float dye = smoothstep(.28,.72, .22 * texture2D(uGrassDye, uvDye).r
                   + .55 * texture2D(uGrassDye, uvDye * 2.).r + .23 * texture2D(uGrassDye, uvDye * 4.).r);
    return mix(vec3(.27,.43,.66), vec3(1.15,1.20,.90), mix(.5,dye,contrast));
  }`;

// Continue the field in paint on an existing metre-scale ground. No bigger mesh, no new
// shadow caster or change of framing. Outside the last blades, resolve small dabs down to
// their mean before the ground footprint covers a cell (also at grazing angles).
function continueMeadow(shader, field) {
  shader.uniforms.uGrassDye = { value: meadowDye() }; shader.uniforms.uFieldPaint = field;
  shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vFieldMetres;')
    .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvFieldMetres = (modelMatrix * vec4(transformed, 1.)).xz;');
  shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
    varying vec2 vFieldMetres; uniform vec4 uFieldPaint;
    ${grassTint}
    float meadowValue(vec2 cell) { return fract(sin(dot(cell,vec2(13.37,39.19)))*2357.14); }
    float meadowGrain(vec2 q) {
      vec2 cell = floor(q), w = smoothstep(vec2(0.),vec2(1.),fract(q));
      float v = mix(mix(meadowValue(cell),meadowValue(cell+vec2(1,0)),w.x),
                    mix(meadowValue(cell+vec2(0,1)),meadowValue(cell+1.),w.x),w.y);
      float footprint = max(length(dFdx(q)),length(dFdy(q)));
      return (v-.5) * (1.-smoothstep(.25,.9,footprint));
    }`).replace('#include <color_fragment>', `#include <color_fragment>
    float paint = remotePigment();
    if (uFieldPaint.w > 0. && paint > 0.) {
      vec2 q = vFieldMetres;
      float outer = smoothstep(.52,1.04,length(q)/uFieldPaint.w);
      vec2 stroke = mat2(.84,.54,-.54,.84)*q + .30*sin(q.yx*.8);
      float grain = meadowGrain(stroke*vec2(2.7,1.8)) + .55*meadowGrain(q*7.3 + vec2(.4,.7));
      diffuseColor.rgb = mix(diffuseColor.rgb,uFieldPaint.rgb*tuftDye(q,.28),paint*outer*(.19+.10*grain));
    }`);
}

function grassLighting(shader, role) {
  shader.uniforms.uGrassDye = { value: meadowDye() };
  shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>
    attribute vec2 aGroundSlope;
    varying vec3 vGroundN;
    ${grassTint}`)
    .replace('#include <color_vertex>', `#include <color_vertex>
    vec2 metres = (modelMatrix * vec4(position, 1.)).xz / length(modelMatrix[0].xyz);
    vColor.rgb *= tuftDye(metres, ${role === 'wash' ? '.28' : role === 'points' ? '.70' : '1.'});
    vGroundN = normalize(normalMatrix * vec3(-aGroundSlope.x, 1., -aGroundSlope.y));`);
  // Keep three's shadowed incident light and leaf GGX. Replace only its direct diffuse term;
  // sky irradiance uses the same upward terrain normal, never gl_FrontFacing.
  shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vGroundN;')
    .replace('#include <lights_physical_pars_fragment>', `#include <lights_physical_pars_fragment>
    void meadowDirect(IncidentLight light, vec3 pos, vec3 terrain, vec3 eye, vec3 coat,
                      PhysicalMaterial mat, inout ReflectedLight result, vec3 leaf) {
      vec3 prior = result.directDiffuse;
      RE_Direct_Physical(light, pos, leaf, eye, coat, mat, result);
      float wrap = saturate((dot(terrain, light.direction) + .1) / 1.1);
      float rim = pow(1. - saturate(abs(dot(leaf, eye))), 3.) * pow(saturate(-dot(light.direction, eye)), 2.);
      result.directDiffuse = prior + light.color * BRDF_Lambert(mat.diffuseContribution) * (wrap + .19 * rim);
    }
    #undef RE_Direct
    #define RE_Direct(L,P,N,V,C,M,R) meadowDirect(L,P,N,V,C,M,R,normal)`)
    .replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.replace('geometryNormal = normal;', 'geometryNormal = normalize(vGroundN);'));
}

// The visible blades and their shadow must sample the same wind, at the same time.
const windInputs = '\nattribute float aSway; uniform float uWindStrength, uWindTime; uniform vec2 uWindDir;';
const windUniforms = ({ wind }) => ({ uWindStrength: wind.strength, uWindDir: wind.direction, uWindTime: wind.time });
const bendInWind = `
  { vec3 swayAt = ( modelMatrix * vec4( position, 1. ) ).xyz; float len = length( modelMatrix[0].xyz );
    float gust = .55 + .45 * sin( uWindTime * .6 + dot( swayAt.xz, uWindDir ) * .35 / len );
    float flutter = sin( uWindTime * 2.3 + swayAt.x * 1.7 / len + swayAt.z * 1.3 / len );
    float swayH = aSway;
#ifdef USE_INSTANCING
    swayH *= length( instanceMatrix[1].xyz ); // a clump drawn per instance: aSway is in its own (scaled) units
#endif
    vec2 push = uWindDir * uWindStrength * ( .1 * gust + .025 * flutter ) * swayH * swayH;
#ifdef USE_INSTANCING
    transformed += inverse( mat3( instanceMatrix ) ) * vec3( push.x, 0., push.y ); // world push, back into the clump's frame
#else
    transformed.xz += push;
#endif
  }`;

// Tall wood is stiff: the grass's quadratic displacement can move a 10 m tip by metres,
// outside its own canopy. Use bounded sway in metres in both passes, also on hanging fruit.
const boughInWind = `
  { vec2 here=(modelMatrix*vec4(position,1.)).xz/length(modelMatrix[0].xyz);
    float gust=.55+.45*sin(uWindTime*.6+dot(here,uWindDir)*.12);
    transformed.xz+=uWindDir*uWindStrength*.04*aSway*gust; }`;
export function boughDepth(ctx) {
  const depth=new THREE.MeshDepthMaterial({depthPacking:THREE.RGBADepthPacking});
  depth.onBeforeCompile=s=>{
    Object.assign(s.uniforms,windUniforms(ctx));
    s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>'+windInputs)
      .replace('#include <begin_vertex>','#include <begin_vertex>'+boughInWind);
  };
  return depth;
}

export function enableGrassShadow(mesh, ctx) {
  const depth = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
  depth.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, windUniforms(ctx));
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>' + windInputs)
      .replace('#include <begin_vertex>', '#include <begin_vertex>' + bendInWind);
    // One texel per 2x2 shadow-map block. Vary the corner between blocks, never between frames.
    shader.fragmentShader = shader.fragmentShader.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
      ivec2 pixel = ivec2(gl_FragCoord.xy), block = pixel / 2;
      int corner = (block.x * 3 + block.y + (block.x ^ block.y / 4)) & 3;
      if ((pixel.x & 1) + 2 * (pixel.y & 1) != corner) discard;`);
  };
  mesh.customDepthMaterial = depth;
  mesh.castShadow = true;
  mesh.material.addEventListener('dispose', () => depth.dispose());
}

// One material for every asset: vertex colours on a rough, matte surface, plus snow that settles on faces turned
// up as ctx.snow rises (the uniform is shared, so the whole scene whitens together, no rebuild).
//   albedo: the colours are LOOK.albedo (measured under the reference's sun). Where the asset stands the light may be
//           weaker than that sun, so its colours are multiplied by ctx.gain (the stage 1; the map about 2).
//   nod:    a bird: the geometry has aSway (metres above the shoulders) and the head dips now and then.
//   sway:   the geometry has aSway (metres above its plant's root): it bends in ctx.wind by its height squared, so
//           roots hold and tips give, and neighbours move in the same gust (one wind for everything).
export function assetMaterial(ctx, { grass = false, meadowGround = false, roughness = grass ? .55 : .9, snowHold = 1, side = THREE.FrontSide, flat = false, albedo = false, sway = false, nod = false, bark = false, crown = false } = {}) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness, metalness: 0, side, flatShading: flat });
  m.userData.contactCaster = bark || (!sway && !nod);
  if (meadowGround) m.userData.fieldPaint = { value: new THREE.Vector4(0,0,0,0) };
  const pigment = meadowGround || grass === 'wash', pxAtW1 = { value: 0 };
  if (pigment) {
    const vp = new THREE.Vector4();
    m.onBeforeRender = (renderer, scene, camera, geometry, object) => {
      // Ground disc coordinates are already in stage metres. The wash follows the asset's units.
      const unit = meadowGround ? 1 : object.matrixWorld.getMaxScaleOnAxis();
      pxAtW1.value = .5 * physicalViewport(renderer, vp).w * camera.projectionMatrix.elements[5] * unit * (m.userData.maxTuft ?? 1);
    };
  }
  m.onBeforeCompile = shader => {
    shader.uniforms.uSnow = ctx.snow;
    shader.uniforms.uSnowColor = { value: new THREE.Color(ctx.look.colors.snow) };
    shader.uniforms.uSnowHold = { value: snowHold };
    shader.uniforms.uGain = albedo ? ctx.gain : { value: 1 };
    Object.assign(shader.uniforms, windUniforms(ctx));
    // The map's native renderer consumes the same live uniforms as the stage shader.
    shader.mapAssetSurface?.({ sway, nod, crown, bark }); // crown: the leaf cards' unfolding; bark: parts/bark.js (asset-surface-nodes.js)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vUpN;' + (sway || nod || bark ? windInputs : ''))
      .replace('#include <defaultnormal_vertex>', `#include <defaultnormal_vertex>
#if defined(USE_INSTANCING) && defined(JOINERY_INSTANCE_SNOW)
  vUpN = inverseTransformDirection(transformedNormal, viewMatrix); // includes the slope/scale of this tile or board
#else
  vUpN = normalize(mat3(modelMatrix) * objectNormal);
#endif`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>' + (sway === 'bough' ? boughInWind : sway ? bendInWind : '') + (nod ? `
  { // a standing bird: now and then the head dips forward and comes back (aSway: metres above the shoulders)
    vec3 nodAt = ( modelMatrix * vec4( 0., 0., 0., 1. ) ).xyz; float beat = uWindTime * .5 + nodAt.x * 7.3 + nodAt.z * 3.1;
    float dip = smoothstep( .78, .98, sin( beat ) ) * ( .6 + .4 * sin( beat * 5.3 ) );
    transformed.x += dip * aSway * .35; transformed.y -= dip * aSway * .45; }` : ''));
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vUpN; uniform float uSnow, uGain; uniform vec3 uSnowColor; uniform float uSnowHold;')
      .replace('#include <color_fragment>', `#include <color_fragment>
  diffuseColor.rgb *= uGain;
  float lie = smoothstep(.45, .8, normalize(vUpN).y) * uSnow * uSnowHold;
  diffuseColor.rgb = mix(diffuseColor.rgb, uSnowColor, lie);`);
    if (grass) grassLighting(shader, grass);
    if (pigment) {
      shader.uniforms.uFieldPxAtW1 = pxAtW1;
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
        uniform float uFieldPxAtW1;
        float remotePigment() { return 1. - smoothstep(${meadowPixels.far}.,${meadowPixels.near}.,uFieldPxAtW1 * gl_FragCoord.w); }`);
      if (grass === 'wash') shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
        diffuseColor.a *= remotePigment(); if (diffuseColor.a < .001) discard;`);
    }
    if (meadowGround) continueMeadow(shader, m.userData.fieldPaint);
    if (bark) applyBark(shader, ctx, bark);
    // Instanced plants (grass clumps): every 'where am I in the world' above must see the instance's place too.
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>
vec4 placed( vec3 p ) {
#ifdef USE_INSTANCING
  return instanceMatrix * vec4( p, 1. );
#else
  return vec4( p, 1. );
#endif
}`).replace(/modelMatrix\s*\*\s*vec4\(\s*position\s*,\s*1\.\s*\)/g, 'modelMatrix * placed( position )');
  };
  m.customProgramCacheKey = () => 'asset-snow' + (meadowGround ? '-field-paint' : '') + (grass ? '-grass-' + grass : '') + (sway === 'bough' ? '-bough' : sway ? '-sway' : '') + (nod ? '-nod' : '') + (bark ? '-bark' : '');
  return m;
}

// A matte ground continuous with the meadow. Distance to the farm lane is interpolated in metres;
// resolve the two wheel beds per fragment, rather than baking them into coarse vertex colours.
export function terrainMaterial(ctx) {
  const m = assetMaterial(ctx, { albedo: true, roughness: .96 });
  m.polygonOffset = true; m.polygonOffsetFactor = -1; m.polygonOffsetUnits = -1;
  const base = m.onBeforeCompile.bind(m);
  m.onBeforeCompile = (s, renderer) => {
    base(s, renderer);
    s.uniforms.uGrassDye = { value: meadowDye() };
    s.uniforms.uWheel = { value: new THREE.Color().fromArray(ctx.look.albedo.soilPacked) };
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      attribute vec3 aRoad; varying vec3 vRoad; varying vec3 vMetres;`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMetres=position; vRoad=aRoad;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vMetres; varying vec3 vRoad; uniform vec3 uWheel;
      ${grassTint}
      float fleck(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
        vec4 n=fract(sin(dot(i,vec2(18.21,71.17))+vec4(0.,18.21,71.17,89.38))*6291.73);
        float v=mix(mix(n.x,n.y,f.x),mix(n.z,n.w,f.x),f.y)-.5;
        return v*(1.-smoothstep(.22,.9,max(length(dFdx(p)),length(dFdy(p))))); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec2 q=vMetres.xz; float dash=fleck(q*vec2(2.4,3.7)), grit=fleck(q*17.);
        if(vRoad.x>=0.) {
          float wear=abs(vRoad.x-.76-.045*dash);
          float wheel=1.-smoothstep(.12,.32+.14*dash,wear);
          float verge=(1.-smoothstep(.82,1.52,vRoad.x))*.22;
          // z = pasture weight (zero on unplanted study terrains). No patch centres/radii here.
          vec2 stroke=mat2(.86,.51,-.51,.86)*q+.38*sin(q.yx*.65);
          float sward=vRoad.z*(.29*fleck(stroke*vec2(1.7,3.3))+.15*fleck(q*.71));
          diffuseColor.rgb*=tuftDye(q,.38)*(1.+.13*dash+.095*grit+sward);
          diffuseColor.rgb=mix(diffuseColor.rgb,uWheel*(.93+.28*dash+.27*grit),max(wheel,verge)*vRoad.y);
        } else { // cut face of the model: quiet strata, not a second grassy hillside
          diffuseColor.rgb*=.96+.10*fleck(vec2(q.x+q.y,vMetres.y*11.))+.09*grit;
        }`);
  };
  m.customProgramCacheKey=()=> 'asset-snow-terrain';
  return m;
}

// Repeated organs attach to living wood: the top of a pendant follows its socket, the free end lags it.
// Transform the displacement back through the instance so rotating a flower never rotates its wind.
export function organMaterials(ctx, rootY, pendant = false) {
  const surface = assetMaterial(ctx, { albedo:true, side:THREE.DoubleSide, roughness:.88 });
  surface.userData.contactCaster = false;
  const depth = new THREE.MeshDepthMaterial({ side:THREE.DoubleSide, depthPacking:THREE.RGBADepthPacking });
  for (const m of [surface,depth]) {
    const before=m.onBeforeCompile.bind(m);
    m.onBeforeCompile=(s,renderer)=>{
      before(s,renderer); Object.assign(s.uniforms,windUniforms(ctx),{organRoot:{value:rootY},organPendant:{value:+pendant}}); // (organPendant: read by the map's native twin only)
      s.vertexShader=s.vertexShader.replace('#include <common>', '#include <common>'+windInputs+'\nuniform float organRoot;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vec3 head=instanceMatrix[3].xyz, rest=(instanceMatrix*vec4(position,1.)).xyz;
          vec2 here=(modelMatrix*vec4(head,1.)).xz/length(modelMatrix[0].xyz);
          float phase=dot(here,uWindDir)*.12, gust=.55+.45*sin(.6*uWindTime+phase);
          float drop=max(0.,head.y-rest.y);
          float bend=.04*max(0.,head.y-organRoot)*gust ${pendant ? '+ .046*drop*drop*(.38+.62*sin(.88*uWindTime + phase + .42*drop))' : ''};
          transformed+=inverse(mat3(instanceMatrix))*vec3(uWindDir.x,0.,uWindDir.y)*(uWindStrength*bend);`)
        .replace('mat3(modelMatrix) * objectNormal','mat3(modelMatrix * instanceMatrix) * objectNormal');
    };
    m.customProgramCacheKey=()=>`plant-organ-${pendant}`;
  }
  surface.addEventListener('dispose',()=>depth.dispose()); return {surface,depth};
}

// A thin petal gathers skylight on its reverse too. Only actual sky light is added;
// no emission, and a folded petal still receives directional light and cast shadows.
export function thinPetalLight(material) {
  const compile=material.onBeforeCompile.bind(material), key=material.customProgramCacheKey();
  material.onBeforeCompile=(s,renderer)=>{
    compile(s,renderer);
    s.mapAssetSurface?.({ petal: true }); // (the map's native renderer: asset-surface-nodes.js petalLight)
    s.fragmentShader=s.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      #if NUM_HEMI_LIGHTS > 0
        // Broad sky fill survives a paper-thin corolla normal turning edge-on. White petals
        // scatter the whole spectrum; carmine absorbs most of it instead of washing out pink.
        vec3 skyFill = hemisphereLights[0].skyColor;
        float scatter = mix(1.25, 5.6, saturate(min(diffuseColor.r,min(diffuseColor.g,diffuseColor.b))));
        reflectedLight.indirectDiffuse += diffuseColor.rgb * mix(skyFill,vec3(dot(skyFill,vec3(.2126,.7152,.0722))),.62) * scatter;
      #endif`);
  };
  material.customProgramCacheKey=()=>key+'-thin-petal';
}

// Both crown builders index four consecutive vertices per leaf/flower/needle card.
// Thin only the stage's shadow silhouette, after its own atlas alpha test and wind deformation.
function layeredLeafDepth(options = {}) {
  const depth = new THREE.MeshDepthMaterial({ ...options, depthPacking: THREE.RGBADepthPacking });
  depth.userData.leafLayers = true;
  depth.defines = {};
  depth.onBeforeCompile = s => {
    if (!depth.defines.STAGE_LEAF_LAYERS) return;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nflat out uint sprayID;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nsprayID = uint(gl_VertexID / 4);');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nflat in uint sprayID;')
      .replace('#include <alphatest_fragment>', `#include <alphatest_fragment>
        uint h = sprayID * 2654435761u; h ^= h >> 16u;
        uvec2 cell = uvec2(gl_FragCoord.xy) + uvec2(h, h >> 8u);
        // Exactly 10/16 depths per covered 4x4 block; independent phase per spray.
        uint x=cell.x^cell.y, y=cell.y;
        uint threshold=((x&1u)<<3u)|((y&1u)<<2u)|(x&2u)|((y&2u)>>1u);
        if (threshold >= 10u) discard;`);
  };
  return depth;
}

// Evergreen sheets have real positions and a normal from their bough, not their paper plane.
// Sample the travelling meadow gust at the stand's base, so a culm, its tips and their shadows stay joined.
export function evergreenMaterials(ctx, { mask, bark = false, bend, snowHold }) {
  const side = mask ? THREE.DoubleSide : THREE.FrontSide;
  const surface = assetMaterial(ctx, { side, albedo: true, bark, snowHold, roughness: mask ? .89 : .94 });
  if (mask) surface.userData.contactCaster = false; // moving foliage is never a rigid footprint
  // (the map's native renderer lights these sheets by their bough's normal from the first frame: asset-surface-nodes.js)
  if (mask) surface.userData.sheetNormal = surface.userData.nativeFirst = true;
  const depth = mask ? layeredLeafDepth({ side }) : new THREE.MeshDepthMaterial({ side, depthPacking: THREE.RGBADepthPacking });
  for (const m of [surface, depth]) {
    // Below the masks' mean coverage (18–20%): the final mip still draws when a spray is subpixel.
    if (mask) { m.map = mask; m.alphaTest = .15; m.shadowSide = side; }
    const base = m.onBeforeCompile.bind(m);
    m.onBeforeCompile = (s, renderer) => {
      base(s, renderer);
      Object.assign(s.uniforms, windUniforms(ctx), { standBend: { value: bend } });
      const inputs = m === surface && bark ? '' : windInputs;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>' + inputs + '\nuniform float standBend;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          float metres = length(modelMatrix[0].xyz);
          float phase = dot(modelMatrix[3].xz / metres, uWindDir) * .35;
          float gust = .55 + .45 * sin(.6*uWindTime + phase);
          vec3 windW = vec3(uWindDir.x, 0., uWindDir.y);
          transformed += (windW * mat3(modelMatrix) / metres) * (uWindStrength * gust * standBend * aSway * aSway);`);
      if (mask && m === surface) s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>',
        '#include <normal_fragment_begin>\nnormal *= faceDirection;'); // one light field on both sides of the card
    };
    m.customProgramCacheKey = () => `evergreen-${mask ? 'leaf' : bark ? 'bark' : 'culm'}`;
  }
  surface.addEventListener('dispose', () => depth.dispose());
  return { surface, depth };
}

// Expand a zero-area quad in the active view (eye for colour, light for shadows).
// All four vertices share an anchor, so folding, wind and alpha testing agree in both passes.
export function crownMaterials(ctx, mask) {
  const surface = assetMaterial(ctx, { albedo: true, roughness: .95, crown: true });
  surface.userData.nativeFirst = true; // (the native renderer opens the cards from the first frame: asset-surface-nodes.js)
  const depth = layeredLeafDepth();
  for (const m of [surface, depth]) {
    m.alphaMap = mask; m.alphaTest = .5; m.shadowSide = THREE.FrontSide;
    const base = m.onBeforeCompile.bind(m);
    m.onBeforeCompile = (s, renderer) => {
      base(s, renderer);
      Object.assign(s.uniforms, { leafWind: ctx.wind.strength, leafDir: ctx.wind.direction, leafTime: ctx.wind.time });
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
        attribute vec3 leafFace; attribute vec4 wing; attribute vec2 branch;
        uniform float leafWind, leafTime; uniform vec2 leafDir;`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          mat4 frame = modelViewMatrix;
          #ifdef USE_INSTANCING
            frame *= instanceMatrix;
          #endif
          mat3 axes = mat3(frame); float unit = length(axes[0]); axes /= unit;
          vec3 n = axes * leafFace;
          vec3 eye = isOrthographic ? vec3(0.,0.,1.) : normalize(-(frame * vec4(position,1.)).xyz);
          float facing = dot(n,eye);
          vec3 sheet = normalize(mix(eye,n,.58));
          vec3 tangent = normalize(cross(abs(sheet.y) < .98 ? vec3(0.,1.,0.) : vec3(1.,0.,0.), sheet));
          vec3 bitangent = cross(sheet,tangent);
          vec2 corner = mat2(cos(wing.z),sin(wing.z),-sin(wing.z),cos(wing.z))*wing.xy;
          transformed += ((corner.x*tangent + corner.y*bitangent)*axes) * smoothstep(-.01,.53,facing) * step(0.,facing);
          vec4 rest = vec4(position,1.);
          #ifdef USE_INSTANCING
            rest = instanceMatrix * rest;
          #endif
          vec2 here = (modelMatrix * rest).xz / length(modelMatrix[0].xyz);
          float gust = .55 + .45*sin(leafTime*.6 + dot(here,leafDir)*.12);
          transformed.xz += leafDir * leafWind * (branch.x * gust + min(.024,wing.w*.006)*sin(leafTime*1.7 + dot(here,leafDir) + branch.y));`);
    };
    m.customProgramCacheKey = () => 'crown-card-v1';
  }
  surface.addEventListener('dispose', () => depth.dispose());
  return { surface, depth };
}

// Apply a fixed lighting preset to the asset stage. Map close-ups follow the map's day/night lighting.
export function setLightTime(lights, time = 'morning', look = LOOK) {
  const L = look.light[time] ?? look.light.morning;
  lights.sun.color.set(L.sunColor); lights.sun.intensity = L.sunPower;
  lights.sun.position.set(...L.sun).normalize().multiplyScalar(40);
  // Apparent angular radius (art direction, not a change to key colour or intensity).
  lights.shadows.slope.value = time === 'night' ? .018 : .026;
  lights.sky.color.set(L.shade); lights.sky.groundColor.set(L.bounce); lights.sky.intensity = L.shadePower;
  // Base swatches also drive the Cycles world. For the real-time hemisphere, integrate some warm
  // horizon into the sky and attenuate the lower lobe: soil reflects only part of the incoming light.
  lights.shadows.gi.value = L.fill ? 1 : 0; // noon/night keep their old contact treatment until measured
  if (L.fill) { lights.sky.color.lerp(lights.sky.groundColor,L.fill.horizon); lights.sky.groundColor.multiplyScalar(L.fill.ground); }
  lights.exposure = L.exposure; lights.background.set(L.sky);
  return lights;
}

export function makeLights(time = 'morning', look = LOOK) {
  const sun = new SunLight();
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = .1; sun.shadow.camera.far = 64;
  sun.shadow.normalBias = .012;
  const sky = new THREE.HemisphereLight();
  return setLightTime({ sun, sky, shadows: makeStageShadows(sun), exposure: 1, background: new THREE.Color() }, time, look);
}

// One optical model for the paddy, its running channel, the stream and the pond.
export { waterMaterial };
export const paddyWaterMaterial = (ctx, kind = 'paddy') => waterMaterial(ctx, kind);
