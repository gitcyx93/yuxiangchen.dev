import { inspectCurrentView } from './camera.js';
import { CITY_VIEW_TUNING } from './city-view.js';
import { SCALE_TUNING } from './scale-law.js';
import { mountBranchReview } from './branch-review.js';

export function initCityViewReview() {
  mountBranchReview({ id: 'city', title: '视角检查', toggleLabel: '视角', collapsible: true, allowDev: true, controls: [
    { label: '当前地点', type: 'buttons', buttons: [
      { label: '俯览', run: () => inspectCurrentView('overview') },
      { label: '斜视', run: () => inspectCurrentView('neighborhood') },
      { label: '低空', run: () => inspectCurrentView('sightseeing') }
    ] },
    { label: '保持距离', type: 'button', actionLabel: '切换俯仰', run: () => inspectCurrentView('pitch') },
    { label: '比例协调', type: 'boolean', get: () => CITY_VIEW_TUNING.proportions,
      set: value => { CITY_VIEW_TUNING.proportions = value; } },
    { label: '近处同比例', type: 'boolean', get: () => SCALE_TUNING.even,
      set: value => { SCALE_TUNING.even = value; } }
  ] });
  return false;
}
