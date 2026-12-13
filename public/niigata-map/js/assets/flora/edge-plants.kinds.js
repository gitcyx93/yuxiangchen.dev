// Flowering months in Japan; the map only resolves seasons. Heights in metres.
export const EDGE_KINDS = {
  vetch: { label: '紫云英', months: [4, 5], season: 'spring', height: [.10, .20], petal: 'vetchPink' },
  dandelion: { label: '蒲公英', months: [3, 4, 5], season: 'spring', height: [.09, .17], petal: 'dandelionGold' },
  dayflower: { label: '露草', months: [6, 7, 8, 9], season: 'summer', height: [.08, .16], petal: 'dayflowerBlue' },
  houttuynia: { label: '鱼腥草', months: [6, 7], season: 'summer', height: [.13, .25], petal: 'bractIvory' },
  shade: { label: '墙脚苔蕨', months: [], height: [.15, .23] },
};
export const HABITATS = [
  ['vetch', 'vetch', 'dandelion', 'dayflower'],
  ['dayflower', 'dandelion', 'vetch', 'houttuynia'],
  ['shade', 'houttuynia', 'shade', 'dayflower'],
];
