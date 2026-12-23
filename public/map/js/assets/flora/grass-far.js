// Screen-space meadow LOD. The CPU knows where a blade actually survived the planting mask;
// the GPU samples that ribbon, rather than planting a second, unrelated field of points.
import * as THREE from 'three';
import { assetMaterial, meadowPixels, physicalViewport } from '../core/look.js';

const SAMPLES = 8, { far: FAR_PX, near: NEAR_PX } = meadowPixels;
const viewport = new THREE.Vector4();
const projectTuft = /* glsl */`
  uniform vec4 uMeadowViewport;
  attribute vec4 aTuft; // local centre (m), characteristic tuft diameter (m)
  attribute float aFieldEdge;
  flat varying vec4 vTuftMask;
  float tuftProjection() {
    vec4 clip = projectionMatrix * modelViewMatrix * vec4(aTuft.xyz, 1.);
    float pixelsPerM = .5 * uMeadowViewport.w * projectionMatrix[1][1]
                     * length(modelViewMatrix[1].xyz) / max(.00001, clip.w);
    // The pattern translates WITH the projected root, not with the screen or the frame counter.
    vTuftMask.xy = uMeadowViewport.xy + (.5 + .5 * clip.xy / max(.00001, clip.w)) * uMeadowViewport.zw;
    vTuftMask.z = smoothstep(${FAR_PX}., ${NEAR_PX}., aTuft.w * pixelsPerM);
    // Fade the wide sowing margin in sparse pixels only. It must not shrink a metre of
    // foreground grass into stubble merely because it happens to be near the disc rim.
    vTuftMask.w = mix(aFieldEdge, 1., smoothstep(14.,28., .55*pixelsPerM));
    return pixelsPerM;
  }`;
const complementaryMask = /* glsl */`
  flat varying vec4 vTuftMask;
  float meadowRank() {
    ivec2 p = ivec2(floor(gl_FragCoord.xy - vTuftMask.xy)) & 3;
    ivec2 b = p & 1, c = p >> 1;
    return (float(4 * (2 * (b.x ^ b.y) + b.y) + 2 * (c.x ^ c.y) + c.y) + .5) / 16.;
  }`;

function lodMaterial(ctx, points) {
  const m = assetMaterial(ctx, { albedo: true, grass: points ? 'points' : true, sway: true, side: points ? THREE.FrontSide : THREE.DoubleSide });
  const compile = m.onBeforeCompile, key = m.customProgramCacheKey();
  const vp = { value: new THREE.Vector4() };
  m.onBeforeRender = renderer => vp.value.copy(physicalViewport(renderer, viewport)); // physical viewport, including DPR/targets
  m.customProgramCacheKey = () => key + (points ? '-tuft-points' : '-tuft-ribbons');
  m.onBeforeCompile = shader => {
    compile(shader);
    shader.uniforms.uMeadowViewport = vp;
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\n' + projectTuft)
      .replace('void main() {', `void main() {
      float ppm = tuftProjection();
      if (vTuftMask.w < .03125 || ${points ? 'vTuftMask.z >= 1.' : 'vTuftMask.z <= 0.'}) { gl_Position = vec4(2., 2., 2., 1.); gl_PointSize = 1.; return; }`);
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\n' + complementaryMask)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
      if (vTuftMask.w < 1. || (vTuftMask.z > 0. && vTuftMask.z < 1.)) {
        float rank = meadowRank(), split = vTuftMask.w * vTuftMask.z;
        if (rank >= vTuftMask.w || rank ${points ? '<' : '>='} split) discard;
      }`);
    if (!points) return;
    // The standard grass shader (wind, seasonal/gain/snow, world dye, wrapped terrain diffuse,
    // shadow receiver & fog) runs on these reconstructed vertices just as on the near mesh.
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>
      attribute vec3 aFoot, aReach, aRootColor;
      attribute vec2 aRibbon;`)
      .replace('#include <uv_vertex>', `
      // One instance per living ribbon. position.x is the lane within its tuft's point cloud.
      uint key = uint(gl_InstanceID)*${SAMPLES}u + uint(position.x);
      key ^= key >> 16u; key *= 2246822519u; key ^= key >> 13u;
      vec2 rank = (vec2(key & 65535u, key >> 16u) + .5) / 65536.;
      float t = (position.x + .18 + .64*rank.y) / ${SAMPLES}.;
      float diameter = ppm * sqrt(aRibbon.x * aRibbon.y * (1. - pow(t, 1.4)) / ${SAMPLES}.);
      // Only *clearly* subpixel stamps give up coverage, by stable area thinning, not
      // by spreading a translucent dot over neighbouring pixels. Cull before lighting.
      float sub = min(1., diameter / .75);
      if (rank.x > sub*sub) { gl_Position = vec4(2.,2.,2.,1.); gl_PointSize = 1.; return; }
      vec3 sampleAt = aFoot + aReach * vec3(t * (.40 + .60*t), t * (1.25 - .25*t), t * (.40 + .60*t));
      float aSway = sampleAt.y - aFoot.y;
      vec3 position = sampleAt;
      vec3 sampledColor = mix(aRootColor, color, t) * mix(.90,1.10,rank.y);
      vec3 color = sampledColor;
      vec3 normal = normalize(vec3(-aReach.x, length(aReach.xz) * (.35 + t), -aReach.z));
      #include <uv_vertex>`)
      .replace('#include <project_vertex>', `#include <project_vertex>
      // 1 or 2 full device pixels, even with MSAA. A 2px square represents four 1px
      // samples; stagger the change of area across the cloud instead of popping a row.
      float side = 1. + step(rank.x,(diameter*diameter - 1.)/3.);
      vec2 px = (.5 + .5 * gl_Position.xy / gl_Position.w) * uMeadowViewport.zw;
      vec2 snapped = floor(px - .5*side + .5) + .5*side;
      gl_Position.xy += 2. * (snapped-px) / uMeadowViewport.zw * gl_Position.w;
      gl_PointSize = side;`);
  };
  return m;
}

const attr = (array, n) => new THREE.Float32BufferAttribute(array, n);
export class GrassLod {
  constructor() {
    this.tufts = []; this.ends = []; this.anchors = []; this.feet = []; this.reach = [];
    this.maxDiameter = 0; this.centres = new THREE.Box3(); this.edges = []; this.instanceEdges = [];
    this.rootColors = []; this.tipColors = []; this.ribbons = []; this.slopes = [];
  }
  tuft(x, y, z, diameter, farEdge) {
    this.edges.push(Math.round(farEdge * 255));
    this.tufts.push(x, y, z, diameter); this.maxDiameter = Math.max(this.maxDiameter,diameter);
    this.centres.expandByPoint(new THREE.Vector3(x,y,z));
  }
  finishTuft(n) { this.ends.push(n); }
  blade(foot, surface, width, length, root, tip, dx, dz) {
    const p = surface.pos, n = p.length, t = this.tufts.length;
    this.feet.push(foot.x, foot.y, foot.z);
    // Last triangle ends in the two sides of the tip; use their midpoint, not a new random stem.
    this.reach.push((p[n-6]+p[n-3])*.5-foot.x, (p[n-5]+p[n-2])*.5-foot.y, (p[n-4]+p[n-1])*.5-foot.z);
    this.anchors.push(this.tufts[t-4], this.tufts[t-3], this.tufts[t-2], this.tufts[t-1]);
    this.rootColors.push(...root); this.tipColors.push(...tip); this.ribbons.push(width, length); this.slopes.push(dx, dz);
    this.instanceEdges.push(this.edges.at(-1));
  }
  material(ctx, geometry) {
    const anchors = new Float32Array(4 * geometry.attributes.position.count), edges = new Uint8Array(geometry.attributes.position.count);
    for (let i = 0, v = 0; i < this.ends.length; i++) {
      const row = this.tufts.slice(i*4, i*4+4); edges.fill(this.edges[i],v,this.ends[i]);
      while (v < this.ends[i]) { anchors.set(row, v*4); v++; }
    }
    geometry.setAttribute('aTuft', new THREE.BufferAttribute(anchors, 4));
    geometry.setAttribute('aFieldEdge', new THREE.BufferAttribute(edges, 1, true));
    return lodMaterial(ctx, false);
  }
  // Near clumps drawn as instances carry aTuft / aFieldEdge per instance, so they hand off to the same points.
  clumpMaterial(ctx) { return lodMaterial(ctx, false); }
  cullRemoteBlades(mesh) {
    // Fully remote field: don't even submit its ribbon vertices in the colour pass. This is
    // conservative for every tuft, including orthographic views, and leaves the shadow proxy intact.
    const bounds = this.centres.getBoundingSphere(new THREE.Sphere()), largest = this.maxDiameter;
    const centre = new THREE.Vector3(), mv = new THREE.Matrix4();
    mesh.onBeforeRender = (renderer, scene, camera) => {
      mv.multiplyMatrices(camera.matrixWorldInverse, mesh.matrixWorld);
      const unit = mv.getMaxScaleOnAxis(); centre.copy(bounds.center).applyMatrix4(mv);
      const closest = camera.isOrthographicCamera ? 1 : Math.max(.00001, -centre.z - bounds.radius*unit);
      const height = physicalViewport(renderer, viewport).w;
      const maxPx = largest*unit * .5*height*camera.projectionMatrix.elements[5]/closest;
      mesh.geometry.setDrawRange(0, maxPx <= FAR_PX ? 0 : Infinity);
    };
    mesh.onAfterRender = () => mesh.geometry.setDrawRange(0, Infinity);
  }
  points(ctx, blades) {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', attr(Array.from({ length: SAMPLES }, (_, i) => [i, 0, 0]).flat(), 3));
    for (const [key, data, n] of [['aFoot', this.feet, 3], ['aReach', this.reach, 3], ['color', this.tipColors, 3], ['aRootColor', this.rootColors, 3], ['aRibbon', this.ribbons, 2], ['aGroundSlope', this.slopes, 2], ['aTuft', this.anchors, 4]]) {
      g.setAttribute(key, new THREE.InstancedBufferAttribute(new Float32Array(data), n));
    }
    g.setAttribute('aFieldEdge', new THREE.InstancedBufferAttribute(new Uint8Array(this.instanceEdges),1,true));
    g.instanceCount = this.feet.length / 3;
    // The template's 8 indices are not positions in the field. Supply real bounds for stage fit & culling.
    blades.computeBoundingBox(); blades.computeBoundingSphere();
    g.boundingBox = blades.boundingBox.clone(); g.boundingSphere = blades.boundingSphere.clone();
    const points = new THREE.Points(g, lodMaterial(ctx, true));
    points.name = '远草点'; points.receiveShadow = true; points.renderOrder = 1;
    return points;
  }
}

// On a continuous turf receiver the last LOD is the surface itself, not isolated black
// pixels on top. Hand off in projected leaf WIDTH, independently of the tuft-size LOD.
// The viewer (not the sun's orthographic camera) decides in both colour and depth passes.
export function groundTurfLod(root,radius,stations) {
  const mv=new THREE.Matrix4(), vp=new THREE.Vector4();
  // Support corner of the tuft AABB nearest the observer. This bounds the shader's
  // exact dot product, even under rotation/nonuniform scale; leave the boundary to GLSL.
  const fullyOnGround = ({x,y,z,w}) => w + x*stations[x<0?'max':'min'].x +
    y*stations[y<0?'max':'min'].y + z*stations[z<0?'max':'min'].z > .06/.8 + .0001;
  root.traverse(o=>{
    const footprint={value:new THREE.Vector4()}, span={value:radius};
    const update=(r,c,shadow)=>{
      mv.multiplyMatrices(c.matrixWorldInverse,o.matrixWorld);
      const h=shadow?r.getViewport(vp).w*r.getPixelRatio():physicalViewport(r,vp).w;
      const pixels=.5*h*c.projectionMatrix.elements[5]*o.matrixWorld.getMaxScaleOnAxis();
      const e=mv.elements;
      if(c.isOrthographicCamera) footprint.value.set(0,0,0,1);
      else footprint.value.set(-e[2],-e[6],-e[10],-e[14]);
      footprint.value.divideScalar(Math.max(.001,pixels)); // dot(local root, row) = metres per pixel
    };
    const prior=o.onBeforeRender, after=o.onAfterRender, g=o.geometry;
    // Flowers use their actual vertices instead of tuft roots: don't use a root bound for them.
    const off=()=>g.hasAttribute('aTuft') && !stations.isEmpty() && fullyOnGround(footprint.value);
    let colourRange, shadowRange;
    o.onBeforeRender=function(r,s,c,geo,material,group){
      update(r,c,false); prior.call(this,r,s,c,geo,material,group);
      if(material===o.material && (off() || (!material.colorWrite && !material.depthWrite && !material.stencilWrite))){
        colourRange=g.drawRange.count; g.drawRange.count=0;
      }
    };
    o.onAfterRender=function(...args){
      if(colourRange!==undefined){g.drawRange.count=colourRange;colourRange=undefined;}
      after.apply(this,args);
    };
    if(o.castShadow){
      o.onBeforeShadow=(r,object,viewer,sun,geo,depth)=>{
        update(r,viewer,true);
        // A point light's distance material does not have the sun depth shader's turf discard.
        if(depth===o.customDepthMaterial && off()){shadowRange=g.drawRange.count;g.drawRange.count=0;}
      };
      o.onAfterShadow=()=>{if(shadowRange!==undefined){g.drawRange.count=shadowRange;shadowRange=undefined;}};
    }
    for(const m of [o.material,o.customDepthMaterial].filter(Boolean)) {
      const compile=m.onBeforeCompile.bind(m),key=m.customProgramCacheKey(),tufts=!!o.geometry.getAttribute('aTuft');
      m.customProgramCacheKey=()=>key+'-terrain-turf-'+tufts;
      m.onBeforeCompile=(s,r)=>{
        compile(s,r);s.uniforms.turfFootprint=footprint;s.uniforms.turfRadius=span;
        const attr=tufts && !s.vertexShader.includes('attribute vec4 aTuft;')?'attribute vec4 aTuft;':'';
        s.vertexShader=s.vertexShader.replace('#include <common>',`#include <common>\n${attr}
          uniform vec4 turfFootprint; uniform float turfRadius; varying float turfKeep;`)
          .replace('#include <begin_vertex>',`#include <begin_vertex>
          vec3 station=${tufts?'aTuft.xyz':'position'};
          float metresPerPx=dot(turfFootprint,vec4(station,1.));
          // A broad blade (~6 cm) stops being a solid sample below .8 px; full by 1.8 px.
          float detail=smoothstep(.8,1.8,.06/max(.0001,metresPerPx));
          float shore=turfRadius-length(station.xz)+.65*sin(.73*station.x+.31*station.z);
          float fringe=smoothstep(0.,min(5.,.33*turfRadius),shore);
          vec2 cell=floor(station.xz*4.);vec3 p=fract(cell.xyx*.1031);p+=dot(p,p.yzx+33.33);
          turfKeep=detail*fringe-(.001+.998*fract((p.x+p.y)*p.z));`);
        s.fragmentShader=s.fragmentShader.replace('#include <common>','#include <common>\nvarying float turfKeep;')
          .replace('#include <clipping_planes_fragment>','#include <clipping_planes_fragment>\nif(turfKeep<0.) discard;');
      };
    }
  });
}

// A broken, feathered sowing boundary, in metres. A tuft loses stature before the field ends;
// its flowers and sparse shadow follow the same edge as its cloud. No fixed camera distance.
export function meadowEdge(x, z, radius, near = false) {
  const warp = .09 * Math.sin(x*.67 + z*.24) + .06 * Math.sin(z*.81 - x*.32);
  // An apron several metres wide is for distant pigment/points, not for living ribbons:
  // at a grazing angle that used to shrink the whole foreground. Only the last rows taper.
  const width = (.34 + warp) * (near ? Math.min(radius, 4.5) : radius);
  const t = THREE.MathUtils.clamp((radius - Math.hypot(x,z)) / width, 0, 1);
  return t*t*(3-2*t);
}

// A low-frequency underpainting, on the host terrain, not a second opaque ground disc. It has
// the mean ribbon colour (the wide root weighs more than the narrow tip), same dye and light.
// Feather the pigment into whichever ground is already here, and never paint the yard/paths.
export function meadowWash(ctx, radius, cover, mean) {
  const size = Math.ceil(2*radius / 1.2), g = new THREE.PlaneGeometry(2*radius, 2*radius, size, size).rotateX(-Math.PI/2);
  const p = g.attributes.position, n = g.attributes.normal, rgba = [], slopes = [], u = ctx.unit;
  const height = (x,z) => ctx.heightAt(x*u,z*u)/u;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), h = height(x,z), dx = (height(x+.25,z)-height(x-.25,z))*2, dz = (height(x,z+.25)-height(x,z-.25))*2;
    p.setY(i,h+.002); const inv = 1 / Math.hypot(dx,1,dz); n.setXYZ(i,-dx*inv,inv,-dz*inv); slopes.push(dx,dz);
    const mask = cover(x,z), density = (1-mask.remove)*mask.height;
    rgba.push(...mean, .22*density*meadowEdge(x,z,radius));
  }
  g.setAttribute('color', attr(rgba,4)); g.setAttribute('aGroundSlope',attr(slopes,2));
  const m = assetMaterial(ctx,{grass:'wash',albedo:true}); m.transparent = true; m.depthWrite = false;
  m.polygonOffset = true; m.polygonOffsetFactor = -1; m.polygonOffsetUnits = -1;
  const mesh = new THREE.Mesh(g,m); mesh.receiveShadow = true; mesh.name = '草地底色'; mesh.userData.fieldPaint = [...mean,radius]; return mesh;
}
