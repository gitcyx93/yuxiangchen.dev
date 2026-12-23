// Initialization failures must not leave an unexplained empty map.
// This reports a browser capability failure; it does not claim to enable a GPU.
import { S, L, on, emit, syncHash } from './state.js';
import { endLoading, showPoster, startTips, plainOpening, initOpening } from './loading.js';
import { hasReleasedGeometry } from './release.js';
import { webGLRecoveryURL } from './share-state.js';
import { startTripOpening, closeTripOpening } from './trip-opening.js';
import { LITE } from './quality.js';
import { PAGE } from './page-text.js';

// Available before the content files or WebGL have loaded, including when either fails.
const TEXT = {
 title: { zh: '新潟冒险地图', en: 'Niigata Adventure Map', ja: '新潟ぼうけんマップ' },
 language: { zh: '语言', en: 'Language', ja: '言語' },
 loading: { zh: '正在初始化三维地图…', en: 'Preparing the 3D map…', ja: '立体地図を準備しています…' },
 liteStart: { zh: '⚡ 使用轻量模式', en: '⚡ Open lite mode', ja: '⚡ 軽量モードで開く' },
 webglTitle: { zh: '当前浏览器未能显示三维地图', en: 'This browser could not display the 3D map', ja: 'このブラウザーでは立体地図を表示できませんでした' },
 startupTitle: { zh: '地图暂时未能载入', en: 'The map could not be loaded', ja: '地図を読み込めませんでした' },
 contextLost: { zh: '图形连接已中断，正在等待浏览器恢复。', en: 'The graphics connection was interrupted. Waiting for the browser to restore it.', ja: 'グラフィックスの接続が中断されました。ブラウザーの復旧を待っています。' },
 unavailable: { zh: '浏览器没有提供可用的 WebGL 2 图形环境。可重新尝试，或用已开启图形加速的浏览器打开此链接。', en: 'WebGL 2 is unavailable in this browser. Try again, or open this link in a browser with graphics acceleration enabled.', ja: 'このブラウザーではWebGL 2を利用できません。再試行するか、グラフィックスアクセラレーションを有効にしたブラウザーで開いてください。' },
 reloadHelp: { zh: '请重新载入；若仍失败，可展开错误详情。', en: 'Reload the page. If it still fails, open the error details below.', ja: 'ページを再読み込みしてください。解決しない場合は、エラーの詳細をご確認ください。' },
 reload: { zh: '重新载入', en: 'Reload', ja: '再読み込み' },
 details: { zh: '错误详情', en: 'Error details', ja: 'エラーの詳細' }
};
// The website follows the browser's language unless the link names one or a language was picked here before.
// (The App sets its own before this file runs.)
const LANGUAGE_KEY = 'nm-lang';
if (!document.body.classList.contains('app-shell') && location.hash.length < 2) {
 let stored = null; try { stored = localStorage.getItem(LANGUAGE_KEY); } catch { /* the browser's language still applies */ }
 const wanted = [stored, ...(navigator.languages || [navigator.language])].map(v => String(v || '').toLowerCase().split(/[-_]/)[0]);
 S.lang = wanted.find(v => ['zh', 'en', 'ja'].includes(v)) || 'zh';
}
let activeFailure = null;
function showFailure(error,contextLost=false){
 closeTripOpening();
 activeFailure = { error, contextLost };
 document.getElementById('map-loading')?.remove(); endLoading({ immediate: true });
 document.getElementById('map-startup-error')?.remove();
 document.body.classList.add('map-error');
 const webgl=contextLost||/webgl|context|gpu/i.test(String(error?.message||error));
 const panel=document.createElement('section');panel.id='map-startup-error';panel.setAttribute('role','alert');
 const title=document.createElement('h2');title.textContent=L(webgl?TEXT.webglTitle:TEXT.startupTitle);
 const text=document.createElement('p');text.textContent=L(contextLost?TEXT.contextLost:webgl && !/webgpu/i.test(String(error?.message || error))?TEXT.unavailable:TEXT.reloadHelp);
 const retry=document.createElement('button');retry.textContent=L(TEXT.reload);retry.onclick=()=>location.reload();
 const details=document.createElement('details'),summary=document.createElement('summary'),pre=document.createElement('pre');summary.textContent=L(TEXT.details);pre.textContent=String(error?.message||error);details.append(summary,pre);panel.append(title,text,retry,details);document.body.append(panel);
}
function renderBootLanguage() {
 document.title=L(TEXT.title); document.documentElement.lang={zh:'zh-CN',en:'en',ja:'ja'}[S.lang];
 const loading=document.getElementById('map-loading');
 if(loading) loading.textContent=L(TEXT.loading);
 // The page shell's own words (niigata-play.html is written in Chinese).
 const say=(selector,key,attr)=>document.querySelectorAll(selector).forEach(el=>attr?el.setAttribute(attr,L(PAGE[key])):el.textContent=L(PAGE[key]));
 say('.ld-title','titleA'); const titleB=document.createElement('span'); titleB.textContent=L(PAGE.titleB);
 document.querySelector('.ld-title')?.append(titleB);
 say('#map-opening','openingLabel','aria-label'); say('#stage','stage','aria-label');
 say('.ld-note','tipsLabel','aria-label'); say('.ld-note-label','tipsHead');
 const hint=document.querySelectorAll('#map-arrival-hint span');
 ['hintDrag','hintZoom','hintClick'].forEach((key,i)=>{ if(hint[i]) hint[i].textContent=L(PAGE[key]); });
 say('#map-arrival-hint button','hintClose','aria-label');
 say('a.lab-entry','artLab'); say('.srow a.trip-entry','trip');
 const liteLink=document.getElementById('opening-lite');
 if(liteLink) liteLink.textContent=L(TEXT.liteStart);
 const langs=document.getElementById('langs');
 langs.setAttribute('aria-label',L(TEXT.language));
 langs.querySelectorAll('button').forEach(button=>{
  button.classList.toggle('on',button.dataset.l===S.lang);
  button.setAttribute('aria-pressed',String(button.dataset.l===S.lang));
  button.setAttribute('lang',button.dataset.l);
  button.setAttribute('aria-label',{zh:'中文',en:'English',ja:'日本語'}[button.dataset.l]);
 });
 if(activeFailure) showFailure(activeFailure.error,activeFailure.contextLost);
}
// Keep language selection usable while loading and if WebGL/data initialization fails.
document.getElementById('langs').querySelectorAll('button').forEach(button=>button.onclick=()=>{
 S.lang=button.dataset.l; try{localStorage.setItem(LANGUAGE_KEY,S.lang);}catch{/* the choice still holds for this visit */} syncHash(); emit('lang');
});
on('lang',renderBootLanguage);
try{
 const openingLite = document.getElementById('opening-lite');
 if (openingLite) {
   const url = new URL(location.href); url.searchParams.set('quality', 'lite');
   openingLite.href = url.href; openingLite.hidden = LITE;
 }
 renderBootLanguage();
 const tripEntry = document.querySelector('a.trip-entry');
 const quality = new URLSearchParams(location.search).get('quality');
 if (quality && tripEntry) { const url = new URL(tripEntry.href); url.searchParams.set('quality', quality); tripEntry.href = url.href; }
 startTripOpening(); // a guest trip's own opening plays while the map loads
 initOpening();
 startTips();
 showPoster({ opening: plainOpening(), time: new URLSearchParams(location.search).get('time') });
 performance.mark('niigata:boot');
 const { renderer, report } = await import('./map-renderer.js');
 if (report.nativeWebGPU) {
   renderer.backend.device.lost.then(info => {
     if (info.reason === 'destroyed') return;
     if (report.requested === 'auto') {
       location.replace(webGLRecoveryURL(location.href, window.niigataMap));
     } else {
       showFailure('WebGPU: ' + (info.message || 'Device lost'));
     }
   });
 }
 await import('./main.js');
 window.niigataMap.renderBackend = () => report;
 document.getElementById('map-loading')?.remove();
 const canvas=document.querySelector('#stage canvas');
 canvas?.addEventListener('webglcontextlost',e=>{e.preventDefault();showFailure('WebGL context lost',true);});
 canvas?.addEventListener('webglcontextrestored',()=>{if(hasReleasedGeometry()){location.reload();return;}activeFailure=null;document.getElementById('map-startup-error')?.remove();document.body.classList.remove('map-error');});
}catch(error){console.error('Map initialization failed:',error);showFailure(error);}
