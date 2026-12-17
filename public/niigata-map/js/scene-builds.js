import { createBuildQueue, buildStepDone } from './build-queue.js';
import { createBuildView, tilePriority } from './tile-priority.js';

const query = new URLSearchParams(globalThis.location?.search || '');
export const progressiveBuilds = !globalThis.NIIGATA_SCENE_RECIPE &&
  !['clean', 'dev', 'perf', 'review', 'bakeForest', 'bakeTerrain'].some(key => query.has(key));
const queue = createBuildQueue();

// Layout and random choices are fixed before enqueueing. Only mesh construction is reordered.
// false or { done: false } yields; tool pictures finish every step immediately.
export function enqueueSceneBuild(bounds, step, options = {}) {
  if (!progressiveBuilds) { while (!buildStepDone(step())) {} return; }
  return queue.enqueue({ step, priority(view) {
    const config = typeof options === 'function' ? options(view) : options;
    return tilePriority(view, bounds, config) + (config.priority || 0);
  } });
}

// Roads, houses and forest share one allowance, after this frame's camera and display state are set.
export function updateSceneBuilds(camera, options = {}) {
  if (!queue.pending) return { steps: 0, shadowImpact: 'none' };
  const { viewportHeight = globalThis.innerHeight || 1080 } = options;
  return queue.update(createBuildView(camera, { viewportHeight }), { budgetMs: 4, maxSteps: 64 });
}
export const flushSceneBuilds = () => queue.flush();
export const sceneBuildReport = () => ({ pending: queue.pending, ...queue.stats });
