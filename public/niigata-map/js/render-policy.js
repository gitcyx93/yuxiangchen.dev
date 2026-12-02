// One distance vocabulary for models, labels, camera and interactions (map units).
// Desktop web is composed for the regional view, within 9..85; closer details stay out of scope.
export const VIEW = Object.freeze({ minDistance: 9, maxDistance: 85, regional: 28, overview: 58, compactOverview: 48 });
export { spotVisibleUntil, crowdedOut, CROWDING } from './show-law.js';
export const isOverview = (distance, width = Infinity) => distance >= (width < 680 ? VIEW.compactOverview : VIEW.overview);
