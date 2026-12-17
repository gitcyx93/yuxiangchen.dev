// The native material bridge installs these companions. Standalone WebGL scene pages
// continue to use their original shader hooks without loading the WebGPU library.
import { cos, diffuseColor, fwidth, max, mix, positionGeometry, positionLocal, sin, smoothstep, step, vec2, vec3 } from 'three/tsl';
import { live, mapInstanceMatrix } from '../map-material-nodes.js';
import { mapAttribute } from '../map-vertex-input.js';

export function paddyPigment(shader, pitch) {
  shader.mapNodes('colour', uniforms => {
    const p = positionGeometry.xz;
    const base = p.div(pitch);
    const row = vec2(base.x, base.y.sub(sin(p.x.mul(.046).add(base.y.mul(.003))).mul(.7 / pitch)));
    const footprint = fwidth(row);
    const mark = cos(row.mul(6.28318)).mul(smoothstep(vec2(.18), vec2(.85), footprint).oneMinus());
    const shade = smoothstep(.20, .74, max(footprint.x, footprint.y)).mul(.51);
    const ink = mark.y.mul(.23).add(mark.x.mul(.10)).sub(shade);
    diffuseColor.rgb.mulAssign(ink.mul(mapAttribute('aPlanted', 'float')).mul(live(uniforms, 'uCropMark')).add(1));
  });
}

export function sway(shader, amount) {
  shader.mapNodes('position', (uniforms, builder) => {
    if (!builder.object.instanceMatrix) return;
    const origin = mapInstanceMatrix(builder).element(3), time = live(uniforms, 'uWindTime');
    const phase = origin.x.mul(.19).add(origin.z.mul(.14));
    const wave = sin(time.mul(1.25).sub(phase)).add(sin(time.mul(2.9).sub(phase.mul(2.3))).mul(.45));
    const bend = positionGeometry.y.mul(positionGeometry.y).mul(amount).mul(wave.mul(.65).add(.35));
    positionLocal.addAssign(vec3(bend, 0, bend.mul(.55)));
  });
}

export function flowerColour(shader) {
  shader.mapNodes('colour', () => {
    const stem = mapAttribute('aStem', 'float');
    const petals = diffuseColor.rgb.mul(stem.mul(-.22).add(1));
    diffuseColor.rgb.assign(mix(petals, vec3(.13, .2, .07), step(.5, stem)));
  });
}
