// One camera placement implementation for console look(), agent views and frames.
import * as THREE from 'three';
import { camera, controls, P, SURF } from './scene.js';
import { heightAtXZ } from './relief.js';
import { stopCameraMotion, flyTo } from './camera.js';
import { poseVectors } from './scene-recipe.js';
import { emit } from './state.js';

export function placeView(lon, lat, distance, tilt = .9, bearing = 0, fly = false) {
  const pose = poseVectors([lon, lat, distance, tilt, bearing], { project: P, heightAt: heightAtXZ, surface: SURF,
    minDistance: controls.minDistance, maxDistance: controls.maxDistance });
  const target = new THREE.Vector3().fromArray(pose.target), position = new THREE.Vector3().fromArray(pose.position);
  emit('view-restore');
  stopCameraMotion();
  if (fly) flyTo(target, null, position);
  else { controls.target.copy(target); camera.position.copy(position); controls.update(); }
}
