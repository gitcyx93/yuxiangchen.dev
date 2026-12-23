// [est] Metres, +z towards the forecourt (towards the ocean at Umigatari).
const front = Math.PI;
export const hallPlaces = {
  tsumari: { yard: [-24,24,-24,25], items: [
    ['kinare-court',{},0,0,0,252],
  ] },
  // Keep the two halls together between the road junction and the river.
  furusato_mura: { yard: [-23,23,-14,20], lawn: [-23,23,-14,20], items: [
    ['modern-hall',{ length:19, width:13, height:8, glass:.5, canopy:1, tower:22, skin:0 },-11,-5,front,261],
    ['modern-hall',{ length:16, width:12, height:7, glass:.4, canopy:1, skin:1 },11,-5,front,262],
    ['village-flower-walk',{},0,0,0,263],
    ['tree-grove',{ stems:[{ x:-18,z:8,h:5,kind:'shii' },{ x:18,z:9,h:6,kind:'sakura' }] },0,0,0,264],
  ] },
  fossa_magna_museum: { yard: [-26,26,-18,20], lawn: [-26,26,-18,20], items: [
    ['modern-hall',{ length:40, width:22, height:8, glass:.3, canopy:1, skin:2 },0,-4,front,271],
    ['jade-exhibition',{},0,0,0,272],
  ] },
  nishimikawa_gold_park: { yard: [-26,26,-28,20], lawn: [-26,26,-28,20], items: [
    ['modern-hall',{ length:30, width:18, height:7, glass:.35, canopy:1, skin:1 },-4,-4,front,281],
    ['mine-portal',{ width:3, bank:1 },16,-12,front,282],
    ['panning-yard',{},0,0,0,283],
  ] },
  umigatari: { yard: [-30,30,-22,24], items: [
    ['modern-hall',{ length:44, width:22, height:13, glass:.7, canopy:0, skin:0 },0,-5,front,291],
    ['sea-terraces',{},0,0,0,292],
  ] },
};
