// The clouds' drifting shade (cloud-shade.js) as a Three node: the same WGSL function the native land and houses read,
// with the one drift uniform. Read by the sun's shadow node (map-sun-shadow.js) and by the forest that takes no shadow
// map (forest-nodes.js). WebGPU only: WebGL is frozen (docs/art-baseline) and cannot compile WGSL.
import { uniform, wgslFn } from 'three/tsl';
import { CLOUD_SHADE, CLOUD_SHADE_PARTS } from './cloud-shade.js';

const shadeHash = wgslFn(CLOUD_SHADE_PARTS.hash), shadeNoise = wgslFn(CLOUD_SHADE_PARTS.noise, [shadeHash]);
const sunlight = wgslFn(CLOUD_SHADE_PARTS.sunlight, [shadeNoise]), drift = uniform(CLOUD_SHADE.drift);
// the share of the sun left at a place on the map (x, z): 1 in the open … 1 - amount under the thickest cloud
export const cloudSunlightAt = p => sunlight({ p, drift });
