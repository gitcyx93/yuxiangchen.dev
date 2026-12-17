import { paintWear } from './wear-raster.js';

self.onmessage = ({ data }) => {
  const tile = paintWear(data);
  self.postMessage(tile, [tile.data.buffer, tile.data2.buffer]);
};
