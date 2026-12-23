// Cache only the ownership pruning plan, never a Three render list. Three
// still projects against the live camera, visibility, sorting and clipping.
export function makeProjectionPlan({reuse=true}={}){
  const members=[],parents=[],byParent=new Map(),live=[];
  let graph=null,visiting=false,rebuilt=0,reused=0;
  function collect(set,offset){
    if(!set)return offset;
    for(const o of set){
      if(o.parent&&!o.children.length){members[offset]=o;parents[offset++]=o.parent;}
    }
    return offset;
  }
  function same(set,offset){
    if(!set)return offset;
    for(const o of set)if(o.parent&&!o.children.length){
      if(members[offset]!==o||parents[offset++]!==o.parent)return -1;
    }
    return offset;
  }
  function prepare(scene,house,layers){
    let n=reuse&&graph===scene?same(house,0):-1;
    for(let i=0;n>=0&&i<layers.length;i++)n=same(layers[i].members,n);
    if(n===members.length){reused++;return;}
    graph=scene;rebuilt++;
    n=collect(house,0);
    for(let i=0;i<layers.length;i++)n=collect(layers[i].members,n);
    members.length=parents.length=n;
    byParent.clear();
    for(let i=0;i<n;i++){
      const parent=parents[i];let row=byParent.get(parent);
      if(!row)byParent.set(parent,row={parent,omit:new Set(),snapshot:[],kept:[],indices:[],stock:null});
      row.omit.add(members[i]);
    }
  }
  function swap(scene,row){
    const {parent,omit,snapshot,kept,indices}=row;
    let p=parent;while(p&&p!==scene)p=p.parent;
    if(!p)return;
    const stock=parent.children;
    // Explicitly check sibling contents (not just array identity or length).
    // Streaming and scene switches can edit the *same* children array.
    let changed=stock.length!==snapshot.length||kept.length!==indices.length;
    for(let i=0;i<stock.length&&!changed;i++)changed=stock[i]!==snapshot[i];
    for(let i=0;i<kept.length&&!changed;i++)changed=kept[i]!==stock[indices[i]];
    if(changed){
      let write=0;
      for(let i=0;i<stock.length;i++){
        const child=stock[i];snapshot[i]=child;
        if(!omit.has(child)){kept[write]=child;indices[write++]=i;}
      }
      snapshot.length=stock.length;kept.length=indices.length=write;
    }
    if(kept.length===stock.length)return;
    row.stock=stock;live.push(row);parent.children=kept;
  }
  return {
    run(scene,house,layers,project,receiver,camera,groupOrder,renderList,clipping){
      if(visiting)return project.call(receiver,scene,camera,groupOrder,renderList,clipping);
      prepare(scene,house,layers);visiting=true;
      try{
        for(const row of byParent.values())swap(scene,row);
        return project.call(receiver,scene,camera,groupOrder,renderList,clipping);
      }finally{
        for(let i=0;i<live.length;i++){
          const row=live[i];row.parent.children=row.stock;row.stock=null;
        }
        live.length=0;visiting=false;
      }
    },
    clear(){graph=null;members.length=parents.length=0;byParent.clear();},
    report(out){out.projectionPlanBuilds=rebuilt;out.projectionPlanReuses=reused;},
  };
}

export function projectWithoutOwnedLeaves(scene,house,layers,project){
  return makeProjectionPlan({reuse:false}).run(scene,house,layers,project);
}
