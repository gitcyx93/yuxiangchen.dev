import { Box3, Frustum, Matrix4, Vector3 } from 'three';

// Boxes enclose actual water-floor vertices (including their maximum lift),
// not the land-use raster. Missing bounds must never suppress a capture.
export function makePaddyMirrorBounds(){
  const tiles=new Map(),point=new Vector3();
  return {
    add(points,lifts){
      const [x,,z]=points[0],key=`${Math.floor(x/2)},${Math.floor(z/2)}`;
      let box=tiles.get(key);if(!box)tiles.set(key,box=new Box3());
      for(let i=0;i<points.length;i++){
        const [x,y,z]=points[i];box.expandByPoint(point.set(x,y,z));box.expandByPoint(point.set(x,y+lifts[i],z));
      }
    },
    finish(){return [...tiles.values()];}
  };
}
const expanded=new Matrix4(),frustum=new Frustum();
export function paddyMirrorInView(camera,bounds,width,height){
  if(!bounds||!camera?.isPerspectiveCamera||camera.isArrayCamera||camera.reversedDepth||!width||!height)return true;
  // Conservative one-pixel guard band for the last edge sample. No derivative
  // or projected area threshold, and no multiplication by visibility/season.
  expanded.copy(camera.projectionMatrix);
  for(let i=0;i<16;i+=4){expanded.elements[i]*=width/(width+2);expanded.elements[i+1]*=height/(height+2);}
  expanded.multiply(camera.matrixWorldInverse);
  frustum.setFromProjectionMatrix(expanded,camera.coordinateSystem,camera.reversedDepth);
  // Next frame's mirrored() tests W + ray * SSR.first before it can march
  // any further. Pad beyond that .0045 step, also allowing for float error.
  for(let i=0;i<4;i++)frustum.planes[i].constant+=.03;
  // mirrored() checks positive w and screen xy, NOT clip z. Even water past
  // the far plane can use this image after the camera moves on the next frame.
  frustum.planes[4].constant=frustum.planes[5].constant=Infinity;
  return bounds.some(box=>frustum.intersectsBox(box));
}

// ── Whether any painted paddy can read the mirror this frame ─────────────────────────────────────────────────────
// The paddy's shader (field-detail-nodes.js paddyLight) steps through the mirror only where its weight `paddyMirror`
// is over MIRROR_READ and the fine paint is (`paddyNear` over .01). That weight is (map-material-nodes.js fieldNodes):
//   (1 − paint) · far + paint · near,   paint = uFieldNear.z · (1 − winter)
//   far  = glass · (spring · planted-or-bare ≤ 1 + summer · PADDY_WATER.far.summer)            (paddyFar)
//   near = glass · water · (1 − rows' cover),  water ≤ spring + summer · PADDY_WATER.summer[1] + autumn's pools · .6
// glass ≤ .93 in both. The season at a place is a convex mix of the four anchors (seasonAt), so each weight is at most
// its largest anchor. In a summer with no other season anywhere, the rows' cover is exactly 1 wherever the floor has
// glass (where it is under 1, along the bank, the floor is bare mud: no glass), as long as the rows are wide enough
// to hide the water between them seen from this steeply: width ≥ 1 while the view's |y| ≤ ROWS_HIDE (paddyGround:
// .78 + 2.78 · (1 − v) / v · .5 ≥ 1). The result is an upper bound for every paddy pixel in the view.
export const MIRROR_READ = .002;
const GLASS = .93, FAR_SUMMER = .08, NEAR_SUMMER = .4, POOL = .6, ROWS_HIDE = 1 / (1 + .22 / (2.78 * .5));
const corner = new Vector3(), origin = new Vector3();
// The steepest downward look (largest −y of a unit ray) over the view, a little wider than the screen.
export function steepestLook(camera, guard = 1.02) {
  if (!camera?.isPerspectiveCamera) return 1;
  origin.setFromMatrixPosition(camera.matrixWorld);
  const ray = (x, y) => corner.set(x * guard, y * guard, .5).unproject(camera).sub(origin).normalize().y;
  let steep = 0;
  // the largest −y over a convex patch of directions is at its edge, or 1 where straight down lies inside it
  for (let i = 0; i <= 32; i++) {
    const t = i / 16 - 1;
    steep = Math.max(steep, -ray(t, -1), -ray(t, 1), -ray(-1, t), -ray(1, t));
  }
  corner.copy(origin).y -= 1; corner.project(camera);
  if (Math.abs(corner.x) <= guard && Math.abs(corner.y) <= guard && corner.z <= 1) steep = 1;
  return Math.min(1, steep);
}
export function paddyMirrorBound(camera, paintReach, weights, active) {
  if (!(paintReach > .01)) return 0;
  const most = [0, 0, 0, 0];
  for (let i = 0; i < (active ? 4 : 1); i++) for (let c = 0; c < 4; c++) most[c] = Math.max(most[c], weights[4 * i + c]);
  const [spring, summer, autumn, winter] = most, least = paintReach * (1 - winter);
  const onlySummer = spring === 0 && autumn === 0 && winter === 0;
  const hidden = onlySummer && steepestLook(camera) <= ROWS_HIDE - .03;
  const far = GLASS * (spring + summer * FAR_SUMMER), near = GLASS * (spring + (hidden ? 0 : summer * NEAR_SUMMER) + autumn * POOL);
  return (1 - least) * far + near;
}
