// An idle build owns no live cache entry. Rendering may populate a key at
// any time; the staged result may only publish into an empty current slot.
export function makeIdleStage({idle,cache,limit=8,minBudget=4,timeout=250,inputPending=()=>false,onError=()=>{},onEvent=()=>{},onDrain=()=>{}}) {
  const pending=new Map();
  let scheduled=false,busy=false,activeKey;
  function start(deadline){
    if(busy||!pending.size)return false;
    onEvent('idle');
    if(inputPending()||(!deadline.didTimeout&&deadline.timeRemaining()<minBudget)){onEvent('shortIdle');return false;}
    // Continuous animation can leave no idle slice. After a bounded wait,
    // allow one background start; the builder itself yields in slices.
    if(deadline.didTimeout)onEvent('timedOut');
    const [key,job]=pending.entries().next().value;
    pending.delete(key);busy=true;activeKey=key;
    void run(key,job);return true;
  }
  function schedule(){
    if(scheduled||busy||!pending.size)return;
    scheduled=true;
    idle(deadline=>{scheduled=false;start(deadline);schedule();},{timeout});
  }
  async function run(key,job){
    try{
      if(cache.has(key)){onEvent('liveFirst');return;}
      if(!job.current()){onEvent('stale');return;}
      onEvent('started');
      const value=await job.build();
      if(value&&!cache.has(key)&&job.current()){cache.set(key,value);onEvent('installed');}
    }catch(error){onError(error);}
    finally{busy=false;activeKey=undefined;schedule();onDrain();}
  }
  const enqueue=(key,job)=>{
    if(cache.has(key)||pending.has(key)||key===activeKey||pending.size>=limit)return false;
    pending.set(key,job);schedule();return true;
  };
  enqueue.hasCapacity=()=>pending.size<limit;
  enqueue.canSelect=()=>!busy&&!pending.size;
  // The producer may already be inside an idle callback after preparing a
  // candidate. Reuse that deadline instead of waiting on a second idle tick.
  enqueue.useIdle=start;
  return enqueue;
}
