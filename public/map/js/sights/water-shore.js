// Survey offsets choose a reach of the coast, not a water level. As in coast-shore,
// find the rendered edge of the beach (the zero of d - FOOT - apron).
// [east of pin, first z, last z, outward angle from +z, distance off shore in map units]
const reaches = {
  itoi:           [.99, -.94, -1.48, -Math.PI + .33, 0],
  ogi:            [.43, .08, .49, .74, .21],
  yajima_kyojima: [-.64, .66, 1.22, .08, .31],
  kamomegahana:   [-.34, -.1, -1.2, -Math.PI + .5, .016],
};

// The Agano runs east-west here. Test both chines, not just the pin (in the bend
// the pin is wet but the bow and stern are on opposite banks).
function landing(x,z,metre,runningWaterAt) {
  let best=null;
  for(let i=-34;i<=14;i++) for(let j=-8;j<=8;j++) {
    const X=x+i*.02, Z=z+j*.01;
    if(!runningWaterAt(X,Z)) continue;
    for(const angle of [0,.08,-.08,.16,-.16,.24,-.24]) {
      const c=Math.cos(angle), s=Math.sin(angle);
      let half=0;
      for(const w of [2.5,2.65,2.9,3.15,3.4]) {
        let fits=true;
        for(let u=-10;u<=10 && fits;u++) for(const v of [-w,w]) {
          if(!runningWaterAt(X+metre*(c*u+s*v),Z+metre*(c*v-s*u))) { fits=false; break; }
        }
        if(!fits) break;
        half=w;
      }
      if(!half) continue;
      const cost=Math.hypot(X-x,Z-z)-half*.64;
      if(!best || cost<best.cost) best={x:X+2*metre*s,z:Z+2*metre*c,rotation:angle,river:true,cost};
    }
  }
  return best;
}

export function waterAnchor(id,x,z,metre,shoreAt,foot,runningWaterAt) {
  if(id==='aga_cruise') return landing(x,z,metre,runningWaterAt);
  if(!Object.hasOwn(reaches,id)) return null;
  const [east,start,end,rotation,offset]=reaches[id];
  const distance = t=>{
    const p=shoreAt(x+east,z+t);
    return p ? p.d-foot-p.apron : NaN;
  };
  if(!(distance(start)<0 && distance(end)>0)) return null;
  let lo=start, hi=end;
  for(let j=0;j<14;j++) {
    const mid=(lo+hi)/2;
    if(distance(mid)<0) lo=mid; else hi=mid;
  }
  return {x:x+east+offset*Math.sin(rotation), z:z+hi+offset*Math.cos(rotation), rotation};
}
