import { HalfFloatType, Vector2 } from 'three';
import { StorageTexture } from 'three/webgpu';
import { Fn, If, dot, float, globalId, max, smoothstep, texture, textureStore, uniform, uvec2, vec2, vec3, vec4 } from 'three/tsl';

// Five HDR bands; the weights match the old broad (radius .7) halo. Reconstruct
// directly in film, not into five upsample targets and a full-size additive RT.
const BANDS = [.44, .52, .60, .68, .76];
const GROUP = 8;

function downsample(input, output, first, threshold) {
  const extent = uniform(new Vector2()), texel = uniform(new Vector2());
  const kernel = Fn(() => {
    const id = globalId.xy;
    If(id.lessThan(uvec2(extent)).all(), () => {
      const centre = vec2(id).add(.5).div(extent).toVar();
      const sum = vec3(0).toVar(), total = float(0).toVar();
      for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) {
        // An overlapping bilinear tent, not a single decimated highlight.
        const c = input.sample(centre.add(texel.mul(vec2(x,y)))).level(0).rgb.toVar();
        let tap = c, w = float((x === 0 ? 2 : 1) * (y === 0 ? 2 : 1));
        if (first) {
          const hdr = c.equal(c).all().select(c.clamp(0,48),vec3(0)).toVar();
          const l = dot(hdr,vec3(.2126,.7152,.0722)).toVar();
          // Soft threshold and normalized luminance weights resist fireflies
          // without clipping sustained HDR light sources to display white.
          tap = hdr.mul(smoothstep(threshold.sub(.1),threshold.add(.1),l));
          w = w.div(l.mul(.25).add(1)).toVar();
        }
        sum.addAssign(tap.mul(w)); total.addAssign(w);
      }
      textureStore(output,id,vec4(sum.div(total),1));
    });
  })().computeKernel([GROUP,GROUP,1]);
  return { kernel, extent, texel, output };
}

export class NativePostBloom {
  constructor() {
    this.input = texture(null,vec2(0)); this.threshold = uniform(1); this.strength = uniform(0);
    let source = this.input;
    this.bands = BANDS.map((_, i) => {
      const out = new StorageTexture(); out.type = HalfFloatType;
      out.name = `map-bloom-${i}`; out.generateMipmaps = out.mipmapsAutoUpdate = false;
      const band = downsample(source,out,i === 0,this.threshold);
      source = texture(out,vec2(0));
      return band;
    });
    this.kernels = this.bands.map(band => band.kernel);
    this.layoutWidth=0;this.layoutHeight=0;this.layoutQuarter=null;
  }
  dispatch(renderer, source, width, height, threshold, strength, quarter = false) {
    this.input.value = source; this.threshold.value = threshold; this.strength.value = strength;
    if(width!==this.layoutWidth||height!==this.layoutHeight||quarter!==this.layoutQuarter){
      this.layoutWidth=width;this.layoutHeight=height;this.layoutQuarter=quarter;
      for(let i=0;i<this.bands.length;i++){
        const {kernel,extent,texel,output}=this.bands[i],step=quarter&&i===0?4:2;
        texel.value.set(step/(2*width),step/(2*height));
        width=Math.ceil(width/step);height=Math.ceil(height/step);
        extent.value.set(width,height);output.setSize(width,height);
        kernel.dispatchSize=[Math.ceil(width/GROUP),Math.ceil(height/GROUP),1];
      }
    }
    // r186 submits this ordered list as one compute pass. Each dispatch is a
    // WebGPU usage scope: the previous write is visible to the next sample.
    // A workgroupBarrier would not synchronize workgroups or pyramid levels.
    renderer.compute(this.kernels);
  }
  composite(input, st) {
    const halo = vec3(0).toVar();
    this.bands.forEach(({output},i) => halo.addAssign(texture(output,st).rgb.mul(BANDS[i])));
    halo.mulAssign(this.strength.mul(3));
    return vec4(input.rgb.add(halo),input.a.add(max(halo.r,max(halo.g,halo.b))).saturate());
  }
  dispose() { for (const {kernel,output} of this.bands) { kernel.dispose(); output.dispose(); } }
}
