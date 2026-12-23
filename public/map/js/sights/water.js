import * as THREE from 'three';
import { buildAsset, makeContext } from '../assets/index.js';
import { swanFlock, TUBS, tub } from '../assets/parts/water-actors.js';
import { MAP_GAIN } from '../scenes/standalone-look.js';

// The same survey (metres, estimated) feeds the stage, the detailed model and its distant relief.
function place(id, seed, lift, yard, trees = [], extra = []) {
  const items = [['water-'+id, {map:true}, 0, 0, 0, seed], ...extra];
  if (trees.length) items.push(['tree-grove',{stems:trees.map(([x,z,h,kind])=>({x,z,h,kind}))},0,0,0,seed+1]);
  return {yard,items,lift,seasonal:true};
}
export const waterPlaces = {
  // The two Sado area packs shrink their landmarks to .17 and .14 at the audit camera.
  ogi: place('ogi',405,3.1,[-33,33,-30,18]),
  aga_cruise: place('aga_cruise',406,1.96,[-15,15,-8,16]),
  yajima_kyojima: place('yajima_kyojima',407,2,[-27,27,-13,13],[[-13,-1,9,'matsu'],[-16,1,7,'shii'],[12,-1,8,'matsu']]),
  kamomegahana: place('kamomegahana',408,2.45,[-14,14,-11,11]),
  itoi: place('itoi',401,1.6,[-27,27,-15,15]),
  hyoko: place('hyoko',402,1.15,[-34,34,-24,24],[[-26,4,8,'keyaki'],[22,-9,7,'momiji'],[25,-6,6,'shii']]),
  toki: place('toki',403,1.95,[-32,33,-27,23],[[-14,-19,12,'sugi']]),
  ryugakubo: place('ryugakubo',404,1.3,[-31,27,-23,22],[[18,-7,7,'shii'],[12,-11,10,'sugi'],[-7,-14,10,'momiji'],[-22,-7,11,'sugi']], [
    ['shrine-hall',{length:10,width:7,height:5,floor:1,walls:2,roof:1},-21,4,0,410],
    ['ryobu-torii',{width:5.6,height:7},-20,12,0,411],
  ]),
};

// What the card's picture shows in place of the map's model. On the map the Jade Coast borrows its beach from the real
// shore, and alone it is seven stones on nothing: its picture is of the stage's section, shingle, shallows and all.
const portraits = new Map();
export function waterPortrait(id) {
  if (id !== 'itoi') return null;
  if (!portraits.has(id)) {
    const [name,,,,,seed] = waterPlaces[id].items[0];
    portraits.set(id, buildAsset(name,{map:false},makeContext({seed,unit:.05,gain:{value:MAP_GAIN}})).object);
  }
  return portraits.get(id);
}

export const waterBlocks = Object.fromEntries(Object.values(waterPlaces).map(({items})=>{
  const [[name,params,,,,seed]] = items;
  return [name,({group,unit})=>{
    const ctx=makeContext({seed,unit,gain:{value:MAP_GAIN}});
    const {object}=buildAsset(name,{...params,far:true},ctx);
    object.traverse(m=>{if(m.isMesh) m.material.userData.sightForm='far';});
    const height=new THREE.Box3().setFromObject(object).max.y / unit;
    group.add(object); return height;
  }];
}));

// Animated pieces survive both the form swap and seasonal rebuild of the banks.
export function waterModels(fineSpot, swans, anims) {
  return Object.fromEntries(Object.keys(waterPlaces).map(id=>[id,g=>{
    const top=fineSpot(g,id);
    if(id==='ogi') {
      const ctx=makeContext({unit:g.userData.fineSight.unit,gain:{value:MAP_GAIN}});
      TUBS.forEach(([x,z,s],i)=>{
        const boat=tub(ctx,x,z,s,anims,i); g.add(boat);
        if(!i) g.userData.signPiece=boat;
      });
    }
    if(id==='hyoko') {
      const root=new THREE.Group(), ctx=makeContext({gain:{value:MAP_GAIN}});
      root.scale.setScalar(g.userData.fineSight.unit); root.add(swanFlock(ctx,swans)); g.add(root);
    }
    return top;
  }]));
}
