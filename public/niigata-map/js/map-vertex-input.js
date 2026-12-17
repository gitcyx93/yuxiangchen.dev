// WebGPU guarantees eight vertex buffers. Preserve the map's editable CPU
// attributes, but feed custom scalars and vectors with a common step rate to
// the GPU as one stream. The instance matrix and stock Three inputs stay owned
// by the renderer.
import { InterleavedBuffer, InterleavedBufferAttribute, InstancedInterleavedBuffer } from 'three';
import { Fn, attribute, float } from 'three/tsl';

const byGeometry = new WeakMap();
const NO_PACKED_INPUTS = Symbol('no packed inputs');
const custom = name => /^[ai][A-Z]/.test(name);

export function packInputs(fields) {
  let stride = 0;
  const slots = fields.map(([name, source]) => {
    const offset = stride;
    stride += source.itemSize;
    return {name, source, offset, version: -1};
  });
  const first = slots[0].source;
  const array = new Float32Array(first.count * stride);
  const buffer = first.isInstancedBufferAttribute
    ? new InstancedInterleavedBuffer(array, stride, first.meshPerAttribute)
    : new InterleavedBuffer(array, stride);
  const sync = () => {
    let changed = false;
    for (const slot of slots) {
      const {source, offset} = slot;
      if (slot.version === source.version) continue;
      for (let i = 0; i < source.count; i++) {
        for (let j = 0; j < source.itemSize; j++) array[i * stride + offset + j] = source.getComponent(i, j);
      }
      slot.version = source.version;
      changed = true;
    }
    if (changed) buffer.needsUpdate = true;
  };
  sync();
  return {buffer, slots, sync};
}

const alias = name => 'mapPacked_' + name;

// Keep a geometry attribute name in the compiled program. Three can reuse a
// node builder across regular meshes with the same layout but different data.
export function prepareMapInputs(geometry,instanceSlots = 0, limit = 8) {
  const record = byGeometry.get(geometry);
  if (record === NO_PACKED_INPUTS) return;
  if (record) {
    let i = 0;
    for (; i < record.fields.length; i++) {
      const field = record.fields[i];
      if (geometry.getAttribute(field[0]) !== field[1]) break;
    }
    if (i === record.fields.length) {
      for (const stream of record.streams) stream.sync();
      return;
    }
    for (const [name] of record.fields) geometry.deleteAttribute(alias(name));
  }
  const original = Object.entries(geometry.attributes).filter(([name]) => !name.startsWith('mapPacked_'));
  if (original.length + instanceSlots <= limit) {
    byGeometry.set(geometry, NO_PACKED_INPUTS);
    return;
  }
  const fields = original.filter(([name,a]) =>
    custom(name) && a.array && !a.isInterleavedBufferAttribute && a.itemSize <= 4);
  const groups = new Map();
  for (const field of fields) {
    const source = field[1], key = source.count + '/' + (source.meshPerAttribute || 0);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(field);
  }
  const streams = [];
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    const stream = packInputs(group);
    streams.push(stream);
    for (const {name,source,offset} of stream.slots) {
      geometry.setAttribute(alias(name), new InterleavedBufferAttribute(stream.buffer, source.itemSize, offset));
    }
  }
  byGeometry.set(geometry,{fields,streams});
}

export function mapAttribute(name, type, fallback) {
  if (!custom(name) && fallback === undefined) return attribute(name, type);
  return Fn(builder => {
    const packed = alias(name);
    const input = builder.renderer.backend?.isWebGPUBackend && builder.geometry.hasAttribute(packed) ? packed : name;
    // Three r186 keys the node builder and pipeline on geometry attribute names
    // (including packed aliases), so the zero variant cannot replace a real input.
    if (fallback !== undefined && !builder.geometry.hasAttribute(input)) return fallback;
    return attribute(input, type);
  })();
}

export const mapFloatAttributeOrZero = name => mapAttribute(name, 'float', float(0));
