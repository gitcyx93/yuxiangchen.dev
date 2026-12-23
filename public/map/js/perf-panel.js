import { PERF_SWITCHES, QUALITY_OPTIONS, applyPerfQuality, applyPerfSwitch, perfSwitchOn } from './perf-switches.js';
import { LITE, QUALITY_MODE, qualityReport, SOFTWARE_GRAPHICS, SOFTWARE_TIER } from './quality.js';
import { samplePerfTelemetry, setPerfTelemetry } from './perf.js';
import { mapPostReport } from './night-grade.js';
import { applyPixelRatio, dynamicResolutionScale, renderer } from './scene.js';
import { GRAPHICS_OPTIONS, applyGraphicsOption } from './graphics-options.js';

const ms=value=>value==null?'—':`${value.toFixed(1)} ms`;
// What the lite scene has to switch: it has no shadows, reflections, picture pass or woods of its own to turn down.
const LITE_OPTIONS=new Set(['renderScale','dprCap','dynamicRes','aaSamples','fpsCap','viewDistance','trafficDensity']);
const offInLite=(id,value)=>LITE&&(!LITE_OPTIONS.has(id)||(id==='aaSamples'&&value==='fxaa'));
export function initPerfPanel(){
  const panel=document.getElementById('perfPanel');if(!panel)return;
  const box=panel.querySelector('.perf-body');
  box.innerHTML=`<dl class="perf-metrics"><div><dt>帧间隔</dt><dd data-metric="frame">—</dd></div>
    <div><dt>CPU 帧时</dt><dd data-metric="cpu">—</dd></div><div><dt>GPU 帧时</dt><dd data-metric="gpu">—</dd></div>
    <div><dt>Three draw / 帧</dt><dd data-metric="draws">—</dd></div></dl>
    <p class="perf-note">CPU 和帧间隔为最近一秒中位数。GPU 仅统计渲染通道，— 表示暂无计时。Three draw 不含原生批绘制。</p>
    <p class="perf-note" id="perfNative"></p>
    <label class="perf-row"><span>画质档 <small>重新载入</small></span><select id="qualityPreset">${Object.entries(QUALITY_OPTIONS).map(([mode,label])=>
      `<option value="${mode}"${mode===QUALITY_MODE?' selected':''}>${label}</option>`).join('')}</select></label>
    <p class="perf-note" id="perfQuality"></p>
    ${SOFTWARE_GRAPHICS?`<p class="perf-note" id="perfSoftware">${globalThis.NIIGATA_SOFTWARE_GPU?'这台机器没有显卡':'已按网址要求'}，画面已简化。网址加 ?software=off 可关闭。</p>`:''}
    ${GRAPHICS_OPTIONS.map(({id,label,values,live})=>`<label class="perf-row${offInLite(id)?' perf-off':''}"><span>${label} <small>${offInLite(id)?'轻量模式没有这一项':id==='aaSamples'?'切换 MSAA 需重载':live?'即时':'重新载入'}</small></span>
      <select data-graphics="${id}"${offInLite(id)?' disabled':''}>${values.map(([value,name])=>`<option value="${value}"${offInLite(id,value)?' disabled':''}>${name}</option>`).join('')}${
        id==='dynamicRes'&&SOFTWARE_GRAPHICS?`<option value="${SOFTWARE_TIER.fps}" disabled>保 ${SOFTWARE_TIER.fps} 帧</option>`:''}</select></label>`).join('')}
    <p class="perf-note">动态分辨率：帧率低于所选数值时自动少画一些像素，平稳后再加回来；自动档默认保 30 帧。阴影贴图和抗锯齿受设备支持限制；水田反射仅用于 WebGPU 完整地图。手动值优先于预设，切换预设会清除手动值。</p>
    <button type="button" id="resetGraphics">恢复当前预设</button>
    <details class="perf-experiments"><summary>实验选项</summary>
    ${PERF_SWITCHES.map(({id,label,live})=>`<label class="perf-row"><span>${label} <small>${live?'即时':'重新载入'}</small></span>
      <input type="checkbox" data-switch="${id}"${perfSwitchOn(id)?' checked':''}></label>`).join('')}
    <p class="perf-note">原生渲染和倒影优化需 WebGPU 完整地图；原生交通还需开启原生地图。自动档首次打开校准一次，4K 及以上的画面最低给「高」：分辨率和倒影立即生效，几何随下次载入更新。</p></details>`;
  const frame=box.querySelector('[data-metric="frame"]'),cpu=box.querySelector('[data-metric="cpu"]'),gpu=box.querySelector('[data-metric="gpu"]'),draws=box.querySelector('[data-metric="draws"]');
  const quality=box.querySelector('#perfQuality'),native=box.querySelector('#perfNative');
  const controls=[...box.querySelectorAll('[data-graphics]')];
  let timer;
  const text=(el,value)=>{if(el.textContent!==value)el.textContent=value;};
  function refresh(){
    const sample=samplePerfTelemetry();if(!sample)return;
    text(frame,ms(sample.frameMs));text(cpu,ms(sample.cpuMs));text(gpu,ms(sample.gpuMs));
    gpu.title=sample.gpuMs==null?'计时不可用或尚未取得有效数据':`${sample.gpuScope}；不含独立计算通道`;
    text(draws,sample.draws==null?'—':`${Math.round(sample.draws)}`);
    const settings=qualityReport(),{liveTier,buildTier}=settings;
    for(const el of controls){const value=String(settings[el.dataset.graphics]);if(el.value!==value&&document.activeElement!==el)el.value=value;}
    const canvas=renderer.domElement,dynamic=dynamicResolutionScale();
    text(quality,`${LITE?'轻量模式 · ':''}即时 ${QUALITY_OPTIONS[liveTier]}／场景 ${QUALITY_OPTIONS[buildTier]}${settings.autoCalibrating?' · 首次校准中':''} · 实际绘制 ${canvas.width}×${canvas.height}${dynamic<1?`（动态分辨率 ${Math.round(dynamic*100)}%）`:''}`);
    const report=mapPostReport().nativeMap;
    const layers=Object.values(report?.layers??{}).filter(({drawn})=>drawn).length;
    text(native,LITE?`当前：${renderer.backend?.isWebGPUBackend?'WebGPU':'WebGL'}`:report?.path==='native'?`原生绘制 · ${layers} 层接管`:
      perfSwitchOn('nativeMap')?'原生已请求，当前仍走回退路径':renderer.backend?.isWebGPUBackend?'当前：Three WebGPU':'当前：WebGL');
  }
  const sync=()=>{
    const active=panel.open&&!document.hidden;
    setPerfTelemetry(active);clearInterval(timer);
    if(active){refresh();timer=setInterval(refresh,500);}
  };
  panel.addEventListener('toggle',sync);
  document.addEventListener('visibilitychange',sync);
  box.addEventListener('change',event=>{
    const el=event.target;
    if(el.id==='qualityPreset')applyPerfQuality(el.value);
    else if(el.dataset.graphics){
      if(applyGraphicsOption(el.dataset.graphics,el.value,{current:qualityReport()[el.dataset.graphics]})&&['renderScale','dprCap'].includes(el.dataset.graphics))applyPixelRatio();
      refresh();
    }else if(el.dataset.switch)applyPerfSwitch(el.dataset.switch,el.checked);
  });
  box.querySelector('#resetGraphics').addEventListener('click',()=>applyPerfQuality(QUALITY_MODE));
  sync();
}
