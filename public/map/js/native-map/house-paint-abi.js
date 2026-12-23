// Position + normal (or cap deformation), then packed linear paint/part and
// the roof's authored 2D coordinates + tile class. Used by both atlas packers.
export const HOUSE_VERTEX_FLOATS = 10;
export const HOUSE_PAINT_SCALE = 511.5; // RGB10 covers [0,2], including brighter board tints.
const q=x=>Math.round(Math.min(2,Math.max(0,x))*HOUSE_PAINT_SCALE);
export function packHousePaint(r=1,g=1,b=1,part=0) {
  return (q(r) | (q(g)<<10) | (q(b)<<20) | ((part&3)<<30))>>>0;
}

export function houseVertexPaint(geometry) {
  return {
    colour:geometry.getAttribute('color'),part:geometry.getAttribute('aPart'),tile:geometry.getAttribute('aTile')
  };
}
