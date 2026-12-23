// The sea (user 11-06, the water redone; after the coastline references): colour by how far from land — pale turquoise
// shallows, the bright blue of the shelf, deep blue offshore — and on it only a few whitecaps, in groups, that come and
// go. From afar the sea is a quiet gradient; the caps show from the middle distance in; fine ripples only up close.
// How windy and what colour the sea is by season: art-directed, inspired by the Sea of Japan's calm summers and rough,
// grey winters, NOT live weather.
import * as THREE from 'three';
import { SEASON_KEYS, mixSeasonColour, WIND } from './season-blend.js';
import { ART } from './art.js';
import { modelSea } from './palettes.js';
import { GREENS, GREEN_SEASONS } from './greens.js';

export const SEA_WIND = WIND.strength; // the sea's wind is the map's wind (season-blend.js)
export const SEA_WIND_DIR = WIND.direction; // and it blows the same way: the waves, the caps and the baked shelter (water.js) read it
// near: the shallows; shelf: a few km out; deep: tens of km out; open: the open sea
const SEA_SEASON = {
  spring: { uSeaNear: 0x5ccfd2, uSeaShelf: 0x229bd8, uSeaDeep2: 0x1268b8, uSeaOpen: 0x1256a4 },
  summer: { uSeaNear: 0x46d2cc, uSeaShelf: 0x1497da, uSeaDeep2: 0x0a62ba, uSeaOpen: 0x0c4ea4 },
  autumn: { uSeaNear: 0x52c2cc, uSeaShelf: 0x178bcf, uSeaDeep2: 0x0d5aa8, uSeaOpen: 0x0e4c98 },
  winter: { uSeaNear: 0x86bcc2, uSeaShelf: 0x3d84ac, uSeaDeep2: 0x235c8c, uSeaOpen: 0x1b4672 }
};
// (summer line 12-11, greens.js; ?greens=0) outside winter the model's sea is quieter still: less of the bird's-eye
// map's colour, and the shallows drawn toward the shelf, so the coasts have no bright turquoise ring (measured before:
// the sea's saturation 39–44 on the page from 45 out, the shallows #7fb9b7 on a shelf of #4e85a1)
const quietSea = ART.mini && GREENS.on;
if (ART.mini) for (const [name, season] of Object.entries(SEA_SEASON)) { const quiet = quietSea && GREEN_SEASONS.includes(name);
  for (const k in season) season[k] = modelSea(season[k], quiet ? GREENS.sea.keep : undefined); // (art.js)
  if (quiet) { const shelf = new THREE.Color(season.uSeaShelf).lerp(new THREE.Color(season.uSeaDeep2), GREENS.sea.shelf); season.uSeaShelf = shelf.getHex();
    for (const k in season) season[k] = (k === 'uSeaNear' ? new THREE.Color(season[k]).lerp(shelf, GREENS.sea.near) : new THREE.Color(season[k])).multiplyScalar(GREENS.sea.dark).getHex(); } }
export const SEA_COLOURS = Object.fromEntries(Object.entries(SEA_SEASON.autumn).map(([k, hex]) => [k, { value: new THREE.Color(hex) }]));
// each colour in the four seasons, blended every frame by the season weights (season-blend.js), like the land
const SEA_PALETTE = Object.fromEntries(Object.keys(SEA_COLOURS).map(k => [k, SEASON_KEYS.map(season => new THREE.Color(SEA_SEASON[season][k]))]));
export function seaSeason() { for (const k in SEA_PALETTE) mixSeasonColour(SEA_COLOURS[k].value, SEA_PALETTE[k]); }
export const SEA_ZOOM = { value: 60 }; // the camera's distance (world.js animateWorld): what the sea draws
export const SEA_SHARED_GLSL = `
uniform float uSeaWind, uSeaZoom;
uniform vec2 uSeaWindDir;
uniform vec3 uSeaNear, uSeaShelf, uSeaDeep2, uSeaOpen;
float seaFar=40.;   // distance from land (map units), seaWater sets it
float seaEdge=40.;  // distance from the water's edge
float seaTone=.5;   // broad light and dark patches (baked)
float seaViewDetail(vec3 position) {
  return 1.-smoothstep(10.,32.,length(cameraPosition-position));
}
// the sea's colour e map units from the water's edge; warp (baked, water.js seaField) pushes the bands in and out
vec3 seaRamp(float e,float warp) {
  float w=e+warp;
  vec3 c=mix(uSeaNear,uSeaShelf,smoothstep(.05,1.1,w));
  c=mix(c,uSeaDeep2,smoothstep(1.,5.,w));
  c=mix(c,uSeaOpen,smoothstep(5.,18.,w));
  // right at the edge the sand shows through: a paler lip
  c=mix(c,mix(uSeaNear,vec3(.86,.96,.92),.45),1.-smoothstep(.0,.13,e));
  return c*(.97+.06*seaTone);
}
`;
export const SEA_SURFACE_GLSL = `
// The sea's surface: a few trains of waves running before the wind (north-west, as on the Sea of Japan most of the
// year), each a little turned from the next, longest first; plus a finer chop. Their slope lights the water
// (water-light.js), so it moves and glitters. A wave too small to be a few pixels across on screen is left out, so
// from afar only the long swell moves the light and nothing shimmers. Wavelengths in map units (1 = 2.8 km): drawn far
// longer than true, like everything on the map, so they can be seen.
vec3 seaSlope(vec2 p) {
  vec2 wind=normalize(uSeaWindDir);
  vec2 g=vec2(0.);
  float L=1.1, warp=wNoise(p*.9)*1.6;
  // calmer the further out the camera is: from afar the sea's surface is a gentle shimmer, up close it heaves
  float strength=(.55+.6*uSeaWind)*mix(.45,1.,waterExposure)*mix(1.,.35,smoothstep(15.,120.,uSeaZoom));
  for(int i=0;i<6;i++){
    if(float(i)>=uSeaWaveBands) break;
    float vis=1.-smoothstep(.06,.18,waterPixelSize/L);
    if(vis<=0.) break;
    float fi=float(i), ang=(mod(fi,3.)-1.)*.65+sin(fi*2.3)*.25;
    vec2 d=vec2(wind.x*cos(ang)-wind.y*sin(ang),wind.x*sin(ang)+wind.y*cos(ang));
    float k=6.2832/L;
    float ph=k*(dot(d,p)-L*.22*uWaterT)+fi*1.7+warp*(1.+fi*.5);
    // each train comes in groups, not as an endless corduroy: its height wanders over a few wavelengths
    float group=smoothstep(.2,.8,wNoise(p/(L*3.)+vec2(fi*3.1,fi*1.3)+d*uWaterT*.05/L));
    g+=d*cos(ph)*.075*strength*vis*group;
    L*=.52;
  }
  // a finer chop, drifting with the wind
  float chop=1.-smoothstep(.02,.07,waterPixelSize*12.);
  if(uSeaWaveBands>=6. && chop>0.){ vec3 f=waterField(p*12.-wind*uWaterT*.6); g+=f.yz*.012*chop*strength; }
  return vec3(g.x,0.,g.y);
}
// The sea's marks, drawn like an illustrated map's (user 11-07: from afar the sea is a cartoon, not a surface): short
// white strokes lying across the wind, each with a gentle S-wave, drifting before the wind so the sea plainly moves,
// each fading in and out over some seconds. One per cell at most, few cells lit, more where a broad patch says the
// wind is up. size: a cell, map units. Drawn only while the stroke is about a pixel thick or more.
float seaCaps(vec2 p,float size,float density,float seed) {
  vec2 wind=normalize(uSeaWindDir),side=vec2(-wind.y,wind.x);
  vec2 q=vec2(dot(p,side),dot(p,wind)-uWaterT*size*.10)/size; // drifting before the wind
  q.x+=floor(q.y)*.37;
  vec2 id=floor(q)+seed, f=fract(q)-.5;
  float aa=length(fwidth(q))*.7;                          // before any branch
  float h=wHash(id), h2=wHash(id+7.3), h3=wHash(id+3.1);
  if(h>density) return 0.;
  vec2 c=f-(vec2(h2,h3)-.5)*.45;
  float life=fract(uWaterT*(.035+.03*h2)+h3*7.);
  float fade=smoothstep(.0,.2,life)*(1.-smoothstep(.55,.95,life));
  float len=.22+.16*h2, th=.016+.008*h3;
  float y=c.y+sin(c.x/len*3.1416)*th*1.6;                 // a gentle S along the stroke
  float along=1.-smoothstep(len*.6,len,abs(c.x));
  float stroke=along*(1.-smoothstep(th-aa,th+aa,abs(y)));
  float resolved=1.-smoothstep(th*.6,th*1.8,aa);
  return stroke*fade*resolved;
}
// Off every coast, from the middle distance out: white lines lying along the shore, rolling in toward it and breaking
// up as they go, as on the bird's-eye maps. e: map units from the water's edge.
float seaShoreLines(vec2 p,float e) {
  float u=e/.21+uWaterT*.09+(wNoise(p*1.6)-.5)*.7;
  float aa=fwidth(u)*1.2;
  float f=fract(u), line=1.-smoothstep(.05,.05+aa,min(f,1.-f));     // thin lines a band apart
  float broken=smoothstep(.4,.62,wNoise(p*2.4+vec2(floor(u)*3.7,0.)));
  float zone=smoothstep(.06,.18,e)*(1.-smoothstep(.6,1.3,e));
  return line*broken*zone*(1.-smoothstep(.12,.3,aa));
}
vec3 shadeSea(vec3 position,vec3 slope,vec3 body) {
  vec2 p=position.xz;
  float detail=seaViewDetail(position);
  float wind=(.45+.55*uSeaWind)*mix(.3,1.,waterExposure)*smoothstep(.3,1.5,seaEdge);
  vec3 colour=body;
  float gust=smoothstep(.45,.85,wNoise(p*.09+vec2(uWaterT*.004,0.)));
  float big=uSeaZoom>10.?seaCaps(p,2.4,(.10+.4*gust)*wind,0.)*(1.-detail):0.;  // up close the small ones take over
  float small=uSeaZoom<40.?seaCaps(p,.55,(.08+.4*gust)*wind,11.)*detail:0.;
  float shore=uSeaZoom>18.?seaShoreLines(p,seaEdge)*smoothstep(18.,30.,uSeaZoom):0.;
  colour=mix(colour,vec3(.93,.97,1.),clamp(big*.75+small*.6+shore*.45,0.,1.));
  return colour;
}
`;
