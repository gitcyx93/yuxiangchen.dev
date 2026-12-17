// The map stays unchanged unless the explicit Yahiko art-scene entry is used.
export const YAHIKO_VISIT = Object.freeze({ id: 'yahiko', name: '弥彦神社', center: Object.freeze([2.4406, -3.4508]), radius: .0649, feather: .12, enter: 1.8, exit: 2.2, magnify: 10 });
export const SWITCH_STATE = { inside: false, floor: YAHIKO_VISIT.enter, floorAt: (_x, _z, fallback) => fallback };
export const wantsYahikoVisit = (search = '') => new URLSearchParams(search).get('artscene') === 'yahiko';
