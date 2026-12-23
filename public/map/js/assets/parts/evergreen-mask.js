// Local silhouettes, drawn once in texture space. Each card is an actual twig: short awls on cedar,
// upright bunches of long needles on pine, long pointed blades branching off a bamboo spray.
import * as THREE from 'three';
import { bambooFanMap } from './bamboo-leaves.js';

const masks = new Map();
export function sprayMask(kind) {
  if (masks.has(kind)) return masks.get(kind);
  if (kind === 'bamboo') { const tex=bambooFanMap(); masks.set(kind,tex); return tex; }
  const size = 128, alpha = new Uint8Array(size * size), value = new Uint8Array(size * size).fill(230);
  // Stroke a tapered, slightly bowed blade; coverage antialiases its edge at the source.
  function stroke(x0, y0, x1, y1, width, bow = 0, twig = false) {
    const dx = x1-x0, dy = y1-y0, len = Math.hypot(dx,dy), pad = Math.abs(bow) + width + 2/size;
    const grain=.06*Math.sin(x1*43+y1*39);
    const bounds = (a,b,d) => Math.max(0, Math.min(size, Math.floor((d < 0 ? Math.min(a,b)-pad : Math.max(a,b)+pad)*size)+1));
    for (let y = bounds(y0,y1,-1); y < bounds(y0,y1,1); y++) for (let x = bounds(x0,x1,-1); x < bounds(x0,x1,1); x++) {
      const u = (x+.5)/size-x0, v = (y+.5)/size-y0, t = (u*dx+v*dy)/(len*len);
      if (t < 0 || t > 1) continue;
      const belly = Math.sin(Math.PI*t), half = width * (twig ? 1-.62*t : Math.max(.02, Math.sin(Math.PI*t**.76))**.75);
      const dist = Math.abs((v*dx-u*dy)/len - bow*belly);
      const i = y*size+x, coverage = 255 * Math.max(0, Math.min(1, .5 + (half-dist)*size));
      if (coverage > 0 && coverage >= alpha[i]) {
        alpha[i] = coverage;
        // Layering within a spray reads in close-up; only luminance varies, never its tree's hue.
        value[i] = 255 * (.72 + .17*t + grain + .045*(1-Math.min(1,dist/half)));
      }
    }
  }
  if (kind === 'sugi') {
    // Combs of awl needles on a leader and four lateral sprays: a ragged, tapering branchlet.
    function comb(x,y,ex,ey,span,pairs) {
      stroke(x,y,ex,ey,.015,0,true);
      const dx=ex-x, dy=ey-y, l=Math.hypot(dx,dy);
      for(let i=0;i<pairs;i++) for(const sign of [-1,1]) {
        const t=(i+.2+(sign>0?.35:0))/pairs, w=span*(.95-.55*t), a=x+dx*t,b=y+dy*t;
        stroke(a,b,a+dx*.19+sign*dy/l*w,b+dy*.19-sign*dx/l*w,.020*(1-.35*t),sign*.009);
      }
    }
    for (const sign of [-1,1]) {
      comb(.49,.14, .49+sign*.33, .52+(sign+1)*.025,.091,7);
      comb(.505,.39, .505+sign*.23, .72+(sign+1)*.012,.074,6);
    }
    comb(.49,.02,.52,.85,.10,13);
  } else if (kind === 'matsu') {
    stroke(.48,.015,.51,.68,.018,0,true);
    for (const [x,y,angle,span,len] of [[.48,.10,-.64,.76,.49],[.49,.25,.62,.85,.49],[.50,.42,-.23,.72,.53],[.51,.59,.21,.45,.37]]) {
      // Paired needles with gaps between fascicles, not a solid serrated fan.
      for(let i=0;i<5;i++) for(const pair of [-1,1]) {
        const a=angle+span*((i-2)/2+.071*pair), l=len*(.84+.13*Math.sin(i*13+angle)+.065*pair);
        stroke(x,y,x+Math.sin(a)*l,y+Math.cos(a)*l,.009+.0015*Math.cos(i*4),-.022*Math.sin(a));
      }
    }
  } else throw new Error('Unknown foliage silhouette: ' + kind);
  const data = new Uint8Array(alpha.length*4);
  alpha.forEach((v,i)=>{ data.fill(value[i],4*i,4*i+3); data[4*i+3]=v; });
  const tex = new THREE.DataTexture(data,size,size);
  tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true; masks.set(kind, tex); return tex;
}
