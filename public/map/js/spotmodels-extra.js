// Illustrated landmarks, using the original palette, baked meshes and frame loop.
// Deliberately symbolic, not reconstructions. Never consume the world's random stream.
import { TREE, natureTreeMaterial } from './trees.js';
import { hasFineSight } from './sight-fine.js';
export function extraModels({THREE,M,add,box,cyl,ball,disc,house,prism,person,bake,anims,riverMat,treeMats,mtnMat,near,fine}) {
  const white=M(0xf6f1e7),roof=M(0x46525e),wood=M(0x8a5a3b),dark=M(0x5b3e2b);
  const stone=M(0x9a9488),pale=M(0xe3ccb0),gold=M(0xe7b64d),glass=M(0x6aafc7,{roughness:.28});
  const copper=M(0xc48750,{metalness:.45,roughness:.34}),silver=M(0xd6e4e7,{metalness:.45,roughness:.28});
  const group=(g,x=0,y=0,z=0)=>{const p=new THREE.Group();p.position.set(x,y,z);g.add(p);return p;};
  // Bake BEFORE tagging as animated: moving assemblies still cost only one mesh per material.
  const motion=(o,name,update)=>{bake(o);o.name=name;o.userData.anim=true;anims.push({o,kind:'extra',update});};
  const tree=(g,x,z,s=1,i=0)=>{const leaf=natureTreeMaterial(treeMats[i%2]),m=new THREE.Mesh(TREE.broad,near.far(leaf));near.tree(g,x,z,s*1.3,0,leaf,[m]); // (the crown in layers up close: sight-near.js)
    m.position.set(x,0,z);m.scale.setScalar(s);m.castShadow=m.receiveShadow=true;g.add(m);};
  const torus=(g,r,t,mat,x,y,z,sx=1,sz=1,arc=Math.PI*2)=>{const m=add(g,new THREE.TorusGeometry(r,t,5,32,arc),mat,x,y,z);m.rotation.x=-Math.PI/2;m.scale.set(sx,sz,1);return m;};
  const rail=(g,x1,x2,y,z)=>{box(g,x2-x1,.025,.025,white,(x1+x2)/2,y,z);for(let x=x1;x<x2+.01;x+=.16)cyl(g,.012,.012,.16,white,x,y-.16,z,5);};
  const ripple=(g,x,z,r,phase,sx=1,sz=1)=>{const p=group(g,x,.085,z);torus(p,r,.011,M(0xc4e6df),0,0,0,sx,sz,Math.PI*1.55);motion(p,'spring-ripple',t=>{const u=(t*.28+phase)%1;p.scale.setScalar(.45+u*.8);p.position.y=.085+Math.sin(u*Math.PI)*.012;});};
  const roofTier=(g,w,d,h,y)=>{add(g,prism([[-w/2,0],[-w*.34,h*.35],[0,h],[w*.34,h*.35],[w/2,0]],d),roof,0,y,0);box(g,w,.035,d,roof,0,y-.025,0);box(g,.035,.025,d+.06,pale,0,y+h,0);};
  return {
    shibata_castle(g) {
      if (hasFineSight('shibata_castle')) return fine(g, 'shibata_castle'); // (art review 12-11: rebuilt from the asset library, sight-fine.js; ?sightfine=off: the old one)
      box(g,2.15,.06,.46,riverMat,0,.015,.70);
      box(g,1.4,.28,1.07,stone,0,0,-.12);
      // Staggered masonry joints, black lower walls and white plaster upper storeys.
      for(let row=0;row<3;row++)for(let j=0;j<7;j++)box(g,.16,.012,.009,pale,-.60+j*.20+(row%2)*.05,.05+row*.075,.419);
      for(let i=0;i<3;i++) {
        const w=1.20-i*.24,d=.88-i*.17,y=.28+i*.43;
        const storey=group(g,0,y,-.12);
        box(storey,w,.30,d,white);box(storey,w+.012,.13,d+.012,roof);
        for(let j=-2;j<=2;j++)if(Math.abs(j*.18)<w/2-.06){box(storey,.055,.105,.014,dark,j*.18,.16,d/2+.008);box(storey,.008,.105,.018,white,j*.18,.16,d/2+.017);}
        for(const x of [-w/2,w/2])for(const z of [-.16,.16])box(storey,.015,.11,.065,dark,x,.16,z);
        roofTier(storey,w+.22,d+.18,.20,.30);
      }
      // T roof and three shachi: curved bodies, raised tails, distinct heads.
      const cross=group(g,0,1.48,-.34);cross.rotation.y=Math.PI/2;roofTier(cross,.62,.23,.18,0);
      for(const [x,z,ry] of [[-.36,-.12,-1],[.36,-.12,1],[0,-.65,0]]){
        const fish=group(g,x,1.63,z);fish.rotation.y=ry*Math.PI/2;
        const curve=new THREE.CatmullRomCurve3([new THREE.Vector3(0,0,0),new THREE.Vector3(0,.09,-.04),new THREE.Vector3(0,.18,.03)]);
        add(fish,new THREE.TubeGeometry(curve,8,.025,5,false),gold);ball(fish,.045,gold,0,0,.015,7);
        add(fish,prism([[-.06,0],[0,.07],[.06,0]],.025),gold,0,.17,.03);
      }
      // A timber bridge, visitor and pine frame the keep without enclosing it in a disc.
      for(let i=0;i<8;i++)box(g,.30,.035,.07,wood,.72,.11,.45+i*.07);
      for(const x of [.55,.89]){box(g,.025,.025,.62,dark,x,.29,.70);for(const z of [.46,.72,.98])cyl(g,.018,.018,.22,dark,x,.08,z,5);}
      // Outside the keep's side and moat approach; the old canopy stood over the eaves from the near views.
      tree(g,-1.70,-.90,.75);person(g,.72,.85,0xd8402f,.15);
      const pennant=group(g,-.75,.18,.22);cyl(pennant,.014,.014,.65,dark);
      const cloth=group(pennant,0,.62,0);box(cloth,.21,.33,.018,M(0xd8402f),.105,-.33,0);box(cloth,.065,.065,.02,pale,.105,-.17,.005);
      motion(cloth,'castle-banner',t=>cloth.rotation.y=Math.sin(t*1.8)*.20);
      return 1.93;
    },
    aga_cruise(g) {
      disc(g,1.42,riverMat,0,.035,0,1.06,.64);
      // Banks and mooring platform are scenery; the whole vessel moves as one baked assembly.
      for(const [x,z] of [[-1.15,-.50],[1.16,-.42]]){ball(g,.29,stone,x,.05,z,8).scale.set(1,.5,.8);tree(g,x,z,.9);}
      for(let j=0;j<14;j++)box(g,.09,.06,.34,wood,-.65+j*.10,.06,.85);
      for(const x of [-.64,.62])cyl(g,.035,.045,.32,dark,x,0,.85,7);
      person(g,.40,.88,0xe6aa36,.12);
      const boat=group(g,0,.11,0);
      // Custom pointed hull rather than a capsule: waterline, rubbing strake and deck.
      const hullShape=new THREE.Shape();hullShape.moveTo(-.88,-.24);hullShape.lineTo(.58,-.24);hullShape.quadraticCurveTo(.95,0,.58,.24);hullShape.lineTo(-.88,.24);hullShape.closePath();
      const hullGeo=new THREE.ExtrudeGeometry(hullShape,{depth:.20,bevelEnabled:true,bevelSegments:1,steps:1,bevelSize:.04,bevelThickness:.025});hullGeo.rotateX(-Math.PI/2);
      add(boat,hullGeo,white);box(boat,1.48,.055,.51,M(0x315e91),-.12,.06,0);box(boat,1.39,.035,.45,pale,-.13,.22,0);
      box(boat,1.10,.29,.38,white,-.17,.25,0);
      for(const z of [-.197,.197])for(let i=0;i<6;i++)box(boat,.12,.16,.015,glass,-.61+i*.17,.32,z);
      box(boat,.015,.16,.30,glass,.389,.32,0);box(boat,1.24,.045,.49,roof,-.17,.54,0);
      rail(boat,-.76,.69,.44,.235);rail(boat,-.76,.69,.44,-.235);
      cyl(boat,.015,.015,.35,white,.12,.58,0,6);box(boat,.17,.10,.015,M(0xd8402f),.20,.78,0);
      for(const x of [-.58,-.20,.18]){const ring=torus(boat,.049,.014,M(0xe96b45),x,.25,.255);ring.rotation.x=0;}
      person(boat,.61,.04,0xe6aa36,.25);person(boat,-.70,0,0xd8402f,.25);
      motion(boat,'river-cruise',t=>{boat.position.x=Math.sin(t*.34)*.20;boat.position.y=.11+Math.sin(t*1.6)*.018;boat.rotation.z=Math.sin(t*1.2)*.018;});
      for(let j=0;j<3;j++){const w=group(g,-.94-j*.10,.07,0);torus(w,.19+j*.08,.012,M(0xc4e6df),0,0,0,.65,1,Math.PI);motion(w,'boat-wake',t=>{w.position.x=-.94-j*.10+Math.sin(t*.34)*.20;w.scale.setScalar(.85+Math.sin(t*1.7-j)*.14);});}
      return 1.10;
    },
    tsubame_museum(g) {
      if (hasFineSight('tsubame_museum')) return fine(g, 'tsubame_museum');
      // A low modern exhibition hall, clerestory and broad glazed entrance: no house() here.
      box(g,1.94,.08,1.25,pale,0,0,-.10);
      box(g,1.75,.48,.68,white,0,.08,-.40);
      box(g,1.93,.075,.82,roof,0,.56,-.40);
      box(g,.70,.16,.38,glass,.38,.635,-.48);box(g,.81,.045,.46,roof,.38,.795,-.48);
      for(let i=0;i<7;i++)box(g,.13,.30,.018,glass,-.72+i*.24,.16,-.048);
      for(const x of [-.87,.87])box(g,.07,.47,.70,copper,x,.08,-.40); // a hair lower than the hall: no shared top face
      box(g,.48,.055,.33,copper,.26,.43,.08);for(const x of [.05,.47])cyl(g,.02,.02,.37,silver,x,.08,.19,6);
      for(let i=0;i<3;i++)box(g,.52+i*.09,.035,.13,pale,.26,.08-i*.025,.23+i*.10);
      // Hero object: an oversized hammered copper vessel, a visual symbol of Tsubame's craft.
      const cup=group(g,-.51,.64,-.35);
      const profile=[[0,0],[.20,0],[.28,.09],[.37,.64],[.33,.67],[.30,.14],[.17,.055],[0,.055]].map(p=>new THREE.Vector2(...p));
      add(cup,new THREE.LatheGeometry(profile,32),copper);torus(cup,.35,.025,gold,0,.65,0);
      for(let row=0;row<5;row++)for(let j=0;j<14;j++){const a=j/14*Math.PI*2+(row%2)*.22,r=.28+row*.017;const m=ball(cup,.023,gold,Math.cos(a)*r,.15+row*.095,Math.sin(a)*r,5);m.scale.y=.55;}
      // Outdoor demonstration: apron-clad artisan, anvil, copper bowl and moving hammer arm.
      const work=group(g,.35,.08,.64);
      box(work,.60,.10,.34,wood,0,.24,0);for(const x of [-.23,.23])box(work,.045,.24,.27,dark,x,0,0);
      cyl(work,.13,.15,.09,stone,0,.34,0,8);add(work,new THREE.SphereGeometry(.12,12,8,0,Math.PI*2,0,Math.PI/2),copper,0,.43,0);
      const artisan=person(work,-.53,.14,0x315e91,.04);artisan.scale.setScalar(1.8);box(artisan,.11,.15,.018,pale,0,.01,.065);
      const arm=group(work,-.43,.49,.04);cyl(arm,.026,.03,.43,wood,0,0,0,7);box(arm,.18,.075,.08,silver,0,.40,0);
      motion(arm,'craft-hammer',t=>{arm.rotation.z=-.98+.40*Math.cos(t*3.2);arm.rotation.x=.10;});
      // A tall spoon silhouette adds a second instantly readable metalwork shape.
      const spoon=group(g,.80,.65,-.42);spoon.rotation.z=-.28;box(spoon,.055,.48,.025,silver,0,0,0);ball(spoon,.12,silver,0,.56,0,12).scale.set(.78,1.35,.27);
      tree(g,-1.05,.24,.62);
      return 1.43;
    },
    ryugakubo(g) {
      const water=M(0x36aa99,{roughness:.22,metalness:.12});
      disc(g,1.27,stone,0,.025,0,1.05,.78);disc(g,1.18,water,0,.045,0,1.05,.78);
      // Open front edge, layered round canopies behind, rocks around a clear spring.
      for(let i=0;i<8;i++){const a=Math.PI*.06+i*Math.PI*.128;tree(g,Math.cos(a)*1.22,-Math.sin(a)*.90,.85+(i%3)*.14,i);}
      for(let i=0;i<14;i++){const a=i/14*Math.PI*2;ball(g,.10,stone,Math.cos(a)*1.19,.07,Math.sin(a)*.82,7).scale.set(1.3,.65,1);}
      // Raised boardwalk and shrine with curved roof and a vermilion torii.
      for(let i=0;i<13;i++)box(g,.09,.065,.32,wood,-.65+i*.105,.10,.84);
      for(const x of [-.65,.61])cyl(g,.025,.03,.34,dark,x,0,.84,6);
      house(g,{w:.40,d:.34,h:.37,rh:.22,wall:0x8a5a3b,roof:0x46525e,x:-.84,z:.39,y:.10});
      for(const x of [-1.03,-.65])cyl(g,.028,.037,.55,M(0xe0383b),x,.05,.66,8);
      box(g,.58,.05,.09,M(0xe0383b),-.84,.55,.66);box(g,.63,.04,.12,roof,-.84,.60,.66);box(g,.47,.03,.06,M(0xe0383b),-.84,.43,.66);
      person(g,.42,.83,0xe6aa36,.17);
      ripple(g,.10,-.03,.32,0,1,.70);ripple(g,.10,-.03,.32,.5,1,.70);
      return 1.13;
    },
    onogame(g) {
      if (hasFineSight('onogame')) return fine(g, 'onogame');
      // A continuous asymmetrical promontory with rock cliffs and grassy shoulders.
      const pos=[],green=[],NX=24,NZ=18;
      const height=(x,z)=>{const a=Math.max(0,1-((x-.13)/1.0)**2-((z+.18)/.70)**2);return Math.pow(a,.60)*1.74+Math.max(0,1-((x+.25)/1.2)**2-((z-.39)/.75)**2)*.14;};
      const v=(i,j)=>{const x=-1.45+i*2.9/NX,z=-1.12+j*2.32/NZ;return new THREE.Vector3(x,height(x,z),z);};
      for(let j=0;j<NZ;j++)for(let i=0;i<NX;i++)for(const tri of [[v(i,j),v(i,j+1),v(i+1,j)],[v(i+1,j),v(i,j+1),v(i+1,j+1)]]){
        if(tri.every(p=>p.y===0))continue;const n=new THREE.Vector3().crossVectors(tri[1].clone().sub(tri[0]),tri[2].clone().sub(tri[0])).normalize();
        const cliff=n.y<.55 && tri.some(p=>p.z<.12);(cliff?pos:green).push(...tri.flatMap(p=>p.toArray()));
      }
      for(const [p,mat] of [[pos,stone],[green,mtnMat[0]]]){const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(p,3));geo.computeVertexNormals();add(g,geo,mat);}
      // Small ascending path follows the surface rather than floating over the rock.
      for(let i=0;i<24;i++){const z=.92-i*.040,x=-.40+Math.sin(i*.13)*.22;disc(g,.038,pale,x,height(x,z)+.012,z,1,.8);}
      const flowers=group(g);
      for(let i=0;i<42;i++){
        const x=-.95+(i%9)*.205,z=.31+Math.floor(i/9)*.12,y=height(x,z)+.035;
        cyl(flowers,.008,.011,.11,mtnMat[1],x,y,z,5);
        for(let j=0;j<3;j++){const a=j*Math.PI*2/3;const petal=ball(flowers,.033,gold,x+Math.cos(a)*.021,y+.12,z+Math.sin(a)*.021,5);petal.scale.set(1,.55,1);}
      }
      motion(flowers,'coastal-flowers',t=>flowers.rotation.z=Math.sin(t*1.7)*.012);
      const hiker=person(g,-.39,.77,0xd8402f,height(-.39,.77)+.02);cyl(hiker,.035,.04,.12,pale,0,.24,0,8);
      // Wind over the headland: a pair of stylized seabirds on a gentle closed flight path.
      const birds=group(g,0,1.95,0);
      for(const [x,z] of [[-.28,0],[.35,.20]]){const b=group(birds,x,0,z);for(const sd of [-1,1]){const wing=add(b,prism([[0,0],[sd*.14,.06],[sd*.26,-.025]],.025),white);wing.rotation.x=.15;} }
      motion(birds,'headland-birds',t=>{birds.position.set(Math.sin(t*.45)*.25,1.95+Math.sin(t*.9)*.07,Math.cos(t*.45)*.15);birds.rotation.y=Math.sin(t*.45)*.35;});
      return 2.15;
    }
  };
}
