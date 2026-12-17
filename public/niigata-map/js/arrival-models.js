import { ART } from './art.js';
import { TERRAIN_SITES, sitePoint, slopePath, arrivalContains } from './terrain-sites.js';
import { SIGHT_FINE_ON } from './sight-fine.js';
import { planSkiRuns, SKI_RUNS } from './ski-runs.js';
import { detailHeightAt } from './relief.js';
import { lonOf, latOf, KM_PER_UNIT } from './scene.js';
import { inPref } from './world.js';
import { waterNear } from './water-map.js';
import { SPOTS } from './data.js';
import { scenicContains } from './scenic-terrain.js';

// How a ski hill is drawn (the runs' places are ski-runs.js's, from the heights). What makes a ski hill a ski hill from
// afar is a dark conifer wood with a few broad white bands cut through it, fanning down from the top and meeting at the
// foot; a white run laid on a white winter hill has nothing to stand against (12-12, snow line: the first try, a narrow
// run with a black line each side and a few firs, read as thin dark lines). So the wood comes first, and the runs are
// what it leaves bare. Map units (one is about 2.8 km).
//   width   a run, about 610 m: six to twelve times a real one, so a run is a band at 45 out, not a line (map-rules.md 5:
//           enlarge what the picture cannot hold); no edge line: the wood is the edge.
//   wood    the conifer wood the runs are cut through, as a ground sheet in the firs' own colour (its canopy seen from
//           above, so from afar it is one dark patch, not single cones on white): out to `band` from a run's middle, its
//           rim drawn in and out by `ragged` of that with a slow noise (a wood's edge, not a stencil), `beyond` past the
//           runs' tops, only within the runs' fan and `flank` degrees beyond it (seen from the base: a fan of wood, not a
//           ring round the base), not within `foot` of the base (the snowfield where the runs meet, the buildings),
//           `cell` a square.
//   firs    on the wood, `step` apart, `clear` off a run's edge, `height` tall, at most `most` a hill: what the wood is
//           made of close to (by 14 out they are its texture; the sheet is what is seen). About the size of the map's
//           other forest trees: at .2–.3 (the first try) each cone stood taller than a run was wide, and from the usual
//           slant they hid the runs between them.
//   snowCap the snow on a fir, [radius, height, from] of its height per tier — its top only, so from above a fir is a
//           white cap in a green ring.
// 编, by eye (snow line r2, 12-12).
export const SKI_LOOK = Object.freeze({ width: .22, lift: .024,
  wood: { band: .55, flank: 24, ragged: .3, beyond: .25, foot: .3, cell: .03, lift: .014 },
  firs: { step: .045, clear: .03, height: [.06, .09], most: 1600 },
  snowCap: [[.13, .2, .7]] });
// SKI_LAND: a ski hill's runs and wood are part of the land, so they stay when the place's model gives way to a
// neighbour (show-law.js crowding: Ishiuchi, 3 km from GALA, was hidden from 14 out with everything on it) and are
// drawn out to `until` camera distance (past it the hill is a few pixels; spotmodels.js updateTerrainSpot).
export const SKI_LAND = Object.freeze({ until: 60 });
export const skiReport = {}, skiTried = {}; // what each hill's runs were read from (devtools: the heading, km, rise in m, mean slope; skiTried: every heading walked and why it was refused)
// SKI_CLEAR: what a ski hill keeps off, map units. Its wood and firs stand nowhere within `sight` of another place (its
// model and the ground round it; at .55, 1.5 km, GALA and Ishiuchi, 3 km apart, each cut the other's runs to 1.25 km); on
// the ground another place's carved landscape uses (scenic-terrain.js scenicContains: its pads, fields, river and roads)
// or within `scenic` of it; on another arrival site's courts and roads or within `site` of them; within `water` of drawn
// water. (spotmodels.js FIR_CLEAR kept off a carved landscape's whole bounding box: Kiyotsu Gorge's is about 8 × 10 km
// and held GALA's and Ishiuchi's hillsides.) Its fan (ski-runs.js) may not take the first three, nor ground off the county.
// SKI_FACE: a face set by hand, degrees (0 north), where the rule's face is ground the map gives to something else.
// GALA: the rule finds 300° (west-north-west), straight at Kiyotsu Gorge — the gorge's carved valley and river begin
// 2 km west-south-west of the station on this map and hold the west and south-west hillside where GALA's real runs are;
// the only other free face, east, lies across the river and the railway. So 175° (south, 286 m in 2.75 km, about 6°),
// the side away from the gorge, its fan's west edge just clear of the gorge's river; its runs still come down the
// ground's own fall line.
// Ishiuchi: the rule finds 125° (south-east), down onto its own approach road and car park. The real Maruyama runs face
// west over Shiozawa, and the heights agree (the west and south-west climb most), but on this map that hillside is
// Kiyotsu Gorge's carved river valley and GALA's ground. So 315° (north-west, about 500 m in 3 km), the free side.
// A run of a face given here that would start on another place's ground starts below it (ski-runs.js).
export const SKI_FACE = Object.freeze({ gala: 175, ishiuchi: 315 });
export const SKI_LIFT = .8; // the lift's top station, this share of the way from the base to the middle runs' tops
export const SKI_CLEAR = Object.freeze({ sight: .3, scenic: .12, site: .12, water: .07 });
function skiClear(own, P) {
  const C = SKI_CLEAR, others = SPOTS.filter(o => o !== own && o.lonlat).map(o => ({ o, at: P(...o.lonlat), site: !!TERRAIN_SITES[o.id] }));
  const taken = (x, z) => others.some(({ o, at, site }) => Math.hypot(x - at[0], z - at[1]) < C.sight || scenicContains(o.id, x, z, C.scenic)
    || site && arrivalContains(o, x, z, C.site, P));
  return { taken: (x, z) => !inPref(lonOf(x), latOf(z)) || taken(x, z),
    wood: (x, z) => !taken(x, z) && !waterNear(x, z, C.water) };
}
// a smooth noise in about [-1, 1], for the wood's rim (two octaves of value noise, `size` map units a lump)
function rimNoise(seed, size) {
  const h = (i, j) => { let n = (i * 374761393 + j * 668265263 + seed * 2147483) | 0; n = (n ^ (n >>> 13)) * 1274126177 | 0; return ((n ^ (n >>> 16)) >>> 0) / 4294967295 * 2 - 1; };
  const one = (x, z) => { const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
    return (h(i, j) * (1 - a) + h(i + 1, j) * a) * (1 - b) + (h(i, j + 1) * (1 - a) + h(i + 1, j + 1) * a) * b; };
  return (x, z) => one(x / size, z / size) * .7 + one(x / size * 2.3 + 17, z / size * 2.3 - 5) * .3;
}

// Illustrated arrival buildings, ski runs and the familiar coloured gondolas
// share the existing mountain. Their courts and access paths stay fixed.
export function buildArrivalSite(s, api) {
  const layout=TERRAIN_SITES[s.id]; if(!layout) return null;
  const {THREE,M,add,box,cyl,house,part,anims,P,SURF,heightAtXZ,snowRoof,pisteMat}=api;
  const [sx,sz]=P(...s.lonlat), features=[];
  const layer=name=>{const g=new THREE.Group();g.name=name;g.position.set(sx,SURF,sz);g.rotation.y=layout.rotation;return g;};
  const landscape=layer('site-ground'), identity=layer('site-identity'), context=layer('site-context');
  const land=layer('ski-land'); // a ski hill's runs and wood: the land's, not the place's (SKI_LAND)
  const ground=(x,z)=>{const p=sitePoint(s,x,z,P);return heightAtXZ(...p);};
  const stage=(name)=>{const p=part(context,name);p.userData.detailStage=name;return p;};
  const roads=stage('road'), facilities=stage('facilities'), small=stage('small');
  const gravel=M(0xd4cfbd), asphalt=M(0x8a918b), stone=M(0xb7b1a1), timber=M(0x7c563b);
  const cream=M(0xf0e9d9), glass=M(0x64828b,{roughness:.35}), ink=M(0x454d4d);

  function feature(name,x,z,scale,build,maximum=3.15) {
    const anchor=part(identity,name+'-anchor',x,z); anchor.position.y=ground(x,z)+.012;
    const visual=part(anchor,name); visual.scale.setScalar(scale); build(visual);
    features.push({anchor,visual,nearScale:scale,farScale:scale*maximum}); return visual;
  }
  function ribbon(parent,points,width,mat,offset=.014) {
    const curve=new THREE.CatmullRomCurve3(points.map(([x,z])=>new THREE.Vector3(x,0,z)),false,'centripetal');
    const pts=curve.getPoints(Math.max(12,points.length*10)), vertices=[];
    const edge=(p,t,side)=>{const x=p.x-t.z*width*.5*side,z=p.z+t.x*width*.5*side;return[x,ground(x,z)+offset,z];};
    for(let i=0;i<pts.length-1;i++) {
      const a=pts[i],b=pts[i+1],ta=curve.getTangent(i/(pts.length-1)),tb=curve.getTangent((i+1)/(pts.length-1));
      const l=edge(a,ta,1),r=edge(a,ta,-1),ll=edge(b,tb,1),rr=edge(b,tb,-1);
      vertices.push(...l,...ll,...r,...r,...ll,...rr);
    }
    const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));geo.computeVertexNormals();
    return add(parent,geo,mat);
  }
  function parking(x,z,w=.36,d=.23) {
    const y=ground(x,z)+(precinct?-.002:.018);
    box(facilities,w,.014,d,asphalt,x,y,z);
    box(facilities,w,.018,.014,stone,x,y,z-d/2);
    for(let i=0;i<=4;i++) box(small,.004,.003,d*.55,cream,x-w*.45+i*w*.225,y+.015,z-d*.12);
    for(const [off,color] of [[-.31,0xe9e2d5],[.15,0x657f88]]) {
      const car=part(small,'parked-car',x+w*off,z-d*.13);car.position.y=y+.018;
      box(car,.052,.022,.087,M(color),0,.009,0);box(car,.042,.021,.044,glass,0,.031,-.005);
      for(const xx of [-.027,.027]) for(const zz of [-.025,.025])box(car,.009,.017,.020,ink,xx,0,zz);
    }
  }
  function cafe(x,z) {
    const o=house(facilities,{x,z,y:ground(x,z)+.012,w:.26,d:.18,h:.14,rh:.07,wall:cream,roof:snowRoof});
    box(o,.10,.07,.008,glass,.045,.035,.094);box(o,.055,.11,.009,timber,-.07,0,.094);
    box(o,.27,.016,.07,M(0x7c9276),0,.12,.116);
    const y=ground(x+.18,z+.08);cyl(small,.035,.035,.009,timber,x+.18,y+.075,z+.08,8);
    cyl(small,.007,.009,.075,ink,x+.18,y,z+.08,5);
  }
  function cedar(x,z,h=.38) {
    const y=ground(x,z);cyl(landscape,.015,.024,h*.35,timber,x,y,z,6);
    for(let i=0;i<3;i++) add(landscape,new THREE.ConeGeometry(h*(.27-i*.045),h*.61,7),M(i===1?0x3d6346:0x34583e),x,y+h*(.46+i*.18),z);
  }
  // A ski hill: the runs from the ground's own heights (ski-runs.js: the face that climbs most, the runs down its fall
  // line), cut as bands through a conifer wood (SKI_LOOK), in the site's `land` (SKI_LAND). Four meshes a site, in
  // materials the map already has (pisteMat, firMat, firSnowMat): the runs, the wood's ground sheet, the firs' green,
  // their snow. Without the finer heights (or no face found) the hill keeps the one sketched run to the lift's top
  // station, with no wood. Returns where the lift's top station stands.
  function skiHill(fallback) {
    const L=SKI_LOOK,W=L.wood,F=L.firs,[sx0,sz0]=P(...s.lonlat),a=layout.rotation,ca=Math.cos(a),sa=Math.sin(a);
    const local=([x,z])=>{const dx=x-sx0,dz=z-sz0;return[ca*dx-sa*dz,sa*dx+ca*dz];}; // world to the site's own (sitePoint's inverse)
    const clear=skiClear(s,P),plan=planSkiRuns({base:[sx0,sz0],unitKm:KM_PER_UNIT,heading:SKI_FACE[s.id]??null,heightAt:(x,z)=>detailHeightAt(lonOf(x),latOf(z)),blocked:clear.taken});
    if(plan)skiTried[s.id]=plan.tried;
    skiReport[s.id]=plan?{heading:plan.heading,km:plan.km,rise:plan.rise&&Math.round(plan.rise),slope:plan.slope&&+plan.slope.toFixed(1),blocked:plan.blockedShare&&+plan.blockedShare.toFixed(2)}:null;
    const runs=plan?.runs.length?plan.runs.map(r=>r.map(local)):fallback?[fallback.points]:[];
    if(!plan?.runs.length||!api.firMat){for(const run of runs)ribbon(landscape,run,fallback?.width??L.width,pisteMat,L.lift);return null;}
    // the runs, one mesh
    let triangles=0;{const position=[];for(const run of runs){const m=ribbon(land,run,L.width,pisteMat,L.lift);position.push(...m.geometry.attributes.position.array);m.geometry.dispose();land.remove(m);}
      const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(position,3));geometry.computeVertexNormals();
      const mesh=new THREE.Mesh(geometry,pisteMat);mesh.receiveShadow=true;mesh.name='ski-hill-runs';land.add(mesh);triangles+=position.length/9;}
    // how far a point is from the nearest run's middle line
    const segs=runs.flatMap(r=>r.slice(1).map((q,i)=>[r[i],q]));
    const off=(x,z)=>{let d=1e9;for(const [p,q] of segs){const ux=q[0]-p[0],uz=q[1]-p[1],l=ux*ux+uz*uz||1,t=Math.max(0,Math.min(1,((x-p[0])*ux+(z-p[1])*uz)/l));d=Math.min(d,Math.hypot(x-p[0]-ux*t,z-p[1]-uz*t));}return d;};
    const tops=runs.map(r=>r[0]),reach=Math.max(...tops.map(t=>Math.hypot(...t)));
    // the lift: up the middle of the runs, SKI_LIFT of the way to the two middle runs' tops (its top station stands
    // there; layout.uphill is only the small level pad the ground was baked with, which on GALA lies toward the gorge)
    const mid=tops.length>1?[0,1].map(k=>(tops[tops.length/2-1|0][k]+tops[tops.length/2|0][k])/2):tops[0];
    const liftTop=[mid[0]*SKI_LIFT,mid[1]*SKI_LIFT];
    // its own ground the wood keeps off: the base's snowfield (`foot`), its roads, the lift line
    const lines=[...layout.roads,{points:[[0,0],liftTop],width:.07}];
    const ownKeeps=(x,z,pad)=>Math.hypot(x,z)<W.foot||lines.some(r=>r.points.slice(1).some((q,i)=>{const p=r.points[i],ux=q[0]-p[0],uz=q[1]-p[1],l=ux*ux+uz*uz||1,t=Math.max(0,Math.min(1,((x-p[0])*ux+(z-p[1])*uz)/l));return Math.hypot(x-p[0]-ux*t,z-p[1]-uz*t)<r.width/2+pad;}));
    // the wood: a cell is wood if it is within the (ragged) band of a run, not on a run, not past the tops by more than
    // `beyond`, on ground the hill may have
    const rim=rimNoise(s.id.length*131+7,.22),faceLocal=plan.heading-a*180/Math.PI; // (the face in the site's own frame)
    const inWood=(x,z)=>{const d=off(x,z),r=Math.hypot(x,z);
      if(d<L.width/2-.01||d>W.band*(1+W.ragged*rim(x,z))||r>reach+W.beyond*(1+rim(z,x))||ownKeeps(x,z,.02))return false;
      const aside=Math.abs(((Math.atan2(x,-z)*180/Math.PI-faceLocal)%360+540)%360-180); // degrees off the face, from the base
      if(aside>SKI_RUNS.fan+W.flank*(1+W.ragged*rim(x*1.7,z*1.7)))return false;
      return clear.wood(...sitePoint(s,x,z,P));};
    const C=W.cell,n=Math.ceil((reach+W.band*1.4)/C),cells=new Uint8Array((2*n+1)*(2*n+1)),idx=(i,j)=>(j+n)*(2*n+1)+i+n;
    let woodCells=0;
    for(let j=-n;j<=n;j++)for(let i=-n;i<=n;i++)if(inWood((i+.5)*C,(j+.5)*C)){cells[idx(i,j)]=1;woodCells++;}
    // the sheet: each wood cell a square on the ground (heights at its corners, shared with its neighbours)
    const position=[],hAt=new Map(),corner=(i,j)=>{const k=i+','+j;if(!hAt.has(k))hAt.set(k,ground(i*C,j*C)+W.lift);return[i*C,hAt.get(k),j*C];};
    for(let j=-n;j<n;j++)for(let i=-n;i<n;i++)if(cells[idx(i,j)]){const p00=corner(i,j),p10=corner(i+1,j),p01=corner(i,j+1),p11=corner(i+1,j+1);position.push(...p00,...p01,...p10,...p10,...p01,...p11);}
    { const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(position,3));geometry.computeVertexNormals();
      const mesh=new THREE.Mesh(geometry,api.firMat);mesh.receiveShadow=true;mesh.name='ski-hill-wood';land.add(mesh);triangles+=position.length/9; }
    // the firs on the wood, a little in from a run's edge
    let seed=s.id.length*97+13;const rnd=()=>{seed=(seed*16807)%2147483647;return seed/2147483647;};
    const trees=[],cellOf=(x,z)=>cells[idx(Math.floor(x/C),Math.floor(z/C))];
    for(let z=-n*C;z<n*C;z+=F.step)for(let x=-n*C;x<n*C;x+=F.step){
      const tx=x+(rnd()-.5)*F.step*.9,tz=z+(rnd()-.5)*F.step*.9,h=F.height[0]+(F.height[1]-F.height[0])*rnd();
      if(trees.length>=F.most||!cellOf(tx,tz)||off(tx,tz)<L.width/2+F.clear||ownKeeps(tx,tz,.05))continue;
      trees.push([tx,ground(tx,tz),tz,h]);
    }
    Object.assign(skiReport[s.id],{runs:runs.length,woodCells,firs:trees.length,top:tops.map(t=>t.map(v=>+v.toFixed(2)))});
    // one merged mesh for the green and one for the snow (the site's models are baked as plain meshes, so not instanced);
    // the cones five-sided and open at the foot (the wood's sheet is under them): a fir is 5 triangles a tier
    const m=new THREE.Matrix4(),q=new THREE.Quaternion(),v=new THREE.Vector3(),sc=new THREE.Vector3();
    for(const [mat,lift,tiers] of [[api.firMat,0,[[.3,.62,.18],[.2,.5,.52]]],[api.firSnowMat,.012,L.snowCap]]){
      const position=[],normal=[];
      for(const [radius,tall,at] of tiers){
        const cone=new THREE.ConeGeometry(radius,tall,5,1,true).translate(0,tall/2+at,0).toNonIndexed();
        for(const [x,y,z,h] of trees){
          const one=cone.clone().applyMatrix4(m.compose(v.set(x,y+lift*h,z),q,sc.set(h,h,h)));
          position.push(...one.attributes.position.array);normal.push(...one.attributes.normal.array);one.dispose();
        }
        cone.dispose();
      }
      const geometry=new THREE.BufferGeometry();
      geometry.setAttribute('position',new THREE.Float32BufferAttribute(position,3));geometry.setAttribute('normal',new THREE.Float32BufferAttribute(normal,3));
      const mesh=new THREE.Mesh(geometry,mat);mesh.castShadow=mesh.receiveShadow=true;mesh.name='ski-hill-firs';land.add(mesh);triangles+=position.length/9;
    }
    skiReport[s.id].triangles=triangles;
    return liftTop;
  }
  function gondola(points, colour, clearance) {
    // Lift equipment resolves with the approach, when the station has reached
    // its native size. Fixed cables never cut through its enlarged far symbol.
    const lift = part(roads, 'gondola-' + s.id), steel = M(0x777777), wire = M(0x333333);
    const route = new THREE.CatmullRomCurve3(points.map(([x,z])=>new THREE.Vector3(x,0,z)),false,'centripetal');
    const supports = [0,.5,1].map(t=>{const p=route.getPointAt(t);p.y=ground(p.x,p.z)+clearance;return p;});
    const sag = .018, spanAt = (index,t) => {
      const p = route.getPointAt((index+t)/2);
      p.y = THREE.MathUtils.lerp(supports[index].y,supports[index+1].y,t)-4*sag*t*(1-t);return p;
    };
    // Sample the actual slope between pylons too: exaggerating terrain must
    // not bury a hanging cabin in a ridge between two otherwise clear ends.
    for(let span=0;span<2;span++) {
      let raise=0;
      for(let i=0;i<=24;i++){const p=spanAt(span,i/24);raise=Math.max(raise,ground(p.x,p.z)+clearance-p.y);}
      supports[span].y+=raise;supports[span+1].y+=raise;
    }
    const lane=.052, samples=[], normals=[];
    for(let i=0;i<=48;i++) {
      const t=i/48,span=Math.min(1,Math.floor(t*2)),p=spanAt(span,t*2-span),dir=route.getTangentAt(t);
      samples.push(p);normals.push(new THREE.Vector3(-dir.z,0,dir.x).normalize());
    }
    const loop = samples.map((p,i)=>p.clone().addScaledVector(normals[i],lane))
      .concat(samples.map((p,i)=>p.clone().addScaledVector(normals[i],-lane)).reverse());
    const cable = new THREE.CatmullRomCurve3(loop,true,'centripetal');
    add(lift,new THREE.TubeGeometry(cable,120,.003,5,true),wire);
    supports.forEach((p,i)=>{
      const base=ground(p.x,p.z),top=part(lift,'lift-pylon-'+i,p.x,p.z);top.position.y=base;
      cyl(top,.006,.009,p.y-base,steel,0,0,0,6);
      const tangent=route.getTangentAt(i/2);top.rotation.y=-Math.atan2(tangent.z,tangent.x);
      box(top,.012,.009,lane*2+.025,steel,0,p.y-base-.009,0);
    });
    for(let i=0;i<3;i++) {
      const cabin=part(lift,'gondola-cabin-'+i);cabin.userData.anim=true;cabin.scale.setScalar(.45);
      // Original cabin proportions and each resort's original identifying colour.
      box(cabin,.12,.10,.10,M(colour),0,-.05,0);box(cabin,.125,.035,.105,M(0x2a3442),0,-.005,0);
      box(cabin,.13,.015,.11,M(0xf2f2ee),0,.05,0);box(cabin,.012,.07,.012,M(0x555555),0,.065,0);
      const update=t=>{
        const u=((t*.035+i/3)%1+1)%1||0,p=cable.getPointAt(u),d=cable.getTangentAt(u);
        cabin.position.copy(p);cabin.position.y-=.135*.45;
        cabin.rotation.y=Math.atan2(d.x,d.z);
      };
      update(0);anims.push({o:cabin,kind:'extra',update});
    }
  }
  const precinct=ART.model && s.id==='yahiko';
  if (!precinct) for(const r of layout.roads) ribbon(roads,r.points,r.width,asphalt);

  if(['yahiko','gala','naeba'].includes(s.id)) {
    const visual=part(identity,'landmark');visual.position.y=ground(0,0)+(api.landmarkLift ?? .04); // (its court is the land's: site-ground.js)
    api.buildLandmark(s.id,visual);
    features.push({visual,legacy:true});
  }
  if(precinct) {
    // The nine specimen cedars already belong to the hall. Keep the gate on its axis,
    // not on the traffic lane. A narrower stone stair brings the court down to the fork.
    const path=M(0xb4a280), gravelEdge=M(0x92896f), basalt=M(0x807867);
    ribbon(roads,[[-.34,.65],[-.36,.739],[-.18,.756],[.04,.76],[.52,.762],[.74,.80],[1.03,.846],[1.23,.825]],.038,gravelEdge,.008);
    ribbon(roads,[[.486,.76],[.486,.653]],.041,gravelEdge,.009);
    // Stop both runs on the stone abutments. Only the arched bridge crosses the pond.
    ribbon(roads,[[.487,.669],[.35,.669],[.301,.669]],.027,path,.009);
    ribbon(roads,[[.159,.669],[.094,.683],[0,.70]],.027,path,.009);
    // The terminal two survey points are (.163,.307) and (.319,.271) in this frame.
    // Place the platform on the south side, rather than draping a road across the rails.
    const platform=part(facilities,'yahiko-stop',.247,.329);
    platform.rotation.y=.221; platform.position.y=ground(.247,.329);
    box(platform,.177,.025,.041,basalt,0,-.009,0);
    for(const dx of [-.061,.008,.058])box(platform,.004,.037,.005,timber,dx,.016,.012);
    box(platform,.157,.006,.05,M(0x4d5652),0,.053,0);
    ribbon(roads,[[.24,.339],[.237,.393],[.181,.411],[.098,.36],[.034,.332]],.029,path,.009);
    ribbon(roads,[[0,.776],[0,.674],[0,.31],[0,.087]],.061,path,.006);
    for(let i=0;i<15;i++) {
      const z=.346+i*.023, y=ground(0,z)+.009;
      box(roads,.082,.014,.024, i%4 ? stone : path,0,y-.014,z);
      for (const sign of [-1,1]) box(roads,.011,.022,.024,basalt,.046*sign,y-.017,z);
    }
    for(const x of [-.065,.065])for(const z of [.39,.60]) {
      const y=ground(x,z);cyl(small,.004,.006,.032,basalt,x,y,z,6);
      box(small,.013,.012,.013,cream,x,y+.029,z);box(small,.019,.004,.019,ink,x,y+.041,z);
    }
    // A compact pull-off and a low tea shop stand on the same level strip at the foot.
    parking(.487,.643,.215,.126);
    ribbon(roads,[[-.18,.76],[-.20,.69]],.032,path,.007);
    const tea=house(facilities,{x:-.23,z:.626,y:ground(-.23,.626),w:.16,d:.107,h:.068,rh:.048,wall:cream,roof:snowRoof});
    box(tea,.068,.041,.006,timber,.012,0,.055);
    box(tea,.172,.007,.032,M(0x516c60),0,.047,.065);
    for(const x of [-.25,-.231,-.212,-.193])box(small,.015,.029,.004,M(0x455770),x,ground(x,.69)+.028,.692);
  } else if(s.id==='yahiko') {
    for(const [x,z,h] of [[-.48,-.48,.45],[-.54,-.2,.36],[-.45,.11,.42],[.48,-.45,.47],[.5,-.15,.39],[.44,.13,.34],[-.2,-.65,.47],[.12,-.7,.53],[.38,-.65,.44],[-.61,-.62,.42],[.67,-.42,.39],[-.68,-.04,.38]])cedar(x,z,h);
    parking(.57,.56,.39,.25);cafe(-.38,.57);
    ribbon(roads,[[.35,.57],[.14,.54],[0,.53]],.06,gravel);
  } else if(s.id==='gala') {
    parking(.84,.23,.29,.22);
  } else if(s.id==='naeba') {
    parking(.47,.15,.28,.31);
  } else if(s.id==='ishiuchi') {
    feature('resort-centre',0,0,.42,g=>{
      house(g,{w:.78,d:.53,h:.30,rh:.17,wall:cream,roof:snowRoof});
      box(g,.63,.15,.014,glass,0,.09,.27);box(g,.84,.025,.18,snowRoof,0,.27,.32);
    });
    parking(.29,.28,.32,.23);
  } else if(s.id==='myoko') {
    // Myoko Kogen is a region at the mountain foot, not another miniature Mt Myoko.
    // (12-12: from afar it was one dark grey block. The red-roofed hotel on the mountainside is what Myoko is known by)
    if(SIGHT_FINE_ON) feature('highland-lodge',0,0,.5,g=>{const red=M(0xb5332a);
      house(g,{w:.95,d:.46,h:.34,rh:.26,wall:cream,roof:red});house(g,{w:.4,d:.5,h:.46,rh:.3,wall:cream,roof:red,x:-.1,z:.02,ry:Math.PI/2});
      box(g,.8,.05,.012,glass,0,.12,.235);box(g,.8,.05,.012,glass,0,.23,.235);});
    else feature('highland-lodge',0,0,.42,g=>house(g,{w:.75,d:.5,h:.36,rh:.29,wall:timber,roof:snowRoof}));
    feature('highland-inn',-.18,-.12,.25,g=>house(g,{w:.55,d:.45,h:.32,rh:.25,wall:cream,roof:snowRoof}),2.4);
    for(const [x,z] of [[-.38,-.12],[-.25,-.41],[.23,-.39],[.38,-.15]])cedar(x,z,.30);
    gondola([[-.02,.13],[-.12,-.07],[-.20,-.25]],0x2b8fd6,.36);
    skiHill(null); // (no top station of its own: the runs and the wood only)
  }

  if(layout.uphill) {
    const [ux,uz]=skiHill(slopePath(layout))||layout.uphill;
    feature('slope-station',ux,uz,.20,g=>{
      box(g,.46,.26,.34,cream);box(g,.53,.06,.4,snowRoof,0,.26,0);
      box(g,.24,.10,.012,glass,0,.10,.177);
    },2.0);
    gondola([[-.12,0],[ux*.55,uz*.55],[ux,uz]],
      s.id==='gala'?0xff9f1c:s.id==='naeba'?0xd8402f:0xffd23f,s.id==='naeba'?.92:s.id==='gala'?.65:.32);
  }
  const focus=new THREE.Vector3(sx,SURF+heightAtXZ(sx,sz)+.22,sz);
  identity.updateMatrixWorld(true);landscape.updateMatrixWorld(true);context.updateMatrixWorld(true);
  const bounds=new THREE.Box3().setFromObject(landscape).union(new THREE.Box3().setFromObject(identity)).union(new THREE.Box3().setFromObject(context));
  land.updateMatrixWorld(true);
  return {landscape,identity,context,features,focus,bounds,land:land.children.length?land:null};
}
