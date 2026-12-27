const water = document.querySelector('#water');
const canvas = water.querySelector('canvas');
const ctx = canvas.getContext('2d');
const again = document.querySelector('#again');
const count = document.querySelector('output span');
const still = matchMedia('(prefers-reduced-motion: reduce)');
const tau = 2 * Math.PI;
const pool = document.createElement('canvas');
const bg = pool.getContext('2d');
let width, height, seed, frame;
let aim, lastDrop;
const rings = [];
const fish = [
  [.36,.28,.61,1.1,'#fff6db','#e54019'],
  [.74,.27,2.04,.85,'#ffb326','#fff1a6'],
  [.54,.55,-.84,1.06,'#fff5de','#e03016','#1b3134'],
  [.24,.68,-1.9,.83,'#243d45','#eda941'],
  [.71,.76,-2.86,.97,'#f45521','#fff6dc'],
].map(([u,v,angle,size,body,patch,ink],i) => ({u,v,angle,size,body,patch,ink,i}));

function random() {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
}
function oval(c,x,y,rx,ry,color,tilt=0) {
  c.fillStyle = color;
  c.beginPath(); c.ellipse(x,y,rx,ry,tilt,0,tau); c.fill();
}
function line(c,path,color,weight=1) {
  c.strokeStyle = color; c.lineWidth = weight; c.stroke(new Path2D(path));
}
function wash(c,x,y,r,color) {
  const glow = c.createRadialGradient(x,y,0,x,y,r);
  glow.addColorStop(0,color); glow.addColorStop(1,color+'00');
  oval(c,x,y,r,r,glow);
}
// Leaves and flowers sit on their own layer so the fish swim under them.
const leaves=document.createElement('canvas'), top=leaves.getContext('2d');
function lily(x,y,r) {
  top.save(); top.translate(x,y); top.rotate(random()*tau);
  oval(top,4,12,r,r*.92,'#05312c6e');
  const green = top.createLinearGradient(-r,-r,r,r);
  green.addColorStop(0,'#d6db85'); green.addColorStop(.52,random()>.5?'#7d9f58':'#659862'); green.addColorStop(1,'#285949');
  top.beginPath(); top.moveTo(0,0); top.arc(0,0,r,.23,tau-.18); top.closePath();
  top.fillStyle=green; top.fill(); top.strokeStyle='#e2e29188'; top.stroke();
  for(let a=.3;a<tau-.2;a+=.35) {
    top.save(); top.rotate(a); line(top,`M0 0 Q${r*.62} 4 ${r-2} 0`,'#e1e5a948'); top.restore();
  }
  for(let i=0;i<5;i++) {
    const dx=-random()*r*.7, dy=(random()-.5)*r, s=random()*4+1;
    oval(top,dx,dy,s,s,'#254b4777'); oval(top,dx-1,dy-1,s*.76,s*.76,'#daf6cf8c');
    oval(top,dx-2,dy-2,s*.33,s*.33,'#fffde2');
  }
  top.restore();
}
function bloom(x,y,s) {
  top.save(); top.translate(x,y); top.scale(s,s);
  oval(top,0,6,44,40,'#26473a5e');
  for(let i=0;i<26;i++) {
    top.rotate(2.4);
    const length=52-i*1.3;
    const petal=top.createLinearGradient(0,0,0,-length);
    petal.addColorStop(0,'#edaf74'); petal.addColorStop(.4,'#fff9eb'); petal.addColorStop(1,'#f3a6ab');
    top.fillStyle=petal;
    top.fill(new Path2D(`M0 0 Q-24 -18 0 ${-length} Q22 -22 0 0`));
  }
  for(let i=0;i<30;i++) oval(top,random()*16-8,random()*16-8,2,2,i%2?'#e69913':'#ffdb69');
  top.restore();
}
function paintPool() {
  seed=91;
  pool.width=width*2; pool.height=height*2; bg.scale(2,2);
  leaves.width=width*2; leaves.height=height*2; top.scale(2,2);
  bg.fillStyle='#155553'; bg.fillRect(0,0,width,height);
  wash(bg,width*.7,height*.06,width*.77,'#8dc6b4');
  wash(bg,width*.11,height*.77,width*.66,'#092e3b');
  for(let i=0;i<850;i++) {
    const x=random()*width,y=random()*height;
    oval(bg,x,y,random()*56+5,random()*34+2,i%2?'#ccedc209':'#002e370b',-.33);
  }
  for(let i=0;i<155;i++) {
    const x=random()*width,y=random()*height;
    if (x>width*.19 && x<width*.78 && y>height*.12 && y<height*.9) continue;
    oval(bg,x,y,random()*24+2,random()*9+2,'#c2efc81c',-.45);
    if(i%3===0) oval(bg,x,y,random()*4+1,2,'#fffcdc92');
  }
  for(const [x,y,r] of [[0,.22,52],[.19,0,55],[.05,.07,78],[.18,.14,35],[.12,.19,18],[.99,.58,34],[.95,.8,62],[.81,.99,73],[.98,.98,94],[.82,.87,34],[.02,.97,42]]) lily(x*width,y*height,r);
  bloom(width*.12,height*.12,1); bloom(width*.9,height*.88,.76);
  bg.drawImage(leaves,0,0,width,height);
  for(let i=0;i<26000;i++) oval(bg,random()*width,random()*height,random()*1.3,.7,i%2?'#e4edd51f':'#01283618');
  top.setTransform(1,0,0,1,0,0); top.globalCompositeOperation='source-in'; top.drawImage(pool,0,0);
}

const outline = new Path2D('M83 0 C79 -31 13 -36 -40 -18 Q-70 -8 -84 -6 L-84 6 Q-70 8 -40 18 C13 36 79 31 83 0');
function drawFish(f,wave) {
  const c=ctx;
  c.save(); c.translate(f.x,f.y); c.rotate(f.a); c.scale(f.size,f.size);
  c.save(); c.rotate(wave*.09); c.translate(-79,0); c.rotate(wave*.24);
  c.fillStyle='#f8f5d5ac'; c.fill(new Path2D('M4 -5 Q-18 -20 -52 -23 Q-46 -9 -30 0 Q-46 10 -52 23 Q-18 20 4 5Z'));
  for(let i=-6;i<=6;i++) line(c,`M0 0 L${-30-Math.abs(i)*3} ${i*3.5}`,'#fffade8c');
  c.restore();
  for(const side of [-1,1]) {
    c.save(); c.scale(1,side); c.translate(32,21); c.rotate(wave*.14);
    c.fillStyle='#fff4d8ac'; c.fill(new Path2D('M0 0 Q-19 27 -42 21 Q-47 12 -23 0Z'));
    for(let i=0;i<7;i++) line(c,`M-2 0 L${-18-i*4} ${16+5*Math.sin(i*.54)}`,'#fffce4a0');
    c.restore();
  }
  c.fillStyle=f.body; c.fill(outline);
  c.save(); c.clip(outline); seed=f.i*53+12;
  for(let i=0;i<6;i++) {
    const x=55-i*24,y=(random()-.5)*32;
    for(let j=0;j<12;j++) oval(c,x+random()*21-10,y+random()*21-10,random()*10+3,random()*10+4,f.ink && i%2 ? f.ink:f.patch);
  }
  for(let i=0;i<160;i++) oval(c,random()*150-78,random()*48-24,random()*2,.9,'#fff7c87a');
  for(let x=-72;x<39;x+=8) for(let y=-27;y<28;y+=8) {
    const v=y+(x%16?4:0);
    line(c,`M${x} ${v} q-7 4 0 8`,'#fffad751',.9);
  }
  const shade=c.createLinearGradient(0,-28,0,28);
  shade.addColorStop(0,'#3f241964'); shade.addColorStop(.37,'#fffde430'); shade.addColorStop(.62,'#ffffff00'); shade.addColorStop(1,'#2e1e1480');
  c.fillStyle=shade; c.fill(outline);
  line(c,'M40 -23 Q29 0 40 23','#5b382331',2);
  line(c,'M-54 0 Q-19 -7 26 -2','#fffbe172',4);
  c.restore();
  for(const y of [-14,14]) {
    oval(c,66,y,5,4,'#f2c77c'); oval(c,67,y,3.4,3.4,'#102527'); oval(c,68,y-1,1,1,'white');
    line(c,`M79 ${y*.45} q10 1 10 ${y*.67}`,'#fff1c6b0',1.5);
  }
  c.restore();
}
function ripple({x,y},radius,alpha) {
  ctx.globalAlpha=alpha;
  for(const r of [radius,radius*.69]) {
    ctx.beginPath(); ctx.arc(x,y,r,0,tau); ctx.lineWidth=2; ctx.strokeStyle='#f8fff3'; ctx.stroke();
  }
  ctx.globalAlpha=1;
}
function draw(now) {
  cancelAnimationFrame(frame);
  ctx.drawImage(pool,0,0,width,height);
  let moving=false;
  for(const f of fish) {
    if(f.trip) {
      const {x,y,a,start,time}=f.trip;
      const t=still.matches?1:Math.min(1,Math.max(0,(now-start)/time));
      const reach=Math.sin(t*Math.PI);
      f.x=f.u*width+(x-f.u*width)*reach; f.y=f.v*height+(y-f.v*height)*reach;
      const turn=Math.atan2(Math.sin(a-f.angle),Math.cos(a-f.angle));
      const back=a+Math.PI;
      const settle=Math.atan2(Math.sin(f.angle-back),Math.cos(f.angle-back));
      f.a=t<.5 ? f.angle+turn*Math.min(1,t*7)
        : back-Math.PI*Math.max(0,1-(t-.5)*7)+settle*Math.max(0,(t-.84)/.16);
      if(t>=.5 && !f.fed) {
        f.fed=true;
        count.textContent=fish.filter(k=>k.fed).length;
        again.hidden=!fish.every(k=>k.fed);
      }
      if(t===1) { f.trip=null; f.a=f.angle; }
      else moving=true;
    }
    oval(ctx,f.x+9,f.y+19,98*f.size,26*f.size,'#002a3473',f.a);
  }
  for(const f of fish) {
    drawFish(f,f.trip?Math.sin(now*.014+f.i):0);
    if(f.fed && !f.trip) {
      const x=f.x+98*f.size*Math.cos(f.a), y=f.y+98*f.size*Math.sin(f.a);
      for(const [dx,dy,r] of [[0,0,6],[9,-12,4],[-3,-19,2]]) {
        oval(ctx,x+dx,y+dy,r,r,'#e1ffff3f');
        ctx.strokeStyle='#eefff9ac'; ctx.lineWidth=1.4; ctx.stroke();
        oval(ctx,x+dx-r*.4,y+dy-r*.4,r*.24,r*.24,'#fff');
      }
    }
  }
  ctx.drawImage(leaves,0,0,width,height);
  for(let i=rings.length-1;i>=0;i--) {
    const drop=rings[i],age=(now-drop.start)/1150;
    if(!drop.fish.fed) for(let j=0;j<5;j++) oval(ctx,drop.x+Math.sin(j*4)*9,drop.y+Math.cos(j*4)*9,4,4,'#fdd78c');
    if(age>=1 || still.matches) rings.splice(i,1);
    else { ripple(drop,10+Math.max(0,age)*96,(1-age)*.78); moving=true; }
  }
  if(still.matches && lastDrop) ripple(lastDrop,34,.6);
  if(aim) ripple(aim,17,.88);
  if(moving) frame=requestAnimationFrame(draw);
}
function syncPond() {
  const fed = fish.map(f => f.fed || f.trip ? '1' : '0').join('');
  const hash = fed.includes('1') ? `#fed=${fed}` : '';
  if (location.hash !== hash) history.replaceState(null, '', location.pathname + location.search + hash);
  for (const link of document.querySelectorAll('.langs a')) link.hash = hash;
}
function feed(point) {
  const {x,y}=point;
  const distance=f=>Math.hypot(x-f.x,y-f.y);
  const f=fish.filter(k=>!k.trip&&!k.fed).sort((a,b)=>distance(a)-distance(b))[0];
  if(!f) return;
  const a=Math.atan2(y-f.y,x-f.x), start=performance.now();
  const reach=Math.max(0,distance(f)-81*f.size);
  f.trip={x:f.x+reach*Math.cos(a),y:f.y+reach*Math.sin(a),a,start,time:Math.min(2200,1120+reach*2.3)};
  lastDrop=point;
  rings.push({x,y,start,fish:f});
  syncPond();
  draw(start);
}
function reset(fed = '') {
  for(const f of fish) {
    f.trip = null;
    f.fed = fed[f.i] === '1';
  }
  placeFish();
  syncPond();
}
function readPond() {
  reset(location.hash.match(/^#fed=([01]{5})$/)?.[1]);
}
function resize() {
  const wide=canvas.clientWidth>canvas.clientHeight;
  const next=wide?900:640;
  if(next===width) return;
  width=next; height=wide?650:760;
  canvas.width=width*2; canvas.height=height*2; ctx.scale(2,2);
  paintPool();
  placeFish();
}
function placeFish() {
  for(const f of fish) {
    if(f.trip) f.fed=true;
    Object.assign(f,{x:f.u*width,y:f.v*height,a:f.angle,trip:null});
  }
  rings.length=0; aim=lastDrop=null;
  count.textContent=fish.filter(k=>k.fed).length;
  again.hidden=!fish.every(k=>k.fed);
  draw(performance.now());
}
water.addEventListener('click',e=>{
  const rect=canvas.getBoundingClientRect();
  if(e.detail) aim=null;
  feed(e.detail?{x:(e.clientX-rect.left)*width/rect.width,y:(e.clientY-rect.top)*height/rect.height}:aim??{x:width/2,y:height/2});
});
water.addEventListener('keydown',e=>{
  if(!e.key.startsWith('Arrow')) return;
  e.preventDefault();
  aim??={x:width/2,y:height/2};
  const step=42;
  aim.x=Math.max(18,Math.min(width-18,aim.x+step*((e.key==='ArrowRight')-(e.key==='ArrowLeft'))));
  aim.y=Math.max(18,Math.min(height-18,aim.y+step*((e.key==='ArrowDown')-(e.key==='ArrowUp'))));
  draw(performance.now());
});
water.addEventListener('blur',()=>{ aim=null; draw(performance.now()); });
again.addEventListener('click',()=>{ reset(); water.focus(); });
resize();
if (location.hash) readPond();
window.addEventListener('hashchange',readPond);
new ResizeObserver(resize).observe(canvas);
