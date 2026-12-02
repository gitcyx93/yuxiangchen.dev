// Branch review controls for the time of day: only ?review=sun shows them (branch-review.js).
import { mountBranchReview } from './branch-review.js';
import { DAY, setHour, setPeriod, getMoonAge, setMoonAge } from './daytime.js';

export function mountDaytimeReview() {
  let slider;
  mountBranchReview({
    id: 'sun', title: '太阳和月亮',
    controls: [
      { label: '时刻（0–24 点）', type: 'number', min: 0, max: 24, step: .05, get: () => DAY.hour, set: v => { DAY.speed = 0; setHour(v); } },
      { label: '让时间走（1 秒 = 20 分钟）', type: 'boolean', get: () => DAY.speed > 0, set: on => { setHour(DAY.hour); DAY.speed = on ? 1 / 3 : 0; } },
      { label: '早晨', type: 'button', actionLabel: '晨', run: () => setPeriod('morning') },
      { label: '白天', type: 'button', actionLabel: '昼', run: () => setPeriod('day', .7) },
      { label: '黄昏', type: 'button', actionLabel: '昏', run: () => setPeriod('dusk') },
      { label: '夜晚', type: 'button', actionLabel: '夜', run: () => setPeriod('night') },
      { label: '月龄（0 新月 · 7.4 上弦 · 14.8 满月 · 22.1 下弦）', type: 'number', min: 0, max: 29.5, step: .1, get: getMoonAge, set: setMoonAge },
      { label: '今天的月亮', type: 'button', actionLabel: '按日期', run: () => setMoonAge(null) },
    ]
  });
  slider = document.querySelector('[data-branch-review="sun"] input[type=range]');
  // keep the slider on the hour while time runs
  if (slider) setInterval(() => { if (DAY.speed) slider.value = DAY.hour; }, 250);
}
