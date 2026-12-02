import { TERRAIN_SITES, sitePoint, slopePath } from './terrain-sites.js';

// Illustrated arrival buildings, ski runs and the familiar coloured gondolas
// share the existing mountain. Their courts and access paths stay fixed.
export function buildArrivalSite(s, api) {
  const layout=TERRAIN_SITES[s.id]; if(!layout) return null;
  const {THREE,M,add,box,cyl,house,part,anims,P,SURF,heightAtXZ,snowRoof,pisteMat}=api;
  const [sx,sz]=P(...s.lonlat), features=[];
  const layer=name=>{const g=new THREE.Group();g.name=name;g.position.set(sx,SURF,sz);g.rotation.y=layout.rotation;return g;};
  const landscape=layer('site-ground'), identity=layer('site-identity'), context=layer('site-context');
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
    const y=ground(x,z)+.018;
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
  for(const r of layout.roads) ribbon(roads,r.points,r.width,asphalt);

  if(['yahiko','gala','naeba'].includes(s.id)) {
    const visual=part(identity,'landmark');visual.position.y=ground(0,0)+(api.landmarkLift ?? .04); // (its court is the land's: site-ground.js)
    api.buildLandmark(s.id,visual);
    features.push({visual,legacy:true});
  }
  if(s.id==='yahiko') {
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
    feature('highland-lodge',0,0,.42,g=>house(g,{w:.75,d:.5,h:.36,rh:.29,wall:timber,roof:snowRoof}));
    feature('highland-inn',-.18,-.12,.25,g=>house(g,{w:.55,d:.45,h:.32,rh:.25,wall:cream,roof:snowRoof}),2.4);
    for(const [x,z] of [[-.38,-.12],[-.25,-.41],[.23,-.39],[.38,-.15]])cedar(x,z,.30);
    gondola([[-.02,.13],[-.12,-.07],[-.20,-.25]],0x2b8fd6,.36);
  }

  if(layout.uphill) {
    const [ux,uz]=layout.uphill;
    const piste=slopePath(layout);
    if(s.id==='ishiuchi') {
      // Three runs distinguish Maruyama, using the existing cleared corridor.
      const shifted=offset=>piste.points.map(([x,z],i)=>{
        const a=piste.points[Math.max(0,i-1)],b=piste.points[Math.min(piste.points.length-1,i+1)];
        const length=Math.hypot(b[0]-a[0],b[1]-a[1]);return[x-(b[1]-a[1])/length*offset,z+(b[0]-a[0])/length*offset];
      });
      for(const side of [-1,0,1])ribbon(landscape,shifted(side*piste.width*.33),piste.width*.22,pisteMat,.022);
    } else ribbon(landscape,piste.points,piste.width,pisteMat,.022);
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
  return {landscape,identity,context,features,focus,bounds};
}
