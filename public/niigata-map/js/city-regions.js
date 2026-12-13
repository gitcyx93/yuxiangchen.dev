import { HOUSE_FOOTPRINTS } from './house-footprints.js';
import { placeViewState } from './place-view.js';

// Both representations use one layout. The larger roof envelopes group only
// neighbours on the same dry block; the callback preserves streets and banks.
export function cityRoofBlocks(houses, { origin = [0, 0], angle = .42, cell = .28, accepts = () => true } = {}) {
  const ca = Math.cos(angle), sa = Math.sin(angle), groups = new Map(), blocks = [];
  const local = (x, z) => [ca * (x - origin[0]) - sa * (z - origin[1]), sa * (x - origin[0]) + ca * (z - origin[1])];
  const envelope = (members, turn = angle) => {
    const c = Math.cos(turn), s = Math.sin(turn);
    let u0 = Infinity, v0 = Infinity, u1 = -Infinity, v1 = -Infinity, bottom = Infinity, area = 0, height = 0, maximum = 0;
    const colours = new Map();
    for (const h of members) {
      const f = HOUSE_FOOTPRINTS[h.type], k = h.s || 1, w = f.halfWidth * k, d = f.halfDepth * k;
      const hc = Math.cos(h.a || 0), hs = Math.sin(h.a || 0), footprint = 4 * w * d, roof = h.roof || f.roof;
      for (const x of [-w, w]) for (const z of [-d, d]) {
        const px = h.x + hc * x + hs * z, pz = h.z - hs * x + hc * z;
        const u = c * px - s * pz, v = s * px + c * pz;
        u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
      }
      const tall = f.height * k * (h.sy || 1);
      bottom = Math.min(bottom, h.y || 0); maximum = Math.max(maximum, tall); height += tall * footprint; area += footprint;
      colours.set(roof, (colours.get(roof) || 0) + footprint);
    }
    const u = (u0 + u1) / 2, v = (v0 + v1) / 2;
    const roof = [...colours].sort((a, b) => b[1] - a[1])[0][0];
    return { x: c * u + s * v, z: -s * u + c * v, y: bottom, a: turn,
      width: u1 - u0, depth: v1 - v0, height: Math.min(maximum, height / area * 1.2),
      roof, pitched: roof !== 'flat', members, district: members[0].district, occupied: area };
  };
  const split = members => {
    const block = envelope(members, members.length === 1 ? members[0].a || 0 : angle);
    if (members.length === 1 || (block.width * block.depth < block.occupied * 1.7 && accepts(block))) {
      blocks.push(block); return;
    }
    const coordinates = members.map(h => ({ h, p: local(h.x, h.z) }));
    const spread = axis => Math.max(...coordinates.map(c => c.p[axis])) - Math.min(...coordinates.map(c => c.p[axis]));
    const axis = spread(0) > spread(1) ? 0 : 1;
    coordinates.sort((a, b) => a.p[axis] - b.p[axis]);
    const half = Math.ceil(members.length / 2);
    split(coordinates.slice(0, half).map(c => c.h)); split(coordinates.slice(half).map(c => c.h));
  };
  for (const h of houses) {
    const [u, v] = local(h.x, h.z), roof = h.roof || HOUSE_FOOTPRINTS[h.type].roof;
    const key = [h.district, roof, Math.floor(u / cell), Math.floor(v / cell)].join(':');
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(h);
  }
  for (const members of groups.values()) split(members);
  return blocks;
}

export const NIIGATA_REGION = {
  houses: [], blocks: [], focus: { x: 0, y: 0, z: 0 }, span: 2.8,
  bounds: null, view: null, enabled: true
};
export const CITY_REGION_UNIFORMS = {
  uCityRegionDistrict: { value: 1 }, uCityRegionDetail: { value: 0 }, uCityRegionSmall: { value: 0 }
};

export function registerCityRegion(houses, options = {}) {
  const region = NIIGATA_REGION;
  region.houses = houses; region.blocks = cityRoofBlocks(houses, options);
  if (options.focus) Object.assign(region.focus, options.focus);
  if (houses.length) {
    const min = { x: Infinity, y: Infinity, z: Infinity }, max = { x: -Infinity, y: -Infinity, z: -Infinity };
    for (const b of region.blocks) {
      const rx = (Math.abs(Math.cos(b.a)) * b.width + Math.abs(Math.sin(b.a)) * b.depth) / 2;
      const rz = (Math.abs(Math.sin(b.a)) * b.width + Math.abs(Math.cos(b.a)) * b.depth) / 2;
      min.x = Math.min(min.x, b.x - rx); max.x = Math.max(max.x, b.x + rx);
      min.z = Math.min(min.z, b.z - rz); max.z = Math.max(max.z, b.z + rz);
      min.y = Math.min(min.y, (options.surface || 0) + b.y); max.y = Math.max(max.y, (options.surface || 0) + b.y + b.height);
    }
    region.bounds = { min, max }; region.span = Math.max(max.x - min.x, max.z - min.z);
  } else region.bounds = null;
  return region;
}

export function updateCityRegion(camera, { enabled = NIIGATA_REGION.enabled } = {}) {
  const region = NIIGATA_REGION; region.enabled = enabled;
  region.view = placeViewState(camera, region.focus, { kind: 'city', span: region.span });
  CITY_REGION_UNIFORMS.uCityRegionDistrict.value = enabled ? region.view.district : 1;
  CITY_REGION_UNIFORMS.uCityRegionDetail.value = enabled ? region.view.detail : 0;
  CITY_REGION_UNIFORMS.uCityRegionSmall.value = enabled ? region.view.small : 0;
  return region.view;
}
