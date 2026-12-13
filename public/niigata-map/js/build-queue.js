export function createBuildQueue({ now = () => performance.now() } = {}) {
  const jobs = new Map();
  let nextId = 0, lastStepMs = 0, maxStepMs = 0;

  function run(id, job) {
    const started = now();
    try {
      if (job.step() !== false) jobs.delete(id);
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
      if (!(maxSteps > 0)) return 0;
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
      let steps = 0, index = 0;
      while (index < ready.length && steps < maxSteps &&
        (steps === 0 || now() - started < budgetMs)) {
        const { id, job } = ready[index];
        run(id, job);
        steps++;
        if (!jobs.has(id)) index++;
      }
      return steps;
    },

    flush() {
      let steps = 0;
      while (jobs.size) {
        const [id, job] = jobs.entries().next().value;
        run(id, job);
        steps++;
      }
      return steps;
    },

    get pending() { return jobs.size; },
    get stats() { return { lastStepMs, maxStepMs }; },
  };
}
