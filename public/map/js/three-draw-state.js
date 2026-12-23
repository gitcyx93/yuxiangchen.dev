import { Material, Object3D, REVISION } from 'three';

// The material part of WebGPUBackend.needsRenderUpdate in r186. Material.version
// alone is insufficient: e.g. side and depthWrite do not increment it.
function sameMaterial(data,m) {
  return data.transparent===m.transparent&&data.blending===m.blending&&data.premultipliedAlpha===m.premultipliedAlpha&&
    data.blendSrc===m.blendSrc&&data.blendDst===m.blendDst&&data.blendEquation===m.blendEquation&&
    data.blendSrcAlpha===m.blendSrcAlpha&&data.blendDstAlpha===m.blendDstAlpha&&data.blendEquationAlpha===m.blendEquationAlpha&&
    data.colorWrite===m.colorWrite&&data.depthWrite===m.depthWrite&&data.depthTest===m.depthTest&&data.depthFunc===m.depthFunc&&
    data.stencilWrite===m.stencilWrite&&data.stencilFunc===m.stencilFunc&&data.stencilFail===m.stencilFail&&
    data.stencilZFail===m.stencilZFail&&data.stencilZPass===m.stencilZPass&&data.stencilFuncMask===m.stencilFuncMask&&
    data.stencilWriteMask===m.stencilWriteMask&&data.polygonOffset===m.polygonOffset&&
    data.polygonOffsetFactor===m.polygonOffsetFactor&&data.polygonOffsetUnits===m.polygonOffsetUnits&&
    data.side===m.side&&data.alphaToCoverage===m.alphaToCoverage;
}

// Attachment formats are fixed within one submitted render invocation.
// info.calls separates mirrors, shadows and main colour (including nested renders).
export function installThreeDrawState(renderer) {
  const pipelines=renderer._pipelines, bindings=renderer._bindings;
  if (REVISION!=='186'||!renderer.backend?.isWebGPUBackend||!pipelines?.updateForRender||!bindings?._update) return;
  const stockPipeline=pipelines.updateForRender, stockBinding=bindings._update;
  const {backend}=renderer, {utils}=backend;
  if (!utils || !pipelines.get) return;
  const contexts=new WeakMap(), uniformGroups=new WeakMap();
  function pass(context) {
    let row=contexts.get(context);
    const call=renderer.info.calls;
    if (row?.call!==call) {
      row ??= {};
      row.call=call;
      row.samples=utils.getSampleCountRenderContext(context);
      row.colorSpace=utils.getCurrentColorSpace(context);
      row.color=utils.getCurrentColorFormat(context);
      row.depth=utils.getCurrentDepthStencilFormat(context);
      contexts.set(context,row);
    }
    return row;
  }
  pipelines.updateForRender=function(ro) {
    const {object:o,material:m}=ro;
    // A shadow override changes its descriptor per caster, while transparent
    // draws can change side between submissions. Leave those paths on stock.
    if (!o.isMesh||o.matrixAutoUpdate!==false||o.matrixWorldAutoUpdate!==false||m.transparent||m.isShadowPassMaterial||
        ro.scene.overrideMaterial||o.onBeforeRender!==Object3D.prototype.onBeforeRender||
        m.onBeforeRender!==Material.prototype.onBeforeRender||renderer._currentRenderBundle||renderer._isPreCompiling||
        o.isLine||o.isPoints||m.wireframe===true||!ro.context.textures||ro.context.textures.length!==1) return stockPipeline.call(this,ro);
    const data=backend.get(ro);
    if (data.material===m&&data.materialVersion===m.version&&this.get(ro).pipeline&&
        data.clippingContextCacheKey===ro.clippingContextCacheKey&&
        data.primitiveTopology==='triangle-list'&&data.frontFaceCW===(o.matrixWorld.determinantAffine()<0)) {
      const p=pass(ro.context);
      if (data.sampleCount===p.samples&&data.colorSpace===p.colorSpace&&data.colorFormat===p.color&&
          data.depthStencilFormat===p.depth&&sameMaterial(data,m)) return;
    }
    stockPipeline.call(this,ro);
  };
  bindings._update=function(group,list) {
    // Skip the generic binding walk only for a single versioned UBO. In
    // particular, leave textures/samplers/storage and OBJECT uniforms on stock.
    const binding=group.bindings[0], node=binding?.groupNode;
    if (group.bindings.length!==1||!binding?.isNodeUniformsGroup||node?.shared!==true||
        (node.updateType!=='render'&&node.updateType!=='frame')) {
      uniformGroups.delete(group);
      return stockBinding.call(this,group,list);
    }
    const prior=uniformGroups.get(group), version=node.version;
    if (prior?.binding===binding&&prior.node===node&&prior.version===version) return;
    stockBinding.call(this,group,list);
    if (prior) { prior.binding=binding;prior.node=node;prior.version=version; }
    else uniformGroups.set(group,{binding,node,version});
  };
}
