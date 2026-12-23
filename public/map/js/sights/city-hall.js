// The city core's house reduction made these two half-size symbols smaller than the
// surrounding offices. Size the unfolded buildings and their reserved plots together.
import { Group } from 'three';
import { closeViewWeight } from '../scale-law.js';

const plots = {
  marinepia: { x: -.4, z: -.5, near: .205, town: .23 },
  // Keep the inland end of the market east of the station when it grows.
  piabandai: { x: .83, z: .46, yaw: .7, near: .25, town: .34 },
};

// Keep the geographic root fixed. Set the building back from the bank in its own
// frame BEFORE the dry-land fit. A folded market is centred by its bounds as usual.
export function prepareHallPlot(root, id) {
  const plot = plots[id];
  if (!plot || root.userData.hallPlot) return;
  if (plot.yaw !== undefined) root.rotation.y = plot.yaw;
  const lot = new Group();
  lot.position.set(plot.x, 0, plot.z);
  lot.add(...root.children);
  root.add(lot);
  root.userData.hallPlot = plot;
}

export function hallScale(root, distance) {
  const { near, town } = root.userData.hallPlot;
  return Math.min(root.userData.cityScaleMax ?? town, town + (near - town) * closeViewWeight(distance));
}
