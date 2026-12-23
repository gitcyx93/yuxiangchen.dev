// Pure WGSL: inputs are bound by either Three's node material or the native
// house pass. No bindings or baked palette/appearance settings here.
export const houseHash = /* wgsl */ `fn mapHouseHash(p:vec3f)->f32 {
  return fract(sin(dot(floor(p),vec3f(12.9898,78.233,37.719)))*43758.5453);
}`;
export const housePaint = /* wgsl */ `fn mapHousePaint(paint:vec3f,part:f32,wall:vec3f,packed:f32,defaultBoard:vec3f)->vec3f {
  if(part>1.5){
    let rgb=vec3f(floor(packed/65536.0),floor(packed/256.0)%256.0,packed%256.0)/255.0;
    return paint*select(defaultBoard,pow(rgb,vec3f(2.2)),packed>0.5);
  }
  return paint*select(vec3f(1.0),wall,part>0.5);
}`;
export const houseSnowColour = /* wgsl */ `fn mapHouseSnowColour(paint:vec3f,snow:vec3f,amount:f32,up:f32,rules:vec4f)->vec3f {
  return mix(paint,snow,min(1.0,amount*rules.z)*rules.w*smoothstep(rules.x,rules.y,up));
}`;
export const houseRoofFrost = /* wgsl */ `fn mapHouseRoofFrost(paint:vec3f,snow:vec3f,amount:f32,gain:f32)->vec3f {
  return mix(paint,snow,amount*gain);
}`;
export const houseTile = /* wgsl */ `fn mapHouseTile(tile:vec3f,spacing:vec3f,aa:vec4f,wave:vec4f,seam:vec4f,shades:vec4f,eave:vec4f)->f32 {
  let steel=tile.z>1.5;
  let u=tile.x/select(spacing.x,spacing.z,steel);
  let v=tile.y/spacing.y;
  let endU=tile.x/spacing.x;
  // Derivatives need all four fragments even when one is outside a tile.
  let dv=fwidth(v);
  let du=fwidth(u);
  let endDu=fwidth(endU);
  if(tile.z<=0.5){return 1.0;}
  if(tile.z>2.5){
    let ends=(cos(endU*6.2832)*0.5+0.5)*eave.x+eave.y;
    return mix(1.0,ends,1.0-smoothstep(aa.x,aa.y,endDu));
  }
  let roll=select(cos(u*6.2832)*wave.x,seam.x-seam.y*(1.0-smoothstep(0.0,seam.z,abs(fract(u)-0.5))),steel);
  let course=select((wave.y-wave.z*smoothstep(wave.w,1.0,fract(v)))*(1.0-smoothstep(aa.x,aa.y,dv)),0.0,steel);
  let field=1.0+roll*(1.0-smoothstep(aa.x,aa.y,du))+course;
  let fine=1.0-smoothstep(aa.x,aa.y,max(du,dv));
  if(steel||fine==0.0){return field;}
  let cell=vec3f(floor(u),floor(v),tile.z*7.0);
  let own=shades.x+shades.y*mapHouseHash(cell)+shades.w*step(shades.z,mapHouseHash(cell+17.3));
  return field*mix(1.0,own,fine);
}`;
export const houseSnowDepth = /* wgsl */ `fn mapHouseSnowDepth(amount:f32,lies:f32,start:f32,full:f32)->f32 {
  return smoothstep(start,full,amount)*lies;
}`;
export const houseSnowPosition = /* wgsl */ `fn mapHouseSnowPosition(position:vec3f,lift:f32,slide:vec3f,depth:f32,slip:f32)->vec3f {
  return position+vec3f(slide.x*slip,lift*depth-slide.y*slip*slip,slide.z*slip);
}`;
export const houseGlow = /* wgsl */ `fn mapHouseGlow(glow:vec4f,night:f32)->vec3f {
  return glow.xyz*(glow.w*night);
}`;
export const houseWindow = /* wgsl */ `fn mapHouseWindow(paint:vec3f,world:vec3f,glass:vec3f,skyGlass:vec3f,lamp:vec4f,night:f32,rules:vec4f)->vec3f {
  let mask=1.0-smoothstep(rules.x,rules.y,min(distance(paint,glass),distance(paint,skyGlass)));
  let lit=step(rules.z,mapHouseHash(world*rules.w));
  return mapHouseGlow(lamp,night)*mask*lit;
}`;
// The streets' light on a house's walls at night (art.js MODEL_NIGHT.street): the lamps' colour on the wall's own paint,
// on what stands upright only (roofs and plots stay the moon's).
// rise: the point's height above the house's foot — the light is the wall's foot's (wall: its reach and
// what is left above it, art.js MODEL_NIGHT.streetWall).
export const houseStreet = /* wgsl */ `fn mapHouseStreet(paint:vec3f,up:f32,lamp:vec4f,gain:f32,night:f32,rise:f32,wall:vec2f)->vec3f {
  let foot=mix(wall.y,1.0,1.0-smoothstep(0.0,wall.x,rise));
  return paint*lamp.xyz*(gain*night*foot*(1.0-smoothstep(.2,.7,abs(up))));
}`;
// A far block's lit windows at night (art.js MODEL_NIGHT.far; town-mass.js): the blocks that stand for a town from afar
// have no panes to light, so its upright faces carry a grid of small squares, some of them lit. at: the point (world
// x and z, y the height above the block's foot); seed: the block's own; grid: a pane's cell (wide, high), the pane's
// share of its cell, the share lit from the second storey up; low: the share lit on the ground storey — a village's
// low crust shows only that row, a few points, and a city's taller blocks are many lights.
export const houseFarWindows = /* wgsl */ `fn mapHouseFarWindows(at:vec3f,normal:vec3f,seed:vec2f,lamp:vec4f,night:f32,grid:vec4f,low:f32)->vec3f {
  let wall=1.0-smoothstep(.2,.5,abs(normal.y));
  let u=dot(at.xz,normalize(vec2f(-normal.z,normal.x)+vec2f(1e-5,0.0)))/grid.x;
  let v=at.y/grid.y;
  let edge=abs(fract(vec2f(u,v))-vec2f(.5))*2.0;
  let aa=clamp(max(fwidth(u),fwidth(v))*2.0,.02,1.0);
  let pane=(1.0-smoothstep(grid.z-aa,grid.z+aa,edge.x))*(1.0-smoothstep(grid.z-aa,grid.z+aa,edge.y));
  let lit=step(1.0-select(low,grid.w,v>=1.0),mapHouseHash(vec3f(floor(u)+seed.x,floor(v),seed.y)));
  return mapHouseGlow(lamp,night)*(wall*pane*lit);
}`;
