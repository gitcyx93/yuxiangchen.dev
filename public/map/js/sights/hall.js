// Reduced pieces in the same local frames as the assets. The layout, including the
// modern halls, mine and trees, lives in assets/scenes/sights-hall.js for both forms.
import { LOOK } from '../assets/core/look.js';
const C = LOOK.albedo, A = C.spot;
export { hallPlaces } from '../assets/scenes/sights-hall.js';

export const hallBlocks = {
  'kinare-court'(B) {
    B.box(26,.36,26,0,0,0,C.water.body);
    for (const s of [-1,1]) {
      for (const [y,h,c] of [[0,.5,A.stone],[4.9,.5,C.panel],[5.4,3.1,C.curtain],[8.5,.8,C.panel]]) {
        B.box(40,h,7,0,y,s*16.5,c); B.box(7,h,26,s*16.5,y,0,c);
      }
      for (let i=-3;i<=3;i++) {
        B.box(.75,8.6,.75,i*5.6,0,s*19.3,C.panel);
        B.box(.75,8.6,.75,s*19.3,0,i*5.6,C.panel);
      }
    }
    B.box(9,.68,13.8,0,0,16.4,A.stonePale);
    B.box(5,.52,5,-8,0,4,A.stonePale);
    B.box(.8,7.7,.8,-8,0,4,C.jacketGreen);
    B.round(3.9,3.4,3,-8,6.1,4,C.jacketRed);
    B.round(1.4,1.65,1,-8,9.1,4,C.dandelionGold);
    for (const [j,c] of [C.jacketRed,C.jacketYellow,C.awningBlue].entries()) {
      const r = 6.93-1.12*j;
      for (let i=0;i<9;i++) {
        const a = (i+.5)*Math.PI/9;
        B.box(1.23,Math.PI*r/9+.16,.55,r*Math.cos(a),.31+r*Math.sin(a)-Math.PI*r/18-.08,-2,c).rotation.z = a;
      }
    }
    return 10.1;
  },
  'village-flower-walk'(B) {
    for (const x of [-11,11]) B.box(3.8,.26,17,x,0,9.5,A.stone);
    B.box(22,.21,3.5,0,0,16,A.stonePale);
    B.box(2.8,.19,23,0,0,3,C.stonePale);
    for (const s of [-1,1]) [C.vetchPink,C.dandelionGold,C.hydrangea].forEach((c,i) => {
      B.box(7,.52,3.05,s*5,0,5.02+3.58*i,A.stone);
      B.frustum(3.2,1.31,3,1.18,.61,.52,c,s*5,5.02+3.58*i);
    });
    return 1.13;
  },
  'jade-exhibition'(B) {
    B.box(7,.3,11.5,0,0,12.7,C.stonePale);
    B.box(32,.19,4,0,0,12,A.stone);
    for (const [x,z,r,h,c] of [[-9,13,3.94,6.65,A.copper],[-16,12,1.84,3.2,A.copperShade],
      [8.1,12.7,2.43,3.9,C.mineRock],[15,12.7,2.57,5.1,C.steel]]) {
      B.box(r*2.5,.78,r*1.9,x,0,z,C.concreteOld);
      B.round(r*.6,r,h,x,.78,z,c);
    }
    return 7.43;
  },
  'panning-yard'(B) {
    B.box(5,.23,12,-4,0,11,A.stonePale);
    B.box(2.35,1.5,23,16,0,4,C.woodPale);
    B.box(28.5,1.56,1.78,1.8,0,14.56,C.woodPale);
    B.box(3.6,1.82,2.26,-3.5,0,14.56,C.woodPale);
    for (const x of [-12.4,6]) {
      B.box(13,.4,6.6,x,0,14.55,A.stone);
      for (const z of [12.6,16.5]) {
        B.box(12,1.3,2.65,x,.4,z,C.woodPale);
        B.box(11.6,.1,2.25,x,1.7,z,C.water.body);
      }
    }
    B.round(.7,3.6,2.7,20,0,9,A.sand); B.round(.6,2.4,1.8,21,0,4,A.sand);
    return 2.7;
  },
  'sea-terraces'(B) {
    B.box(46,4.2,15.7,0,0,13.5,C.concreteOld);
    B.box(34,4.5,11.6,-3,4.2,11.7,C.curtain);
    B.box(35,.62,12.1,-3,8.52,11.7,C.panel);
    B.box(31,.3,9.8,-3,9.14,11.7,C.onsenEmerald);
    B.box(7.6,10.45,18,22.15,0,-3,C.curtain);
    B.box(16,12.64,.6,0,.09,-16.35,C.curtain);
    B.box(19,.51,5.55,0,3.7,-18.5,C.panel);
    B.box(6.2,.7,11.7,17.58,6.2,12,A.stonePale).rotation.x = .45;
    return 10.45;
  },
};
