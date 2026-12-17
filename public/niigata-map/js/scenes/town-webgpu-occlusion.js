import { BoxGeometry, Matrix4, Quaternion, Vector3 } from 'three';

// Conservative visibility test. Only solid interior boxes write depth. Keep
// drawing candidates until the GPU returns a result for this exact camera.
export class NativeTownDepthQueries {
  constructor(renderer) {
    this.device=renderer.backend.device;
    this.hidden=new Set(); this.eye=new Matrix4(); this.projection=new Matrix4(); this.world=new Matrix4();
    this.generation=0;
    const d=this.device, box=new BoxGeometry(), positions=box.toNonIndexed().attributes.position.array;
    this.vertices=d.createBuffer({size:positions.byteLength,usage:GPUBufferUsage.VERTEX|GPUBufferUsage.COPY_DST});
    d.queue.writeBuffer(this.vertices,0,positions);box.dispose();
    this.layout=d.createBindGroupLayout({entries:[{binding:0,visibility:GPUShaderStage.VERTEX,buffer:{type:'read-only-storage'}}]});
    const layout=d.createPipelineLayout({bindGroupLayouts:[this.layout]});
    const module=d.createShaderModule({code:`
      @group(0) @binding(0) var<storage,read> transforms: array<mat4x4f>;
      @vertex fn vs(@location(0) p:vec3f, @builtin(instance_index) i:u32)->@builtin(position) vec4f {
        return transforms[i]*vec4f(p,1);
      }`});
    const pipeline=write=>d.createRenderPipeline({layout,vertex:{module,entryPoint:'vs',buffers:[{
      arrayStride:12,attributes:[{shaderLocation:0,offset:0,format:'float32x3'}]}]},
      primitive:{topology:'triangle-list',cullMode:write?'back':'none'},
      multisample:{count:4},depthStencil:{format:'depth24plus',depthWriteEnabled:write,depthCompare:'less-equal'}});
    this.block=pipeline(true);this.test=pipeline(false);
  }
  reset() { this.generation++;this.hidden.clear();this.started=false; }
  begin(camera,world,stamp,width,height) {
    if(stamp!==this.stamp || width!==this.width || height!==this.height || !this.eye.equals(camera.matrixWorld) ||
      !this.projection.equals(camera.projectionMatrix) || !this.world.equals(world)) {
      this.reset();this.stamp=stamp;this.width=width;this.height=height;
      this.eye.copy(camera.matrixWorld);this.projection.copy(camera.projectionMatrix);this.world.copy(world);return false;
    }
    return !this.started && !this.inFlight;
  }
  run(camera,blockers,candidates,inset=false) {
    this.started=true;
    if(!blockers.length || !candidates.length)return;
    const inner=new Matrix4().makeScale(.42,.42,.42), matrices=blockers.map(m=>inset?m:m.clone().multiply(inner));
    const view=new Matrix4(), pos=new Vector3(), size=new Vector3(), quat=new Quaternion(), tested=[];
    for(const object of candidates) {
      object.boundingBox.getCenter(pos);object.boundingBox.getSize(size).addScalar(.6);
      const m=new Matrix4().compose(pos,quat,size).premultiply(object.matrixWorld);
      const v=view.multiplyMatrices(camera.matrixWorldInverse,m).elements;
      if(-v[14]-.5*(Math.abs(v[2])+Math.abs(v[6])+Math.abs(v[10]))<=camera.near)continue;
      tested.push(object);matrices.push(m);
    }
    if(!tested.length)return;
    const vp=new Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse), packed=new Float32Array(matrices.length*16);
    matrices.forEach((m,i)=>view.multiplyMatrices(vp,m).toArray(packed,i*16));
    const d=this.device, resources=[], keep=x=>{resources.push(x);return x;};
    const epoch=this.generation;
    const issue=async()=>{
      try {
        const buffer=keep(d.createBuffer({size:packed.byteLength,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST}));
        d.queue.writeBuffer(buffer,0,packed);
        const bytes=tested.length*8, queries=keep(d.createQuerySet({type:'occlusion',count:tested.length}));
        const resolve=keep(d.createBuffer({size:bytes,usage:GPUBufferUsage.QUERY_RESOLVE|GPUBufferUsage.COPY_SRC}));
        const read=keep(d.createBuffer({size:bytes,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ}));
        const depth=keep(d.createTexture({size:[this.width,this.height],format:'depth24plus',sampleCount:4,usage:GPUTextureUsage.RENDER_ATTACHMENT}));
        const encoder=d.createCommandEncoder(), pass=encoder.beginRenderPass({colorAttachments:[],occlusionQuerySet:queries,
          depthStencilAttachment:{view:depth.createView(),depthClearValue:1,depthLoadOp:'clear',depthStoreOp:'discard'}});
        pass.setBindGroup(0,d.createBindGroup({layout:this.layout,entries:[{binding:0,resource:{buffer}}]}));
        pass.setVertexBuffer(0,this.vertices);pass.setPipeline(this.block);pass.draw(36,blockers.length);
        pass.setPipeline(this.test);
        tested.forEach((_,i)=>{pass.beginOcclusionQuery(i);pass.draw(36,1,0,blockers.length+i);pass.endOcclusionQuery();});
        pass.end();encoder.resolveQuerySet(queries,0,tested.length,resolve,0);encoder.copyBufferToBuffer(resolve,0,read,0,bytes);
        d.queue.submit([encoder.finish()]);await read.mapAsync(GPUMapMode.READ);
        if(this.generation===epoch) new BigUint64Array(read.getMappedRange()).forEach((n,i)=>{if(n===0n)this.hidden.add(tested[i]);});
        read.unmap();
      } finally {for(const resource of resources)resource.destroy();}
    };
    this.inFlight=issue().catch(error=>console.warn('WebGPU visibility query',error)).finally(()=>{this.inFlight=null;});
  }
  dispose() { this.reset();this.vertices.destroy(); }
}
