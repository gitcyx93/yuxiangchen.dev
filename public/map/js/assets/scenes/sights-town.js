import { slopes } from '../parts/sights-town.js';

// Metres, +z towards the viewer. The map uses the same pivots for its far silhouettes.
const front = Math.PI;
const grove = (seed, ...trees) => ['tree-grove', {
  stems: trees.map(([x, z, h, kind]) => ({ x, z, h, kind })),
}, 0, 0, 0, seed];

export const townPlaces = {
  koryu_shrine: { yard: [-19, 19, -22, 20], items: [
    ['shrine-ascent', {}, 0, 0, 0, 830],
    ['shrine-haiden', {}, 0, -6.73, 0, 831, slopes.koryu[4][1]],
    ['torii', { width: 4.5, height: 5.4 }, 0, 16.6, 0, 832],
    grove(833, [-14, -7, 16, 'sugi'], [-10, 7, 10.4, 'sugi'], [13.6, -4, 12, 'sugi'],
      [8.5, 11, 7.1, 'momiji'], [4, -16, 14, 'sugi']),
  ] },

  kasugayama_castle: { yard: [-26, 26, -26, 28], items: [
    ['castle-earthworks', {}, 0, 0, 0, 180],
    ['shrine-haiden', {}, 0, -8, 0, 181, slopes.kasuga[8][1]],
    ['torii', { width: 4, height: 5 }, 0, 18, 0, 182],
    grove(183, [-14, -18, 17, 'sugi'], [12, -20, 16, 'sugi'], [-20, -2, 15, 'sugi'], [20, 0, 15, 'sugi'],
      [-12, 20, 13, 'sugi'], [14, 22, 13, 'sugi'], [0, -22, 18, 'sugi']),
  ] },

  akiyamago: { yard: [-23, 23, -23, 18], items: [
    ['valley-benches', {}, 0, 0, 0, 840],
    ['minka-thatch', { length: 11, width: 5.5, eave: .76, pitch: 1.25 }, -6.3, 2.2, front - .04, 841, slopes.village[1][1]],
    ['minka-thatch', { length: 8, width: 4.8, eave: .68, ridgeCap: 1 }, 7.5, 1, front + .13, 842, slopes.village[1][1]],
    ['edge-plants', { length: 5, habitat: 0 }, -9.5, 6.82, -.03, 845, slopes.village[1][1]],
    ['edge-plants', { length: 5, habitat: 0 }, 8.1, 6.39, .13, 846, slopes.village[1][1]],
    ['edge-plants', { length: 5, habitat: 0 }, -4.5, -6.8, -.09, 847, slopes.village[3][1]],
    grove(843, [-18, 3, 10, 'sugi'], [-18, -11, 13, 'sugi'], [17.6, -7, 12, 'sugi'], [8, 12, 5.8, 'momiji']),
  ] },

  uonuma_no_sato: { yard: [-24, 25, -21, 19], items: [
    ['machiya', { width: 11.6, depth: 10 }, -8.7, -6, front, 850],
    ['kura', { length: 12, width: 7.7 }, 7.4, -10.3, front, 851],
    ['snow-cellar', {}, 11.2, 2.2, .03, 852],
    ['chimney', { height: 12 }, .1, -13, .05, 853],
    ['brew-vat', { width: 2.6, height: 2.3 }, -13.1, 1.44, 0, 854],
    ['brew-vat', { width: 2, height: 1.74 }, -10.8, 2.84, .43, 855],
    ['brew-vat', { width: 2.26, height: 1.9 }, -13.3, 4.24, .17, 856],
    ['town-lane', { path: [[-.4, 15], [-1.7, 8], [-5.9, 4.6], [-8.7, 1.8], [-8.7, -1]], breadth: 2.4 }, 0, 0, 0, 857],
    ['town-lane', { path: [[-1.4, 8], [4.8, 11], [10.8, 10.2], [11.32, 7.4]], breadth: 2.44 }, 0, 0, 0, 858],
    ['town-lane', { path: [[-3.4, 6.5], [.4, .8], [3.2, -4.4], [7.4, -5.9]], breadth: 1.88 }, 0, 0, 0, 859],
    ['edge-plants', { length: 3, habitat: 0 }, 7.87, 7.65, .06, 861],
    grove(860, [-18.6, -11, 9, 'keyaki'], [18, -10, 10, 'shii'], [-13, 11, 7, 'momiji'], [18, 11, 7, 'keyaki']),
  ], lamps: [[-8.7, 1.26, -.91, 1.55, 1.92], [7.4, 1.4, -6.34, 1.12, 1.91]] },

  tsubame_museum: { yard: [-24, 25, -17, 15], items: [
    ['modern-hall', { length: 32, width: 16, height: 8, glass: .4, skin: 1 }, 0, -4, front, 870],
    ['copper-workshop', {}, 0, -4, 0, 874, 8.86],
    ['copper-portal', {}, 0, 4, 0, 871],
    ['town-lane', { path: [[0, 10], [0, 14]], breadth: 4 }, 0, 0, 0, 872],
    grove(873, [-19, -4, 7, 'shii'], [19.7, -.5, 8, 'keyaki'], [16.8, 10, 6, 'keyaki']),
  ] },

  saito_villa: { yard: [-23, 23, -21, 22], items: [
    ['pond-villa', {}, -3.5, -5.93, 0, 880],
    ['house-tiled', { length: 10, width: 5.2, irimoya: 1 }, 10.6, -3.3, Math.PI / 2, 881],
    ['kura', { length: 6.1, width: 4.7 }, 8.5, -13.5, front, 882],
    ['pond', { radius: 8.6 }, -3.3, 7.45, 0, 883],
    ['stone-lantern', {}, 5.83, 8.18, 0, 884],
    ['stone-lantern', {}, -12.65, 5.03, .22, 885],
    grove(886, [-16, -7, 9, 'matsu'], [-16, 3, 6.7, 'momiji'], [17, -9, 7.6, 'keyaki'],
      [10.7, 10, 7, 'momiji'], [-12.5, 14.4, 6.6, 'matsu'], [-4, -15.7, 8.7, 'keyaki']),
  ], lamps: [[-4.95, 1.72, -1.35, 2.58, 1.94], [-2.05, 1.72, -1.35, 2.58, 1.94], [-4.68, 4.92, -2.25, 2.1, 1.94]] },

  murakami: { yard: [-20, 20, -18, 11], items: [
    ['machiya', { width: 10, depth: 9 }, -3, 0, front, 810],
    ['salmon-eaves', {}, -3, 4.5, 0, 811],
    ['machiya', { width: 7, depth: 8 }, 7.8, .2, front, 812],
    ['kura', { length: 9, width: 5.2 }, -13.1, -.7, front / 2, 813],
    ['kura', { length: 11, width: 6 }, 2.8, -10.8, front, 814],
    ['town-lane', { path: [[-16, 7.6], [-4, 7.3], [5, 7.6], [15, 7.1]], breadth: 2.7 }, 0, 0, 0, 815],
    grove(816, [-10, -10, 9, 'keyaki'], [15, -.5, 7, 'shii']),
  ], lamps: [[-3, 1.23, 4.58, 1.38, 1.91], [7.8, 1.25, 4.28, 1.45, 1.91]] },

  shukunegi: { yard: [-19, 19, -19, 14], items: [
    ['shipwright-house', {}, 0, 1.5, 0, 820],
    ['shipwright-house', { nose: 7.4 }, -9.5, 2, .29, 821],
    ['shipwright-house', { nose: 6.8 }, 9.8, 1.2, -.32, 822],
    ['shed', { length: 7.2, width: 3.6, height: 2.8 }, 6.2, -9.5, front, 823],
    ['shipwright-house', { nose: 6 }, -5.7, -10.6, front / 2, 824],
    ['town-lane', { path: [[-6.3, -6], [-2.45, 6.7], [0, 9], [.8, 12]], breadth: 1.65 }, 0, 0, 0, 825],
    ['town-lane', { path: [[6.3, -6], [2.5, 6.6], [0, 9]], breadth: 1.65 }, 0, 0, 0, 826],
    grove(827, [14, -10, 8.5, 'sugi'], [-14.3, -9, 9.2, 'sugi']),
  ] },
};
