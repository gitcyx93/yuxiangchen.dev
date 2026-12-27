import { save } from './seal.js';

// The fragment holds up to three pairs of sun position and 49 ink squares.
function encode({phase,bits}) {
  return `${phase}-${bits.map(Number).join('')}`;
}
function readRoll() {
  if(!location.hash) return [];
  if(location.hash.length>162) return null;
  const frames = location.hash.slice(1).split('.');
  if(frames.length>3 || frames.some(f => !/^(100|[1-9]?\d)-[01]{49}$/.test(f))) return null;
  return frames.map(f => {
    const [phase, ink] = f.split('-');
    return {phase:Number(phase),bits:[...ink].map(v => v==='1')};
  });
}

export function mountFilm(snapshot, render) {
  let roll = readRoll() ?? [];
  const slots = [...document.querySelectorAll('.strip button')];
  const shoot = document.querySelector('#shoot');
  const hint = document.querySelector('#hint');
  const download = document.querySelector('#save');
  const share = document.querySelector('#share');
  const fallback = document.querySelector('#film input');
  const frame = document.createElement('canvas');
  frame.width=1440; frame.height=900;
  const ctx = frame.getContext('2d');
  let copyVersion = 0;
  function refresh() {
    copyVersion++;
    shoot.disabled = roll.length===3;
    hint.textContent = shoot.disabled ? hint.dataset.full : hint.dataset.ready;
    download.disabled = share.disabled = !roll.length;
    share.textContent = share.dataset.copy;
    fallback.parentElement.hidden=true;
    slots.forEach((slot,i) => {
      const thumb = slot.querySelector('canvas').getContext('2d');
      slot.disabled = !roll[i];
      thumb.clearRect(0,0,480,300);
      if(roll[i]) {
        render(ctx,roll[i]);
        thumb.drawImage(frame,0,0,480,300);
      }
    });
    const hash = roll.map(encode).join('.');
    history.replaceState(null,'',location.pathname + location.search + (hash ? '#'+hash : ''));
    document.querySelectorAll('nav a[lang]').forEach(a => a.hash = hash);
  }
  slots.forEach((slot,i) => slot.onclick = () => {
    roll.splice(i,1); refresh(); shoot.focus({preventScroll:true});
  });
  shoot.onclick = () => {
    roll.push(snapshot()); refresh();
    if(shoot.disabled) download.focus({preventScroll:true});
  };
  share.onclick = async () => {
    const version = ++copyVersion;
    try {
      await navigator.clipboard.writeText(location.href);
      if (version !== copyVersion) return;
      fallback.parentElement.hidden=true;
      share.textContent = share.dataset.done;
    } catch {
      if (version !== copyVersion) return;
      share.textContent = share.dataset.copy;
      fallback.parentElement.hidden=false;
      fallback.value=location.href; fallback.select();
    }
  };
  download.onclick = () => {
    const print = document.createElement('canvas');
    print.width=48+1488*roll.length; print.height=1116;
    const paper=print.getContext('2d');
    paper.fillStyle='#262522'; paper.fillRect(0,0,print.width,print.height);
    paper.fillStyle='#faf8f3';
    for(let i=0;i<roll.length*12;i++) {
      for(const y of [24,1032]) paper.fillRect(48+i*124,y,76,60);
    }
    roll.forEach((shot,i) => {
      render(ctx,shot);
      paper.drawImage(frame,48+i*1488,108);
    });
    save(print,'seaside');
  };
  window.addEventListener('hashchange', () => {
    roll = readRoll() ?? roll;
    refresh();
  });
  refresh();
  if(roll.length) document.querySelector('#film').scrollIntoView({block:'center'});
}
