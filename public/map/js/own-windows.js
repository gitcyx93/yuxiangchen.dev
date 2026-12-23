// The map's light for the art lab's windows (assets/core/pane.js ctx.panes): its sun or moon, its sky, its lamps
// (daytime.js uLights) and its hour. Read as they are at each frame, so nothing has to be updated by whoever places a
// house. `day`: the map's afternoon sun (daylight-model.js 1.05 π × art.js MODEL_LIGHT.sunGain) over the art lab's 14.
import * as THREE from 'three';
import { DAY, DAY_UNIFORMS, skyColours } from './daytime.js';
import { sun, hemi } from './scene.js';
import { ART, MODEL_LIGHT } from './art.js';
import { LAB_SUN, paneNight } from './assets/core/pane.js';

export const PANE_UNIT = Object.freeze({ day: 1.05 * Math.PI * (ART.mini ? MODEL_LIGHT.sunGain : 1) / LAB_SUN, lamp: 1.1 });
const now = (make, out) => ({ get value() { return make(out); } });
const from = (c, k, out) => out.set(c.r * k, c.g * k, c.b * k);
export const MAP_PANES = Object.freeze({
  sunDir: DAY_UNIFORMS.uLightDir,
  sunColor: now(out => from(sun.color, sun.intensity, out), new THREE.Vector3()),
  skyTop: now(out => from(skyColours().top, 1, out), new THREE.Vector3()),
  skyLow: now(out => from(skyColours().horizon, 1, out), new THREE.Vector3()),
  ground: now(out => from(hemi.groundColor, hemi.intensity / Math.PI * .3, out), new THREE.Vector3()), // [est] a third of the light from below
  night: now(out => paneNight(DAY.hour, DAY_UNIFORMS.uLights.value, out), new THREE.Vector3()),
  unit: { value: new THREE.Vector2(PANE_UNIT.day, PANE_UNIT.lamp) },
});
