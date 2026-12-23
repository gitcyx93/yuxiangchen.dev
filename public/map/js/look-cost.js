export { LOOK_COST } from './perf-switches.js';
export function fractionSize(size,divisor){return Math.max(1,Math.ceil(size/divisor));}

// Only the opt-in SSR experiment uses these thresholds (eye-to-water, map
// units). No quality tier—including high—activates this automatically.
export const MIRROR_STEP_DISTANCE=Object.freeze([8,15]);
export function mirrorStepTiers({steps,grow,more}){
  return [steps,24,16].map(budget=>{
    if(budget===steps)return {budget,grow,more};
    // Keep the first and last of the 32 sample positions. Stopping the old
    // sequence after 16 would cut away part of the reflection's reach.
    const gain=grow**((steps-1)/(budget-1));
    return {budget,grow:gain,more:more*(gain-1)/(grow-1)};
  });
}
