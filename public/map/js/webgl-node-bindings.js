import { CustomToneMapping } from 'three';
import { liteToneMapping } from './cozy-lens.js';
import { WebGLNodesHandler } from 'three/addons/tsl/WebGLNodesHandler.js';

// r186 assigns a global WebGL binding point to each live UniformsGroup. TSL
// creates groups per material/program, but only one draw's groups need slots.
export class MapWebGLNodesHandler extends WebGLNodesHandler {
  constructor() {
    super();
    this.resident = new Set();
    this.forget = ({ target }) => {
      this.resident.delete(target);
      target.removeEventListener('dispose', this.forget);
    };
    const handler = this, beforeRender = this.onBeforeRenderCallback;
    this.onBeforeRenderCallback = function (...args) {
      beforeRender.apply(this, args);
      handler.reserve(this.uniformsGroups);
    };
  }

  setRenderer(renderer) {
    super.setRenderer(renderer);
    this.renderer.library.addToneMapping(liteToneMapping, CustomToneMapping);
    this.prepareContext(renderer);
  }

  prepareContext(renderer) {
    if (this.boundState === renderer.state) return;
    for (const group of this.resident) group.removeEventListener('dispose', this.forget);
    this.resident.clear();
    this.boundState = renderer.state;
    const gl = renderer.getContext();
    this.limit = gl.getParameter(gl.MAX_UNIFORM_BUFFER_BINDINGS);
    // A group can receive a different slot after eviction. r186 caches only
    // the program's last block index, which misses a change of slot on replay.
    const programs = new WeakMap();
    renderer.state.uniformBlockBinding = (group, program) => {
      let blocks = programs.get(program);
      if (!blocks) { blocks = new Map(); programs.set(program, blocks); }
      let block = blocks.get(group.name);
      if (!block) {
        block = { index: gl.getUniformBlockIndex(program, group.name), slot: -1 };
        blocks.set(group.name, block);
      }
      if (block.index !== gl.INVALID_INDEX && block.slot !== group.__bindingPointIndex) {
        gl.uniformBlockBinding(program, block.index, group.__bindingPointIndex);
        block.slot = group.__bindingPointIndex;
      }
    };
  }

  onUpdateProgram(material, program, properties) {
    super.onUpdateProgram(material, program, properties);
    this.reserve(material.uniformsGroups);
  }

  reserve(groups = []) {
    if (!groups.length) return;
    this.prepareContext(this.renderer);
    if (groups.length > this.limit) throw new Error('TSL material exceeds WebGL uniform buffer binding limit');
    // Move all groups needed together to the back before releasing older
    // buffers. Three recreates the buffers from their live uniforms on reuse.
    for (const group of groups) {
      if (!this.resident.delete(group)) group.addEventListener('dispose', this.forget);
      this.resident.add(group);
    }
    while (this.resident.size > this.limit) this.resident.values().next().value.dispose();
  }
}
