// What a place worth visiting is on the map. "Worth visiting" is a mark on a thing of the map (its name, flag, card,
// trip stop and tier); it is not a kind of thing of its own. Each such place says which kind of thing it is (`form`,
// data/spots.json), and that kind's rules draw it. Pure: no scene, no DOM.
//   building  one house or a group of houses, standing in its town among the others
//   district  a part of a town that is itself the sight: a street, a hot-spring quarter, a harbour village
//   landform  the land, the water or the woods are the sight: a gorge, a coast, a lake, terraces, a mountain
//   grounds   facilities laid out on the land, read together with it: ski runs, a shrine precinct, a park, a mine
// From afar every form is one recognisable symbol; coming closer it turns into the kind of thing it is.
export const FORMS = Object.freeze({
  // ownGround: the place stands on ground of its own, kept clear of the fields, houses and woods around it. A landform
  // is the ground itself, a district is the town itself and a building stands in its town among the other houses, so
  // none of them sets itself apart from its surroundings; only laid-out grounds do.
  building: Object.freeze({ ownGround: false }),
  district: Object.freeze({ ownGround: false }),
  landform: Object.freeze({ ownGround: false }),
  grounds: Object.freeze({ ownGround: true })
});
export const FORM_NAMES = Object.freeze(Object.keys(FORMS));
// Things of the map that were always drawn by the map itself and only named: beaches, mountains, lakes, capes.
// Stations, harbours and the airport are ways to get there, not places to visit: on the map they are plain names that
// are not tapped and open no card; search and the trip planner still find them.
const FORM_OF_KIND = Object.freeze({ beach: 'landform', landmark: 'landform', port: 'building', station: 'building' });
export const formOf = place => FORM_NAMES.includes(place?.form) ? place.form : FORM_OF_KIND[place?.kind] || null;

export const SEASON_MONTHS = Object.freeze({ spring: [3, 4, 5], summer: [6, 7, 8], autumn: [9, 10, 11], winter: [12, 1, 2] });
// An event is a time, not a form: it happens at a place that is there all year (the fireworks' riverbank), and what
// belongs to the event happens only while it is on; the place's symbol stays, so it is found all year. `months` is a
// list of months, 1–12, as in `best`; a season counts when any of its months is among them.
export const hasEvent = place => Array.isArray(place?.event?.months) && place.event.months.length > 0;
export const eventOn = (place, season) => hasEvent(place) && place.event.months.some(m => (SEASON_MONTHS[season] || []).includes(m));

// The list of places worth visiting: the places of data/spots.json, and the things the map already draws that are
// sights in their own right (a bathing beach, a mountain, a lake, a bay). They carry the same flag and open the same
// card; the second group has no model of its own, because the map draws the thing itself. Place ids keep their prefix.
export const isSight = place => place?.kind === 'spot' || place?.kind === 'beach' || (place?.kind === 'landmark' && place.sight !== false);
// A sight the map itself draws wears a flag of the smallest size, in the colour of its kind.
export const MAP_SIGHT_COLOUR = Object.freeze({ beach: '#4098af', landmark: '#c4a277' });
// "⛰️ 妙高山 2454m" → ['⛰️', '妙高山 2454m']: a leading picture in a name becomes the flag's icon.
export function splitIcon(name) {
  const m = String(name ?? '').match(/^(\p{Extended_Pictographic}\uFE0F?)\s*(.+)$/u);
  return m ? [m[1], m[2]] : [null, String(name ?? '')];
}

// The types of ordinary sight, each with one plain model (sight-models.js). A shrine and a temple are one type to the
// visitor and differ only in their gate.
export const SIGHT_TYPES = Object.freeze(['hall', 'shrine', 'temple', 'falls', 'view', 'garden', 'onsen', 'street']);
