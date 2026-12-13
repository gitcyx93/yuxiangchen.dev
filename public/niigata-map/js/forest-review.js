import { mountBranchReview } from './branch-review.js';
import { setSeason } from './seasons.js';
import { scene } from './scene.js';
import { topMat } from './world.js';
export function mountForestReview(){
 const q=new URLSearchParams(location.search);if(q.get('review')!=='forest')return;
 const views={glade:[139.5,38.08,12,1.1,-25],ridge:[139.61,37.94,24,1.15,-65],valley:[138.98,37.08,15,1.05,-20],border:[139.3,37.8,24,1.05,-35],sado:[138.35,38.1,15,1.05,-45],county:[138.9,37.6,85,.9,0]};
 const look=name=>niigataMap.look(...views[name]);
 niigataMap.time(14);setSeason(q.get('season')==='winter'?'winter':'autumn',{immediate:true});look(views[q.get('view')]?q.get('view'):'glade');
 let wire=null,on=false;
 mountBranchReview({id:'forest',title:'林地 · 谷田 · 细地形',controls:[
  ...Object.entries({glade:'林间草地',ridge:'真实山脊',valley:'谷地稻田',border:'原试点南界',sado:'佐渡',county:'全县远景'}).map(([key,label])=>({label,type:'button',actionLabel:'查看',run:()=>look(key)})),
  {label:'秋天',type:'button',actionLabel:'查看',run:()=>setSeason('autumn',{immediate:true})},
  {label:'冬天',type:'button',actionLabel:'查看',run:()=>setSeason('winter',{immediate:true})},
  {label:'显示地形网格',type:'boolean',get:()=>on,set:value=>{on=value;if(!wire){wire=topMat.clone();wire.onBeforeCompile=topMat.onBeforeCompile;wire.wireframe=true;}scene.traverse(o=>{if(o.isMesh&&o.name.startsWith('terrain:'))o.material=on?wire:topMat;});}}
 ]});
}
