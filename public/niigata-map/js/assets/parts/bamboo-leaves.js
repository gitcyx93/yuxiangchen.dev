// Metres in the plane of a bifurcating terminal twig. Each small fan grows at one END of the fork.
// The three drawings contain 4+5, 3+5 and 4+4 smooth lancelets, not rows of teeth along a rachis.
import * as THREE from 'three';

export const FAN_WIDTH=.355, FAN_LENGTH=.225, FAN_TILES=3;
const forms=[
  [[-.062,.047,[[-62,.122],[-36,.158],[-15,.162],[12,.139]]], [.052,.054,[[-25,.13],[-4,.161],[21,.153],[44,.146],[63,.127]]]],
  [[-.052,.059,[[-67,.130],[-36,.15],[-9,.155]]], [.042,.033,[[-18,.16],[2,.174],[25,.166],[46,.156],[60,.142]]]],
  [[-.061,.033,[[-55,.139],[-34,.169],[-10,.17],[13,.146]]], [.059,.057,[[-19,.147],[5,.158],[32,.155],[57,.133]]]],
];
export function bambooFanMap() {
  const size=512, width=FAN_TILES*size, data=new Uint8Array(width*size*4), px=FAN_WIDTH/size, py=FAN_LENGTH/size;
  data.fill(215); for(let i=3;i<data.length;i+=4) data[i]=0;
  for(let tile=0;tile<FAN_TILES;tile++) {
    // Paint in physical space, not square UV space: a tilted 17 mm blade is still 17 mm wide.
    function stroke(x,y,ex,ey,half,bend,woody=false) {
      const dx=ex-x,dy=ey-y,len=Math.hypot(dx,dy),tx=dx/len,ty=dy/len,pad=half+Math.abs(bend)+px;
      const x0=Math.max(0,Math.floor((Math.min(x,ex)-pad)/px+size/2)),x1=Math.min(size,Math.ceil((Math.max(x,ex)+pad)/px+size/2));
      const y0=Math.max(0,Math.floor((Math.min(y,ey)-pad)/py)),y1=Math.min(size,Math.ceil((Math.max(y,ey)+pad)/py));
      const variation=.043*Math.sin(ex*81+ey*64+tile);
      for(let j=y0;j<y1;j++) for(let i=x0;i<x1;i++) {
        const u=(i+.5-size/2)*px-x, v=(j+.5)*py-y, t=(u*tx+v*ty)/len;
        if(t<0||t>1) continue;
        const s=Math.max(0,(t-.04)/.96), off=v*tx-u*ty-bend*Math.sin(Math.PI*t)*(.66+.5*t);
        const w=woody?half*(1-.62*t):half*Math.max(.055*(1-t),Math.sin(Math.PI*s**.83)**.86);
        const alpha=255*Math.min(1,.5+(w-Math.abs(off))/px), k=4*(j*width+tile*size+i);
        if(alpha<=0||alpha<data[k+3]) continue;
        // A slim raised midrib and folded halves, only in luminance; the culm supplies the single leaf hue.
        const value=255*(woody?.76+.1*t:.80+.09*t+variation+.054*Math.tanh(off/.0008)+.115*Math.exp(-Math.abs(off)/.00055));
        data[k]=data[k+1]=data[k+2]=Math.min(255,value); data[k+3]=alpha;
      }
    }
    stroke(0,.001,-.004,.022,.0015,0,true);
    for(const [x,y,blades] of forms[tile]) {
      stroke(-.004,.021,x,y,.00135,0,true);
      for(const [deg,length] of blades) {
        const a=deg*Math.PI/180, bend=-.011*Math.sin(a*1.4+.3*tile);
        stroke(x,y,x+length*Math.sin(a),y+length*Math.cos(a),.0086+.0006*Math.cos(a*3+tile),bend);
      }
    }
  }
  const map=new THREE.DataTexture(data,width,size);
  map.generateMipmaps=true; map.minFilter=THREE.LinearMipmapLinearFilter; map.magFilter=THREE.LinearFilter;
  map.needsUpdate=true; return map;
}
