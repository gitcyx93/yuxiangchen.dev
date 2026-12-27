// A fixed grain and coastline keep the paper still as the light changes.
function randomStream() {
  let seed = 4823;
  return () => (seed = seed * 16807 % 2147483647) / 2147483647;
}

const grain = document.createElement('canvas');
grain.width = grain.height = 256;
const g = grain.getContext('2d');
const pixels = g.createImageData(256, 256);
const noise = randomStream();
for (let i = 0; i < pixels.data.length; i+=4) {
  const c = noise() > .5 ? 255 : 0;
  pixels.data.set([c,c,c,noise()*26],i);
}
g.putImageData(pixels,0,0);

const clamp = n => Math.max(0,Math.min(1,n));
function blend(a,b,t) {
  return a.map((v,i) => v + (b[i]-v)*clamp(t));
}

export function coast(ctx, phase) {
  const rand = randomStream();
  const night = clamp((phase-63)/32);
  function tone(day, dusk, dark) {
    return `rgb(${blend(blend(day,dusk,(phase-10)/50),dark,night).join(',')})`;
  }
  const top = tone([54,121,152],[91,104,142],[13,23,51]);
  const sky = tone([198,226,222],[252,151,110],[46,69,105]);
  const rim = tone([250,239,199],[255,208,124],[103,116,139]);
  const deep = tone([20,77,95],[33,56,81],[10,21,40]);
  const rock = tone([26,58,65],[39,42,57],[8,15,27]);
  const light = '#fff2bc';
  function gradient(y,h,...colors) {
    const fill = ctx.createLinearGradient(0,y,0,y+h);
    colors.forEach((color,i) => fill.addColorStop(i/(colors.length-1),color));
    ctx.fillStyle = fill;
    ctx.fillRect(0,y,720,h);
  }
  function disc(x,y,r,color) {
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(x,y,r,0,Math.PI*2); ctx.fill();
  }
  function shape(d,color) {
    ctx.fillStyle = color;
    ctx.fill(new Path2D(d));
  }
  ctx.save();
  ctx.scale(2,2);
  const x = 80+phase*5.6;
  const y = 55+phase*2.93;
  const horizon = 259;
  gradient(0,horizon,top,sky,rim);
  ctx.globalAlpha = night;
  for(let i=0;i<170;i++) disc(rand()*720,rand()*213,rand()**4+.25,light);
  ctx.globalAlpha = 1;
  disc(x,y,34,light);
  for (let i=0;i<38;i++) {
    const cx = rand()*720, cy = 75+rand()*160, w = rand()*120;
    ctx.globalAlpha = (.1+rand()*.25)*(1-night*.75);
    shape(`M${cx-w} ${cy} q${w} ${-rand()*7} ${w*2} -1 l${-w} 2Z`,rim);
  }
  ctx.globalAlpha = 1;
  gradient(horizon,191,tone([99,164,176],[195,123,108],[52,71,98]),deep);
  for (let i=0;i<3400;i++) {
    const p = rand(), u = rand()*760-40, v = horizon+p*191;
    const w = 1+rand()*rand()*(6+35*p);
    ctx.globalAlpha = rand()*.38;
    ctx.fillStyle = rand()<.55 ? deep : sky;
    ctx.fillRect(u,v,w,.35+p*1.3);
    if (Math.abs(u+w/2-x) < (8+p*74)*rand()+9 && y<293) {
      ctx.fillStyle = light; ctx.globalAlpha = (.45+rand()*.55)*clamp((293-y)/35);
      ctx.fillRect(u,v,w,.6+p*1.7);
    }
  }
  ctx.globalAlpha = 1;
  // Broken ridges and their reflections.
  for(const [base,slope,color] of [[262,.21,top],[270,.15,deep],[308,.23,rock]]) {
    let height = 0;
    for(let i=0;i<720;i++) {
      height = .94*height + rand()*3-1.5;
      const d = Math.max(275-i, i-515);
      const h = slope*d + 7*Math.sin(i/33)+3*Math.cos(i/12)+height;
      if(h<=0) continue;
      ctx.fillStyle = color;
      ctx.fillRect(i,base-h,1,h);
      ctx.globalAlpha=.35;
      ctx.fillRect(i,base,1,h*rand()*.4);
      ctx.globalAlpha=1;
    }
  }
  shape('M78 285L92 272L117 269L160 270L190 278L215 289L241 306H62Z',rock);
  ctx.save(); ctx.translate(148,270);
  const beam = ctx.createLinearGradient(0,0,440,0);
  beam.addColorStop(0,light);
  beam.addColorStop(1,'#fff2bc00');
  ctx.globalAlpha=night*.8;
  shape('M0 -89 L440 -131 L440 -49Z',beam);
  ctx.globalAlpha=1;
  shape('M-44 7V-15H17V7Z','#e8d4b1');
  shape('M-50 -15L-40 -25H18V-15Z',rock);
  shape('M-17 6L-10 -77H10L18 6Z','#fff1cd');
  shape('M-17 6L-10 -77H-2L-6 6Z','#9a9490');
  shape('M-14 -33L-12 -52H12L14 -33Z M-15 -95L0 -106L15 -95Z','#a83e28');
  shape('M-15 -75V-80H-11V-95H11V-80H15V-75Z M-3 -7H3V6H-3Z M-1 -105V-112H1V-105Z',rock);
  ctx.fillStyle=light; ctx.fillRect(-7,-92,14,10);
  ctx.restore();
  for(const [bx,by,s] of [[465,116,1],[488,105,.68],[506,122,.46]]) {
    ctx.save(); ctx.translate(bx,by); ctx.scale(s,s);
    shape('M-16 -5Q-5 -5 0 0Q5 -8 16 -8Q6 -6 0 4Q-6 -3 -16 -5',rock);
    ctx.restore();
  }
  ctx.fillStyle = ctx.createPattern(grain,'repeat');
  ctx.scale(.5,.5); ctx.fillRect(0,0,1440,900);
  ctx.restore();
}
