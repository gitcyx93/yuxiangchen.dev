// Broadleaf sprays. Branch tips, centre and radius are local metres. Each leaf is
// an indexed quad with four identical anchors; look.js unfolds it in both passes.
import * as THREE from 'three';
import { crownMaterials } from '../core/look.js';

const TAU = 2 * Math.PI;
const tileId = { oval: 3, palm: 4, lance: 5, blossom: 6 }, tiles = 7;
// A tile is a short twig, not an enlarged leaf. Rows overlap the stem, but
// neighbouring blades keep sky slits even at the widest part of a spray.
export function sprayMask(x, y, kind) {
  if (Math.abs(x) < .022 && y > -.90 && y < .70) return true;
  function blade(bx, by, dx, dy, width) {
    const l2 = dx*dx + dy*dy, t = ((x-bx)*dx + (y-by)*dy)/l2;
    if (t <= 0 || t >= 1) return false;
    const cross = ((x-bx)*dy - (y-by)*dx)/Math.sqrt(l2);
    const edge = Math.sin(Math.PI*t)**.78 * width * (1-.13*Math.abs(Math.sin(t*24)));
    return Math.abs(cross - width*.12*Math.sin(Math.PI*t)) < edge;
  }
  if (kind === tileId.blossom) {
    // Six florets, each with five rounded, cleft petals; sky separates the clusters.
    for (const [cx,cy,size,spin] of florets) {
      const dx=(x-cx)/size, dy=(y-cy)/size, a=Math.atan2(dy,dx)-spin;
      const lobe=.5+.5*Math.cos(5*a), edge=.40+.60*lobe**.52-.13*lobe**18;
      if (dx*dx+dy*dy < edge*edge) return true;
    }
    return false;
  }
  if (kind === tileId.palm) {
    for (const [cx,cy,size,spin] of palms) {
      for (let ray=-3; ray<=3; ray++) {
        const a=spin+ray*.51, len=size*(1-.055*Math.abs(ray));
        if (blade(cx,cy,Math.sin(a)*len,Math.cos(a)*len,.13*len)) return true;
      }
    }
    return false;
  }
  if (kind === tileId.oval || kind === tileId.lance) {
    const oval = kind === tileId.oval;
    for (let j=0; j<3; j++) for (const sign of [-1,1]) {
      if (blade(0,-.87+j*.49+(sign>0?.09:0),sign*(.83-j*.09),.48,oval?.24:.15)) return true;
    }
    return blade(0,.43,.07,.51,oval?.165:.09);
  }
  for (let j = 0; j < 3; j++) for (const sign of [-1,1]) {
    const y0 = -.87 + j*.43 + (sign===1 ? .06*kind : 0);
    if (blade(0,y0, sign*(.91-.105*j-.045*kind), .40+.05*kind,.175-.014*j)) return true;
  }
  return blade(0,.38,.10*(kind-1),.57,.15);
}
const florets = [[-.48,-.47,.42,-.3],[.36,-.57,.34,.44],[-.21,.06,.37,.7],[.50,.06,.42,0],[-.55,.58,.33,.44],[.09,.61,.39,-.7]];
const palms = [[-.07,-.59,.81,-1.19],[.04,-.19,.84,1.05],[-.04,.26,.65,-.35]];
let atlas;
function leafAtlas() {
  if (atlas) return atlas;
  const side = 128, width = tiles * side, data = new Uint8Array(width * side * 4);
  for (let j = 0; j < side; j++) for (let i = 0; i < width; i++) {
    const on = sprayMask((i%side+.5)/side*2-1,(j+.5)/side*2-1,Math.floor(i/side));
    data.fill(on ? 255 : 0, 4 * (j * width + i), 4 * (j * width + i + 1));
  }
  atlas = new THREE.DataTexture(data, width, side); atlas.magFilter = THREE.LinearFilter;
  atlas.generateMipmaps = true; atlas.minFilter = THREE.LinearMipmapLinearFilter; atlas.needsUpdate = true;
  return atlas;
}
const corners = [[-1,-1],[1,-1],[1,1],[-1,1]];
// Leaf cards in one full crown (a lone tree gets this many).
export const FULL_CROWN = 3968;
export class LeafCrowns {
  constructor(atlas = null) {
    this.atlas = atlas; // Optional species-specific procedural spray sheet; old UVs stay unchanged.
    this.fields = Object.fromEntries(['position','normal','color','wing','leafFace','uv','branch'].map(k => [k, []]));
    this.indices = [];
    this.envelopes = []; // Local-metre query volumes for a future camera clearance controller.
  }
  // Pass the skeleton's real terminal points here. No dependency on its topology.
  // cards: how many leaf cards this crown gets (the asset shares its triangle budget out among its crowns).
  // leaf: card length in metres; by default it follows the crown's radius (capped at .22).
  add(r, tips, centre, radius, rootY, colour, cards = FULL_CROWN, leaf = Math.min(.22, radius * .083)) {
    this.envelopes.push({ centre: centre.toArray(), radius: radius * 1.5 });
    const spin = r() * TAU, phase = r() * TAU;
    // Two offset tiers of boughs, not a tessellation of the outer sphere.
    // A shaded central tuft backs the cracks without sealing the silhouette.
    const lower = r.pick([6,7]), upper = r.pick([3,4]), lobes = lower+upper+1;
    const anchors = [];
    for (let i = 0; i < lobes; i++) {
      const core = i === lobes-1, high = i >= lower, j = high ? i-lower : i;
      const a = spin + TAU*(j + (high ? .48 : 0))/(high ? upper : lower) + r.jit(.12);
      const ring = core ? .08 : high ? r.range(.38,.59) : r.range(.70,.94);
      const out = new THREE.Vector3(Math.cos(a)*ring,core ? .17 : high ? r.range(.23,.55) : r.range(-.25,.09),Math.sin(a)*ring);
      const target = centre.clone().addScaledVector(out,radius);
      const point = t => t.position ?? t; // growTrunk returns {position,direction}; old trunk returns Vector3.
      const tip = tips.reduce((best,t) => point(t).distanceToSquared(target)<point(best).distanceToSquared(target) ? t : best);
      const hub = point(tip).clone().lerp(target,tips.length > 4 ? .60 : .88);
      if (tip.direction) hub.addScaledVector(tip.direction,.05*radius);
      anchors.push(hub.toArray());
      const lobe = radius * (core ? .66 : r.range(.40,.55));
      const share = Math.floor(cards/lobes) + (i < cards%lobes ? 1 : 0);
      for (let k = 0; k < share; k++) {
        const v = r.range(-1,1), az = r()*TAU, h = Math.sqrt(1-v*v);
        const local = new THREE.Vector3(h*Math.cos(az),v,h*Math.sin(az));
        const p = hub.clone().addScaledVector(local, lobe * r.range(.68,1));
        p.y = hub.y + (p.y-hub.y)*(core ? .92 : v<0 ? .46 : .85);
        const mass = p.clone().sub(centre).normalize();
        const face = local.clone().addScaledVector(out,.58).normalize();
        const n = mass.multiplyScalar(.52).addScaledVector(local,.44).addScaledVector(face,.04).normalize();
        const len = leaf*r.range(.74,1), w = len*r.range(.72,.88), rot = r()*TAU;
        // Recessed and downward-facing sprays see less sky (occlusion, not another foliage hue).
        const shade = (core ? .59 : 1) * (1-.25*Math.max(0,-local.y));
        const tile = Math.floor(r()*3), value = shade*r.range(.97,1.03);
        const reach = Math.max(0, p.y-rootY);
        this.card(p,n,face,colour,value,tile,w,len,rot,reach,phase);
      }
    }
    this.envelopes.at(-1).lobes = anchors;
  }
  // A bough is a sweep from an inner shoulder to a terminal, not a ball at its end.
  // Overlapping inner runs close the crown; the last third parts into separate sprays.
  addBoughs(r, tips, base, h, wide, form, colour, cards, tile, accents) {
    const centre = new THREE.Vector3();
    for (const t of tips) centre.add(t.position);
    centre.divideScalar(tips.length); const phase = r()*TAU, anchors = [];
    const column = form.shape === 'column', fan = form.shape === 'fan', shelf = form.shape === 'shelf';
    const spread = h*form.crown * (column ? Math.min(1,wide) : wide);
    const leaf = Math.min(form.leaf, h*(column ? .024 : .036)) * (tile === 'blossom' ? .88 : 1);
    const axis = new THREE.Vector3(base.x,centre.y,base.z);
    const tipHeight = Math.max(...tips.map(t=>t.position.y-base.y));
    let envelope = 0;
    for (const [i,tip] of tips.entries()) {
      const end = tip.position, start = tip.shoulder ?? axis.clone().lerp(end,.35);
      const tint = accents ? colour.map((c,j)=>.45*c+.55*accents[i%2][j]) : colour;
      const a = Math.atan2(end.z-base.z,end.x-base.x), dx=Math.cos(a), dz=Math.sin(a);
      const from = start.clone().lerp(end, shelf ? .43 : column ? .13 : .29);
      const taper = form.tower ? Math.max(.32, 1.7 - (end.y-base.y)/h*1.3) : 1;
      const w = spread*taper*r.range(.70,1.03), lift = h*(column ? .032 : shelf ? .021 : .043);
      const deep = column ? h*.078 : shelf ? h*.046 : fan ? h*.078 : h*.103;
      const distal = end.clone(); distal.y += lift*.7;
      anchors.push(distal.toArray());
      const count = Math.floor(cards/tips.length) + (i < cards%tips.length ? 1 : 0);
      for (let k=0; k<count; k++) {
        const t = r()**.81, s = Math.sin(Math.PI*t), v=r.range(-1,1), az=r()*TAU;
        const ring=Math.sqrt(1-v*v), across=ring*Math.sin(az), along=ring*Math.cos(az);
        const lobe = (.52+.48*Math.sin(Math.PI*(.08+.77*t))) * r.range(.62,1) * (column || fan ? .60+.50*t : 1);
        const p=from.clone().lerp(distal,t);
        p.x += w*lobe*(dx*along - dz*across); p.z += w*lobe*(dz*along + dx*across);
        p.y += s*lift + deep*lobe*v*(v<0 ? .71 : 1);
        const local = new THREE.Vector3(dx*along-dz*across,v,dz*along+dx*across);
        const face = local.clone(); face.y+=.12; face.normalize();
        const shade = (.79+.21*t)*(1-.22*Math.max(0,-v)), len=leaf*r.range(.76,1);
        if (column) {
          // Slender selections have a width specification even with the cards unfolded.
          // Ease the outermost sprays inward rather than cutting them against a cylinder.
          const rx=p.x-base.x, rz=p.z-base.z, reach=Math.hypot(rx,rz);
          const limit=tipHeight*.193-len*Math.hypot(1,.86), start=.85*limit;
          if (reach>start) {
            const scale=(start+(limit-start)*Math.tanh((reach-start)/(limit-start)))/reach;
            p.x=base.x+rx*scale; p.z=base.z+rz*scale;
          }
        }
        const n=p.clone().sub(centre); if (column) n.y*=.27; n.normalize().lerp(local,.30).normalize();
        const reach = Math.max(0,p.y-base.y);
        this.card(p,n,face,tint,shade*r.range(.96,1.04),tileId[tile] ?? tile,len*.86,len,r()*TAU,reach,phase);
        envelope=Math.max(envelope,centre.distanceTo(p)+len*1.4);
      }
    }
    this.envelopes.push({centre:centre.toArray(),radius:envelope,lobes:anchors});
  }
  card(p,n,face,colour,value,tile,w,len,rot,reach,phase) {
    const F=this.fields, offset=F.position.length/3;
    for (const [x,y] of corners) {
      F.position.push(p.x,p.y,p.z); F.normal.push(n.x,n.y,n.z); F.leafFace.push(face.x,face.y,face.z);
      F.color.push(colour[0]*value,colour[1]*value,colour[2]*value); F.uv.push((tile+(x+1)/2)/(this.atlas?.tiles ?? tiles),(y+1)/2);
      F.wing.push(x*w,y*len,rot,reach); F.branch.push(.04*reach,phase);
    }
    this.indices.push(offset,offset+1,offset+2,offset,offset+2,offset+3);
  }
  mesh(ctx) {
    if (!this.indices.length) return null;
    const g = new THREE.BufferGeometry();
    for (const [name,data] of Object.entries(this.fields)) g.setAttribute(name,new THREE.Float32BufferAttribute(data, ({branch:2,uv:2,wing:4})[name] || 3));
    g.setIndex(this.indices);
    const {surface, depth} = crownMaterials(ctx, this.atlas?.texture ?? leafAtlas()), m = new THREE.Mesh(g,surface);
    m.userData.crownEnvelopes = this.envelopes;
    m.name = '树冠'; m.customDepthMaterial = depth; m.castShadow = m.receiveShadow = true;
    m.frustumCulled = false; // GPU-expanded corners and moving tips extend beyond CPU anchors.
    return m;
  }
}
