const peak = '1111111/1110111/1101011/0101010/0011100/1111111/0000000';
const wave = '1111111/1000111/0111011/1100101/0001110/1110001/0001110';
const pattern = rows => [...rows.replaceAll('/','')].map(v => v==='1');

export function save(canvas, name) {
  const link = document.createElement('a');
  link.href = canvas.toDataURL();
  link.download = name+'.png';
  link.click();
}

export function printSeal(ctx, bits) {
  if(!bits.some(Boolean)) return;
  ctx.save(); ctx.translate(1320,780); ctx.rotate(-.055);
  ctx.fillStyle = '#ffefd1'; ctx.fillRect(-5,-5,87,87);
  ctx.fillStyle = '#bc3824';
  ctx.beginPath();
  bits.forEach((v,i) => {
    if(v) ctx.rect((i%7)*11,Math.floor(i/7)*11,11,11);
  });
  ctx.fill();
  ctx.restore();
}

export function createSeal(changed, initial) {
  const block = document.querySelector('#block');
  const cells = [...block.children];
  const undo = document.querySelector('#undo');
  const download = document.querySelector('#save-seal');
  const stamp = document.createElement('canvas');
  stamp.width = stamp.height = 560;
  const ink = stamp.getContext('2d');
  let bits = /^[01]{49}$/.test(initial) ? [...initial].map(v => v === '1') : pattern(peak);
  const history = [];
  function draw() {
    ink.clearRect(0,0,560,560);
    ink.fillStyle = '#bc3824';
    bits.forEach((v,i) => {
      cells[i].setAttribute('aria-pressed',v);
      if(v) ink.fillRect((i%7)*80, Math.floor(i/7)*80,80,80);
    });
    undo.disabled = !history.length;
    download.disabled = !bits.some(Boolean);
  }
  function remember() {
    if(history.length===64) history.shift();
    history.push(bits.slice());
  }
  function apply(next) {
    bits = next;
    draw(); changed();
  }
  function preset(rows) {
    remember(); apply(pattern(rows));
  }
  document.querySelector('#peak').onclick = () => preset(peak);
  document.querySelector('#wave').onclick = () => preset(wave);
  document.querySelector('#clear').onclick = () => preset('0'.repeat(49));
  undo.onclick = () => apply(history.pop());
  download.onclick = () => save(stamp,'seal');

  function focus(i) {
    block.querySelector('[tabindex="0"]').tabIndex = -1;
    cells[i].tabIndex = 0;
    cells[i].focus({preventScroll:true});
  }
  block.onkeydown = e => {
    const step = {ArrowUp:-7, ArrowDown:7, ArrowLeft:-1, ArrowRight:1}[e.key];
    if(!step) return;
    e.preventDefault();
    focus((cells.indexOf(e.target)+step+49)%49);
  };
  block.onclick = e => {
    const i = cells.indexOf(e.target);
    if(e.pointerType || e.detail || i<0) return;
    remember(); bits[i] = !bits[i]; apply(bits);
  };
  let last, value;
  block.onpointerdown = e => {
    const i = cells.indexOf(e.target);
    if(!e.isPrimary || e.button!==0 || i<0) return;
    e.preventDefault();
    block.setPointerCapture(e.pointerId);
    focus(i); remember();
    last = i; value = !bits[i]; bits[i] = value; apply(bits);
  };
  block.onpointermove = e => {
    if(!block.hasPointerCapture(e.pointerId)) return;
    const i = cells.indexOf(document.elementFromPoint(e.clientX,e.clientY));
    if(i<0 || i===last) return;
    const x = last%7, y = Math.floor(last/7);
    const dx = i%7-x, dy = Math.floor(i/7)-y;
    const n = Math.max(Math.abs(dx),Math.abs(dy));
    for(let j=1;j<=n;j++) bits[Math.round(y+dy*j/n)*7+Math.round(x+dx*j/n)] = value;
    last = i; apply(bits);
  };
  draw();
  return () => bits.slice();
}
