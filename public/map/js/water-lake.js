// Quiet green-blue lake water, small wind ripples and swan-local rings. Body colour leads; no mirror.
const wakeData=new Float32Array(6*4);
export const LAKE_UNIFORMS={uLakeWakes:{value:wakeData},uLakeWakeCount:{value:0}};
export function updateLakeWakes(swans) {
  wakeData.fill(0);
  LAKE_UNIFORMS.uLakeWakeCount.value=0;
  if(!swans)return;
  for(let o=swans;o;o=o.parent)if(!o.visible)return;
  swans.updateWorldMatrix(true,true);
  const m=swans.matrixWorld.elements,scale=Math.hypot(m[0],m[1],m[2]);
  swans.children.slice(0,6).forEach((o,i)=>{
    if(!o.visible)return;
    const e=o.matrixWorld.elements;
    wakeData.set([e[12],e[14],scale,1],i*4);
    // Keep the original slot: the ring phase depends on i, even if earlier swans are hidden.
    LAKE_UNIFORMS.uLakeWakeCount.value=i+1;
  });
}
export const LAKE_SURFACE_GLSL=`
uniform vec4 uLakeWakes[6];
uniform int uLakeWakeCount;
vec3 lakeSlope(vec2 p) {
  float nearView=1.-smoothstep(14.,35.,length(cameraPosition-vec3(p.x,1.95,p.y)));
  // This function has no derivatives; zero-weight detail can be skipped per pixel.
  if(nearView==0.)return vec3(0.);
  float resolved=1.-smoothstep(.3,1.2,48.*waterPixelSize);
  vec2 slope=vec2(0.);
  if(resolved>0.){
    float windArea=smoothstep(.35,.75,waterField(p*.8).x);
    vec3 wind=waterField(vec2(p.x*17.+p.y*3.,p.y*48.)+vec2(-uWaterT*.09,0.));
    slope=-wind.yz*vec2(.006,.017)*mix(.15,1.,windArea)*resolved;
  }
  for(int i=0;i<6;i++){
    if(i>=uLakeWakeCount)break;
    if(uLakeWakes[i].w==0.)continue;
    vec2 delta=p-uLakeWakes[i].xy;
    float scale=max(.05,uLakeWakes[i].z),radius=length(delta)/scale;
    float ring=cos(radius*48.-uWaterT*2.3+float(i)*1.7);
    float envelope=exp(-radius*4.)*smoothstep(.04,.12,radius)*uLakeWakes[i].w;
    slope+=delta/max(length(delta),.001)*ring*envelope*.055;
  }
  return vec3(slope.x,0.,slope.y)*nearView;
}
vec3 shadeLake(vec3 position,vec3 slope,vec3 body) {
  vec3 wind=waterField(position.xz*.9);
  float windArea=wind.x;
  float phase=dot(position.xz,vec2(9.,3.5))-uWaterT*.32+windArea*2.;
  // Ground lakes are shaded inside a per-pixel water branch. Derivatives there are undefined;
  // use the noise's analytic gradient and the map footprint taken before any branch instead.
  vec2 phaseGradient=vec2(9.,3.5)+1.8*wind.yz;
  float phaseWidth=abs(dot(phaseGradient,waterDx))+abs(dot(phaseGradient,waterDy));
  float wave=sin(phase),aa=max(abs(cos(phase))*phaseWidth,.02);
  float ripples=smoothstep(.87-aa,.98+aa,wave)*smoothstep(.35,.8,windArea);
  ripples*=1.-smoothstep(.5,2.,phaseWidth);
  vec3 colour=body*(.96+.08*windArea);
  float wakeLight=clamp(length(slope)*6.,0.,.22);
  colour=mix(colour,mix(body,vec3(.60,.77,.66),.65),ripples*.11+wakeLight);
  return colour;
}
`;
