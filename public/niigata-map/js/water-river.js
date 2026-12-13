// Rivers read as continuous watercourses: muted depth, soft banks, sparse downstream marks.
// Never reuse a sky mirror or sea-wave pattern for a river ribbon.
export const RIVER_SURFACE_GLSL=`
float riverBank=0.;
float riverStreak=0.;
float riverGlint=0.;
vec3 riverSlope(vec3 position,vec2 flow,vec2 direction,bool waterActive) {
  float bank=clamp(abs(flow.y),0.,1.);
  float speed=mix(.25,.70,1.-bank*bank);
  vec2 side=vec2(-direction.y,direction.x);
  vec2 sampleAt=vec2(flow.y*4.+sin(flow.x*.65)*.30,flow.x*5.-(uWaterT+uRiverRun)*speed);
  float visible=1.-smoothstep(.5,2.,length(fwidth(sampleAt)));
  float phase=flow.y*18.+sin(flow.x*1.8-(uWaterT+uRiverRun)*.12)*.65;
  float line=sin(phase),aa=max(fwidth(line),.02);
  // Both derivatives stay outside the per-pixel branch, including along dry banks.
  if(!waterActive||visible==0.){riverStreak=0.;riverGlint=0.;return vec3(0.);}
  vec3 stream=waterField(sampleAt);
  riverStreak=(stream.x-.5)*visible*mix(1.,.3,bank*bank);
  float broken=smoothstep(.3,.75,.5+.5*sin(flow.x*4.-(uWaterT+uRiverRun)*.35+flow.y*.6));
  riverGlint=smoothstep(.88-aa,.98+aa,line)*smoothstep(.57,.80,stream.x)*broken*visible*(1.-smoothstep(.65,.98,bank));
  vec2 tilt=side*stream.y*.012+direction*stream.z*.006;
  return vec3(tilt.x,0.,tilt.y)*visible;
}
// Model rivers still use the same three-argument entry point.
vec3 riverSlope(vec3 position,vec2 flow,vec2 direction) {
  return riverSlope(position,flow,direction,true);
}
vec3 shadeRiver(vec3 position,vec3 slope,vec3 body) {
  float bank=smoothstep(.58,1.,clamp(riverBank,0.,1.));
  vec3 colour=mix(body*.95,mix(body,vec3(.40,.65,.57),.20),bank);
  // meltwater: fuller, paler and more broken (uMelt, while spring arrives)
  colour=mix(colour,vec3(.80,.92,.95),uMelt*.32);
  colour*=1.+riverStreak*(.14+.30*uMelt);
  colour=mix(colour,vec3(.82,.93,.95),min(1.,riverGlint*(.35+.45*uMelt)));
  return colour;
}
`;
