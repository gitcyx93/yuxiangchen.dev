// Post: depth-based ambient occlusion + short screen-space contact shadows traced toward the
// sun, a light tilt-shift blur, then tone mapping. Three full-screen passes, no libraries.
import * as THREE from 'three';

const VS = /* glsl */`varying vec2 vUv; void main(){ vUv = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }`;
const COMMON = /* glsl */`
uniform sampler2D tDepth; uniform mat4 uProjInv; uniform mat4 uProj; uniform vec2 uRes; varying vec2 vUv;
vec3 vpos(vec2 uv){ float d = texture2D(tDepth, uv).x; vec4 p = uProjInv * vec4(uv * 2. - 1., d * 2. - 1., 1.); return p.xyz / p.w; }
float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }`;

const AO_FS = COMMON + /* glsl */`
uniform vec3 uSunV; uniform float uRadius; uniform float uContactLen;
void main(){
  float d = texture2D(tDepth, vUv).x;
  if (d >= 1.) { gl_FragColor = vec4(1., 1., 1e4, 1.); return; }
  vec3 P = vpos(vUv); vec2 px = 1. / uRes;
  vec3 r = vpos(vUv + vec2(px.x, 0.)) - P, l = P - vpos(vUv - vec2(px.x, 0.)), u = vpos(vUv + vec2(0., px.y)) - P, b = P - vpos(vUv - vec2(0., px.y));
  vec3 N = normalize(cross(abs(r.z) < abs(l.z) ? r : l, abs(u.z) < abs(b.z) ? u : b));
  float n = ign(gl_FragCoord.xy), pix = -P.z * 2. / (uProj[1][1] * uRes.y);
  // ambient occlusion: how much nearby geometry rises above this pixel's tangent plane
  float rpx = uRadius / pix, occ = 0.;
  for (int i = 0; i < 10; i++) {
    float fi = (float(i) + .5) / 10., a = (float(i) + n) * 2.39996 + n * 6.2832;
    vec2 o = vec2(cos(a), sin(a)) * sqrt(fi) * max(rpx, 3.) * px;
    vec3 v = vpos(vUv + o) - P; float d2 = dot(v, v);
    occ += max(dot(N, v) - pix * 1.5, 0.) / (d2 + 1e-4) * max(1. - d2 / (uRadius * uRadius), 0.);
  }
  float ao = clamp(1. - occ * uRadius * .2, 0., 1.);
  // contact shadow: a few steps toward the sun; if the depth buffer is in the way, the pixel is shaded
  float lit = 1.;
  if (dot(N, uSunV) > 0.03) {
    vec3 o = P + N * pix * 2.0; float stepL = uContactLen / 8.;
    for (int i = 0; i < 8; i++) {
      vec3 q = o + uSunV * stepL * (float(i) + .35 + n * .9);
      vec4 c = uProj * vec4(q, 1.); vec2 uv = c.xy / c.w * .5 + .5;
      if (uv.x < 0. || uv.x > 1. || uv.y < 0. || uv.y > 1.) break;
      float diff = vpos(uv).z - q.z;
      if (diff > pix * 1.2 && diff < 0.12 + pix * 4.) { lit = float(i) / 8. * .45; break; }
    }
  }
  gl_FragColor = vec4(ao, lit, -P.z, 1.);
}`;

const MIX_FS = /* glsl */`
uniform sampler2D tColor; uniform sampler2D tAO; uniform vec2 uRes; uniform float uAO; uniform float uContact; varying vec2 vUv;
void main(){
  vec4 col = texture2D(tColor, vUv); vec3 c0 = texture2D(tAO, vUv).xyz; vec2 px = 1. / uRes;
  vec2 acc = vec2(0.); float w = 0.;
  for (int j = 0; j < 4; j++) for (int i = 0; i < 4; i++) {   // 4x4 depth-aware blur hides the sampling noise
    vec3 s = texture2D(tAO, vUv + (vec2(float(i), float(j)) - 1.5) * px).xyz;
    float k = step(abs(s.z - c0.z), .02 * c0.z + .03); acc += s.xy * k; w += k;
  }
  acc = w > 0. ? acc / w : c0.xy;
  float ao = mix(1., acc.x, uAO), cs = mix(1., acc.y, uContact);
  col.rgb *= mix(vec3(.44, .40, .47), vec3(1.), ao);        // tinted, never black
  col.rgb *= mix(vec3(.60, .56, .60), vec3(1.), cs);
  gl_FragColor = vec4(col.rgb, c0.z);
}`;

const OUT_FS = /* glsl */`
uniform sampler2D tColor; uniform vec2 uRes; uniform float uTilt; uniform float uFocus; uniform vec2 uGrade; varying vec2 vUv;
float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
float coc(float z){ return min(uTilt * uRes.y * abs(1. / uFocus - 1. / z), 9. * uRes.y / 1000.); }
void main(){
  vec4 c = texture2D(tColor, vUv); vec3 col = c.rgb;
  if (uTilt > 0.) {
    float r0 = coc(c.a), n = ign(gl_FragCoord.xy); vec3 acc = col; float w = 1.;
    for (int i = 0; i < 18; i++) {
      float fi = (float(i) + .5) / 18., a = (float(i) + n) * 2.39996, rad = sqrt(fi) * max(r0, 1.);
      vec4 s = texture2D(tColor, vUv + vec2(cos(a), sin(a)) * rad / uRes);
      float k = clamp(max(coc(s.a), r0 * step(c.a, s.a)) - rad + 1., 0., 1.);   // sharp things do not smear onto blurred ones
      acc += s.rgb * k; w += k;
    }
    col = acc / w;
  }
  vec2 q = vUv - .5; col *= 1. - dot(q, q) * .28;
  gl_FragColor = vec4(col, 1.);
  #include <tonemapping_fragment>
  { vec3 g = clamp(gl_FragColor.rgb, 0., 1.); g = mix(g, g * g * (3. - 2. * g), uGrade.x); float l = dot(g, vec3(.2126, .7152, .0722)); gl_FragColor.rgb = mix(vec3(l), g, uGrade.y); }
  #include <colorspace_fragment>
  gl_FragColor.rgb += (ign(gl_FragCoord.xy + 7.) - .5) / 255.;
}`;

export class Post {
  constructor(renderer) {
    this.r = renderer; this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.tri = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)));
    this.tri.frustumCulled = false; this.scene = new THREE.Scene().add(this.tri);
    const opt = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false };
    this.rtScene = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4, depthTexture: new THREE.DepthTexture(4, 4, THREE.UnsignedIntType) });
    this.rtAO = new THREE.WebGLRenderTarget(4, 4, { ...opt, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    this.rtMix = new THREE.WebGLRenderTarget(4, 4, opt);
    const res = { value: new THREE.Vector2() }, mk = (fs, u, extra = {}) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: fs, uniforms: { uRes: res, ...u }, depthTest: false, depthWrite: false, ...extra });
    this.res = res.value;
    this.ao = mk(AO_FS, { tDepth: { value: this.rtScene.depthTexture }, uProjInv: { value: new THREE.Matrix4() }, uProj: { value: new THREE.Matrix4() }, uSunV: { value: new THREE.Vector3() }, uRadius: { value: 0.32 }, uContactLen: { value: 0.3 } }, { toneMapped: false });
    this.mix = mk(MIX_FS, { tColor: { value: this.rtScene.texture }, tAO: { value: this.rtAO.texture }, uAO: { value: 1 }, uContact: { value: 1 } }, { toneMapped: false });
    this.out = mk(OUT_FS, { tColor: { value: this.rtMix.texture }, uTilt: { value: 0 }, uFocus: { value: 50 }, uGrade: { value: new THREE.Vector2(0.45, 1.22) } });
  }
  setSize(w, h) { for (const t of [this.rtScene, this.rtAO, this.rtMix]) t.setSize(w, h); this.res.set(w, h); }
  pass(mat, target) { this.tri.material = mat; this.r.setRenderTarget(target); this.r.render(this.scene, this.cam); }
  render(scene, camera, { shade = true, tilt = false, sun, focus = 50 }) {
    this.r.setRenderTarget(this.rtScene); this.r.render(scene, camera);
    if (shade || tilt) {
      this.ao.uniforms.uProj.value.copy(camera.projectionMatrix); this.ao.uniforms.uProjInv.value.copy(camera.projectionMatrixInverse);
      this.ao.uniforms.uSunV.value.copy(sun).transformDirection(camera.matrixWorldInverse);
      this.pass(this.ao, this.rtAO);
    }
    this.mix.uniforms.uAO.value = this.mix.uniforms.uContact.value = shade ? 1 : 0;
    this.pass(this.mix, this.rtMix);
    this.out.uniforms.uTilt.value = tilt ? 0.55 : 0; this.out.uniforms.uFocus.value = focus;
    this.pass(this.out, null);
  }
}
