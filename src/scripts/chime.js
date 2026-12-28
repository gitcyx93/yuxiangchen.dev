const bell = document.querySelector('#bell');
const hanging = document.querySelector('#hanging');
const tongue = document.querySelector('#tongue');
const message = document.querySelector('#message');
const note = document.querySelector('#note');
const copy = document.querySelector('#copy');
const address = document.querySelector('#address');
const status = document.querySelector('output');
const initial = note.textContent;
const still = matchMedia('(prefers-reduced-motion: reduce)');
let audio;
let lastStrike = -Infinity;

async function strike() {
  audio ??= new AudioContext();
  if (audio.state !== 'running') await audio.resume();
  const now = audio.currentTime;
  for (const [hz, volume, length] of [[1372,.064,2.2],[1401,.017,1.5],[3194,.014,.66],[5220,.006,.24]]) {
    const partial = audio.createOscillator();
    const gain = audio.createGain();
    partial.frequency.value = hz;
    gain.gain.setValueAtTime(0,now);
    gain.gain.linearRampToValueAtTime(volume,now+.006);
    gain.gain.exponentialRampToValueAtTime(.00001,now+length);
    partial.connect(gain).connect(audio.destination);
    partial.start(now);
    partial.stop(now+length);
  }
}
function stopSwing() {
  for (const part of [tongue,hanging]) part.getAnimations().forEach(a=>a.cancel());
}
still.addEventListener('change',stopSwing);
bell.addEventListener('click',event=>{
  const now = performance.now();
  if (now-lastStrike < 240) return;
  lastStrike = now;
  strike().catch(()=>{ status.textContent=bell.dataset.quiet; });
  stopSwing();
  hanging.style.filter='brightness(1.28)';
  setTimeout(()=>{ hanging.style.filter=''; },200);
  if (still.matches) return;
  const side = event.detail && event.clientX < bell.getBoundingClientRect().left+bell.clientWidth/2 ? 1 : -1;
  for (const [part,angle] of [[hanging,5],[tongue,13]]) {
    const swing = [0,1,-.76,.53,-.33,.17,-.07,0];
    part.animate(swing.map((amount,i)=>({
      transform:`rotate(${amount*angle*side}deg)`,
      offset:i===0?0:(i-.5)/6.5,
      easing:i===0?'ease-out':'ease-in-out',
    })),{duration:2600});
  }
});

let copyVersion = 0;
function renderNote() {
  copyVersion++;
  status.textContent='';
  address.hidden=true;
  note.textContent=message.value.trim() || initial;
  note.style.fontSize='23px';
  const length=note.getComputedTextLength();
  if (length>160) note.style.fontSize=`${23*160/length}px`;
  const hash = message.value ? new URLSearchParams({note:message.value}).toString() : '';
  for (const link of document.querySelectorAll('.langs a')) link.hash = hash;
}
function readLink() {
  const encoded = location.hash.match(/^#note=([^&]{1,510})$/)?.[1] ?? '';
  try {
    const text = decodeURIComponent(encoded.replace(/\+/g, ' '));
    message.value = Array.from(text).slice(0,20).join('');
  } catch {
    message.value = '';
  }
  renderNote();
}
message.addEventListener('input',renderNote);
window.addEventListener('hashchange',readLink);
readLink();
copy.addEventListener('click',async()=>{
  const version = ++copyVersion;
  const url = new URL(location.pathname,location.origin);
  url.hash = new URLSearchParams({note:message.value.trim()}).toString();
  try {
    await navigator.clipboard.writeText(url.href);
    if (version !== copyVersion) return;
    address.hidden=true;
    status.textContent=copy.dataset.copied;
  } catch {
    if (version !== copyVersion) return;
    address.hidden=false;
    address.value=url.href;
    address.select();
    status.textContent=address.getAttribute('aria-label');
  }
});
