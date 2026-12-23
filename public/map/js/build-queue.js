// Legacy false means busy, not shadow-neutral: some jobs attach meshes mid-build.
export const buildStepDone = result => result !== false && result?.done !== false;
const impactOf = result => ['none', 'changed'].includes(result?.shadowImpact) ? result.shadowImpact : 'unknown';
function countStep(report, impact) {
  report.steps++;
  if (impact === 'changed' || report.shadowImpact === 'none') report.shadowImpact = impact;
}

export function createBuildQueue({ now = () => performance.now() } = {}) {
  const jobs = new Map();
  let nextId = 0, lastStepMs = 0, maxStepMs = 0;

  function run(id, job) {
    const started = now();
    try {
      const result = job.step();
      if (buildStepDone(result)) jobs.delete(id);
      return impactOf(result);
    } catch (error) {
      jobs.delete(id);
      throw error;
    } finally {
      lastStepMs = Math.max(0, now() - started);
      maxStepMs = Math.max(maxStepMs, lastStepMs);
    }
  }

  return {
    enqueue({ priority, step }) {
      if (typeof priority !== 'function' || typeof step !== 'function') {
        throw new TypeError('Build jobs require priority and step functions');
      }
      const id = nextId++;
      jobs.set(id, { priority, step });
      return id;
    },

    update(view, { budgetMs = 4, maxSteps = 64 } = {}) {
      const started = now(), ready = [];
      const report = { steps: 0, shadowImpact: 'none' };
      if (!(maxSteps > 0)) return report;
      for (const [id, job] of jobs) {
        let priority;
        try {
          priority = job.priority(view);
        } catch (error) {
          jobs.delete(id);
          throw error;
        }
        if (Number.isFinite(priority)) ready.push({ id, job, priority });
      }
      ready.sort((a, b) => a.priority - b.priority || a.id - b.id);
      let index = 0;
      while (index < ready.length && report.steps < maxSteps &&
        (report.steps === 0 || now() - started < budgetMs)) {
        const { id, job } = ready[index];
        countStep(report, run(id, job));
        if (!jobs.has(id)) index++;
      }
      return report;
    },

    flush() {
      const report = { steps: 0, shadowImpact: 'none' };
      while (jobs.size) {
        const [id, job] = jobs.entries().next().value;
        countStep(report, run(id, job));
      }
      return report;
    },

    get pending() { return jobs.size; },
    get stats() { return { lastStepMs, maxStepMs }; },
  };
}
