// This PNG stores numeric RGBA8 channels, including height in alpha.
// Decode the exact bytes; Canvas2D premultiplies alpha and loses RGB precision.
const signature = [137,80,78,71,13,10,26,10];
const paeth = (a,b,c) => {
  const p=a+b-c, pa=Math.abs(p-a), pb=Math.abs(p-b), pc=Math.abs(p-c);
  return pa<=pb && pa<=pc ? a : pb<=pc ? b : c;
};
export async function decodeReliefPNG(bytes, width, height) {
  if (!Number.isInteger(width) || !Number.isInteger(height) ||
      width<1 || height<1 || width>4096 || height>4096) throw new Error('Invalid relief dimensions');
  const png = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (!signature.every((v,i)=>png[i]===v)) throw new Error('Invalid relief PNG signature');
  const view=new DataView(png.buffer,png.byteOffset,png.byteLength), idat=[];
  let p=8, header=false, ended=false;
  while (p+12<=png.length) {
    const n=view.getUint32(p), type=String.fromCharCode(...png.subarray(p+4,p+8)), start=p+8, end=start+n;
    if (end+4>png.length) throw new Error('Truncated relief PNG');
    if (type==='IHDR') {
      if (header || p!==8 || n!==13 || view.getUint32(start)!==width || view.getUint32(start+4)!==height ||
          png[start+8]!==8 || png[start+9]!==6 || png[start+10]!==0 || png[start+11]!==0 || png[start+12]!==0)
        throw new Error('Relief PNG must be noninterlaced RGBA8 at the metadata dimensions');
      header=true;
    } else if (type==='IDAT') {
      if (!header) throw new Error('Missing relief PNG header');
      idat.push(png.subarray(start,end));
    } else if (type==='IEND') { if(n!==0) throw new Error('Invalid relief PNG end'); ended=true; break; }
    p=end+4;
  }
  if (!header || !ended || !idat.length) throw new Error('Incomplete relief PNG');
  const stride=width*4, expected=(stride+1)*height, raw=new Uint8Array(expected);
  const reader=new Blob(idat).stream().pipeThrough(new DecompressionStream('deflate')).getReader();
  let offset=0;
  try {
    while (true) {
      const {value,done}=await reader.read(); if (done) break;
      if (offset+value.length>expected) throw new Error('Relief PNG scanline length mismatch');
      raw.set(value,offset); offset+=value.length;
    }
    if (offset!==expected) throw new Error('Relief PNG scanline length mismatch');
  } catch (e) { await reader.cancel().catch(()=>{}); throw e; }
  finally { reader.releaseLock(); }
  const rgba=new Uint8Array(stride*height);
  for (let y=0;y<height;y++) {
    const row=y*stride, start=y*(stride+1), filter=raw[start];
    if (filter>4) throw new Error('Invalid relief PNG filter');
    for (let x=0;x<stride;x++) {
      const a=x>=4 ? rgba[row+x-4] : 0, b=y ? rgba[row-stride+x] : 0, c=y&&x>=4 ? rgba[row-stride+x-4] : 0;
      const pred=filter===0?0:filter===1?a:filter===2?b:filter===3?(a+b)>>1:paeth(a,b,c);
      rgba[row+x]=(raw[start+1+x]+pred)&255;
    }
  }
  return rgba;
}
