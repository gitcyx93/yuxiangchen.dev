// Where a village house changes between its middle-distance form (mid-houses.js) and its icon (house-models.js), in
// map units from the camera to THE HOUSE ITSELF (midview 12-13). It was the camera's distance to the point it looks at,
// one number for the whole view: every house on screen changed at once, each at a random point of a short span, so a
// town flickered all over and nothing said near or far (the owner, 12-13: 「也没有过渡的感觉」). Measured from each
// house, the near ones change first and the change runs across the view as a front, near to far, as their size on
// screen goes (docs/map-rules.md §3: 「每栋房子……各在自己的点上换」「样子按像素换」). Each house still changes at its
// own point of the span (its lot), dithered, so the front is ragged and no row changes in one line.
// Shared by Three (houses.js) and the native house layer (native-map/shaders.js), which also leaves out of its draw
// lists a house whose form shows not one pixel (it used to raster both forms through the whole span).
export const MID_SWAP = Object.freeze([12, 16]);

// A part that the art lab also gives in a finer level (part-houses.js FINE) takes it where the house stands large on the
// screen: from about this many of the owner's screen's pixels across. THE NUMBER TO CHANGE is FINE_PIXELS (?finepx=130
// tries another): the art lab is still settling its own. Each house by its own distance and its own size, dithered over
// a tenth of the way. metres: how wide such a house is; screen: the owner's screen, its height and the map's lens (32°).
// (at the map's nearest zoom a house of the commonest size is some 130 pixels across: 100 shows the finer level there.
// All 172 houses that have one come to 880 000 triangles.)
const asked = Number(new URLSearchParams(globalThis.location?.search || '').get('finepx'));
export const FINE_PIXELS = asked > 0 ? asked : 100;
const FINE_HOUSE = { metres: 8, screen: 2880 / 2 / Math.tan(16 * Math.PI / 180) };
// how far off, in map units, for a house whose metre is one map unit long: times the length of its metre
export const FINE_REACH = FINE_HOUSE.screen * FINE_HOUSE.metres / FINE_PIXELS;
export const FINE_SPAN = Object.freeze([.92, 1.08]);
