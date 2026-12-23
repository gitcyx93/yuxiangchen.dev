import { captureFieldMirror } from './field-mirror.js';
import { CustomToneMapping, DepthTexture, HalfFloatType, UnsignedByteType, LinearSRGBColorSpace, NoToneMapping, RedFormat, RenderTarget, REVISION, SRGBColorSpace, Vector2 } from 'three';
import { Fn, If, Loop, cos, dot, float, fract, max, min, mix, neutralToneMapping, outputStruct, perspectiveDepthToViewZ, sin, smoothstep, sqrt, texture, uniform, vec2, vec3, vec4 } from 'three/tsl';
import { applyGroundColour, depthTexelCentre, groundOcclusion, groundUniforms,resolveQuarterSky,skyQuarterPass } from './ground-post-nodes.js';
import { LOOK_COST,fractionSize } from './look-cost.js';
import { encodeMapColour, MapColourPass, tintPremultiplied } from './map-post-nodes.js';
import { ART } from './art.js';
import { FilmPass, LENS, lensBand, liteToneMapping } from './cozy-lens.js';
import { sharpFootprint } from './lens-footprint.js';
import { updateGroundUniforms } from './near-light.js';
import { resizePostTarget } from './post-target-size.js';
import { fxaa } from './fxaa-node.js';
import { NativePostBloom } from './native-post-bloom.js';
import { renderNativeMapScene } from './native-map/index.js';

const target = (name, options) => {
  const rt = new RenderTarget(1,1,{type:HalfFloatType,depthBuffer:false,...options});
  rt.texture.name = name;
  return rt;
};
const clean = c => c.equal(c).all().select(c.clamp(0,48),vec4(0));
const FUSE_GROUND_LENS = new URLSearchParams(globalThis.location?.search).get('groundlensmrt') !== '0';
// The sky's share under things (ground-post-nodes.js skyCover) on a quarter-size grid, rebuilt per pixel with depth- and
// facing-aware weights (resolveQuarterSky): from afar always; close up too by default (owner looked and chose it, 2026-12-17); ?nearsky=full brings the full-size near sky back
// (12-16: close up a crown in front of a wall comes out a little lighter, side by side at full size).
export const POST_LOOK = { nearSkyQuarter: new URLSearchParams(globalThis.location?.search).get('nearsky') !== 'full',
  // (the picture's depth read again by the grade only to keep the ground's darkening off the sky: the ground pass has
  // already written none there; true brings the read back, for comparing)
  groundDepthGate: false };

import { QUALITY_BUILD, liveOcclusion, liveAA, liveDof, liveBloom } from './quality.js';

// r186 draws lite day into a single-sample HDR target. The lens needs 4x MSAA,
// so its context and pipelines must stay separate. Only borrow unchanged map
// mesh shaders for this first draw, with independent cache lifetimes and bindings.
function renderFirstLiteLens(renderer,scene,camera,src) {
  const day = renderer._frameBufferTargets?.get(renderer._canvasTarget);
  if (REVISION !== '186' || !renderer.backend?.isWebGPUBackend || src.samples !== 4 || day?.samples !== 0 ||
      day.texture.type !== src.texture.type || day.texture.format !== src.texture.format || !day.depthBuffer ||
      scene.overrideMaterial || renderer.getMRT() || renderer.getOutputRenderTarget()) return renderer.render(scene,camera);
  const context = renderer._renderContexts.get(day);
  if (context.renderTarget !== day) return renderer.render(scene,camera);
  const draws = renderer._objects.getChainMap(null);
  const nodes = renderer._nodes, stock = nodes.getForRender;
  function reuse(ro) {
    if (ro.scene !== scene || ro.camera !== camera || ro.context.renderTarget !== src ||
        !ro.object.isMesh || ro.object.material !== ro.material || ro.material.isLine2NodeMaterial ||
        ro.clippingContextCacheKey || nodes.get(ro).nodeBuilderState) return;
    const key = nodes.getForRenderCacheKey(ro);
    if (nodes.nodeBuilderCache.has(key)) return;
    const prior = draws.get([ro.object,ro.material,context,ro.lightsNode]);
    // Some map materials write nodes back to the source on first conversion.
    // Recheck the full day key even if the material version did not change.
    if (prior?.scene !== scene || prior.camera !== camera || prior.geometry !== ro.geometry ||
        prior.version !== ro.material.version || prior.clippingContextCacheKey ||
        prior.initialNodesCacheKey !== ro.initialNodesCacheKey || prior.initialCacheKey !== prior.getCacheKey()) return;
    const state = nodes.get(prior).nodeBuilderState;
    // A terrain node can replace its nearest-filtered placeholder without changing
    // the material key. Its day shader still uses textureLoad instead of a sampler.
    if (!state || state.bindings.some(group => group.bindings.some(b => b.textureNode && b.texture !== b.textureNode.value))) return;
    nodes.nodeBuilderCache.set(key,Object.assign(Object.create(Object.getPrototypeOf(state)),state,{usedTimes:0}));
  }
  nodes.getForRender = function(ro,async=false) {
    if (!async) reuse(ro);
    return stock.apply(this,arguments);
  };
  try { renderer.render(scene,camera); }
  finally { nodes.getForRender = stock; }
}

export class FastMapPost {
  constructor({quarterBloom = false,samples = QUALITY_BUILD.aaSamples,fromLiteDay = false,clearForeground} = {}) {
    this.clearForeground = clearForeground;
    this.quarterBloom = quarterBloom;
    this.fromLiteDay = fromLiteDay;
    this.size = new Vector2();
    this.sceneTarget = new RenderTarget(1,1,{type:HalfFloatType,samples,depthTexture:new DepthTexture(1,1)});
    this.sceneTarget.texture.name = '地图场景';
    this.groundTarget = target('地图接地遮蔽（半分辨率）',{format:RedFormat});
    this.blurTarget = target('地图景深（半分辨率）');
    this.overlay = target('地图转场成片');
    this.bloom = new NativePostBloom();
    this.lastFrame = null;

    const g = this.groundU = groundUniforms();
    const u = this.lensU = {near:uniform(.1),far:uniform(100),focus:uniform(1),band:uniform(new Vector2(1,1)),
      aperture:uniform(0),maxRadius:uniform(1),pixel:uniform(new Vector2(1,1))};
    const enabled = this.enabled = {ground:uniform(0),blur:uniform(0),deferred:uniform(0),bloom:uniform(0),night:uniform(0),gate:uniform(0)};
    const groundOutput = this.groundOutput = texture(this.groundTarget.texture);
    const blurOutput = this.blurOutput = texture(this.blurTarget.texture);
    const depth = st => texture(this.sceneTarget.depthTexture,st);
    const coc = d => {
      const z = perspectiveDepthToViewZ(d,u.near,u.far).negate().toVar();
      const behind = z.greaterThan(u.focus);
      const k = float(1).sub(u.focus.mul(behind.select(u.band.y,u.band.x)).div(z));
      return behind.select(k.max(0),k.min(0)).mul(u.aperture).mul(3.4).clamp(-1,1).mul(u.maxRadius);
    };

    const estimateGround = (st, d, centreDepth, resolveSky=null) => { // (resolveSky.corners: it brings the corners' darkening too)
      const dark = float(0).toVar(), stored = centreDepth.toVar();
      If(stored.lessThan(1), () => { dark.assign(groundOcclusion(d,st,g,resolveSky,stored,!!resolveSky?.corners)); });
      return vec4(dark,0,0,1);
    };
    // The occlusion target is half size: its centres fall on full-size depth
    // texel edges. Read and rebuild at one full-size texel (ground-post-nodes.js).
    this.makeGround = (resolveSky=null)=>new MapColourPass(({tDiffuse}) => {
      const st=depthTexelCentre(tDiffuse.uvNode,g.uPx),d=depth(st);
      return estimateGround(st,d,d.r,resolveSky);
    },g);

    const gatherBlur = (tDiffuse, st, d, centreDepth) => {
      const centre = coc(centreDepth).toVar();
      const c = clean(tDiffuse.toVar()).toVar();
      const out = c.toVar();
      If(centre.abs().greaterThan(.65), () => {
        const sum = c.toVar(), weight = float(1).toVar();
        const pixel = vec2(st.x,st.y.oneMinus()).div(u.pixel).mul(.5);
        const angle = fract(fract(dot(pixel,vec2(.06711056,.00583715))).mul(52.9829189)).mul(Math.PI*2);
        Loop(12, ({i}) => {
          const fi = float(i).add(.5), radius = sqrt(fi.div(12)).mul(centre.abs());
          const a = fi.mul(2.39996323).add(angle);
          const point = st.add(vec2(cos(a),sin(a).negate()).mul(radius).mul(u.pixel));
          const ks = coc(d.sample(point).r);
          const spread = ks.greaterThan(centre).select(min(ks.abs(),centre.abs().mul(2)),ks.abs());
          // clean() bounds the colour and luminance, so a zero footprint
          // contributes exactly zero to both sums regardless of the HDR texel.
          const footprint = smoothstep(radius.sub(1),radius.add(1),spread).toVar();
          If(footprint.notEqual(0), () => {
            const sample = clean(tDiffuse.sample(point).level(0).toVar()).toVar();
            const w = footprint.mul(dot(sample.rgb,vec3(.18)).add(1));
            sum.addAssign(sample.mul(w)); weight.addAssign(w);
          });
        });
        out.assign(sum.div(weight));
      });
      return out;
    };
    this.blur = new MapColourPass(({tDiffuse}) => {
      const st=tDiffuse.uvNode,d=depth(st);
      return gatherBlur(tDiffuse,st,d,d.r);
    },u);
    this.makeGroundLens = (resolveSky=null) => {
      const pass=new MapColourPass(({tDiffuse})=>tDiffuse,{});
      const {tDiffuse}=pass.uniforms;
      // The blur keeps the pass's own UV; the occlusion reads at a full-size depth texel.
      const st=tDiffuse.uvNode,d=depth(st),centreDepth=d.r;
      const groundAt=depthTexelCentre(st,g.uPx),groundDepth=depth(groundAt);
      pass.material.fragmentNode=outputStruct(
        Fn(()=>estimateGround(groundAt,groundDepth,groundDepth.r,resolveSky))(),
        Fn(()=>gatherBlur(tDiffuse,st,d,centreDepth))()
      );
      return pass;
    };

    const source = (c, st) => {
      const result = c.toVar();
      // Without the blur the ground needs no depth here: its pass wrote no darkening where there is no ground.
      If(enabled.blur.add(enabled.gate).greaterThan(0), () => {
        const stored = depth(st).r.toVar();
        If(enabled.blur.greaterThan(0), () => {
          // Single-level render targets: explicit LOD keeps filtering valid
          // inside per-pixel branches without requiring implicit derivatives.
          const amount = smoothstep(.65,2.5,coc(stored).abs()).toVar();
          If(amount.notEqual(0), () => {
            // A tall model or a moving prop can enter the foreground above
            // the terrain envelope. Never replace its blur with sharp colour:
            // only these outlier pixels run the gather locally, at real depth.
            If(enabled.deferred.greaterThan(0), () => {
              result.assign(mix(result,gatherBlur(c,st,depth(st),stored),amount));
            }).Else(() => {
              result.assign(mix(result,blurOutput.sample(st).level(0),amount));
            });
          });
        });
        If(enabled.ground.greaterThan(0), () => {
          const dark = float(0).toVar();
          If(stored.lessThan(1), () => { dark.assign(groundOutput.sample(st).level(0).r); });
          result.assign(applyGroundColour(result,dark,g));
        });
      }).ElseIf(enabled.ground.greaterThan(0), () => {
        result.assign(applyGroundColour(result,groundOutput.sample(st).level(0).r,g));
      });
      If(enabled.bloom.greaterThan(0), () => { result.assign(this.bloom.composite(result,st)); });
      return result;
    };
    const night = c => {
      If(enabled.night.greaterThan(0), () => { c.assign(tintPremultiplied(c,enabled.night)); });
      return c;
    };
    this.film = new FilmPass({source, finish:night});
    const tone = map => new MapColourPass(({tDiffuse,exposure,encoding}) => {
      const c = night(source(tDiffuse,tDiffuse.uvNode));
      const straight = c.rgb.div(max(c.a,.0001));
      return encodeMapColour(vec4(map(straight,exposure).mul(c.a),c.a),encoding);
    },{exposure:uniform(1),encoding:uniform(0,'float')});
    this.custom = tone(liteToneMapping);
    this.neutral = tone(neutralToneMapping);
  }

  // byNormal: the close view's resolve, which also keeps to texels facing the same way (ground-post-nodes.js); its grid
  // holds the corners' darkening as well, from more taps
  quarterSky(byNormal=false) {
    if(!this.skyTarget){
      const g=this.groundU;
      this.skyTarget=target('地图天光（1/4 边长）');
      this.sky=[false,true].map(corners=>skyQuarterPass(this.sceneTarget.depthTexture,g,corners));
      this.skySize=uniform(new Vector2(1,1));this.skyReady=uniform(0);
    }
    const resolve=(st,P,n,at=null)=>resolveQuarterSky(this.skyTarget.texture,this.skySize,this.skyReady,st,P,n,this.groundU,byNormal,at);
    resolve.corners=byNormal;
    return resolve;
  }
  renderQuarterSky(renderer,src,w,h,corners=false) {
    this.skyReady.value=+(this.groundU.uSky.value>0||corners&&this.groundU.uAo.value>0);
    if(!this.skyReady.value)return;
    const sw=fractionSize(w,4),sh=fractionSize(h,4);
    resizePostTarget(this.skyTarget,sw,sh);
    if(this.skySize.value.x!==sw||this.skySize.value.y!==sh)this.skySize.value.set(sw,sh);
    this.sky[+corners].render(renderer,this.skyTarget,src);
  }
  activeGround(wide=false,near=false) {
    if(!wide&&!LOOK_COST.skyQuarter)return this.ground??=this.makeGround();
    if(near)return this.groundNear??=this.makeGround(this.quarterSky(true));
    return this.groundQuarter??=this.makeGround(this.quarterSky());
  }

  render(renderer,scene,camera,grade,grounding,layered,offscreen,bloomState,nativeLight=null) {
    const first = this.lastFrame === null;
    const now = performance.now(), delta = first ? 0 : (now-this.lastFrame)/1000;
    this.lastFrame = now;
    renderer.getDrawingBufferSize(this.size);
    const {x:w,y:h} = this.size;
    const src = this.sceneTarget;
    resizePostTarget(src,w,h);
    const prev = renderer.getRenderTarget(), curve = renderer.toneMapping, space = renderer.outputColorSpace;
    const ao=liveOcclusion(),grounded=grounding>.002&&ao>0,lens=LENS.amount>.002||grounding>.002;
    this.report={ao:grounded?ao:0,aoSize:grounded?[Math.ceil(w*ao),Math.ceil(h*ao)]:null};
    // Fade before retiring the blur pass. From the plain a far bank and a village lane
    // should both stay legible. Keep the light on the windows at dusk, not on white roofs at noon.
    const focus = ART.model ? Math.max(0,Math.min(1,(19-LENS.focus)/11)) : 1;
    const blur = !!liveDof() && LENS.amount > .002 && LENS.aperture * focus > 0;
    const night = (lens || grade >= .002) ? grade : 0;
    const emission = (lens && bloomState.enabled && LENS.bloom > 0) ? bloomState.strength : night * .015;
    const bloom = !liveBloom()?0:emission * (ART.model ? Math.min(1,night*2) : 1);
    const aa=liveAA()==='fxaa'&&(offscreen||space===SRGBColorSpace);
    Object.assign(this.report,{dof:blur,bloom:bloom>0,aa:aa?'fxaa':src.samples});
    // The quarter sky: on the big screens the model look is drawn for (the far view's broad pools; close up the
    // same, POST_LOOK.nearSkyQuarter). Not tied to the AA: turning the AA off must not bring the full-size sky back.
    const big=ART.model && w>=4096 && !offscreen && !layered, far=!blur && LENS.focus>=19;
    const quarter=big && (far || POST_LOOK.nearSkyQuarter);
    const mrt = FUSE_GROUND_LENS && grounded && ao===.5 && blur && !layered && !offscreen && !LOOK_COST.skyQuarter && !!renderer.backend?.isWebGPUBackend;
    this.enabled.ground.value = +grounded; this.enabled.blur.value = +blur;
    this.enabled.night.value = night; this.enabled.bloom.value = +(bloom > 0); this.enabled.gate.value = +POST_LOOK.groundDepthGate;
    try {
      renderer.setRenderTarget(src);
      // A normal Three render clears both attachments through the pass load
      // ops. A standalone clear would submit another pass (and resolve MSAA).
      // Custom layered draws and partial/manual clears still need a clean target.
      if(layered||!renderer.autoClear||!renderer.autoClearColor||!renderer.autoClearDepth||
        (src.stencilBuffer&&!renderer.autoClearStencil)||renderer.getScissorTest?.())renderer.clear();
      if (layered) layered(renderer,scene,camera);
      else if(nativeLight&&!offscreen) renderNativeMapScene(renderer,scene,camera,src,nativeLight,
        {time:now*.001,night:nativeLight.night,snow:nativeLight.snow,exposure:renderer.toneMappingExposure,
          season:nativeLight.season,snowLies:nativeLight.snowLies,snowLine:nativeLight.snowLine,
          snowSlide:nativeLight.snowSlide,distance:nativeLight.distance,
          foliageDay:nativeLight.foliageDay,direct:nativeLight.direct},()=>renderer.render(scene,camera));
      else if (first && this.fromLiteDay) renderFirstLiteLens(renderer,scene,camera,src);
      else renderer.render(scene,camera);
      captureFieldMirror(renderer,src,camera);
      // Use this draw's camera, after Three updated the matrices. Retire
      // only the extra attachment, not the lens or the half-size AO path.
      const aperture=LENS.aperture*LENS.amount*focus,band=blur&&lensBand();
      if(mrt&&this.clearForeground&&this.sea?.parent!==scene)this.sea=scene.children.find(o=>o.name==='ocean');
      const lazyBlur = mrt && ART.model && !!this.clearForeground && this.sea?.parent===scene &&
        sharpFootprint(camera,LENS.focus,band,aperture,h,this.sea,this.clearForeground);
      const fused=mrt&&!lazyBlur;
      this.enabled.deferred.value=+!!lazyBlur;
      this.report.dofAttachment=blur&&!lazyBlur;
      renderer.toneMapping = NoToneMapping; renderer.outputColorSpace = LinearSRGBColorSpace;
      if (grounded) {
        updateGroundUniforms(this.groundU);
        this.groundU.uPx.value.set(1/w,1/h);
        if(!fused){
          // At regional zoom the sky term spans a broad pool. Its depth-aware
          // reconstruction falls back to the original rays at discontinuities.
          // Keep contact, ambient occlusion, scene and AA at their usual sizes.
          const ground=this.activeGround(quarter,quarter&&!far);
          if(ground===this.groundQuarter||ground===this.groundNear)this.renderQuarterSky(renderer,src,w,h,ground===this.groundNear);
          resizePostTarget(this.groundTarget,...this.report.aoSize);
          ground.render(renderer,this.groundTarget,src);
        }
      }
      if (blur) {
        const u = this.lensU;
        u.near.value=camera.near; u.far.value=camera.far; u.focus.value=LENS.focus; u.band.value.set(...band);
        u.maxRadius.value=h*.017; u.aperture.value=aperture; u.pixel.value.set(1/w,1/h);
        if(!mrt){
          resizePostTarget(this.blurTarget,Math.ceil(w/2),Math.ceil(h/2));
          this.blur.render(renderer,this.blurTarget,src);
        }
      }
      if(fused){
        if(!this.groundLensTarget){
          this.groundLensTarget=target('地图接地与景深（半分辨率）',{count:2});
          this.groundLensTarget.textures[0].format=RedFormat;
          this.groundLensTarget.textures[1].name='地图接地与景深 / 景深';
        }
        const lensPass=quarter?(this.groundLensQuarter??=this.makeGroundLens(this.quarterSky(true))):(this.groundLens??=this.makeGroundLens());
        if(quarter)this.renderQuarterSky(renderer,src,w,h,true);
        resizePostTarget(this.groundLensTarget,Math.ceil(w/2),Math.ceil(h/2));
        lensPass.render(renderer,this.groundLensTarget,src);
      }
      this.groundOutput.value=fused?this.groundLensTarget.textures[0]:this.groundTarget.texture;
      this.blurOutput.value=fused?this.groundLensTarget.textures[1]:this.blurTarget.texture;
      if (bloom > 0) this.bloom.dispatch(renderer,src.texture,w,h,LENS.bloomThreshold,bloom,this.quarterBloom);

      // Explicitly encode the normal sRGB canvas (and overlay), otherwise r186
      // adds its own fullscreen output pass. Custom output colour spaces still
      // go through Three's transfer path.
      const encoding = offscreen || space === SRGBColorSpace ? 2 : 0;
      if (!offscreen && !encoding) renderer.outputColorSpace = space;
      if (offscreen) resizePostTarget(this.overlay,w,h);
      const tail = lens ? this.film : curve === CustomToneMapping ? this.custom : this.neutral;
      if (lens) {
        tail.exposure = renderer.toneMappingExposure;
        tail.outputEncoding = encoding;
      } else {
        tail.uniforms.exposure.value = renderer.toneMappingExposure;
        tail.uniforms.encoding.value = encoding;
      }
      tail.renderToScreen = !offscreen&&!aa;
      if(aa){
        // The film pass has already tone-mapped to the display gamut. Keep HDR
        // until then; the final AA reads the same eight bits as the canvas.
        this.fxaaInput??=target('地图 FXAA 输入（显示色）',{type:ART.model && !offscreen ? UnsignedByteType : HalfFloatType});
        this.fxaa??=new MapColourPass(({tDiffuse})=>fxaa(tDiffuse),{});
        resizePostTarget(this.fxaaInput,w,h);
        tail.render(renderer,this.fxaaInput,src,delta);
        this.fxaa.renderToScreen=!offscreen;
        this.fxaa.render(renderer,this.overlay,this.fxaaInput,delta);
      }else tail.render(renderer,this.overlay,src,delta);
      return offscreen ? this.overlay.texture : null;
    } finally {
      renderer.setRenderTarget(prev); renderer.toneMapping = curve; renderer.outputColorSpace = space;
    }
  }

  dispose() {
    for (const item of [this.sceneTarget,this.groundTarget,this.blurTarget,this.overlay,this.ground,this.groundQuarter,this.blur,this.bloom,this.film,this.custom,this.neutral,...this.sky??[],this.skyTarget,this.fxaa,this.fxaaInput,this.groundLens,this.groundLensQuarter,this.groundNear,this.groundLensTarget]) item?.dispose();
  }
}
