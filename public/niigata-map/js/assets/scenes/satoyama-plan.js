// Shared satoyama survey, in metres; north is +z. Layout, not an asset. Fields, stones and water
// should sample this sheet, not approximate a second ground underneath their own geometry.
import { surveyLanes, sampleLane } from '../parts/farm-lanes.js';
const sat = t => Math.max(0, Math.min(1, t));
const ease = (a, b, x) => { const t = sat((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;
export const BASE = 3, CORE = 65, OUTER = 95;
export const STREAM = { points: [[-62,78],[-44,58],[-30,40],[-12,28],[6,14],[14,-2],[20,-16],[26,-27],[40,-40],[58,-55],[80,-72],[91,-81],[OUTER,-81]], width: 2.6, depth: .8 };
export const POND = { x: 24, z: -26, rx: 13, rz: 8.5, turn: .35, depth: 1.6 };
export const HAMLET = { x: -22, z: -18, radius: 30 };
export const SHRINE = { x: -48, z: 8, radius: 7 };
const stepFrom = [-34, -2], stepTo = [-43, 6];
// Same entrances as the sketch. A folded approach gives the 12 m climb enough walking length;
// a straight stair between these two points would have risers higher than their treads.
export const STEPS = { from: stepFrom, to: stepTo, width: 1.6, landingHalf: .80,
  points: [stepFrom, [-43,-8], [-51,-9], [-56,-6], [-56,-1], [-52,1], [-48,2], [-43,3], stepTo] };
// Two southern blocks need >68.4 m between centres; keep the eastern corner off the outlet.
export const LOWLAND = [[23,-72,0,3,2],[-48,-79,0,3,2],[68,-20,Math.PI/2,2,2],[-75,-39,Math.PI/2,2,2]];
// The public galleries face +z onto a separate village street. Shared with the ground grading.
export const STREET = [ // asset, x,z, heading, half dimensions of level footing
  ['gangi-row',-41,-58,0,8.3,6.1], ['minka-totan',-23,-57,0,5.8,4.2], ['work-barn',-6,-45,Math.PI,3.9,2.6],
];
export const TRACKS = [[[-22,-6],[-16,.3],[-10,6],[-5.5,9.1],[-1.8,13.4],[2,18],[8,24]], [[-29,-13],[-28.6,-7.5],[-31,-4],[-34,-2]], [[-7,-22],[-2,-23],[1,-30],[6,-36],[15,-43],[24,-52],[30,-59]], [[22,-50], [6,-50.5],[-16,-50.5],[-34,-49.9],[-52,-50.2]]];

const lanes=surveyLanes(TRACKS);
export const laneAt=(x,z)=>sampleLane(x,z,lanes);

function project(x,z,a,b) {
  const dx=b[0]-a[0], dz=b[1]-a[1]; return sat(((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz || 1));
}
export function nearLine(x,z,points) {
  let d=Infinity;
  for(let i=1;i<points.length;i++){const a=points[i-1], b=points[i], t=project(x,z,a,b);
    d=Math.min(d,(x-mix(a[0],b[0],t))**2+(z-mix(a[1],b[1],t))**2);}
  return Math.sqrt(d);
}
const cosP=Math.cos(POND.turn), sinP=Math.sin(POND.turn);
function pondRadius(x,z) { const dx=x-POND.x,dz=z-POND.z;
  return Math.hypot((dx*cosP+dz*sinP)/POND.rx,(-dx*sinP+dz*cosP)/POND.rz); }

// A longitudinal survey independent of the side slopes. Two short drops are cut *along* the
// channel, so drawing a horizontal section of water never makes one bank higher than the other.
export { pondRadius as pondD }; // unit ellipse used to clip the water team's stream at the pool
const grades=[8.65,6.30,2.62,1.05,.30,-.08,-.25,-.25,-.25,-.44,-.60,-.69,-.72]; // above BASE
function channel(x,z) {
  let best=Infinity, leg=1, t=0;
  for(let i=1;i<STREAM.points.length;i++) {
    const a=STREAM.points[i-1],b=STREAM.points[i],u=project(x,z,a,b);
    const d=(x-mix(a[0],b[0],u))**2+(z-mix(a[1],b[1],u))**2;
    if(d<best){best=d;t=u;leg=i;}
  }
  const d=Math.sqrt(best);
  const lip=(leg===1||leg===2) ? .25*(1-ease(STREAM.width*.5,3.8,d)) : 0;
  return {d,surface:BASE+mix(grades[leg-1],grades[leg],mix(t,ease(.45,.53,t),lip))};
}

// One contour coordinate for survey, mesh and planting. Each terrace is a level lens cut into
// the same hillside; the 1.8 m rising part of each strip is shared with the next, not a ditch.
const bend = x => .007*(x-23)**2 + .14*(x-23) + 1.18*Math.sin(x*.116+.6);
const pitch = x => 7.65+.72*Math.sin(x*.083+.2);
const rowZ = (x,v) => 19+bend(x)+pitch(x)*v;
const west = v => 9-1.7*v+2.9*Math.sin(v*1.18), east = v => 53-2.65*v+4.2*Math.sin(v*.88+.5);
export const TERRACE_STRIPS = Array.from({length:6},(_,k)=>{
  const x0=Math.max(west(k),west(k+1))+1.5,x1=Math.min(east(k),east(k+1))-1.5;
  const front=[],back=[];
  for(let i=0;i<=32;i++) {
    const t=i/32,x=mix(x0,x1,t), taper=.14*(1-ease(0,.13,Math.min(t,1-t)));
    front.push([x,rowZ(x,k+.27+taper)]); back.push([x,rowZ(x,k+.96-taper)]);
  }
  return { height:BASE+1.3*(k+1), front, back }; // west→east paired [x,z]; height is absolute, NOT above BASE
});
// Legacy stone/placement callers still unpack [west, south, east, north, height above BASE].
// Those z values are now a section at x=15, NOT a rectangle to fill. Use the surveyed strips for new work.
export const TERRACES=TERRACE_STRIPS.map(({front,back,height},k)=>[front[0][0],rowZ(15,k+.24),back.at(-1)[0],rowZ(15,k+1),height-BASE]);
function terraces(x,z) {
  const v=(z-19-bend(x))/pitch(x), row=Math.floor(v), k=sat(v/6)*6;
  const side=Math.max(0,west(k)-x,x-east(k));
  const weight=(1-ease(0,7,side))*ease(-1,0,v)*(1-ease(6,7.2,v));
  const floor=BASE+1.3*(Math.min(6,Math.max(0,row))+(row>=0&&row<6?ease(0,.24,v-row):0));
  return {floor,weight};
}
const bump = (u,v) => Math.exp(-u*u-v*v);
function hillside(x,z) {
  // An oblique spine with two rounded noses, a lower saddle, then the fan behind the tanada.
  const a=.84*(x+64)-.54*(z-54)+3.1*Math.sin(z*.097)+1.2*Math.sin(z*.19+x*.08), b=.54*(x+64)+.84*(z-54);
  return BASE+12.4*bump(a/17,b/53)*(1+.07*Math.sin(b*.17+a*.05))+4.5*bump((x+46)/16,(z-81)/25)
    +5.0*bump((x+70)/22,(z-24)/20)+3.2*bump((x+29)/22,(z-43)/27)+10.0*bump((x-11)/41,(z-70)/28)
    +3.6*bump((x-46)/29,(z-46)/25)+.36*Math.sin(x*.082+Math.cos(z*.06))*Math.sin(z*.072);
}
// Grade a narrow tread bed, feathering back to the original hillside outside its shoulders.
let gradedRun=0;
const approach=STEPS.points.slice(1).map(([x,z],i)=>{
  const [ax,az]=STEPS.points[i],dx=x-ax,dz=z-az,l=Math.hypot(dx,dz);
  const foot=i===0?0:STEPS.landingHalf, head=i===STEPS.points.length-2?0:STEPS.landingHalf;
  const run=l-foot-head, s=gradedRun;gradedRun+=run;return {ax,az,dx,dz,l,foot,run,s};
});

function approachBed(x,z,h) {
  if(x < -61 || x > -29 || z < -14 || z > 11)return h;
  let best=Infinity,station=0;
  for(const {ax,az,dx,dz,l,foot,run,s} of approach){const t=sat(((x-ax)*dx+(z-az)*dz)/(l*l));
    const d=Math.hypot(x-ax-t*dx,z-az-t*dz);if(d<best){best=d;station=s+Math.min(run,Math.max(0,l*t-foot));}}
  const grade=mix(stepFoot(),BASE+5.3,sat(station/gradedRun)); // level through each turning stone, climb only on the treads
  return h+(grade-h)*(1-ease(STEPS.width*.55,4.1,best));
}
const lowPlots=LOWLAND.map(([x,z,a,n,m])=>({x,z,c:Math.cos(a),s:Math.sin(a),w:(n*22.6+.6)/2,h:(m*11.6+.6)/2}));
function lowlandWeight(x,z) {
  let w=0;
  for(const p of lowPlots){const dx=x-p.x,dz=z-p.z;
    const u=Math.max(0,Math.abs(dx*p.c-dz*p.s)-p.w),v=Math.max(0,Math.abs(dx*p.s+dz*p.c)-p.h);
    w=Math.max(w,1-ease(0,6,Math.hypot(u,v)));}
  return w;
}
const pondLevel=BASE-.25;
function shaped(x,z) {
  let h=hillside(x,z);
  h=mix(BASE,h,ease(HAMLET.radius,HAMLET.radius+10,Math.hypot(x-HAMLET.x,z-HAMLET.z)));
  const knoll=Math.hypot(x-SHRINE.x,z-SHRINE.z);
  return mix(BASE+5.3,h,ease(SHRINE.radius,21,knoll));
}
let footH=null; const stepFoot=()=>footH??=shaped(...STEPS.from);
export function heightAt(x,z) {
  let h=shaped(x,z);
  if(z < -40 && z > -68) for(const [,px,pz,,rx,rz] of STREET) {
    const d=Math.hypot(Math.max(0,Math.abs(x-px)-rx),Math.max(0,Math.abs(z-pz)-rz));
    if(d<2) h=mix(BASE,h,ease(0,2,d)); // level plots under sills, then feather to the field
  }
  h=approachBed(x,z,h); // the stone steps' graded bed (stones team), up the knoll to the shrine
  const terrace=terraces(x,z); h=mix(h,terrace.floor,terrace.weight);
  h=mix(h,BASE,lowlandWeight(x,z));
  const {d,surface}=channel(x,z), bank=STREAM.width/2;
  // A round gravel trough inside a much broader V-shaped ravine on the mountain only.
  const gorge=ease(BASE+.6,BASE+6,surface), shoulder=Math.max(0,d-bank);
  const cross=surface-.72*STREAM.depth*(1-ease(0,bank,d)) + shoulder*(.18+.32*gorge);
  const cut=mix(cross,Math.min(cross,h),ease(bank+.2,bank+2,d));
  h=mix(cut,h,ease(bank+.3,4.8+9*gorge,d));
  const p=pondRadius(x,z);
  if(p<1.24){const bowl=pondLevel-POND.depth*(1-ease(.2,1,p))+.45*ease(1,1.24,p);
    h=mix(Math.min(h,bowl),h,ease(1,1.24,p));}
  // Pressed wheel beds, also read by anything planted here. The green crown between them stays level.
  const lane=laneAt(x,z);
  h-=.05*lane.strength*(1-ease(.08,.35,Math.abs(lane.distance-.76)))*ease(1,1.15,p)*ease(bank,bank+1,d);
  return Math.max(0,h);
}
export function waterAt(x,z) {
  if(pondRadius(x,z)<1) return pondLevel;
  const {d,surface}=channel(x,z); return d<STREAM.width/2 ? surface : null;
}
// Material weights only. The test scene passes them in; the reusable ground knows no layout.
export function groundCoverAt(x,z) {
  const {d}=channel(x,z), p=pondRadius(x,z), t=terraces(x,z);
  const bed=Math.max(1-ease(.8,2.1,d),1-ease(.95,1.13,p));
  const wood=(1-t.weight)*(1-lowlandWeight(x,z))*Math.max(bump((x+60)/26,(z-57)/43),.85*bump((x-6)/38,(z-77)/21),.7*bump((x+51)/15,(z-9)/15));
  return {bed,wood,bank:t.weight};
}
