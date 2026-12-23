// Per GPU asset, never shared across source generations/attachment formats.
// The shader can only reuse the indirect results from a successful submit,
// not from an encoder that was abandoned after an error in another layer.
export function makeStaticCullMemo(width){
  let committed=null,staged=new Float32Array(width),pending=null;
  return {
    reuse(frame,ticket){
      if(!frame||frame.length<width||!ticket)return false;
      if(committed){
        let same=true;
        for(let i=0;i<width;i++)if(!Object.is(frame[i],committed[i])){same=false;break;}
        if(same){pending=null;return true;}
      }
      pending=ticket;for(let i=0;i<width;i++)staged[i]=frame[i];
      return false;
    },
    submitted(ticket){
      if(!ticket||ticket!==pending)return;
      const prior=committed??new Float32Array(width);committed=staged;staged=prior;pending=null;
    },
  };
}
