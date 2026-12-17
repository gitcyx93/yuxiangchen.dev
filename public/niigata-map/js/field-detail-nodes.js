import { riceRows } from './yahiko-rice.js';
import { cutLimitNode } from './season-life-nodes.js';
import { SEASON_LIFE } from './season-life.js';
import { SNOW_PARTIAL, SNOW_LOOK, snowCover } from './snow-cover.js';
import { FIELD_BURY } from './field-policy.js';
import { mapAttribute as attribute } from './map-vertex-input.js';
import { Color, HalfFloatType, Matrix4, RenderTarget, Vector3, Vector4 } from 'three';
import { Break, Fn, If, Loop, abs, cameraPosition, cameraViewMatrix, cos, dFdx, dFdy, diffuseColor, dot, float, floor, fract, fwidth, instanceIndex, max, min,
  mix, modelWorldMatrix, normalGeometry, normalize, positionGeometry, positionLocal, positionWorld, property, sin, smoothstep, step,
  texture, uniform, uniformArray, uv, vec2, vec3, vec4, wgslFn } from 'three/tsl';
import { live, mapInstanceMatrix, paletteAt, seasonAt } from './map-material-nodes.js';
import { PLACE_SCENES } from './near-scenes.js';
import { ART } from './art.js';
import { LOOK_COST, MIRROR_STEP_DISTANCE, mirrorStepTiers } from './look-cost.js';
import { BANK_LOOK,PADDY_WATER } from './look-wgsl/tables.js';
import { MAP_PADDY_BED_WGSL,MAP_PADDY_FAR_WGSL } from './look-wgsl/paddy.wgsl.js';
export { PADDY_WATER };
const paddyLook=uniformArray(BANK_LOOK.map(row=>new Vector4(...row)),'vec4');
const mapBed=wgslFn(MAP_PADDY_BED_WGSL),mapFar=wgslFn(MAP_PADDY_FAR_WGSL);
const paddyParam=i=>paddyLook.element(i);

const hash=p=>fract(sin(dot(p,vec2(127.1,311.7))).mul(43758.5453));
export const fieldNoise=p=>{
  const i=floor(p),f=fract(p),v=f.mul(f).mul(vec2(3).sub(f.mul(2)));
  return mix(mix(hash(i),hash(i.add(vec2(1,0))),v.x),mix(hash(i.add(vec2(0,1))),hash(i.add(1)),v.x),v.y);
};
export function fieldWind(U,p) {
  const dir=live(U,'uWindDir','vec2'),t=live(U,'uWindT'),along=dot(p,dir),across=dot(p,vec2(dir.y.negate(),dir.x));
  const gust=sin(along.mul(9).sub(t.mul(1.3)).add(sin(across.mul(2.3).add(along.mul(.7))).mul(1.7)));
  return live(U,'uWind').mul(gust.mul(.7).add(sin(along.mul(23).sub(t.mul(2.9)).add(across.mul(5.1))).mul(.3)));
}
const world=()=>modelWorldMatrix.mul(vec4(positionGeometry,1)).xyz;
const enabledScenes=PLACE_SCENES.filter(s=>s.enabled);
export const fieldScene=Fn(([p])=>{
  let near=float(0);
  for(const site of enabledScenes){
    let distance;
    if(!site.polygon)distance=p.distance(vec2(...site.center)).sub(site.radius);
    else{
      const closest=float(1e9).toVar(),sign=float(1).toVar();
      for(let i=0,j=site.polygon.length-1;i<site.polygon.length;j=i++){
        const a=site.polygon[i],b=site.polygon[j],e=vec2(b[0]-a[0],b[1]-a[1]),o=p.sub(vec2(...a));
        const gap=o.sub(e.mul(dot(o,e).div(dot(e,e)).clamp()));
        closest.assign(min(closest,dot(gap,gap)));
        const c1=p.y.greaterThanEqual(a[1]),c2=p.y.lessThan(b[1]),c3=e.x.mul(o.y).greaterThan(e.y.mul(o.x));
        sign.mulAssign(c1.and(c2).and(c3).or(c1.not().and(c2.not()).and(c3.not())).select(-1,1));
      }
      distance=closest.sqrt().mul(sign);
    }
    near=max(near,smoothstep(0,site.feather,distance).oneMinus());
  }
  return near;
});
// The model (art.js): the fields' close form is the fields' own everywhere, not only in a registered close-up scene
// (near-fields.js FIELD_NEAR_GLSL and createNearFields follow the same rule).
export function fieldMask(U,p,reach=[.8,1.15]) {
  const area=live(U,'uFieldNear','vec4');
  return area.w.mul(ART.model?float(1):fieldScene(p)).mul(smoothstep(...reach,p.distance(area.xy)).oneMinus());
}

// ── The town's paddies (Tiny Glade study, 13-four-seasons-threejs/parts-base/v1/src: appearance.mjs, paddy-draw.mjs,
// verge.mjs; webgpu/water/pass.mjs paddy()) ──────────────────────────────────────────────────────────────────────
// The town is in metres. The map's fields are a miniature drawn large: `metre` is a town metre on the map, taken from
// the rows (the town plants .30 m apart, the map .0045). A paddy on the map is only a few such metres across, so what
// lies along its sides (the wet mud, how far the mirror dims toward the ridge) uses a smaller metre, `edge`, which
// keeps the town's proportion of rim to paddy (ours).
// row × along: .30 × .18 m; tall: summer rice .83 m; bend: how far its leaves reach, .245 m (paddy-draw.mjs plantProto).
export const TOWN=Object.freeze({metre:.015,edge:.005,row:.0045,along:.0027,tall:.0125,bend:.0037,
  // of the summer's height: seedlings .182 m, ripe .94 m, stubble .095 m
  grown:[.182/.83,1,.94/.83],stubble:.095/.83,
  // of a paddy's own number (fields.js: the fraction of its rows' shift): left to the weeds below the first, reaped
  // early between the two (near-fields.js NEAR_FIELDS fallow, cut)
  fallow:.05,cut:.23,
  // The dry fields' vegetables (second round, 12-09: they stood .9 m across and .4 m tall on rows .8 m apart, a field of
  // spikes beside the houses). At the size of a vegetable bed (ours, from common Japanese planting: 畝 60–75 cm apart, a
  // plant every 30–40 cm along one, leafy crops such as cabbage or edamame some .35 m tall and .4 m across): rows .70 m,
  // a plant every .35 m, .33 m tall, its leaves reaching .27 m (the clump's leaves spread to about .75 of `wide` either
  // way, so .4 m across). In map units (× metre).
  crop:{row:.70*.015,along:.35*.015,tall:.33*.015,wide:.27*.015}});
const lin=hex=>{const c=new Color(hex);return vec3(c.r,c.g,c.b);};
// root → tip, spring / summer / autumn, and the stubble (paddy-draw.mjs plantProto)
const RICE={root:['#6d9143','#355e2d','#968032'].map(lin),tip:['#a3bf62','#608e46','#d4ae50'].map(lin),stubble:['#8e7238','#ccad63'].map(lin)};
// season: the four weights; h: 0 at the root … 1 at the tip; cut: 0 … 1 reaped (stubble)
export function riceColour(season,h,cut) {
  const sum=max(season.x.add(season.y).add(season.z),.001);
  const c=[0,1,2].map(k=>mix(RICE.root[k],RICE.tip[k],h).mul(season.element(k))).reduce((a,b)=>a.add(b)).div(sum);
  return mix(c,mix(RICE.stubble[0],RICE.stubble[1],h),cut);
}
// which of the fields' six tints carry seedlings in spring: the first two are flooded and not yet planted (ours; the
// map's spring palette already has its first tints as bare water and its last as planted green, fields.js PALETTE)
export const PLANTED=[0,0,1,1,1,1];
// each plot was planted on its own day: its own shade (ours, after js/assets/ground/paddies.js `shade`)
export const fieldShade=i=>.9+.2*((i*5)%6)/5;

// What the paddies' water mirrors of the things beside it: the last frame's picture (colour, and in alpha how far
// each pixel lay from the camera), stepped through along the mirrored ray in the water's own shader (pass.mjs
// paddyMirror). field-mirror.js fills it after the scene is drawn; nothing is drawn twice.
export const FIELD_MIRROR={target:new RenderTarget(1,1,{type:HalfFloatType,depthBuffer:false}),vp:new Matrix4(),eye:new Vector3(),
  taken:-1e9,wanted:false};
// pass.mjs WATER_DEFAULTS: 32 steps from .3 m, each 1.15 times the last and .1 m more, to 110 m; a thing counts when
// it stands .3 m over the water and the ray has gone no more than max(.4 m, 1.2 steps) behind its face.
const SSR={steps:32,first:.3*TOWN.metre,grow:1.15,more:.1*TOWN.metre,far:110*TOWN.metre,thick:.4*TOWN.metre,over:.3*TOWN.metre};
const mirrorTiers=LOOK_COST.mirrorSteps?mirrorStepTiers(SSR):null;
const mirrored=Fn(([W,R,shift])=>{
  const picture=texture(FIELD_MIRROR.target.texture),vp=uniform(FIELD_MIRROR.vp),eye=uniform(FIELD_MIRROR.eye);
  const fresh=uniform(0).onRenderUpdate(()=>performance.now()-FIELD_MIRROR.taken<400?1:0);
  const out=vec4(0).toVar(),t=float(SSR.first).toVar(),before=float(0).toVar(),found=float(0).toVar();
  const seen=at=>{const c=vp.mul(vec4(W.add(R.mul(at)),1));return {w:c.w,st:vec2(c.x.div(c.w).mul(.5).add(.5),c.y.div(c.w).mul(-.5).add(.5))};};
  If(fresh.greaterThan(.5),()=>{
    let budget=null,grow=SSR.grow,more=SSR.more;
    if(mirrorTiers){
      const distance=W.distance(cameraPosition).toVar();
      const [mid,far]=MIRROR_STEP_DISTANCE.map(limit=>distance.greaterThanEqual(limit));
      const pick=key=>far.select(float(mirrorTiers[2][key]),mid.select(float(mirrorTiers[1][key]),float(mirrorTiers[0][key]))).toVar();
      budget=pick('budget');grow=pick('grow');more=pick('more');
    }
    Loop(SSR.steps,({i})=>{
      if(budget)If(float(i).greaterThanEqual(budget),()=>{Break();});
      const {w,st}=seen(t);
      If(w.lessThanEqual(0).or(st.x.lessThan(0)).or(st.x.greaterThan(1)).or(st.y.lessThan(0)).or(st.y.greaterThan(1)).or(t.greaterThan(SSR.far)),()=>{Break();});
      const far=picture.sample(st).level(0).a,stride=t.mul(budget?grow.sub(1):SSR.grow-1).add(more);
      // the pixel's own place lies on the camera's ray through this point of the mirrored ray
      const height=eye.y.add(W.y.add(R.y.mul(t)).sub(eye.y).mul(far.div(w)));
      If(far.greaterThan(0).and(w.greaterThan(far)).and(w.sub(far).lessThan(max(SSR.thick,stride.mul(1.2)))).and(height.greaterThan(W.y.add(SSR.over))),()=>{
        found.assign(1);Break();
      });
      before.assign(t);t.assign(t.mul(grow).add(more));
    });
    If(found.greaterThan(.5),()=>{
      const lo=before.toVar(),hi=t.toVar();
      Loop(5,()=>{
        const m=lo.add(hi).mul(.5),{w,st}=seen(m),far=picture.sample(st).level(0).a;
        If(far.greaterThan(0).and(w.greaterThan(far)),()=>{hi.assign(m);}).Else(()=>{lo.assign(m);});
      });
      const {st}=seen(hi),c=picture.sample(st.add(shift).clamp(0,1)).level(0);
      const rim=min(min(st.x,st.x.oneMinus()),min(st.y,st.y.oneMinus())).div(.04).clamp();
      out.assign(vec4(c.rgb,rim.mul(step(.0001,c.a))));
    });
  });
  return out;
});
const paddyMirror=property('float','paddyMirror'),paddyNear=property('float','paddyNear'),SKY=.6;
// the mirrored sky: from the horizon's colour to the top's by this height of the mirrored ray, on toward the deeper blue
// overhead by the second, that far (ours, second round, by eye against the target's water)
const SKY_RUN=[.12,.7,1];
const opt=(U,key,type,fallback)=>U[key]?live(U,key,type):fallback;
// The water itself (second round, 12-09: it read grey-blue and dull, and only up close). From the art lab's water study
// (study-water/rules.json):
//   sigma: what a metre of water takes of red, green and blue (linear; the same in spring, summer and autumn) 【量】; the
//     floor seen through it keeps exp(−sigma·(h + ℓ + .7)), h the depth, ℓ the way through it 【读】
//   depth: a flooded paddy's water, .08 m (ours: transplanting water stands some 5–10 cm)
//   shoulder: how far the bank's slope reaches into the paddy over its floor (fields.js BANK_SLOPE: a ridge's .0028 bank
//     × 1.7 = .0048, a track's .0014 over the floor × 2.2 = .0031; most of a paddy's sides are ridges): the paddy's own
//     rim starts there, else the bank hides it
//   bare: the wet mud left out of the water along the bank, in the paddy's edge metres (ours, by eye against the target
//     image's dark rim, about 2.5 % of the paddy's width); its wettest band at the waterline ×.75 【原: 湿泥最暗处乘 0.75】
//   clear: added to the town's reflectance (.26 + .115 in the open water, appearance.mjs waterMaterial) in the open water:
//     the town mirrors a rendered copy of its bright sky, the map only its page's paler sky colours, and with the town's
//     own share the paddies stayed olive (ours, by eye against the target's water, about 115/142/170)
//   far: from afar (no paint) a flooded paddy is this much water: bare-water tints all, planted ones less the seedlings'
//     share of the rows (paddyGround's own `cover` for spring seedlings comes to about .2), summer's water between the rows
//     (.4 as paddyGround, under some .8 of cover)
//   under, summer: in summer the floor between the rows is half the mud through the water, half the leaves' shade; the
//     water's share then, [the close view's water sheet, the painted paddy] (were .45 and .3; ours, second round: the
//     water was to show between the rows)
const through=(view,depth)=>{const s=vec3(...PADDY_WATER.sigma),way=depth.add(depth.div(max(view,.2))).add(.7);
  return vec3(s.x.mul(way).negate().exp(),s.y.mul(way).negate().exp(),s.z.mul(way).negate().exp());};
// The paddy's mud under its water as from afar: the middle of paddyGround's bed, through the water.
const BED=vec3(.2475,.232,.153);
// From afar (beyond the fine paint): how much of a paddy is flooded and how the floor under it shows, so the plain in
// spring is a patchwork of sky like the near paddies (WebGPU; the map's other paths keep the palette).
export function paddyFar(season,planted) {
  const view=abs(cameraPosition.sub(positionWorld).normalize().y);
  const wet=season.x.mul(planted?PADDY_WATER.far.planted:PADDY_WATER.far.bare).add(season.y.mul(PADDY_WATER.far.summer));
  const surface=Fn(([],builder)=>builder.renderer.backend?.isWebGPUBackend
    ?mapFar(view,wet,paddyParam(24).xyz,paddyParam(19).xyz,paddyParam(20))
    :vec4(BED.mul(through(view,float(PADDY_WATER.depth))),view.oneMinus().pow(1.8).mul(.55).add(.375+PADDY_WATER.clear).clamp(.15,.93).mul(wet)))().toVar();
  return {floor:surface.rgb,wet,mirror:surface.a};
}
// A paddy's floor as the town paints it (appearance.mjs waterMaterial, groundMaterial), into the diffuse colour, and
// how much of the mirror lies over it (paddyLight adds that after the lighting).
//   p: where on the map; edge: how far from the paddy's side (map units); rows: [across the rows, along them] in map
//   units, or null (the near view's water sheet: the plants stand on it themselves); season; cut: reaped, 0 … 1;
//   drawn: 0 … 1 where the plants themselves are drawn; planted, shade: the tint's own (PLANTED, fieldShade)
export function paddyGround(U,{p,edge,rows,season,cut=float(0),drawn=float(0),planted=1,shade=1,sheet=false}) {
  const footprint=fwidth(p),pixel=max(footprint.x,footprint.y).div(TOWN.metre).toVar(),q=p.div(TOWN.metre).toVar();
  // (a layer of noise finer than the pixel goes to its mean: nothing glitters from afar. Once pixel × frequency reaches 1
  // its weight is exactly 0 and the layer is exactly the mean, .5: the noise itself is then not worked out)
  const layer=f=>{
    const k=pixel.mul(f).toVar(),v=float(.5).toVar();
    If(k.lessThan(1),()=>{v.assign(mix(float(.5),fieldNoise(q.mul(f)),smoothstep(.35,1,k).oneMinus()));});
    return v;
  };
  const view=abs(cameraPosition.sub(positionWorld).normalize().y),d=min(max(edge.sub(PADDY_WATER.shoulder),0).div(TOWN.edge),4);
  const sum=max(season.x.add(season.y).add(season.z),.001);
  let across,grain,cover;
  const floorPaint=()=>{
    const mud=layer(.59).mul(.4).add(layer(2.8).mul(.35)).add(layer(9).mul(.25)).toVar();
    const inner=smoothstep(.03,layer(.3).mul(.6).add(1.15),d).toVar();
    // the mud out of the water along the bank, darkest where the water meets it (PADDY_WATER.bare, wettest)
    const bare=smoothstep(PADDY_WATER.bare[0],layer(.9).mul(.3).add(PADDY_WATER.bare[1]),d).oneMinus().toVar();
    const surface=Fn(([],builder)=>{
      if(builder.renderer.backend?.isWebGPUBackend)return mapBed(view,mud,inner,bare,paddyParam(19).xyz,paddyParam(20),paddyParam(21).xyz,paddyParam(22).xyz,paddyParam(23).xyz);
      const wettest=mix(1,PADDY_WATER.wettest,smoothstep(0,.4,bare).mul(smoothstep(.7,1,bare).mul(-.5).add(1)));
      const bed=mix(mix(vec3(.145,.138,.091),vec3(.35,.326,.215),mud),vec3(.26,.208,.125).mul(mud.mul(.47).add(.72)),inner.oneMinus().mul(.57));
      const glass=view.oneMinus().pow(1.8).mul(.55).add(.26).add(inner.mul(.115+PADDY_WATER.clear)).sub(inner.oneMinus().mul(.22)).clamp(.15,.93).mul(bare.oneMinus());
      return vec4(bed.mul(mix(through(view,inner.mul(PADDY_WATER.depth)),vec3(1),bare)).mul(wettest),glass);
    })().toVar();
    const bed=surface.rgb,glass=surface.a;
    const earth=layer(.42).mul(.37).add(layer(2.6).mul(.38)).add(layer(12).mul(.25)).toVar();
    let line=float(.5);
    if(rows)line=mix(float(.5),cos(across.mul(6.2832).add(layer(1.7))).mul(.5).add(.5),smoothstep(.25,.6,grain).oneMinus());
    // (second round: between the summer's rows the water still shows, the paddy's own mud through it under the shade of
    // the leaves, not a floor of green; half and half, ours)
    const summer=mix(bed,mix(vec3(.052,.122,.039),vec3(.11,.21,.052),earth.mul(.76).add(line.mul(.24))),PADDY_WATER.under);
    const autumn=mix(vec3(.096,.073,.043),vec3(.28,.221,.136),earth).mul(line.mul(.11).add(.93));
    let colour=bed.mul(season.x).add(summer.mul(season.y)).add(autumn.mul(season.z)).div(sum);
    // drained in autumn, the low places keep their water
    let water=season.x.add(season.y.mul(PADDY_WATER.summer[sheet?0:1]));
    if(sheet)water=water.add(season.z);
    else {
      const pooled=water.toVar();
      If(season.z.notEqual(0),()=>{
        const pool=smoothstep(.56,.7,layer(.22).oneMinus());
        pooled.addAssign(season.z.mul(pool).mul(.6));
      });
      water=pooled;
    }
    // (season-life.js harvest.ground) a reaped paddy is dry: no pools — the sky in them between the short stubble made a
    // whole reaped district grey-blue, like standing water — and its earth is the pale straw lying on it
    if(SEASON_LIFE.on){const G=SEASON_LIFE.harvest.ground;water=water.mul(float(cut).mul(G.dry).oneMinus());
      colour=mix(colour,vec3(...G.colour).mul(earth.mul(.3).add(.85)).mul(line.mul(.11).add(.93)),float(cut).mul(G.share));}
    const exposed=rows?water.mul(cover.oneMinus()):water;
    return {colour,mirror:glass.mul(exposed)};
  };
  if(rows){
    across=rows.x.div(TOWN.row).toVar();grain=max(fwidth(across),1e-4).toVar();
    // The plants seen from too far to tell one from the next: their rows as stripes, each pixel taking exactly the
    // share of a stripe that falls in it (so the rows go over into an even tone with distance and never beat against
    // the pixels). width: how much of a row's spacing the plants fill seen from above, more seen from the side, where
    // they stand in front of the water between them; body: how solid a row is.
    const grown=dot(season.xyz,vec3(...TOWN.grown)).div(sum).mul(TOWN.tall/TOWN.row);
    const flat=dot(season.xyz,vec3(.30,.78,.85)).div(sum),most=dot(season.xyz,vec3(.62,1,1)).div(sum);
    const width=mix(min(most,flat.add(grown.mul(view.oneMinus()).div(max(view,.2)).mul(.5))),.3,cut).toVar();
    const body=mix(dot(season.xyz,vec3(.72,1,1)).div(sum),.6,cut);
    const filled=x=>floor(x).mul(width).add(min(fract(x),width));
    const from=across.sub(grain.mul(.5)).sub(width.oneMinus().mul(.5));
    const share=filled(from.add(grain)).sub(filled(from)).div(grain).clamp();
    const sown=planted?float(1):season.x.oneMinus();
    cover=share.mul(body).mul(drawn.oneMinus()).mul(sown).mul(sum.clamp()).toVar();
    let leaves=riceColour(season,float(.8),cut).mul(shade);
    if (ART.model) {
      // Filter out subpixel rows before varying the illumination. Planting, water and
      // harvest still use this plot's original seasonal state, not a county-wide tint.
      const tips=texture(riceRows(),rows.div(vec2(8*TOWN.row,13*TOWN.along))).toVar();
      const wave=fieldWind(U,p).mul(.5).add(.5);
      const tip=tips.r.mul(.54).add(tips.g.mul(.30)).add(.55);
      const fan=sin(across.mul(6.283185).add(wave.mul(1.34)).add(tips.b.mul(1.36))).mul(.085).add(.99);
      const raised=mix(tip.mul(fan),float(1),smoothstep(.26,.78,grain));
      leaves=leaves.mul(mix(vec3(1),vec3(.91,1.02,.80).mul(raised).mul(wave.mul(.18).add(.88)),season.y));
      cover=cover.mul(smoothstep(.001,.004,edge));
    }
    // Where the rows cover the pixel exactly fully (cover is 1, not merely near it), the floor under them — mud, water,
    // its noise and its mirror — is never seen: skip working it out. Derivatives and the implicit-LOD tips sample stay
    // above the varying branch.
    const colour=leaves.toVar(),mirror=float(0).toVar();
    If(cover.notEqual(1),()=>{
      const bed=floorPaint();
      colour.assign(mix(bed.colour,leaves,cover));
      mirror.assign(bed.mirror);
    });
    return {colour,mirror};
  }
  return floorPaint();
}
// After the lighting: the mirror over the lit floor. The sky is the map's own (water-light.js: the season's sky
// colours and the day's light), the things beside the paddy come from the last frame (mirrored), and a small glint
// of the sun rides the wind's ripples (pass.mjs paddy()).
export function paddyLight(U,output) {
  const lit=vec4(output).toVar();
  // (only where there is a mirror: a dry field, a far paddy and a paddy under its crop skip the steps)
  If(paddyMirror.greaterThan(.002),()=>{
    const W=positionWorld,p=W.xz.div(TOWN.metre).toVar(),t=live(U,'uWindT'),view=cameraPosition.sub(W).normalize().toVar();
    const footprint=fwidth(p).toVar(),air=smoothstep(.35,.8,fieldNoise(p.mul(.31))).toVar();
    // Keep the footprint outside the branch. Only skip phase noise once BOTH waves have faded completely.
    const weight=k=>smoothstep(.6,2.5,dot(footprint,abs(k))).oneMinus().toVar();
    const a=vec2(13.3,8.1),b=vec2(-9.4,20.7),wa=weight(a),wb=weight(b),tilt=vec2(0).toVar();
    If(wa.notEqual(0).or(wb.notEqual(0)),()=>{
      const wave=(k,speed,phase,size,w)=>cos(dot(p,k).sub(t.mul(speed)).add(phase)).mul(size).mul(w);
      tilt.assign(vec2(.86,.52).mul(wave(a,2.3,fieldNoise(p.mul(.28)).mul(1.3),.013,wa))
        .add(vec2(-.42,.91).mul(wave(b,3.1,fieldNoise(p.mul(.42)).mul(1.5),.008,wb))).mul(air.mul(.75).add(.25)));
    });
    const normal=normalize(vec3(tilt.x,1,tilt.y)).toVar(),ray=view.negate().reflect(normal).toVar();
    const s=sin(p.x.mul(4.9).add(p.y.mul(3.4)).add(fieldNoise(p.mul(.5)).mul(1.9)));
    const shift=vec2(s.mul(.0011),cos(p.y.mul(8.1).add(p.x.mul(.9)).add(fieldNoise(p.mul(.6)).mul(3))).mul(.00145)).mul(air.add(.18)).add(tilt.mul(.08));
    const day=opt(U,'uDayLight','color',vec3(1));
    // The page's sky runs from its horizon colour to its top colour and stops there; the water seen from above mirrors
    // the sky overhead, so the same run is carried on twice more toward the zenith (top × (top / horizon)²: ours). Those are
    // colours as the screen shows them: SKY brings them to the scene's light, which the picture pass then exposes (ours,
    // by eye: the mirrored sky comes out near the page's own sky colour).
    const low=opt(U,'uSkyHorizon','color',vec3(.96,.86,.74)),top=opt(U,'uSkyTop','color',vec3(.4,.65,.84)),rise=top.div(max(low,vec3(.05))).min(1),high=top.mul(rise).mul(rise);
    // (second round: the pale cream of the page's horizon only at a glancing look, the sky's blue over most of the
    // paddy — the water read grey where half of it was the horizon's cream)
    const sky=mix(mix(low,top,smoothstep(-.05,SKY_RUN[0],ray.y)),high,smoothstep(SKY_RUN[0],SKY_RUN[1],ray.y).mul(SKY_RUN[2])).mul(day).mul(SKY);
    // (what stands beside the paddy only where the fine paint is: from afar the sky alone)
    const beside=vec4(0).toVar();
    If(paddyNear.greaterThan(.01),()=>{beside.assign(mirrored(W,ray,shift));beside.w.mulAssign(paddyNear);});
    const sun=opt(U,'uSunDir','vec3',vec3(-.8,.58,.15));
    // (the town's .025 is of its sun's own strength; the map's sun colour is of the screen's, so the glint stays small)
    const glint=max(dot(normal,normalize(sun.add(view))),0).pow(80).mul(max(dot(normal,sun),0)).mul(.025);
    lit.rgb.assign(mix(output.rgb,mix(sky,beside.rgb,beside.a),paddyMirror).add(opt(U,'uSunColour','color',vec3(1,.95,.84)).mul(day).mul(glint).mul(paddyMirror)));
  });
  return lit;
}
export const paddyMirrorAmount=()=>paddyMirror;
// Snow with a thickness on the paddies (fields.js lays it: each paddy swells into a low pillow, `thick` in its middle and
// `edge` of that along its sides).
export const FIELD_SNOW=Object.freeze({thick:.016,edge:.3});
export const FIELD_SHEET=Object.freeze({pillow:.12,drift:[7,.01],fine:[26,.0016]});
// Light the settled snow as a continuous pillow in world X/Z, not as the faceted ground underneath. Replacing just
// the interpolated snow lift left the slope of every triangle of the draped soil in the result. The vertices still
// carry the snow thickness, including the raised rim. Only the lighting normal changes as snow accumulates.
function fieldSnowWeight(U,season) {
  const weight=live(U,'uSnowLies').mul(season.w).toVar();
  if(SNOW_PARTIAL)If(weight.notEqual(0),()=>{weight.mulAssign(snowCover());});
  return weight;
}
// Normal hooks are installed before Three opens its material stack. Build
// the conditional lift on a local TSL stack when the shader is compiled.
export const paddySnowNormal = (U,season) => Fn(() => {
  const lies=fieldSnowWeight(U,season),lift=float(0).toVar();
  const ground=normalize(dFdx(positionWorld).cross(dFdy(positionWorld))).toVar();
  // (winter redo sketch, ?snowlook) one sheet of snow over the paddies, not a pillow a field: the field's own swell is
  // nearly gone (FIELD_SHEET.pillow of it) and the light follows broad drifts that run on across the bunds, in world
  // space. As the snow on a paved ground takes the ground's normal for the paving's own (niigata-art-lab-seasons
  // study-assets/rules.json 「地面覆雪法线」 Nsnow = normalize(mix(Ndetail, Nground, snowWeight)), 原). The drifts' size
  // and depth are 估 (ours).
  // A snowless neighbour contributes zero lift to the crust derivative, even across a season boundary.
  If(lies.notEqual(0),()=>{
    const tile=attribute('aPaddy','vec4'),S=FIELD_SNOW;
    const round=sin(tile.x.mul(Math.PI)).mul(sin(tile.y.mul(Math.PI))).mul(1-S.edge).add(S.edge).mul(S.thick);
    const sheet=SNOW_LOOK.on?fieldNoise(positionWorld.xz.mul(FIELD_SHEET.drift[0])).sub(.5).mul(FIELD_SHEET.drift[1])
      .add(fieldNoise(positionWorld.xz.mul(FIELD_SHEET.fine[0]).add(5)).sub(.5).mul(FIELD_SHEET.fine[1])):null;
    lift.assign((sheet?round.mul(FIELD_SHEET.pillow).add(sheet):round).mul(lies));
  });
  const P=vec3(positionWorld.x,lift,positionWorld.z);
  const crust=normalize(dFdx(P).cross(dFdy(P))).toVar();
  const up=n=>n.mul(n.y.lessThan(0).select(-1,1));
  const n=normalize(mix(up(ground),up(crust),lies.clamp()));
  return cameraViewMatrix.mul(vec4(n,0)).xyz.normalize();
})();
export const paddyNearAmount=()=>paddyNear;
// (地面线 12-10, ?snowlook) a ridge or track under snow is lit by its face leant FIELD_BURY.soft toward straight up
// (field-policy.js), so it reads as a low rise in the sheet, a little shade on its far side, not a dark line
export const ridgeSnowNormal = (U,season) => Fn(() => {
  const lies=fieldSnowWeight(U,season).clamp();
  const g=normalize(dFdx(positionWorld).cross(dFdy(positionWorld))).toVar(),face=g.mul(g.y.lessThan(0).select(-1,1));
  return cameraViewMatrix.mul(vec4(normalize(mix(face,vec3(0,1,0),lies.mul(FIELD_BURY.soft))),0)).xyz.normalize();
})();

export function fieldFloorNodes(sh,water,level,reach) {
  sh.mapNodes?.('position',U=>{
    const p=world(),w=seasonAt(U,p),height=water?dot(w.xyz,vec3(...level)):float(0);
    positionLocal.y.addAssign(height.sub(fieldMask(U,p.xz,reach).mul(w.w.oneMinus()).oneMinus().mul(.012)));
  });
  sh.mapNodes?.('colour',(U,b)=>{
    const p=world().toVarying().xz,w=seasonAt(U,world()).toVarying();
    if(water){
      // the same water as the paddy's own top carries from further off (map-material-nodes.js fieldNodes)
      const tile=attribute('aPaddy','vec4',vec4(.5,.5,.2,.2)),at=tile.xy.mul(tile.zw);
      const edge=min(min(at.x,tile.z.sub(at.x)),min(at.y,tile.w.sub(at.y)));
      const {colour,mirror}=paddyGround(U,{p,edge,rows:null,season:w,sheet:true});
      diffuseColor.rgb.assign(colour);paddyMirror.assign(mirror.mul(w.w.oneMinus()));paddyNear.assign(1);
    }else{
      const crack=fieldNoise(p.mul(520).add(7)),wet=vec3(.1,.08,.055),dry=vec3(.29,.22,.13).mul(smoothstep(.47,.5,crack).mul(smoothstep(.5,.53,crack).oneMinus()).mul(-.25).add(1));
      const drained=w.z.mul(smoothstep(.15,.6,attribute('color','vec3').r));
      diffuseColor.rgb.assign(mix(wet,mix(wet.mul(1.3),dry,smoothstep(.15,.6,attribute('color','vec3').r)),w.z)
        .mul(fieldNoise(p.mul(900)).mul(.3).add(fieldNoise(p.mul(2600)).mul(.16)).add(.78)));
      b.material.roughnessNode=mix(.45,.95,drained);
    }
  });
  if(water)sh.mapNodes?.('light',(U,output)=>paddyLight(U,output));
}
export function fieldRackNodes(sh,reach) {
  sh.mapNodes?.('position',(U,b)=>{
    const root=modelWorldMatrix.mul(mapInstanceMatrix(b).element(3)).xyz;
    positionLocal.mulAssign(smoothstep(.45,.8,seasonAt(U,root).z).mul(step(.03,fieldMask(U,root.xz,reach))));
  });
}

function cropState(U,b,reach) {
  const matrix=mapInstanceMatrix(b),root=modelWorldMatrix.mul(matrix.element(3)).xyz;
  const rice=attribute('aRice','vec3'),own=rice.y,state=floor(rice.z.add(.01)),w=seasonAt(U,root).toVar();
  const h=uv().y,dry=state.equal(1).or(state.equal(6)),cut=state.equal(2).select(w.z,0);
  const weed=state.equal(3),bund=state.equal(4),lily=state.equal(5),soba=state.equal(6);
  // rice proper (standing or reaped): the town's plant, its heights and its colours
  const paddy=state.equal(0).or(state.equal(2));
  // (a tint not yet planted in spring: PLANTED)
  const sown=paddy.and(rice.x.lessThan(PLANTED.indexOf(1)-.5)).select(w.x.oneMinus(),1);
  let grown=dot(w,dry.select(vec4(.55,1,.8,0),vec4(...TOWN.grown,0))).mul(fract(rice.z.add(.01)).sub(.25).mul(.9).add(1));
  grown=weed.select(dot(w,vec4(.7,1.25,1.2,0)).mul(own.add(.5)),mix(grown,TOWN.stubble,cut).mul(sown));
  grown=bund.select(dot(w,vec4(.8,1.1,1,0)).mul(own.mul(.8).add(.55)).add(w.w.mul(step(.86,own)).mul(1.3)),grown);
  grown=lily.select(smoothstep(.5,.9,w.z),grown).toVar();
  const thin=smoothstep(reach[0]*.45,reach[0]*.9,root.xz.distance(live(U,'uFieldNear','vec4').xy));
  const show=fract(own.mul(17.31)).lessThan(thin.mul(.5)).select(0,fieldMask(U,root.xz,reach));
  const hang=dry.or(weed).or(bund).or(lily).select(0,w.z.mul(cut.oneMinus()));
  return {matrix,root,rice,own,w,h,dry,cut,weed,bund,lily,soba,paddy,grown,thin,show,hang};
}
export function cropNodes(sh,reach,count) {
  sh.mapNodes?.('position',(U,b)=>{
    const {matrix,root,own,w,h,dry,cut,paddy,grown,thin,show,hang}=cropState(U,b,reach);
    const open=smoothstep(.15,.9,grown),alive=grown.mul(show).greaterThanEqual(.03).select(1,0);
    // a seedling's leaves reach .065 m where the summer's reach .245 m, and it has four of the seven (uv.x: which leaf)
    positionLocal.xz.mulAssign(thin.mul(.45).add(1).mul(mix(mix(paddy.select(.065/.245,.6),1,open),.8,cut)).mul(h.mul(hang).mul(.6).add(1)));
    positionLocal.y.mulAssign(grown.mul(show).mul(h.mul(hang).mul(-.25).add(1)));
    const breeze=fieldWind(U,root.xz).mul(own.add(.5)).mul(.3)
      .add(live(U,'uWind').mul(.12).mul(sin(live(U,'uWindT').mul(own.mul(2.6).add(2.2)).add(fract(own.mul(7.1)).mul(6.283)))));
    const push=live(U,'uWindDir','vec2').mul(breeze).mul(h.mul(h)).mul(dry.select(.4,1)).mul(grown).mul(.0064);
    // Undo the instance's horizontal rotation/scale: the bend is in map wind direction.
    const x=matrix.element(0).xz,z=matrix.element(2).xz;
    positionLocal.xz.addAssign(vec2(dot(push,x).div(max(dot(x,x),1e-10)),dot(push,z).div(max(dot(z,z),1e-10))));
    positionLocal.mulAssign(alive.mul(paddy.and(uv().x.greaterThan(.5)).select(w.x.oneMinus(),1)));
  });
  sh.mapNodes?.('colour',(U,b)=>{
    const tint=Fn(()=>{
      const {root,rice,own,w,h,dry,cut,weed,bund,lily,soba,paddy}=cropState(U,b,reach);
      // the plot's own shade (fieldShade), each plant a little its own, lighter where the gust has it (verge.mjs riceMaterial)
      let shade=float(fieldShade(0));
      for(let i=1;i<count;i++)shade=rice.x.greaterThanEqual(i-.5).select(fieldShade(i),shade);
      const gust=max(fieldWind(U,root.xz),0).mul(dot(w.xyz,vec3(.025,.13,.13))).mul(h);
      let c=riceColour(w,h,cut).mul(shade).mul(own.mul(.14).add(.88).add(gust));
      const leafy=mix(vec3(.33,.56,.25),vec3(.47,.63,.27),own).mul(mix(vec3(1),vec3(1.12,1,.72),w.z.mul(.6)));
      c=dry.select(leafy,c);
      c=mix(c,mix(vec3(.3,.08,.06),vec3(.85,.85,.74),smoothstep(.5,.85,h)),soba.select(w.z,0));
      const weeds=mix(mix(vec3(.07,.27,.03),vec3(.21,.42,.05),own),vec3(.50,.35,.11).mul(own.mul(.4).add(.8)),w.z.mul(.8));
      const turf=mix(mix(vec3(.08,.25,.03),vec3(.25,.42,.07),own),vec3(.45,.34,.11),w.z.mul(fract(own.mul(3.7)).mul(.65).add(.25)).add(w.w).clamp());
      // (everything but the rice keeps the dark foot and light tip the old clump carried in its vertex colours)
      // (the dry fields' leafy clump still has them; the rice's own geometry is white)
      const foot=mix(.62,1.05,smoothstep(0,.8,h)),dark=h.pow(.8).mul(.7).add(.4);
      c=paddy.select(c,bund.select(turf.mul(dark),weed.select(weeds.mul(dark),c)).mul(foot));
      return lily.select(mix(vec3(.1,.3,.05),vec3(.62,.03,.02),smoothstep(.5,.75,h)).mul(dark),c);
    })().toVarying();
    diffuseColor.rgb.assign(tint.mul(attribute('color','vec3')));
  });
}
// The rice between the close view's own plants and the distance where a row is no wider than a couple of pixels
// (fields.js `plants`): the paddy's top drawn again in `layers` slices one above the other, each slice only where a
// leaf of the town's plant passes at that height (paddy-draw.mjs plantProto: seven leaves a golden angle apart, four on a
// seedling, each leaning out by bend·t², widest at .6 of its length; sites(): rows .30 m apart, a hill every .18 m).
export function layeredRiceNodes(sh,up,plants,reach,{planted=1,shade=1,instances=0}={}) {
  const layer=instances?float(instanceIndex).add(1).div(instances):float(up);
  sh.mapNodes?.('position',U=>{
    const p=world(),grown=dot(seasonAt(U,p),vec4(...TOWN.grown,0));
    positionLocal.y.addAssign(grown.mul(instances?layer.mul(plants.tall):plants.tall*up));
  });
  sh.mapNodes?.('colour',U=>{
    const p=world().toVarying().xz,season=seasonAt(U,world()).toVarying(),mask=fieldMask(U,p,reach).toVar();
    const sum=season.x.add(season.y).add(season.z).toVar();
    const tile=attribute('aPaddy','vec4'),seed=attribute('aPlant','vec2',vec2(0));
    const turned=seed.x.greaterThanEqual(100),coords=turned.select(vec2(seed.y,seed.x.sub(100)),seed).toVar();
    // none: not a paddy's top, under the close view's own plants, no crop, or (below) too far to tell a row
    let none=sum.lessThan(.04).or(mask.greaterThan(.97)).or(normalGeometry.y.lessThan(.5))
      .or(attribute('aSnowLift','float').lessThan(.0005)).or(tile.w.greaterThanEqual(.5)).or(fwidth(coords.x).greaterThanEqual(.4*TOWN.row));
    if(!planted)none=none.or(season.x.greaterThan(.5));
    none.discard();
    // the paddy's own number (fields.js): reaped early, its stubble stands in autumn
    const number=fract(seed.y.sub(tile.y.mul(tile.w))),cut=number.greaterThanEqual(TOWN.fallow).and(number.lessThan(cutLimitNode(positionWorld.xz,TOWN.fallow,TOWN.cut))).select(season.z,0).toVar(); // (season-life.js harvest)
    const row=coords.div(vec2(TOWN.row,TOWN.along)).toVar(),home=floor(row),size=vec2(TOWN.row,TOWN.along);
    // gone where a row is narrower than a few pixels: the paddy's own stripes carry on from there (paddyGround)
    const grain=max(fwidth(row.x),1e-4),far=smoothstep(.22,.4,grain);
    const pixel=max(fwidth(p).x,fwidth(p).y).toVar();
    const gust=fieldWind(U,p).toVar();
    // this slice's height in the summer's plant, and the plant's shape for the season (m → map: TOWN.metre)
    const tall=mix(dot(season.xyz,vec3(...TOWN.grown)).div(max(sum,.001)),TOWN.stubble,cut).toVar();
    const reachOut=mix(dot(season.xyz,vec3(.065,.245,.28)).div(max(sum,.001)),.018,cut).mul(TOWN.metre).toVar();
    const wide=mix(dot(season.xyz,vec3(.0078,.051,.043)).div(max(sum,.001)),.015,cut).mul(TOWN.metre).toVar();
    const leaves=mix(mix(float(7),4,season.x.div(max(sum,.001))),6,cut);
    const lean=mix(dot(season.xyz,vec3(.012,.104,.104)).div(max(sum,.001)),.002,cut).mul(TOWN.metre);
    const odd=float(-1).toVar(),at=float(0).toVar();
    // (a discarded pixel still runs to the end: the search for a leaf is skipped outright where there is none)
    If(none.not(),()=>{
    Loop({start:-1,end:1,condition:'<='},{start:-1,end:1,condition:'<='},({i,j})=>{
      const cell=home.add(vec2(i,j));
      const own=fract(sin(vec3(dot(cell,vec2(12.9898,78.233)),dot(cell,vec2(39.346,11.135)),dot(cell,vec2(73.156,52.235)))).mul(43758.5453)).toVar();
      // up the plant, 0 … 1: each stands .88 … 1 of the height, a few are missing
      const tip=(instances?layer.toVarying():layer).div(tall.div(dot(season.xyz,vec3(...TOWN.grown)).div(max(sum,.001))).mul(own.z.mul(.12).add(.88))).toVar();
      If(fract(own.x.mul(7.13).add(own.y.mul(3.71))).greaterThanEqual(.03).and(tip.lessThanEqual(1)),()=>{
        // (a hill stands .045 m off its place along the row and a little off the row; the gust bends them together)
        const root=cell.add(.5).add(own.xy.sub(.5).mul(vec2(.1,.35))).mul(size)
          .add(live(U,'uWindDir','vec2').mul(gust.add(.23)).mul(lean).mul(tip).mul(tip)).toVar();
        const half=max(tip.lessThan(.6).select(tip.div(.6).mul(.1).add(.5),tip.oneMinus().div(.4).mul(.6)).mul(wide),pixel.mul(.6)).mul(far.oneMinus());
        Loop({name:'bladeIndex',start:0,end:7},({bladeIndex})=>{
          const turn=float(bladeIndex).mul(2.399).add(.29).add(own.x.mul(6.283));
          If(float(bladeIndex).lessThan(leaves).and(row.mul(size).sub(root).sub(vec2(cos(turn),sin(turn)).mul(reachOut).mul(tip).mul(tip)).length().lessThan(half)),()=>{
            odd.assign(own.x);at.assign(tip);
          });
        });
      });
    });
    });
    odd.lessThan(0).discard();
    const light=max(gust,0).mul(dot(season.xyz,vec3(.025,.13,.13))).mul(at);
    diffuseColor.rgb.assign(riceColour(season,at,cut).mul(shade).mul(odd.mul(.14).add(.88).add(light)));
  });
}
