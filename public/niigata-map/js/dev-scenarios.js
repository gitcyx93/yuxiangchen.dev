import { devLabel, devReason, devError } from './dev-text.js';
import { SCENE_VIEWS, sceneView } from './scene-recipe.js';
// Short, repeatable actions share the loaded map. Branches register their own
// effects instead of rebuilding the page to toggle a shader or change a value.
export const DEV_VIEWS = SCENE_VIEWS.filter(v => v.tour);
const scalar = v => typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v)) ||
  (typeof v === 'string' && v.length <= 100);
const abortError = signal => new DOMException(devReason(signal.reason || 'cancelled'), 'AbortError');

function waitFor(ms, signal) {
  if (signal.aborted) return Promise.reject(abortError(signal));
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { signal.removeEventListener('abort', stop); resolve(); }, ms);
    function stop() { clearTimeout(timer); reject(abortError(signal)); }
    signal.addEventListener('abort', stop, { once: true });
  });
}

export function createDevScenarios({ capture, restore, suspendSave = () => () => {}, look, travel = look, setSeason,
  record, cancelRecord = () => {}, wait = waitFor }) {
  const scenarios = new Map(), registeredEffects = new Map();
  let active = null, generation = 0;
  function registerScenario(id, definition) {
    if (scenarios.has(id)) throw devError('error.scenarioExists', { id });
    if (typeof definition.run !== 'function' || !Number.isFinite(definition.seconds) || !(definition.seconds > 0 && definition.seconds <= 60))
      throw devError('error.scenarioDefinition', {}, TypeError);
    scenarios.set(id, definition);
    return () => { if (scenarios.get(id) === definition) scenarios.delete(id); };
  }
  function registerEffect(id, effect) {
    if (!/^[a-zA-Z][\w-]{0,63}$/.test(id) || registeredEffects.has(id)) throw devError('error.effectId', { id });
    if (typeof effect.get !== 'function' || typeof effect.set !== 'function')
      throw devError('error.effectDefinition', {}, TypeError);
    const initial = effect.get(), type = effect.type || typeof initial;
    if (!scalar(initial) || typeof initial !== type) throw devError('error.effectType', {}, TypeError);
    const entry = { ...effect, initial, type };
    registeredEffects.set(id, entry);
    return () => { if (registeredEffects.get(id) === entry) registeredEffects.delete(id); };
  }
  function setEffect(id, value) {
    const effect = registeredEffects.get(id);
    if (!effect || !scalar(value) || typeof value !== effect.type) throw devError('error.effectValue', { id }, TypeError);
    if (effect.type === 'number') {
      if (Number.isFinite(effect.min)) value = Math.max(effect.min, value);
      if (Number.isFinite(effect.max)) value = Math.min(effect.max, value);
    }
    effect.set(value);
  }
  function resetEffect(id) {
    const effect = registeredEffects.get(id);
    if (!effect) throw devError('error.unknownEffect', { id });
    if (effect.reset) effect.reset(); else effect.set(effect.initial);
  }
  const effectValues = () => Object.fromEntries([...registeredEffects].map(([id, effect]) => [id, effect.get()]));
  function applyEffects(values = {}) {
    for (const [id, value] of Object.entries(values)) {
      const effect = registeredEffects.get(id);
      if (effect && scalar(value) && typeof value === effect.type && effect.get() !== value) setEffect(id, value);
    }
  }
  function view(id) {
    let item;
    try { item = sceneView(id); } catch { throw devError('error.unknownView', { id }); }
    look(...item.pose);
  }
  function cancel(reason = 'cancelled') {
    generation++;
    active?.controller.abort(reason);
    return active?.done || Promise.resolve();
  }
  async function run(id, { record: measure = false, repeat = 1, view: selectedView = 'region', signal } = {}) {
    const definition = scenarios.get(id);
    if (!definition) throw devError('error.unknownScenario', { id });
    if (![1, 2].includes(repeat)) throw devError('error.repeat', {}, RangeError);
    if (measure && !record) throw devError('error.recorderMissing');
    const request = ++generation, previous = active;
    if (previous) { previous.controller.abort('switched-scenario'); await previous.done; }
    if (request !== generation || signal?.aborted) return { id, status: 'cancelled', reports: [] };
    let finish;
    const job = { id, controller: new AbortController(), done: new Promise(resolve => { finish = resolve; }) };
    active = job;
    const stop = () => job.controller.abort(signal.reason || 'cancelled');
    signal?.addEventListener('abort', stop, { once: true });
    const localSignal = job.controller.signal;
    const guard = () => { if (localSignal.aborted || active !== job) throw abortError(localSignal); };
    const context = { signal: localSignal,
      wait: async ms => { guard(); await wait(ms, localSignal); guard(); },
      setSeason: (...args) => { guard(); return setSeason(...args); },
      look: (...args) => { guard(); return look(...args); },
      travel: (...args) => { guard(); return travel(...args); },
      view: name => { guard(); view(name); },
      setEffect: (...args) => { guard(); return setEffect(...args); },
      resetEffect: name => { guard(); return resetEffect(name); }
    };
    let saved, savedEffects, resume, captureDone = false, reportPromise = null, phase = 'first', failure;
    const result = { id, label: devLabel(definition.label || id), status: 'completed', reports: [] };
    // Race cancellation even for a branch's asynchronous task. Its later context
    // calls are guarded, so a superseded task cannot change the next scene.
    let onAbort;
    const aborted = new Promise((_, reject) => {
      onAbort = () => reject(abortError(localSignal));
      localSignal.addEventListener('abort', onAbort, { once: true });
    });
    aborted.catch(() => {});
    try {
      saved = capture(); savedEffects = effectValues(); captureDone = true; resume = suspendSave();
      for (let round = 0; round < repeat; round++) {
        guard();
        if (selectedView !== 'current') view(selectedView);
        if (definition.setup) await Promise.race([definition.setup(context), aborted]);
        guard();
        phase = round ? 'repeat' : 'first';
        if (measure) {
          reportPromise = Promise.resolve(record({ seconds: Math.min(60, Math.max(1, definition.seconds + .1)), label: `${id}:${phase}`,
            metadata: { scenario: id, phase, viewId: selectedView } }));
          reportPromise.catch(() => {});
        }
        await Promise.race([definition.run(context), aborted]);
        guard();
        if (reportPromise) {
          const report = await Promise.race([reportPromise, aborted]);
          result.reports.push(report); result[phase] = report; reportPromise = null;
          if (report.status === 'cancelled') { result.status = 'cancelled'; result.reason = report.reason; break; }
        }
      }
    } catch (error) {
      if (error.name === 'AbortError') { result.status = 'cancelled'; result.reason = String(localSignal.reason || error.message); }
      else failure = error;
      if (reportPromise) {
        cancelRecord(result.reason || 'scenario-failed');
        const report = await reportPromise.catch(() => null);
        if (report) { result.reports.push(report); result[phase] = report; }
      }
    } finally {
      localSignal.removeEventListener('abort', onAbort);
      signal?.removeEventListener('abort', stop);
      try { if (captureDone) await restore(saved); } catch (error) { failure ||= error; }
      try { if (captureDone) applyEffects(savedEffects); } catch (error) { failure ||= error; }
      try { resume?.(); } catch (error) { failure ||= error; }
      finally { if (active === job) active = null; finish(); }
    }
    if (failure) throw failure;
    return result;
  }

  registerScenario('season-cycle', { label: 'scenario.season-cycle', seconds: 6.8,
    setup: ctx => ctx.setSeason('autumn', { immediate: true }),
    async run(ctx) { for (const season of ['spring', 'summer', 'autumn', 'winter']) { ctx.setSeason(season); await ctx.wait(1700); } }
  });
  registerScenario('season-interrupt', { label: 'scenario.season-interrupt', seconds: 2.3,
    setup: ctx => ctx.setSeason('autumn', { immediate: true }),
    async run(ctx) {
      ctx.setSeason('winter'); await ctx.wait(400); ctx.setSeason('spring'); await ctx.wait(200);
      ctx.setSeason('summer'); await ctx.wait(1700);
    }
  });
  registerScenario('camera-tour', { label: 'scenario.camera-tour', seconds: 8,
    async run(ctx) { for (const item of DEV_VIEWS) { ctx.travel(...item.pose); await ctx.wait(1600); } }
  });
  return { run, cancel, registerScenario, registerEffect, setEffect, resetEffect, effectValues, applyEffects, view,
    get views() { return DEV_VIEWS.map(({ id, label }) => ({ id, label: devLabel(label) })); },
    list: () => [...scenarios].map(([id, s]) => ({ id, label: devLabel(s.label || id), seconds: s.seconds })),
    effects: () => [...registeredEffects].map(([id, s]) => ({ id, label: devLabel(s.label || id), type: s.type || typeof s.get(),
      min: s.min, max: s.max, step: s.step, options: s.options, value: s.get() })),
    get running() { return active?.id || null; }
  };
}
