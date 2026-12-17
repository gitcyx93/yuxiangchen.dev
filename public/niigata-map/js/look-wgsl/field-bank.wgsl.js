import { GROUND_BLEND } from '../ground-blend.js';
// Shared by Three's field material and the native field bundle. The palette
// and the adjustable bank geometry/colour parameters are renderer inputs.
export const MAP_FIELD_NOISE_WGSL = /* wgsl */`
fn mapFieldNoise(p:vec2f)->f32 {
  let i=floor(p);let f=fract(p);let v=f*f*(3.-2.*f);
  return mix(mix(mapFieldHash(i),mapFieldHash(i+vec2f(1.,0.)),v.x),
    mix(mapFieldHash(i+vec2f(0.,1.)),mapFieldHash(i+vec2f(1.)),v.x),v.y);
}
fn mapFieldHash(p:vec2f)->f32 {return fract(sin(dot(p,vec2f(127.1,311.7)))*43758.5453);}
`;

const FIELD_BANK_STOCK = (name) => /* wgsl */`
fn ${name}(p:vec2f,tile:vec4f,up:f32,season:vec4f,track:f32,turf:vec3f,meadow:vec3f,
  grassA:vec3f,grassB:vec3f,grassC:vec3f,grassD:vec3f,straw:vec3f,clayA:vec3f,clayB:vec3f,road:vec3f,
  earthA:vec3f,earthB:vec3f,look:vec4f)->vec3f {
  let grain=mapFieldNoise(p*520.);let fine=mapFieldNoise(p*1900.);
  let q=p/look.x;
  let lumps=mapFieldNoise(q*1.4)*.42+mapFieldNoise(q*7.6)*.28+fine*.3;
  let grass=mix(mix(grassA,grassB,grain),mix(grassC,grassD,grain),mapFieldNoise(q*.9));
  let sward=mix(mix(grass,meadow,look.y),straw,season.z*.55);
  let clay=mix(clayA,clayB,fine);
  let side=select(0.,1.,tile.z<1e-5&&tile.w>1e-5);
  let wet=side*step(.1,tile.x)*step(tile.x,.4);
  let down=side*tile.y*tile.w*look.z;
  let outBank=side*step(.5,tile.x);
  let toMeadow=smoothstep(0.,.9,tile.y)*.35+.55;
  let meadowColour=meadow*(lumps*.3+.85);
  let deepStart=look.w*.35;let deepEnd=look.w*.8;
  let slumpNoise=mapFieldNoise(p*75.+9.);
  if(track>.5){
    let across=abs(select(tile.y,tile.x,tile.z<tile.w)-.5);
    let rut=1.-smoothstep(.05,.12,abs(across-.23));
    let grown=max(1.-smoothstep(.03,.13,across),smoothstep(.31,.45,across+(mapFieldNoise(q*2.3)-.5)*.08));
    let way=road*mix(1.08,.92,grain)*(fine*.10+.95)*(1.-rut*.26);
    let turfColour=turf*(grain*.2+.6)*mix(.9,1.,up);
    var piece=select(mix(mix(earthA,earthB,grain),turfColour,.7),
      mix(way,sward*(lumps*.4+.78),clamp(grown*(fine*.7+.45),0.,1.)),min(tile.z,tile.w)>.0001);
    let bare=smoothstep(.62,.85,slumpNoise+(1.-smoothstep(.6,.9,up))*.3);
    piece=mix(piece,mix(sward,clayB,bare*.45)*(lumps*.4+.78),side);
    piece=mix(piece,mix(clay,sward,.35),wet*smoothstep(deepStart,deepEnd,down));
    return mix(piece,meadowColour,outBank*toMeadow);
  }
  let broken=mapFieldNoise(p*240.);
  let slump=smoothstep(.64,.8,slumpNoise);
  var piece=mix(mix(clay,sward,smoothstep(.3,.62,broken)),sward,smoothstep(.45,.85,up));
  piece=mix(piece,clay,slump*.6);
  piece=mix(piece,clay*(fine*.15+.8),smoothstep(deepStart,deepEnd,down+(broken-.5)*look.w*.5)*side*(1.-outBank));
  // The small wet mix and flush meadow top are also used by the Three model.
  piece=mix(piece,mix(piece,sward,.35),wet)*(lumps*.53+.70);
  piece=mix(piece,meadowColour,outBank*toMeadow);
  return mix(piece,meadowColour,step(.99,tile.z)*(1.-side)*.85);
}
`;

// (ground-blend round 2, ?blend=1) a bund that is not an even stroke. On its top (and a track's top) the land's own
// grass comes in from the block's outer side, as far across as a noise says — right across in places, so the bund
// comes and goes along its length — and the edge of that is cut up by a finer noise with the lab's height rule
// (ground-blend-nodes.js heightWeight, shown). The land's colour here is the meadow's (what both callers already
// pass), drawn toward grey and set to the ground's gain like the shared ground (ground-blend.js), with a share of the
// turf tone the land wears beside a block. Off, this file's text is what it was.
const BUND = GROUND_BLEND.on && (() => { const B = GROUND_BLEND, F = B.field, n = v => (+v).toFixed(5); return /* wgsl */`
fn mapFieldBank(p:vec2f,tile:vec4f,up:f32,season:vec4f,track:f32,turf:vec3f,meadow:vec3f,
  grassA:vec3f,grassB:vec3f,grassC:vec3f,grassD:vec3f,straw:vec3f,clayA:vec3f,clayB:vec3f,road:vec3f,
  earthA:vec3f,earthB:vec3f,look:vec4f)->vec3f {
  let piece=mapFieldBankStock(p,tile,up,season,track,turf,meadow,grassA,grassB,grassC,grassD,straw,clayA,clayB,road,earthA,earthB,look);
  let top=step(1e-5,tile.z)*step(1e-5,tile.w);
  let land=mix(vec3f(dot(meadow,vec3f(.2126,.7152,.0722))),meadow,mix(${n(B.sat)},${n(B.fall)},clamp(season.z,0.,1.)))*${n(B.gain)}
    *mix(vec3f(1.),vec3f(${F.turf.map(n).join(',')}),${n(F.bundTurf)});
  let far=clamp((mapFieldNoise(p/${n(F.bundRun[0])}+23.)*.6+mapFieldNoise(p/${n(F.bundRun[1])}+7.)*.4)*${n(F.bundReach[0])}-${n(F.bundReach[1])},0.,1.3);
  let m=(1.-smoothstep(0.,max(far,.01),tile.y)*step(far,1.2))*step(.001,far);
  let h=mapFieldNoise(p/${n(F.bundTooth[0])})*.6+mapFieldNoise(p/${n(F.bundTooth[1])}+3.)*.4;
  let a=.6*sqrt(m);let u=.15*(1.-a);let hv=h*a;let t=max(u,hv)-.1;
  let k=smoothstep(.2,.65,max(hv-t,0.)/max(max(hv-t,0.)+max(u-t,0.),1e-5));
  let slope=select(0.,1.,tile.z<1e-5&&tile.w>1e-5)*${n(F.side)};
  return mix(piece,land*(h*.2+.9),max(k*top,slope*(h*.3+.7))*(1.-season.w));
}
`; })();
export const MAP_FIELD_BANK_WGSL = BUND ? BUND + FIELD_BANK_STOCK('mapFieldBankStock') : FIELD_BANK_STOCK('mapFieldBank');

export const MAP_FIELD_DRY_WGSL = /* wgsl */`
fn mapFieldDry(p:vec2f,at:vec2f,size:vec2f,row:f32,soilA:vec3f,soilB:vec3f,soilC:vec3f,soilD:vec3f)->vec3f {
  let along=select(at.x,at.y,size.x>=size.y)/row;
  let crest=.5+.5*sin(along*6.2832);
  let seen=1.-smoothstep(.25,.6,fwidth(along));
  let furrow=mix(.62,smoothstep(0.,.55,crest),seen);
  let grain=mapFieldNoise(p*420.);let fine=mapFieldNoise(p*1700.);
  return mix(mix(soilA,soilB,furrow),mix(soilC,soilD,furrow),grain)*(fine*.14+.93);
}
`;
