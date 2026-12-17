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
