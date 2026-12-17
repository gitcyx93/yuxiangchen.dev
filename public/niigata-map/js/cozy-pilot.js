import { cozyLodNodes } from './near-nature-nodes.js';
import * as T from 'three';
import {scene,camera,controls,renderer,SURF,sun,hemi} from './scene.js';
import {heightAtXZ} from './relief.js';
import {applyCameraPose} from './camera.js';
import {seasonWeights,seasonTransition} from './season-blend.js';
import {COZY_SITE,COZY_X,COZY_Z,cozyWeights} from './cozy-pilot-policy.js';
import {buildPatch,deriveMid,geometryBudget} from './cozy-assets/patch.js';
import {bakeVillageAtlas,createAtlasBillboard} from './cozy-assets/atlas.js';
import {buildJapanPatch,japanSeasonShader} from './cozy-assets/japan-patch.js';
import {buildWafuTown} from './cozy-assets/wafu-town.js';
import {LENS} from './cozy-lens.js';
import {DAY_UNIFORMS} from './daytime.js';
// ?village=japan swaps the storybook cottages for a Tokamachi snow-country farmstead (cozy-assets/japan-patch.js).
// ?village=wafu is the Japanese small town ported from the standalone micro-landscape (cozy-assets/wafu-patch.js).
const VILLAGE=(v=>v==='japan'||v==='wafu'?v:'storybook')(new URLSearchParams(globalThis.location?.search||'').get('village'));
const NEXT_VILLAGE={storybook:['japan','换成日本农家'],japan:['wafu','换成和风小城'],wafu:['storybook','换回原版小屋']}[VILLAGE];

function shaderLayer(group,range){const seen=new Set();group.traverse(o=>{if(!o.isMesh)return;for(const m of [o.material].flat()){if(seen.has(m))continue;seen.add(m);const n=o.name,ground=n.includes('ground-and');const canopy=n==='leaf-clusters',flower=n.includes('blossom'),green=canopy||n.includes('grass')||n.includes('fern')||n.includes('shrub')||n.includes('moss')||n.includes('ground-and');const old=m.onBeforeCompile,oldKey=m.customProgramCacheKey();m.onBeforeCompile=shader=>{old.call(m,shader);cozyLodNodes(shader,{ground,canopy,green,flower});shader.uniforms.uCozyRange=range;shader.uniforms.uCozySeason={value:seasonWeights};if(ground){shader.vertexShader='varying float vCozyEdge;\n'+shader.vertexShader;shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvCozyEdge=1.-smoothstep(16.0,20.0,max(abs(position.x),abs(position.z)));');}
 shader.fragmentShader=(ground?'varying float vCozyEdge;\n':'')+'uniform vec2 uCozyRange;uniform vec4 uCozySeason;\n'+shader.fragmentShader;shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
 float cozyN=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
 if(cozyN<uCozyRange.x||cozyN>=uCozyRange.y)discard;
 ${ground?'if(fract(cozyN*19.17)>vCozyEdge)discard;':''}
 ${green?`float l=dot(diffuseColor.rgb,vec3(.2126,.7152,.0722));
 diffuseColor.rgb=mix(diffuseColor.rgb,${canopy?'vec3(.72,.24,.035)':'vec3(.33,.39,.13)'}*(.45+l),uCozySeason.z*${canopy?'.83':'.18'});
 diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.73,.79,.79)*(.78+l*.3),uCozySeason.w*.90);`:''}
 ${flower?'if(uCozySeason.x<.15)discard;':''}`);if(n.startsWith('jp-'))japanSeasonShader(shader,n);};m.customProgramCacheKey=()=>`${oldKey}:cozy:${canopy}:${flower}:${green}:${ground}:${n.startsWith('jp-')?n:''}`;m.needsUpdate=true;}});}

export function createCozyPilot(){
 const scale=COZY_SITE.scale,ground=SURF+heightAtXZ(COZY_X,COZY_Z),root=new T.Group();root.name='cozy-village-lod-pilot';root.position.set(COZY_X,ground,COZY_Z);root.scale.setScalar(scale);scene.add(root);
 const sample=(x,z)=>(SURF+heightAtXZ(COZY_X+x*scale,COZY_Z+z*scale)-ground)/scale;
 const built=VILLAGE==='wafu'?buildWafuTown(sample):VILLAGE==='japan'?buildJapanPatch(sample):buildPatch(sample),near=built.near,mid=built.mid?built.mid():deriveMid(near),wafu=VILLAGE==='wafu';
 // the town colours itself by the map's season and hour: once now, so the first far-view bake is already in colour
 const feed=()=>built.update?.({weights:seasonWeights,lights:DAY_UNIFORMS.uLights.value,pscale:renderer.domElement.height/(2*Math.tan(camera.fov*Math.PI/360))*scale,sky:hemi.color,near:LENS.amount,haze:scene.fog.color,scale});feed();root.add(near,mid);
 for(const group of [near,mid]){const seen=new Set();group.traverse(o=>{if(!o.isMesh)return;for(const m of [o.material].flat())if(!seen.has(m)){seen.add(m);if(m.bumpMap)m.bumpScale*=scale;}});}
 const ranges={near:{value:new T.Vector2(0,1)},mid:{value:new T.Vector2(0,1)},far:{value:new T.Vector2(0,0)}};
 shaderLayer(near,ranges.near);shaderLayer(mid,ranges.mid);
 const light=()=>({sun,hemi,direction:(sun.userData.dir||new T.Vector3(-74,54,14).normalize()).clone()});
 const bake=()=>{const old=ranges.mid.value.clone();ranges.mid.value.set(0,1);try{return bakeVillageAtlas(renderer,mid,light());}finally{ranges.mid.value.copy(old);}};
 const atlas=bake(),far=createAtlasBillboard(atlas,ranges.far,renderer.isWebGPURenderer);root.add(far.mesh);const lightAtBake={sun:sun.intensity,hemi:hemi.intensity};let bakedSeason=Array.from(seasonWeights).map(x=>x.toFixed(2)).join(','),mode='自动',lastDistance=0,lastWeights=null,bakes=1;
 const panel=document.createElement('div');panel.id='cozy-pilot-review';panel.innerHTML=`<span>${VILLAGE==='wafu'?'和风小城 · 空地试点':'十日町 · 乡村资产试点'}</span><button data-village="${NEXT_VILLAGE[0]}">${NEXT_VILLAGE[1]}</button><button data-pose="far">远景</button><button data-pose="mid">中景</button><button data-pose="near">近景</button><button data-pose="macro">贴近</button><button data-pose="county">全县</button><small></small>`;
 const style=document.createElement('style');style.textContent=`#cozy-pilot-review{position:fixed;z-index:110;top:12px;left:50%;transform:translateX(-50%);display:flex;align-items:center;gap:6px;padding:7px 10px;border:1px solid #fff9;border-radius:12px;background:#fffdf0ed;box-shadow:0 4px 20px #2332;font-family:var(--body);font-size:12px;color:#304b36}#cozy-pilot-review button{font:inherit;border:0;border-radius:7px;background:#e6ebdc;color:#304b36;padding:7px 11px;cursor:pointer}#cozy-pilot-review button:hover{background:#cad9b9}#cozy-pilot-review small{font-size:10px;white-space:nowrap;color:#66735e}`;document.head.append(style);document.body.append(panel);
 const status=panel.querySelector('small');const poses=wafu?{near:{d:3.3,phi:1.26,theta:-.65},macro:{d:1.7,phi:1.3,theta:.9},mid:{d:7.5,phi:1.0,theta:-.65},far:{d:22,phi:.75,theta:-.65},county:{d:65,phi:.6,theta:.15}}:{near:{d:1.65,phi:1.10,theta:-.65},macro:{d:.85,phi:1.14,theta:-.5},mid:{d:4.1,phi:.91,theta:-.65},far:{d:11,phi:.70,theta:-.65},county:{d:65,phi:.6,theta:.15}};
 const focal=built.focus?new T.Vector3(COZY_X+built.focus.x*scale,ground+built.focus.y*scale,COZY_Z+built.focus.z*scale):new T.Vector3(COZY_X,ground+.07,COZY_Z);
 function focus(name='near',animate=true){const p=poses[name]||poses.near,target=focal.clone();const position=target.clone().add(new T.Vector3().setFromSpherical(new T.Spherical(p.d,p.phi,p.theta)));applyCameraPose({position:position.toArray(),target:target.toArray(),fov:wafu?26:36},{animate,duration:1.2,swoop:false});}
 panel.querySelectorAll('button[data-pose]').forEach(b=>b.onclick=()=>focus(b.dataset.pose));
 panel.querySelector('button[data-village]').onclick=e=>{const q=new URLSearchParams(location.search);if(e.target.dataset.village==='storybook')q.delete('village');else q.set('village',e.target.dataset.village);location.search=q.toString();};
 function update(){feed();const center=root.localToWorld(atlas.center.clone());lastDistance=camera.position.distanceTo(center);const transition=seasonTransition.active;const w=cozyWeights(lastDistance);if((transition || (camera.position.y-center.y)/lastDistance < .4)&&w.far>0){w.mid+=w.far;w.far=0;}
  if(!transition){const key=Array.from(seasonWeights).map(x=>x.toFixed(2)).join(',');if(key!==bakedSeason){far.replace(bake());bakedSeason=key;lightAtBake.sun=sun.intensity;lightAtBake.hemi=hemi.intensity;bakes++;}}
  ranges.near.value.set(0,w.near);ranges.mid.value.set(w.near,w.near+w.mid);ranges.far.value.set(w.near+w.mid,1);
  near.visible=w.near>.001;mid.visible=w.mid>.001;far.mesh.visible=w.far>.001;far.update(camera,root);
  far.mesh.material.uniforms.uGain.value=T.MathUtils.clamp((sun.intensity*.6+hemi.intensity)/(lightAtBake.sun*.6+lightAtBake.hemi),.08,2);
  if(wafu){LENS.amount=w.near;LENS.focus=Math.max(.3,camera.position.distanceTo(controls.target));}lastWeights=w;mode=w.near>.99?'近景 · 精细模型':w.mid>.99?'中景 · 同源简化':w.far>.99?'远景 · 同源贴图':'细节过渡';status.textContent=mode;
 }
 const query=new URLSearchParams(location.search);focus(poses[query.get('cozyView')]?query.get('cozyView'):'near',false);update();
 return{root,near,mid,far:far.mesh,focus,update,report:()=>({site:{lon:COZY_SITE.lon,lat:COZY_SITE.lat},distance:lastDistance,weights:lastWeights,mode,bakes,budgets:{near:geometryBudget(near),mid:geometryBudget(mid),far:{triangles:2,draws:1}},atlas:{width:atlas.target.width,height:atlas.target.height,views:24},anchors:near.children.filter(o=>o.userData.anchor).map(o=>({kind:o.userData.cozyKind,anchor:o.userData.anchor,position:o.position.toArray()}))})};
}
