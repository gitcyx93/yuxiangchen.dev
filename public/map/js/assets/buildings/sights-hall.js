// Public halls, in metres. The city symbols and GALA keep one silhouette at all distances.
import * as THREE from 'three';
import { defineAsset, buildAsset } from '../core/registry.js';
import { assetMaterial } from '../core/look.js';
import { rng } from '../core/context.js';
import { Pieces, tone, mixc } from '../parts/pieces.js';
import { Soft, place, V } from '../parts/soft.js';

const PI = Math.PI, sides = [-1, 1];
const ring = (n, fn) => Array.from({ length: n }, (_, i) => fn(2 * PI * i / n, i));
const row = (n, pitch, fn) => Array.from({ length: n }, (_, i) => fn((i - (n - 1) / 2) * pitch, i));

// The map bakes the city and resort into static meshes. Keep repeated parts in their own
// named assembly so that the bake doesn't flatten their instance matrices to one copy.
function workshop(ctx) {
  const C = ctx.look.albedo, A = C.spot, P = new Pieces(), S = new Soft(), wet = new Pieces(), dry = new Pieces(), drySoft = new Soft(), g = new THREE.Group();
  // dry: what no snow lies on (indoors, under a roof, or the thing the place is known by); under(fn) draws into it
  let solid = P, soft = S;
  const under = fn => { solid = dry; soft = drySoft; fn(); solid = P; soft = S; };
  const box = (x,y,z,w,h,d,c,...angles) => solid.box(place(x,y,z,...angles),w,h,d,c);
  const waterBox = (x,y,z,w,h,d,c) => wet.box(place(x,y,z),w,h,d,c);
  const ball = (x,y,z,w,h,d,c,...angles) => soft.ball(place(x,y,z,...angles),w,h,d,c);
  const tube = (path,r,c,n) => S.tube(path, path.map(() => r), () => c, n);
  function copies(matrices, draw, snowHold = 1) {
    const part = new THREE.Group(), piece = new Pieces();
    part.userData.part = 'hall-bays'; g.add(part);
    draw((x,y,z,w,h,d,c,...angles) => piece.box(place(x,y,z,...angles),w,h,d,c));
    const mesh = new THREE.InstancedMesh(piece.geometry(), assetMaterial(ctx, { albedo: true, snowHold }), matrices.length);
    matrices.forEach((m,i) => mesh.setMatrixAt(i,m)); part.add(mesh);
  }
  // [radius, height, colour, water?], bottom to top. A zero radius closes the lid.
  function lathe(x,y,z,profile,n = 24,depth = 1) {
    const v = ([r,h],a) => V(x+r*Math.sin(a), y+h, z+depth*r*Math.cos(a));
    ring(n, a => {
      const b = a + 2*PI/n;
      for (let j = 1; j < profile.length; j++) {
        const u = profile[j-1], w = profile[j], c = w[2];
        const part = w[3] ? wet : solid;
        if (u[0]) part.tri(v(u,a),v(u,b),v(w,a),c);
        if (w[0]) part.tri(v(w,a),v(u,b),v(w,b),c);
      }
    });
  }
  function finish() {
    for (const part of [P,S,wet,dry,drySoft]) if (part.pos.length) {
      const geo = part.geometry(); geo.deleteAttribute('aSway');
      g.add(new THREE.Mesh(geo, assetMaterial(ctx, { albedo: true, roughness: part === wet ? .32 : .68, snowHold: part === P || part === S ? 1 : 0 })));
    }
    g.traverse(o => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });
    g.scale.setScalar(ctx.unit); return g;
  }
  return { C,A,P,S,g,under,box,waterBox,ball,tube,copies,lathe,finish };
}

function marineHall(ctx) {
  const { C,A,box,copies,tube,lathe,finish } = workshop(ctx);
  const glass = mixc(A.roofBlue,C.onsenEmerald,.38), random = rng(ctx.seed);
  box(-3,3,-7,28+random.jit(.16),6,14,C.panel);
  box(-3,4,-7,28.3,2.6,14.3,C.curtain);
  box(-3,6,-7,29,.45,14.8,C.steel);
  box(-3,6.34,-7,29.3,.38,15,C.panel);
  // The glass lobby projects on the street side, opposite the dolphin pool.
  box(-3,2.8,-14.5,15,5.6,2,glass);
  box(-3,3.6,-16,16,.45,5,C.panel);
  box(-3,.24,-16,17,.48,6,A.stonePale);
  box(-3,.1,-19.5,18,.2,1,A.stone);
  copies(row(7,2.3,x => place(x-3,0,-15.55)), b => {
    b(0,2.9,0,.18,5.7,.2,C.panel); b(0,1.85,-2.45,.23,3.6,.23,C.mullion);
  });
  copies(row(13,2.2,x => place(x-3,4,0)), b => b(0,0,.2,.2,2.7,.2,C.panel));
  // Lantern on its own drum. Glazing and ribs follow the same elliptical section.
  const dome = a => [8.4*Math.cos(a),1+7*Math.sin(a)];
  const bands = Array.from({length: 7}, (_,i) => [...dome(i*PI/12), tone(glass,1+i*.14+random.jit(.06))]);
  lathe(-4,6.5,-7,[[8.7,0],[8.7,1,C.panel],...bands],32,.84);
  copies(ring(16,a => place(-4,7.5,-7).scale(V(1,1,.84)).multiply(place(0,0,0,a))), b => {
    for (let i=0;i<6;i++) {
      const [r,h] = dome(i*PI/12), [r1,h1] = dome((i+1)*PI/12);
      b(0,(h+h1)/2-1,(r+r1)/2,.19,.21,Math.hypot(r1-r,h1-h)+.1,C.panel,0,Math.atan2(h1-h,r-r1));
    }
  });
  for (const i of [0,2,4]) {
    const [r,h] = dome(i*PI/12);
    tube(ring(32,a => V(-4+r*Math.sin(a),6.5+h,-7+.84*r*Math.cos(a))).concat(V(-4,6.5+h,-7+.84*r)),.13,C.panel);
  }
  lathe(-4,14.27,-7,[[1.45,0],[1.45,.55,C.steel],[0,.55,C.panel]]);
  lathe(7,0,11,[[15,0],[14.9,1.36,A.stone],[14,1.36,C.panel],[14,1.14,glass],[0,1.14,A.poolBlue,true]],36,.63);
  for (const x of [-3,17]) for (const r of [1.2,2]) {
    tube(ring(16,a => V(x+r*Math.cos(a),1.17,11+.65*r*Math.sin(a))).concat(V(x+r,1.17,11)),.09,C.feather,5);
  }
  box(1,.44,1.6,18,.88,3.4,A.stonePale);
  box(-3,2.3,.28,7,3.4,.28,C.curtain);
  box(-3,3.82,1.26,9,.3,2.8,A.roofBlue);
  for (const x of [-6.5,.5]) box(x,2.18,2.34,.24,3.1,.24,C.panel);
  return finish();
}

function dolphin(ctx) {
  const { A,C,S,ball,finish } = workshop(ctx);
  const blue = mixc(A.sign,A.roofBlue,.6), flick = rng(ctx.seed).jit(.45);
  S.tube([V(-5,-1+flick,0),V(-3,.1,0),V(-1,.7,0),V(1.5,.9,0),V(3.6,.55,0),V(4,.3,0)],
    [.28,.75,1.28,1.52,1.05,.35], () => blue, 12);
  ball(1.3,.08,0,2.7,.8,1.05,C.house.glassSky);
  ball(3.18,.8,0,1.12,1.04,1.07,blue);
  ball(4.36,.41,0,1.34,.36,.5,blue);
  S.tube([V(-.5,1.55,0),V(-1,2.8,0),V(-2,3.65,0)],[.84,.47,.04],()=>blue,7);
  for (const s of sides) {
    ball(-5.13,-.93+flick,s*1.13,.78,.23,1.56,blue,-s*.52);
    ball(1,-.08,s*1.49,.65,.29,1.49,blue,s*.62,s*.32);
    ball(3.44,.86,s*1.02,.19,.19,.14,C.dark);
  }
  return finish();
}

function seafoodMarket(ctx) {
  const { A,C,under,box,ball,copies,lathe,finish } = workshop(ctx);
  const random = rng(ctx.seed);
  box(0,.18,0,32+random.jit(.4),.36,18,A.stone);
  box(0,2.2,0,29,4.3,4.1,C.innWood);
  // An aisle runs between the open fish tables and the store rooms. Both streets have a front.
  for (const sign of sides) {
    box(0,5.3,sign*3.25,32,.52,7.1,C.totanBlue,0,sign*.28);
    box(0,4.35,sign*6.6,32,.4,.34,C.wood);
  }
  box(0,6.28,0,32.4,.52,.71,C.steel);
  copies(sides.flatMap(s => row(6,6,x => place(x,0,6*s,s===1?0:PI))), b => {
    b(0,2.4,0,.33,4.8,.33,C.woodPale); b(0,3.81,-.6,.22,.26,2,C.woodPale,0,.65);
    b(0,5.5,-3,.16,.16,7.25,C.steel,0,.28);
  });
  for (const parity of [0,1]) {
    const stripe = parity ? C.awningBlue : C.awningRed;
    copies(sides.flatMap(s => row(5,6,(x,i) => i%2===parity ? place(x,0,6*s,s===1?0:PI) : null).filter(Boolean)), b => {
      for (let i=0;i<7;i++) b((i-3)*.8,4.13,1.17,.8,.13,2.9,i%2?C.awningWhite:stripe,0,.27);
      b(0,3.51,2.56,5.6,.55,.12,stripe);
      b(0,.78,1.79,5,.92,1.65,C.woodPale);
      for (const s of sides) {
        b(s*1.25,1.26,1.79,2.42,.17,1.6,C.paper);
        for (let j=0;j<4;j++) b(s*(.36+j*.57),1.48,1.79,.35,.32,1.17,s===1?C.fauna.salmon:A.trainBand,.22);
      }
    }, 0); // (the stalls keep their awnings' stripes and their fish: swept, and under them)
  }
  under(() => { // the bowl of seafood is the market's sign: clear of snow, on a white roof
  lathe(0,6.35,0,[[2.63,0],[2.63,.85,C.lacquer],[3.5,1.13,C.tileRed],[5.53,3.16,C.lacquer],
    [6.2,5.03,C.lacquer],[6.28,5.46,C.gold],[5.94,5.55,C.tileRed],[0,5.55,C.plasterWhite]],32);
  ball(0,11.92,0,5.9,.78,5.9,C.feather);
  ring(7,(a,i) => {
    const c = [C.fauna.salmon,C.persimmon,C.jacketRed,C.dandelionGold,C.fauna.salmon,C.jacketRed,C.persimmon][i];
    box(3.62*Math.sin(a),12.75,3.62*Math.cos(a),2.32,.73,3.56,c,a,.17);
    for (const k of [-.8,.3]) box((3.62+k)*Math.sin(a),13.14-.17*k,(3.62+k)*Math.cos(a),2.34,.04,.18,C.paper,a,.17);
  });
  for (let i=0;i<12;i++) ball(Math.sin(i*2.4)*random.range(1,1.52),13+i*.06,Math.cos(i*2.4)*1.35,.56,.5,.56,i%2?C.persimmon:C.fauna.lacquer);
  ball(0,13.78,0,1,.8,1,C.leafPale);
  });
  return finish();
}

function skiStation(ctx) {
  const { g,C,A,box,copies,finish } = workshop(ctx);
  g.add(buildAsset('station-hall',{}, {...ctx,unit:1}).object);
  copies(row(8,5.82,x => place(x,15.3,0)), b => {
    for (let i=0;i<12;i++) {
      const a=(i+.5)*PI/12;
      b(0,9.76*Math.sin(a),9.76*Math.cos(a),.32,.34,2.65,A.trainBand,0,PI/2-a);
    }
    for (const s of sides) b(0,-7.65,9.64*s,.43,15.3,.46,C.panel);
  });
  for (const s of sides) {
    box(0,3.1,s*9.5,38,5,.2,C.curtain);
    box(0,6.7,s*10.6,41,.45,3.2,A.roofBlue);
    box(0,13.86,s*9.63,41,.41,.44,C.mullion);
    box(s*20.36,16.8,0,.33,4.6,14.4,C.curtain);
    box(s*20.36,20.1,0,.33,2.1,10,C.curtain);
    box(s*20.65,5.9,0,.9,11.8,7,C.curtain);
    box(s*22,6.28,0,4.6,.52,10,C.panel);
    for (const z of [-4,4]) box(s*23.8,3,z,.32,6,.32,C.steel);
    for (const z of [-2,0,2]) box(s*21.13,5.9,z,.14,11.8,.22,C.panel);
  }
  copies(row(13,3,x=>place(x,0,0)), b => {
    for (const s of sides) {
      b(0,3.13,9.7*s,.24,6.2,.35,C.mullion); b(0,9.9,9.69*s,.2,4.58,.18,C.panel);
    }
    b(0,4.52,17.88,2.17,1.58,.15,A.glassDeep);
  });
  box(0,1.1,11.18,42,2.2,3.68,A.stone);
  box(0,2.22,12.49,42,.11,.36,C.jacketYellow);
  box(0,2.03,15.4,40,.54,5,C.steel);
  for (const x of [-15,0,15]) {
    box(x,4.47,17.99,2.12,4.06,.2,A.trainBand);
    box(x,5.08,18.14,1.32,1.55,.14,C.curtain);
  }
  return finish();
}

// The square is open at ground level. Both works stand on the path into the court.
function kinare(ctx) {
  const { C,A,box,waterBox,ball,copies,tube,finish } = workshop(ctx);
  const level = rng(ctx.seed).range(.27,.41);
  box(0,(level-.66)/2,0,26,level+.58,26,C.water.body);
  waterBox(0,level-.06,0,26,.12,26,mixc(C.onsenEmerald,C.curtain,.52));
  const turns = ring(4,a => place(0,0,0,a));
  copies(turns,b => {
    b(3,-.14,16.5,33,1.2,7,A.stone);
    b(0,.53,13.24,26,.19,.55,A.stonePale);
    b(3,5.1,16.5,33,.48,7.3,C.concreteOld);
    b(3,6.91,16.5,33,3.4,5.25,C.curtain);
    b(3,8.66,16.5,33,.55,7.1,C.panelWarm);
    b(3,9.07,19.85,33,.42,.29,C.panel);
    b(3,9.07,13.15,33,.42,.29,C.panel);
    b(3,8.96,16.5,33,.12,5.9,C.concreteOld);
    b(3,7.6,16.5,33,.16,5.6,C.mullion);
  });
  copies(turns.flatMap(t => row(8,4.125,x => t.clone().multiply(place(3+x,0,0)))),b => {
    for (const z of [13.58,19.42]) {
      b(0,4.58,z,.55,8.28,.55,C.panelWarm);
      b(0,4.6,z,.95,.54,.78,C.panelWarm);
      b(1.8,6.89,z,.11,3.26,.12,A.stonePale);
    }
    for (const x of [-1,1]) b(x,.51,16.5,1.96,.12,5.15,C.stonePale);
  });
  // A short jetty and bands of colour set into the pool.
  box(0,.25,16.4,9,.7,13.8,A.stonePale);
  for (let i=0;i<9;i++) box(0,.63,10.4+i*1.5,8.65,.1,1.44,C.panelWarm);
  const spectrum = [C.jacketRed,C.persimmon,C.jacketYellow,A.copper,C.awningBlue,C.hydrangeaPink];
  spectrum.forEach((c,i) => {
    const r=7.2-.57*i;
    tube(Array.from({length:25},(_,k) => V(r*Math.cos(k*PI/24),.31+r*Math.sin(k*PI/24),-2)),.3,c,8);
  });
  for (const s of sides) box(5.8*s,.27,-2,3.85,.54,1.9,C.steel);
  box(-8,.22,4,5,.6,5,A.stonePale);
  for (let i=0;i<3;i++) box(-11-i*.84,.22,4,.75,.6,1.7,A.stonePale);
  tube([V(-8,.52,4),V(-8.6,4,4),V(-8,7.7,4)],.38,C.jacketGreen,10);
  for (const s of sides) ball(-8+s*1.42,4+s*.8,4,2.42,.4,.94,C.jacketGreen,0,0,s*.46);
  ring(7,(a,i) => {
    const x=-8+2.28*Math.cos(a), y=7.7+1.6*Math.sin(a), z=4-1.6*Math.sin(a);
    ball(x,y,z,1.62,1.38,1.52,i%2?C.vetchPink:C.jacketRed);
    ball(x,y+.97,z+1,.36,.31,.36,C.feather);
  });
  ball(-8,8.35,4.6,1.65,1.46,1.53,C.dandelionGold);
  return finish();
}

function flowerWalk(ctx) {
  const { C,A,box,copies,finish } = workshop(ctx);
  // Steps run from each canopy to the same cross path. The beds leave its centre clear.
  const random = rng(ctx.seed);
  for (const [x,z,w,d] of [[-11,1.5,19,13],[11,1,16,12]]) {
    box(x,-.4,z-d/2,w-random.range(.05,.22),1,d-.05,C.stone);
    box(x,-.25,z+2.45,8,1,5,A.stonePale);
    box(x,-.37,(z+18)/2,3.8,1,18-z,A.stone);
  }
  box(0,-.42,16,22,1.18,3.5,A.stonePale);
  box(0,-.42,3,2.8,1.1,23,C.stonePale);
  copies(row(11,2,x => place(x,0,16)),b => b(0,.2,0,1.95,.1,3.4,C.panelWarm));
  const beds = sides.flatMap(s => row(3,3.58,z => place(5*s,0,z+8.6)));
  copies(beds,b => {
    b(0,-.1,0,7,1,3.05,A.stone);
    b(0,.41,0,6.45,.18,2.6,C.soilPacked);
    for (const z of [-1.38,1.38]) b(0,.52,z,7,.26,.26,C.stonePale);
  });
  const blooms = {
    spring:[C.jacketRed,C.tokiPink,C.jacketYellow], summer:[C.vetchPink,C.dandelionGold,C.hydrangea],
    autumn:[C.persimmon,C.bractIvory,C.vetchPink], winter:[],
  }[ctx.season];
  blooms.forEach((colour,i) => {
    const clumps = [];
    for (const s of sides) for (let j=0;j<9;j++) for (const k of [-1,0,1]) {
      const y=.46+random.jit(.1);
      clumps.push(place(5*s+(j-4)*.71+random.jit(.09),y,5.02+i*3.58+k*.73+random.jit(.1),random()*2*PI));
    }
    copies(clumps,b => {
      b(0,.18,0,.67,.43,.65,C.leaf);
      for (const s of sides) b(s*.17,.53+s*.06,0,.38,.31,.51,s>0?colour:tone(colour,.77),0,.25,s*.31);
    });
  });
  return finish();
}

function jadeExhibition(ctx) {
  const { C,A,P,box,copies,finish } = workshop(ctx);
  const random = rng(ctx.seed);
  box(0,-.4,-4,40-random.range(.05,.22),1,21.95,C.stone);
  box(0,-.25,12.7,7,1.1,11.5,C.stonePale);
  box(0,-.36,12,32,1.1,4,A.stone);
  // Broken cores: uneven rings, chamfered edges and exposed bands at the fracture.
  function specimen(x,z,r,h,palette) {
    box(x,.23,z,r*2.5,1.1,r*1.9,C.concreteOld);
    const facets = ring(9,() => random.range(.83,1.16));
    let last;
    for (const [i,[y,w]] of [[0,.79],[.14,1],[.42,.96],[.5,.94],[.72,.87],[.92,.64],[1,.48]].entries()) {
      const col = palette[i%palette.length];
      const points = ring(9,(a,j) => {
        const u=w*r*facets[j];
        return V(x+u*Math.sin(a)+.14*r*y,.76+h*y*(1+.08*Math.sin(a)),z+.77*u*Math.cos(a));
      });
      if (last) points.forEach((p,j) => {
        const k=(j+1)%points.length, c=tone(col,.88+.12*Math.sin(j+i));
        P.tri(last[j],last[k],p,c); P.tri(p,last[k],points[k],c);
      });
      last=points;
    }
    last.forEach((p,j) => P.tri(p,last[(j+1)%last.length],V(x+.1*r,h+.86,z),palette[1]));
    box(x,1,z+r,.95,.15,.63,C.steel,0,.5);
  }
  const jade = [A.copperShade,C.onsenEmerald,A.copper,mixc(C.panel,A.copper,.4),A.copperShade,A.copper,C.onsenEmerald];
  specimen(-9,13,3.94,6.65,jade); specimen(-16,12,1.84,3.2,jade);
  specimen(8.1,12.7,2.43,3.9,[A.stone,C.mineRock,C.stonePale,C.brick]);
  specimen(15,12.7,2.57,5.1,[C.steel,C.stone,C.stonePale,C.slate]);
  copies(row(8,4.6,x => place(x,0,7.28)),b => {
    b(0,4,0,.56,8,.51,C.concreteOld);
    for (let i=0;i<4;i++) b(0,1+i*2,.26,.57,.26,.12,C.stonePale);
  });
  return finish();
}

function panningYard(ctx) {
  const { C,A,box,waterBox,ball,copies,lathe,finish } = workshop(ctx);
  const water = mixc(C.water.body,A.copper,.47), random = rng(ctx.seed);
  box(-4,-.36,-4,30-random.range(.05,.22),1,17.94,C.stone);
  box(-4,-.26,11,5,1,12,A.stonePale);
  // The tailrace feeds the timber troughs, with room to kneel along either edge.
  box(16,.39,4,2.35,1.8,23,C.woodPale);
  waterBox(16,1.31,4,1.86,.11,23,water);
  for (const s of sides) box(16+s*1.05,1.38,4,.25,.48,23,C.innWood);
  box(1.8,.84,14.56,28.5,.94,1.78,C.woodPale);
  waterBox(1.8,1.35,14.56,28.5,.11,1.52,water);
  for (const s of sides) box(1.8,1.43,14.56+s*.77,28.5,.34,.14,C.innWood);
  // Leave the path to the canopy open above the feed channel.
  box(-3.5,1.7,14.56,3.6,.25,2.26,C.woodPale);
  for (const s of sides) {
    for (let i=0;i<6;i++) {
      const h=1.56-i*.25;
      box(-3.5,h/2,14.56+s*(1.35+i*.42),3.6,h,.43,tone(C.woodPale,i%2?.94:1.08));
    }
    box(-3.5+1.69*s,2.27,14.56,.12,.91,2.24,C.woodPale);
    for (const x of [-12.4,6]) waterBox(x,1.45,14.56+s*.91,2.6,.24,.62,water);
  }
  for (const x of [-12.4,6]) {
    box(x,-.22,14.55,13,1.24,6.6,A.stone);
    for (const z of [12.6,16.5]) {
      box(x,.9,z,12,1.12,2.65,C.woodPale);
      waterBox(x,1.48,z,11.6,.14,2.25,water);
      for (const s of sides) box(x,1.54,z+s*1.21,12,.39,.22,C.innWood);
      copies(row(7,1.97,u => place(x+u,0,z)),b => b(0,1.12,0,.19,1.55,2.84,C.woodPale));
      for (const s of sides) {
        lathe(x+s*2.93+random.jit(.14),1.49,z+random.jit(.16),[[.47,0],[.83,.42,C.steel],[.71,.43,C.panel],[.43,.18,C.curtain],[0,.18,C.gold]],12);
      }
    }
  }
  for (const [x,z,r] of [[20,9,3.6],[21,4,2.4],[13.7,3,1.75],[-16,8.6,2.4]]) {
    lathe(x,0,z,[[r,0],[r*.76,.34*r,A.sand],[r*.32,.68*r,A.sand],[0,.75*r,C.paper]],11,.84);
    for (let i=0;i<5;i++) ball(x+.68*r*Math.cos(i),.4*r,z+.52*r*Math.sin(i),.24,.21,.23,C.gold);
  }
  return finish();
}

function seaTerraces(ctx) {
  const { C,A,box,waterBox,copies,finish } = workshop(ctx);
  const random = rng(ctx.seed);
  box(0,-.39,-5,44-random.range(.05,.22),1,21.88,C.concreteOld);
  // Two setbacks facing the sea. The upper pool has an exposed glazed edge and a dry perimeter.
  box(0,1.7,13.5,45,4.4,15,C.concreteOld);
  box(0,3.97,13.5,46,.45,15.7,C.panelWarm);
  box(-3,6.45,11.7,34,4.55,11.6,C.curtain);
  box(-3,8.83,11.7,35,.62,12.1,C.panel);
  waterBox(-3,9.18,11.7,31,.32,9.8,mixc(C.onsenEmerald,A.roofBlue,.43));
  for (const s of sides) {
    box(-3,9.32,11.7+s*4.93,31.6,.39,.46,C.panel);
    box(-3+s*15.66,9.32,11.7,.43,.39,10.3,C.panel);
  }
  copies(row(11,3.22,x => place(x-3,4.17,17.61)), b => b(0,2.25,0,.22,4.5,.37,C.mullion));
  for (let i=0;i<13;i++) box(17.58,4.22+i*.38,17-i*.78,6.22,.77,.89,A.stonePale);
  box(17.6,6.51,6.57,6.32,5.12,1.14,C.panel);
  // A stair tower on the promenade end connects to the street entrance behind the tank.
  box(22.15,5,-3,7.6,10.2,18,C.curtain);
  box(22.15,10.22,-3,8.3,.45,18.5,C.panel);
  box(0,6.41,-16.35,16,12.64,.6,C.curtain);
  copies(row(9,1.9,x=>place(x,0,-16.8)),b=>b(0,6.5,0,.16,13,.4,C.mullion));
  for (let i=0;i<3;i++) box(0,4.16+i*4,-16.9,16,.22,.46,A.trainBand);
  box(0,3.94,-18.5,19,.51,5.55,C.panel);
  box(0,-.18,-18.5,19,1,5.56,A.stonePale);
  copies(row(6,3.5,x=>place(x,0,-20.5)), b=>b(0,1.94,0,.32,4,.32,C.mullion));
  for (const [x,y,z,width] of [[-3,9.16,17.55,34],[0,4.18,20.94,45],[22.15,10.45,-11.95,7.8]]) {
    box(x,y+1.1,z,width,.13,.18,C.mullion);
    const n=Math.ceil(width/2.2);
    copies(row(n+1,width/n,u=>place(x+u,y,z)),b=>b(0,.56,0,.12,1.16,.13,C.mullion));
  }
  copies(row(7,2.61,z=>place(26,0,z-3)),b=>b(0,5,0,.35,10,.38,C.panel));
  return finish();
}

for (const [name,label,triangles,build] of [
  ['kinare-court','艺术祭水院、回廊与花雕塑',8000,kinare],
  ['village-flower-walk','故乡村花圃与双馆步道',14000,flowerWalk],
  ['jade-exhibition','地质馆翡翠与层岩陈列',1800,jadeExhibition],
  ['panning-yard','木槽淘金场与砂堆',4000,panningYard],
  ['sea-terraces','海景展池与观景台',2200,seaTerraces],
  ['marine-lantern','海洋馆玻璃穹顶与海豚池',4600,marineHall],
  ['marine-dolphin','跃出水面的海豚',1200,dolphin],
  ['bandai-market','万代双面鱼市与海鲜碗',5000,seafoodMarket],
  ['gala-platform','汤泽站拱肋、门厅与列车月台',3600,skiStation],
]) defineAsset({ name,label,budget:{ triangles },build:(_,ctx) => build(ctx) });
