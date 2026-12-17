import { captureFieldMirror } from './field-mirror.js';
import { groundColourPass } from './ground-post-nodes.js';
import { updateGroundUniforms } from './near-light.js';
import { CustomToneMapping, DepthTexture, HalfFloatType, LinearSRGBColorSpace, NoToneMapping, RenderTarget, Vector2 } from 'three';
import { Loop, cos, dot, float, fract, max, min, mix, neutralToneMapping, perspectiveDepthToViewZ, sin, smoothstep, sqrt, texture, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import BloomNode from 'three/addons/tsl/display/BloomNode.js';
import { encodeMapColour, MapColourPass, nightColourPass } from './map-post-nodes.js';
import { nativePostPlan } from './map-post-policy.js';
import { FilmPass, LENS, lensBand, liteToneMapping } from './cozy-lens.js';

const QUARTER_BLOOM = new URLSearchParams(globalThis.location?.search || '').get('streetbloom') === 'quarter';

// r186's two bloom implementations have the same filter, but not the same
// pyramid rounding. Match UnrealBloomPass (and its optional quarter variant).
class MapBloomNode extends BloomNode {
  setSize(width, height) {
    let w=Math.round((QUARTER_BLOOM ? Math.max(2,width/2) : width)/2);
    let h=Math.round((QUARTER_BLOOM ? Math.max(2,height/2) : height)/2);
    this._renderTargetBright.setSize(w,h);
    for(let i=0;i<this._nMips;i++){
      this._renderTargetsHorizontal[i].setSize(w,h);
      this._renderTargetsVertical[i].setSize(w,h);
      this._separableBlurMaterials[i].invSize.value.set(1/w,1/h);
      w=Math.round(w/2); h=Math.round(h/2);
    }
  }
  _getSeparableBlurMaterial(context, radius) {
    return super._getSeparableBlurMaterial(context, QUARTER_BLOOM ? radius/2 : radius);
  }
}

// The street renderer may clear depth and change the camera range between layers.
// Capture its completed depth texture before applying screen-space effects.
import { QUALITY_BUILD, liveOcclusion, liveDof } from './quality.js';

export class NativeMapPost {
  constructor() {
    const image = () => new RenderTarget(1,1,{ type: HalfFloatType, depthBuffer: false });
    this.sceneTarget = new RenderTarget(1,1,{ type: HalfFloatType, samples: QUALITY_BUILD.aaSamples, depthTexture: new DepthTexture(1,1) });
    this.ground = groundColourPass(this.sceneTarget.depthTexture);
    this.work = [image(),image()]; this.size = new Vector2();
    this.night = nightColourPass(); this.film = new FilmPass(); this.lastFrame = null;
    const tonePass = map => new MapColourPass(({tDiffuse,exposure,encoding})=>{
      const a=tDiffuse.a, straight=tDiffuse.rgb.div(max(a,.0001));
      return encodeMapColour(vec4(map(straight,exposure).mul(a),a),encoding);
    },{exposure:uniform(1),encoding:uniform(0,'int')});
    this.neutral = tonePass(neutralToneMapping);
    this.custom = tonePass((straight, exposure) => liteToneMapping(straight, exposure));
    this.present = new MapColourPass(({tDiffuse})=>tDiffuse,{});
    const u = { near: uniform(.1), far: uniform(100), focus: uniform(1), band: uniform(new Vector2(1,1)),
      aperture: uniform(0), maxRadius: uniform(1), pixel: uniform(new Vector2(1,1)) };
    this.lens = new MapColourPass(({tDiffuse}) => {
      const st = uv().flipY(), depth = texture(this.sceneTarget.depthTexture,st);
      const zAt = p => perspectiveDepthToViewZ(depth.sample(p).r,u.near,u.far).negate();
      const coc = p => {
        const z = zAt(p);
        const edge = z.greaterThan(u.focus).select(u.band.y,u.band.x);
        const k = float(1).sub(u.focus.mul(edge).div(z));
        return z.greaterThan(u.focus).select(k.max(0),k.min(0))
          .mul(u.aperture).mul(3.4).clamp(-1,1).mul(u.maxRadius);
      };
      const colour = p => {
        const c = tDiffuse.sample(p).toVar();
        return c.equal(c).all().select(c.clamp(0,48),vec4(0));
      };
      const centre = coc(st).toVar(), sum = colour(st).toVar(), weight = float(1).toVar();
      const pixel = vec2(st.x,st.y.oneMinus()).div(u.pixel);
      const angle = fract(fract(dot(pixel,vec2(.06711056,.00583715))).mul(52.9829189)).mul(Math.PI*2);
      Loop(32, ({i}) => {
        const fi = float(i).add(.5), radius = sqrt(fi.div(32)).mul(u.maxRadius);
        const a = fi.mul(2.39996323).add(angle);
        const point = st.add(vec2(cos(a),sin(a).negate()).mul(radius).mul(u.pixel));
        const ks = coc(point), spread = ks.greaterThan(centre).select(min(ks.abs(),centre.abs().mul(2)),ks.abs());
        const m = smoothstep(radius.sub(.5),radius.add(.5),spread), sample = colour(point);
        const w = dot(sample.rgb,vec3(.3)).mul(m).mul(.6).add(1);
        sum.addAssign(mix(sum.div(weight),sample,m).mul(w)); weight.addAssign(w);
      });
      return sum.div(weight);
    },u);
    // Bloom's internal QuadMesh uses top-left UVs, not MapColourPass's UVs.
    this.bloomInput = texture(null,uv());
    this.glow = new MapBloomNode(this.bloomInput,0,.7,LENS.bloomThreshold);
    this.bloom = new MapColourPass(({tDiffuse}) => {
      // UnrealBloomPass r186 scales the halo by 3 for legacy intensity and
      // ONE + ONE blends it with max(halo.rgb) as its alpha.
      const halo = this.glow.getTextureNode().sample(uv().flipY()).rgb.mul(3).toVar();
      return vec4(tDiffuse.rgb.add(halo),tDiffuse.a.add(max(halo.r,max(halo.g,halo.b))));
    },{});
  }
  render(renderer, scene, camera, grade, grounding, layered, offscreen, bloomState) {
    const now = performance.now(), delta = this.lastFrame === null ? 0 : (now - this.lastFrame) / 1000;
    this.lastFrame = now;
    renderer.getDrawingBufferSize(this.size);
    for(const rt of [this.sceneTarget,...this.work]) rt.setSize(this.size.x,this.size.y);
    const prev = renderer.getRenderTarget(), curve = renderer.toneMapping, space = renderer.outputColorSpace;
    const blur = !!liveDof()&&LENS.amount>.002, grounded = grounding>.002&&liveOcclusion()>0, lensOn = LENS.amount>.002||grounding>.002, src = this.sceneTarget;
    this.report={ao:grounded?1:0,aoSize:grounded?[this.size.x,this.size.y]:null};
    try {
      renderer.setRenderTarget(src);
      // As in FastMapPost, the full WebGPU scene pass clears both attachments
      // on load. Keep the explicit clear for layered or partial draws.
      if(layered||!renderer.backend?.isWebGPUBackend||renderer.autoClear!==true||
        renderer.autoClearColor!==true||renderer.autoClearDepth!==true||
        (src.stencilBuffer&&renderer.autoClearStencil!==true)||renderer.getScissorTest?.())renderer.clear();
      if(layered) layered(renderer,scene,camera); else renderer.render(scene,camera);
      captureFieldMirror(renderer,src,camera);
      let input=src, index=0;
      const apply = (pass, toScreen = false) => {
        pass.renderToScreen=toScreen;
        if(toScreen){
          renderer.outputColorSpace=space;
          pass.render(renderer,null,input,delta);
          return;
        }
        const out=this.work[index]; index=1-index;
        pass.render(renderer,out,input,delta); input=out;
      };
      renderer.toneMapping=NoToneMapping; renderer.outputColorSpace=LinearSRGBColorSpace;
      if(grounded){
        const u=this.ground.uniforms;updateGroundUniforms(u);u.uPx.value.set(1/this.size.x,1/this.size.y);apply(this.ground);
      }
      if(lensOn) {
        const u=this.lens.uniforms;
        u.near.value=camera.near; u.far.value=camera.far; u.focus.value=LENS.focus; u.band.value.set(...lensBand());
        u.maxRadius.value=this.size.y*.017; u.aperture.value=LENS.aperture*LENS.amount; u.pixel.value.set(1/this.size.x,1/this.size.y);
        if((blur || !grounded) && u.aperture.value>0)apply(this.lens);
        if(bloomState.enabled && LENS.bloom>0) {
          this.bloomInput.value=input.texture;
          this.glow.strength.value=bloomState.strength;
          this.glow.threshold.value=LENS.bloomThreshold;
          apply(this.bloom);
        }
      }
      const { colour, encoding, directToScreen } = nativePostPlan(lensOn,grade,offscreen);
      this.film.exposure=renderer.toneMappingExposure;
      this.night.uniforms.uAmount.value=grade;
      this.night.uniforms.uTexel.value.set(renderer.getPixelRatio()/this.size.x,renderer.getPixelRatio()/this.size.y);
      const tone = curve === CustomToneMapping ? this.custom : this.neutral;
      tone.uniforms.exposure.value=renderer.toneMappingExposure;
      const passes = { film:this.film, night:this.night, tone };
      for(let i=0;i<colour.length;i++){
        const key=colour[i], pass=passes[key], last=i===colour.length-1, mode=last?encoding:0;
        if(key==='film')pass.outputEncoding=mode;
        else if(key==='night')pass.uniforms.uOutput.value=mode;
        else pass.uniforms.encoding.value=mode;
        // Both canvas routes feed linear premultiplied colour to RenderOutputNode,
        // which unpremultiplies, transfers, then restores sky/geometry coverage.
        apply(pass, last && directToScreen);
      }
      if(offscreen)return input.texture;
      if(directToScreen)return null;
      renderer.outputColorSpace=space;
      this.present.renderToScreen=true;
      this.present.render(renderer,null,input,0);
      return null;
    } finally { renderer.setRenderTarget(prev); renderer.toneMapping=curve; renderer.outputColorSpace=space; }
  }
}
