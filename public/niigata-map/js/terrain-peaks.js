// Named outside peaks are sculpted into the terrain, never a second intersecting mesh.
export const OUTSIDE_PEAKS = [
  ['鳥海山',140.049,39.099,2236,5,'鸟海山','Mt. Chokai'],
  ['月山',140.027,38.549,1984,4.4,'月山','Mt. Gassan'],
  ['蔵王',140.44,38.14,1841,3.8,'藏王','Zao'],
  ['磐梯山',140.073,37.601,1816,3.2,'磐梯山','Mt. Bandai'],
  ['燧ヶ岳',139.285,36.955,2356,2.8,'燧岳','Mt. Hiuchi'],
  ['浅間山',138.523,36.406,2568,4,'浅间山','Mt. Asama'],
  ['白馬岳',137.759,36.758,2932,3,'白马岳','Mt. Shirouma'],
  ['立山',137.619,36.576,3015,3.6,'立山','Tateyama'],
  ['白山',136.771,36.155,2702,4.2,'白山','Mt. Haku']
];
export function peakHeight(x,z,base,peaks) {
  let extra=0;
  for(const p of peaks) {
    const dx=x-p.x,dz=z-p.z;
    if(p.lift<=0 || Math.abs(dx)>p.r*1.12 || Math.abs(dz)>p.r*1.12)continue;
    const angle=Math.atan2(dz,dx),f=Math.hypot(dx,dz)/(p.r*(1+.12*Math.sin(angle*3+p.phase)));
    if(f>=1)continue;
    const bell=.5+.5*Math.cos(Math.PI*Math.pow(f,.85));
    extra=Math.max(extra,p.lift*bell*(1+.12*Math.sin(angle*7+p.phase)*Math.sin(Math.PI*f)));
  }
  return base+extra;
}
