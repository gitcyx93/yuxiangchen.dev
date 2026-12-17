// The street lamps' light on the road itself at night (art.js MODEL_NIGHT.pool.road). Shared by the Three road
// material (map-material-nodes.js roadNodes, its light stage) and the native route pass (native-map/route-shaders.js);
// both read their numbers from route-look.js roadLampRows, none are written here.
// The lamps stand where ground-wear.js paints their rings on the ground: one every `step` along a road, on its sides
// by turns (the first on the right, −across), `kerb` out from the road's edge, and one at each end where roads meet.
// The road knows where along it a fragment is (coord.y, the same arc length the lamps are counted in) and how far
// across (coord.x, −1…1 of the half width), so each lamp's ring is found by arithmetic, not by a light per lamp.
// When a pixel covers a good part of the space between two lamps the rings give way to one steady warm line, so a
// far road does not shimmer: the lit carriageway and the lamps themselves, run together.
export const ROAD_LAMPS_WGSL=/* wgsl */`
// coord: across (−1…1), along (map units) · half: the road's half width · paint: the geometry's paint, which falls to
// 0 over look.w before a road's ends (road-geometry.js junctionFade; a lane has none, give 1) · apron: 1 on a junction's pad (no coord there)
// houses: the houses' map here (ground.js SETTLED) · pixel: map units a pixel covers
// lamp: the lamps' colour × the night's share × strength (rgb), farGain (w) · rule: step, reach, kerb, junction
// look: gain at a lamp's foot, base between lamps, the line's level from afar, the ends' fade length
// share: the houses' range [from, to], farPx [from, to] · ease: the level the rings ease toward (x), [from, to] of a pixel against the
// lamps' spacing over which they give way to the line (yz)
fn mapRoadLamps(coord:vec2f,half:f32,paint:f32,apron:f32,houses:f32,pixel:f32,lamp:vec4f,rule:vec4f,look:vec4f,share:vec4f,ease:vec4f)->vec3f {
  let spacing=rule.x; let reach=rule.y; let kerb=rule.z; let along=coord.y; let across=coord.x*half;
  let k=floor(along/spacing);
  var ring=0.0;
  for(var i=0.0;i<2.0;i+=1.0){
    let n=k+i; let side=select(1.0,-1.0,fract(n*0.5)>0.25);
    let lit=mapRoadLampRing(along-n*spacing,across-side*(half+kerb),reach)/rule.w;
    ring=max(ring,select(lit,mapRoadLampRing(along,across,reach),n<0.5));
  }
  ring=max(ring,mapRoadLampRing(clamp(paint,0.0,1.0)*look.w,across,reach));
  ring=mix(ring,1.0,apron);
  let raw=ring*ring*look.x+look.y; let pattern=raw*ease.x/(raw+ease.x);
  let level=mix(pattern,look.z,smoothstep(ease.y,ease.z,pixel/spacing)*(1.0-apron));
  let h=smoothstep(share.x,share.y,houses);
  let far=1.0+(lamp.w-1.0)*smoothstep(share.z,share.w,pixel);
  return lamp.xyz*(h*h*level*far);
}
// (the helper follows the main function: wgslFn takes the first one)
fn mapRoadLampRing(along:f32,across:f32,reach:f32)->f32 {return 1.0-smoothstep(0.0,reach,length(vec2f(along,across)));}
`;
