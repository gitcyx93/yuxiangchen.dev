// Quiet geographic names, separate from selectable places. labels.js owns their
// DOM, language updates, projection and shared collision pass; no extra loop.
// River points are selected cells in the existing MLIT L03-b-2021 water raster,
// checked against the river offices' course maps. They are label positions, not
// surveyed centre lines. District points use existing MLIT P11-22 bus-stop nodes,
// checked against official area maps; they do not define district boundaries.
const LAND_USE = 'https://nlftp.mlit.go.jp/ksj/gml/datalist/KsjTmplt-L03-b-2021.html';
const BUS_STOPS = 'https://nlftp.mlit.go.jp/ksj/gml/datalist/KsjTmplt-P11-2022.html';
const SHINANO = {
  name: { zh: '信浓川', en: 'Shinano River', ja: '信濃川' },
  source: {
    ja: 'https://www.hrr.mlit.go.jp/shinage/shinanogawa/rootmap/karyu.html',
    en: 'https://www.hrr.mlit.go.jp/shinano/english/',
    course: 'https://www.hrr.mlit.go.jp/shinage/shinano-plan/gakushiki/tyuryu/2kai/s-4_1.pdf',
    position: LAND_USE
  }
};
const AGANO = {
  name: { zh: '阿贺野川', en: 'Agano River', ja: '阿賀野川' },
  source: {
    ja: 'https://www.mlit.go.jp/river/toukei_chousa/kasen/jiten/nihon_kawa/0402_agano/0402_agano_00.html',
    en: 'https://jl-db.nfaj.go.jp/en/location/150300161/',
    course: 'https://www.hrr.mlit.go.jp/agano/office/jigyo.html',
    position: LAND_USE
  }
};

// Retain the exact source cell centres rather than implying sub-metre accuracy.
const cell = (column, row) => [137.55 + (column + .5) / 800, 38.6 - (row + .5) / 1200];
const river = (id, groupKey, names, anchorCell, alongCells, maxDistance) => ({
  id, groupKey, kind: 'river', ...names,
  anchor: cell(...anchorCell), along: alongCells.map(p => cell(...p)),
  minDistance: 0, maxDistance, priority: 7,
  provenance: { dataset: 'data/landuse100.png', method: 'selected-water-cells', anchorCell, alongCells }
});
const DEFINITIONS = [
  // Yasuragi-bank reach, upstream of Bandai Bridge. This remains readable at the
  // city's reachable 6/9-unit distances, where the old upstream label was absent.
  river('shinano-niigata', 'river:shinano', SHINANO, [1200, 820], [[1188, 829], [1205, 812]], 52),
  // The wide reach above Sekiya, south-west of the centre: where the name goes when the city's landmarks stand over
  // the Yasuragi reach (labels.js: a river's name keeps to water that can be seen; 12-11, it lay on the station's roof).
  river('shinano-sekiya', 'river:shinano', SHINANO, [1181, 832], [[1172, 842], [1190, 826]], 11),
  // From zoom 11 outward that reach is among the city's blocks and the name was lost in them: the reach above the
  // city, running north between rice fields on both banks, carries it instead.
  // (12-12: its `along` runs the whole straight reach, rows 868–908 of the source, so a name blocked by a flag on the bank
  // — 新潟故乡村 at zoom 22 — can slide along the water to a clear place: labels.js RIVER_SLIDE)
  { ...river('shinano-fields', 'river:shinano', SHINANO, [1178, 884], [[1176, 908], [1178, 868]], 52), minDistance: 11 },
  // The broader river north of Nagaoka supplies the regional/whole-prefecture name.
  river('shinano-nagaoka', 'river:shinano', SHINANO, [1019, 1250], [[1020, 1272], [1025, 1222]], 85),
  river('agano-lower', 'river:agano', AGANO, [1280, 831], [[1288, 855], [1275, 806]], 85),
  river('agano-somi', 'river:agano', AGANO, [1286, 925], [[1291, 949], [1285, 900]], 36),
  {
    id: 'furumachi', groupKey: 'district:furumachi', kind: 'district',
    name: { zh: '古町', en: 'Furumachi', ja: '古町' },
    anchor: [139.04285, 37.92225], along: null, minDistance: 0, maxDistance: 16, priority: 2,
    source: {
      ja: 'https://www.city.niigata.lg.jp/shisei/tokei/machisai_top/otakarakoji/koji_furumachi.html',
      en: 'https://www.nvcb.or.jp/feature/niigata_furumachi_geigi',
      position: BUS_STOPS
    },
    provenance: { dataset: 'data/network.json', method: 'area-context-at-bus-stop', stop: '古町', node: 10720 }
  },
  {
    id: 'bandai-city', groupKey: 'district:bandai', kind: 'district',
    name: { zh: '万代城', en: 'Bandai City', ja: '万代シテイ' },
    anchor: [139.05628, 37.91806], along: null, minDistance: 0, maxDistance: 16, priority: 2,
    source: { ja: 'https://bandaicity.com/access/', en: 'https://bandaicity.com/access/', position: BUS_STOPS },
    provenance: { dataset: 'data/network.json', method: 'area-context-at-bus-stop', stop: '万代シテイ', node: 10806 }
  }
];

// Each view may keep its own DOM measurements and visibility state on the copy.
export const getGeographicLabels = () => DEFINITIONS.map(label => ({
  ...label, name: { ...label.name }, anchor: [...label.anchor], along: label.along?.map(p => [...p]) ?? null,
  source: { ...label.source }, provenance: { ...label.provenance }
}));

const projected = p => p && Number.isFinite(p.x) && Number.isFinite(p.y)
  && Number.isFinite(p.depth) && p.depth >= -1 && p.depth <= 1 && p.visible !== false;

/**
 * project([lon,lat]) -> { x, y, depth }, in CSS pixels and NDC depth (-1..1).
 * The caller supplies the existing terrain-height/camera projection. Angles are
 * radians; width/height are the rotated AABB for the common collision/card pass.
 * rank prefers a central reach when several candidates share a groupKey. Only a
 * successfully placed label should occupy that group, so an obscured reach can
 * yield to another. The shared labels pass remains the authority on overlaps.
 */
export function geoLabelPose(label, project, { distance, width, height, textWidth = 80, textHeight = 20 } = {}) {
  if (!Number.isFinite(distance) || distance < label.minDistance || distance > label.maxDistance
    || !(width > 0) || !(height > 0)) return null;
  const p = project(label.anchor);
  if (!projected(p)) return null;
  let angle = 0, reach = null;
  if (label.along) {
    const [a, b] = label.along.map(project);
    // Near a view edge the tangent may clip or foreshorten. Keep the name at its
    // real river point in horizontal type, rather than dropping all city context.
    if (projected(a) && projected(b) && Math.hypot(b.x - a.x, b.y - a.y) >= 10) {
      angle = Math.atan2(b.y - a.y, b.x - a.x);
      // how far the water runs each way from the anchor along the screen, px (a name may slide along it: labels.js)
      const ux = Math.cos(angle), uy = Math.sin(angle), along = q => (q.x - p.x) * ux + (q.y - p.y) * uy;
      reach = [ux, uy, Math.min(along(a), along(b)), Math.max(along(a), along(b))];
      if (angle > Math.PI / 2) angle -= Math.PI;
      if (angle < -Math.PI / 2) angle += Math.PI;
    }
  }
  const w = Number.isFinite(textWidth) && textWidth > 0 ? textWidth : 80;
  const h = Number.isFinite(textHeight) && textHeight > 0 ? textHeight : 20;
  const c = Math.abs(Math.cos(angle)), s = Math.abs(Math.sin(angle));
  const boxWidth = w * c + h * s, boxHeight = w * s + h * c;
  const margin = 10;
  if (p.x - boxWidth / 2 < margin || p.x + boxWidth / 2 > width - margin
    || p.y - boxHeight / 2 < margin || p.y + boxHeight / 2 > height - margin) return null;
  return {
    x: p.x, y: p.y, angle, width: boxWidth, height: boxHeight, reach,
    groupKey: label.groupKey,
    rank: ((p.x - width / 2) / width) ** 2 + ((p.y - height / 2) / height) ** 2
  };
}
