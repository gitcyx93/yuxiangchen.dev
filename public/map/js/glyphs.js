// One small icon set for the interface (ui-v2, user 11-06): seasons, transport, buttons, badges.
// Drawn on a 24px grid with round strokes in the text colour, plus a soft fill of the same colour,
// so they match each other on every platform (the emoji they replace looked different on every phone).
const P = {
  spring: '<g class="f">' + [0, 72, 144, 216, 288].map(a => `<ellipse cx="12" cy="7.2" rx="3.3" ry="4.2" transform="rotate(${a} 12 12)"/>`).join('') + '</g><circle cx="12" cy="12" r="1.9"/>',
  summer: '<circle class="f" cx="12" cy="12" r="4.2"/>' + [0, 45, 90, 135, 180, 225, 270, 315].map(a => `<path d="M12 2.8v2.4" transform="rotate(${a} 12 12)"/>`).join(''),
  autumn: '<path class="f" d="M12 2.5L13.5 6.6L15.4 5.5L14.9 9.6L18.6 7.3L17.9 10.1L21.2 10.7L18.8 12.9L19.6 14.5L15.2 14.4L15.8 16.4L12.6 15.5L11.4 15.5L8.2 16.4L8.8 14.4L4.4 14.5L5.2 12.9L2.8 10.7L6.1 10.1L5.4 7.3L9.1 9.6L8.6 5.5L10.5 6.6z"/><path d="M12 15.5v6"/>',
  winter: [0, 60, 120].map(a => `<g transform="rotate(${a} 12 12)"><path d="M12 2.8v18.4"/><path d="M9.4 4.6L12 7l2.6-2.4M9.4 19.4L12 17l2.6 2.4"/></g>`).join(''),
  shin: '<path class="f" d="M6 17V10.5C6 6.9 8.7 4 12 4s6 2.9 6 6.5V17a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 6 17z"/><path d="M8.2 10.5h7.6"/><circle cx="9" cy="15" r=".6"/><circle cx="15" cy="15" r=".6"/><path d="M8.5 21.2l1.4-2.7M15.5 21.2l-1.4-2.7"/>',
  rail: '<rect class="f" x="5.5" y="3.5" width="13" height="15" rx="2.5"/><path d="M5.5 11h13M9 15.2h0M15 15.2h0M8.5 21.2l1.4-2.7M15.5 21.2l-1.4-2.7"/>',
  bus: '<rect class="f" x="4.5" y="3.5" width="15" height="14.5" rx="2.5"/><path d="M4.5 11h15M8 15h0M16 15h0M7.5 18v2.5M16.5 18v2.5"/>',
  ferry: '<path class="f" d="M3 14.5h18l-2.2 4.2c-.3.5-.8.8-1.4.8H6.6c-.6 0-1.1-.3-1.4-.8z"/><path d="M7 14.5V10h10v4.5M10.5 10V6.5h3V10"/><path d="M2.5 21.5c1.5 0 1.5-.8 3-.8s1.5.8 3 .8"/>',
  walk: '<circle class="f" cx="13" cy="4.6" r="1.9"/><path d="M11.8 8.3l-1.7 5.4 3 2.4.9 5.4M10.1 13.7l-2.6 6.8M11.8 8.3l3 3 3 .9M11.8 8.3l-3 1.7-1 3"/>',
  car: '<path class="f" d="M4 16.5v-3.8l2-5.2c.2-.6.8-1 1.4-1h9.2c.6 0 1.2.4 1.4 1l2 5.2v3.8a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z"/><path d="M4 12.7h16"/><circle cx="7.6" cy="17.5" r="1.6"/><circle cx="16.4" cy="17.5" r="1.6"/>',
  pin: '<path class="f" d="M12 21.2s-6.8-6-6.8-11.2a6.8 6.8 0 0 1 13.6 0c0 5.2-6.8 11.2-6.8 11.2z"/><circle cx="12" cy="10" r="2.4"/>',
  search: '<circle class="f" cx="10.5" cy="10.5" r="6"/><path d="M15 15l5.5 5.5"/>',
  camera: '<path class="f" d="M3 7.5h4l1.6-2.7h6.8L17 7.5h4v12H3z"/><circle cx="12" cy="13.3" r="3.4"/>',
  share: '<circle class="f" cx="6.5" cy="12" r="2.6"/><circle class="f" cx="17.5" cy="6" r="2.6"/><circle class="f" cx="17.5" cy="18" r="2.6"/><path d="M8.8 10.8l6.4-3.5M8.8 13.2l6.4 3.5"/>',
  home: '<path class="f" d="M5.5 10v10h13V10L12 4.5z"/><path d="M3.5 11.5L12 4.2l8.5 7.3M10 20v-5h4v5"/>',
  town: '<path class="f" d="M2.5 20.5v-8l5-4 5 4v8zM12.5 20.5V9.5l4.5-3.5 4.5 3.5v11z"/><path d="M6 20.5v-3.5h3v3.5M15.5 13h3M15.5 16.5h3"/>',
  star: '<path class="s" d="M12 3.2l2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 16.6l-5.2 2.8 1-5.9-4.3-4.1 5.9-.8z"/>',
  flag: '<path class="f" d="M6.5 4h11l-2.6 4.2 2.6 4.3h-11"/><path d="M6.5 21V3.5"/>',
  spark: '<path class="s" d="M12 2.8c.8 4.7 2.5 6.4 7.2 7.2-4.7.8-6.4 2.5-7.2 7.2-.8-4.7-2.5-6.4-7.2-7.2 4.7-.8 6.4-2.5 7.2-7.2z"/><path class="s" d="M18.6 15.6c.3 1.9 1 2.6 2.9 2.9-1.9.3-2.6 1-2.9 2.9-.3-1.9-1-2.6-2.9-2.9 1.9-.3 2.6-1 2.9-2.9z"/>',
  tune: '<path d="M4 6.5h8.6M17.4 6.5H20M4 12h2.6M11.4 12H20M4 17.5h9.6M18.4 17.5H20"/><circle class="f" cx="15" cy="6.5" r="2.4"/><circle class="f" cx="9" cy="12" r="2.4"/><circle class="f" cx="16" cy="17.5" r="2.4"/>',
  close: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
  plus: '<path d="M12 5.5v13M5.5 12h13"/>',
  minus: '<path d="M5.5 12h13"/>',
  rotl: '<path d="M4.8 12.5A7.3 7.3 0 1 0 7.2 6.8"/><path d="M7.6 2.9l-.4 3.9 3.9.4"/>',
  rotr: '<path d="M19.2 12.5A7.3 7.3 0 1 1 16.8 6.8"/><path d="M16.4 2.9l.4 3.9-3.9.4"/>',
  tilt: '<path class="f" d="M2.5 19.5l6.5-11 4 6.2 2.3-3.4 6.2 8.2z"/><path d="M7.2 11.5l1.8 1.2 1.6-1.2"/>',
  route: '<circle class="f" cx="6" cy="6" r="2.6"/><circle class="f" cx="18" cy="18" r="2.6"/><path d="M8.4 7.2c6 1.2 1.2 8.4 7.2 9.6" stroke-dasharray="2.2 2.4"/>',
  sound: '<path class="f" d="M3.5 9.5h3.6L12 5.3v13.4l-4.9-4.2H3.5z"/><path d="M15.5 9.2a4 4 0 0 1 0 5.6M18.2 6.6a7.6 7.6 0 0 1 0 10.8"/>',
  mute: '<path class="f" d="M3.5 9.5h3.6L12 5.3v13.4l-4.9-4.2H3.5z"/><path d="M15.8 9.6l4.8 4.8M20.6 9.6l-4.8 4.8"/>',
  beach: '<path class="f" d="M3.5 11.5a8.5 8.5 0 0 1 17 0z"/><path d="M12 3v.5M12 11.5v9M8 11.5c0-4 1.7-7 4-8M16 11.5c0-4-1.7-7-4-8M7 20.5h10"/>',
};

// Flat pictures for the place pins of the model art (art.js; icons.js): one per kind of place, drawn like the glyphs
// above (a tinted fill, a line of the pin's colour), so a pin is a paper tag and not a little photograph of the model.
Object.assign(P, {
  kOnsen: '<path class="f" d="M4 13.5h16a8 8 0 0 1-16 0z"/><path d="M8.5 9.5c-1.2-1.4 1.2-2.4 0-3.9M12 9.5c-1.2-1.4 1.2-2.4 0-3.9M15.500 9.5c-1.200-1.400 1.200-2.400 0-3.900"/>',
  kShrine: '<path d="M3.500 6.500c5.500 1.300 11.500 1.300 17 0M5 10.500h14M7.500 7.500V20.500M16.500 7.500V20.500"/><path class="f" d="M10.500 10.500h3v3.500h-3z"/>',
  kTemple: '<path class="f" d="M6.500 12.500h11v8h-11z"/><path d="M3 12.500c3.500-.600 6.500-3.500 9-7.500 2.500 4 5.500 6.900 9 7.500M12 3v2M10.500 20.500v-4h3v4"/>',
  kCastle: '<path class="f" d="M7 13h10v7.500H7z"/><path d="M4.500 13c2.500-.500 4.500-2 5.500-4h4c1 2 3 3.500 5.500 4M8 9c1.500-.500 3-2 4-4.500 1 2.500 2.500 4 4 4.500M4 20.500h16"/>',
  kPeak: '<path class="f" d="M2.500 19.500l6.500-11.500 3.500 5.500 2.500-3.500 6.500 9.500z"/><path d="M7.200 11.200l1.800 1.300 1.600-1.700"/>',
  kSea: '<path class="f" d="M3 16c2-2 4-2 6 0s4 2 6 0 4-2 6 0v4.500H3z"/><path d="M3 11c2-2 4-2 6 0s4 2 6 0 4-2 6 0"/>',
  kFlower: '<circle class="f" cx="12" cy="12" r="2.600"/><path d="M12 9.400c-2.500-3.500 2.500-3.500 0-0zM12 14.600c-2.500 3.500 2.500 3.500 0 0zM9.400 12c-3.500-2.500-3.500 2.500 0 0zM14.600 12c3.500-2.500 3.500 2.500 0 0z" transform="scale(1)"/><circle cx="12" cy="5.800" r="2.300"/><circle cx="12" cy="18.200" r="2.300"/><circle cx="5.800" cy="12" r="2.300"/><circle cx="18.200" cy="12" r="2.300"/>',
  kLeaf: '<path class="f" d="M5 19c0-8 5-13.500 14.500-14.500C18.500 14 13 19 5 19z"/><path d="M5 19c3-5 6.500-8.500 10.500-10.500"/>',
  kTree: '<path class="f" d="M12 3.500a6.500 6.500 0 0 1 6.500 6.500c0 3.500-3 6-6.500 6s-6.500-2.500-6.500-6A6.500 6.500 0 0 1 12 3.500z"/><path d="M12 11v9.500M12 14l3-2.500M12 16l-2.500-2"/>',
  kFish: '<path class="f" d="M3.500 12c3-4.500 9-5.500 13.500 0-4.500 5.500-10.500 4.500-13.500 0z"/><path d="M17 12l3.500-3.500v7zM7.500 11.200v.1"/>',
  kSake: '<path class="f" d="M9 9.500h6l1.500 3v7.500h-9v-7.500z"/><path d="M10 9.500V4.500h4v5M7.500 15h9"/>',
  kSnow: '<path d="M12 3.500v17M4.600 7.800l14.800 8.400M19.400 7.800L4.600 16.200M12 6.500l-2-2M12 6.500l2-2M12 17.500l-2 2M12 17.500l2 2"/>',
  kFest: '<circle class="f" cx="12" cy="10" r="2.200"/><path d="M12 3.500v2.500M12 14v2.500M5.500 10H8M16 10h2.500M7.400 5.400l1.800 1.800M14.800 12.800l1.800 1.800M16.600 5.400l-1.800 1.800M9.200 12.800l-1.800 1.800M12 16.500v4"/>',
  kHall: '<path class="f" d="M3.500 9.500L12 4l8.500 5.500z"/><path d="M5.500 9.500v8M9.800 9.500v8M14.200 9.500v8M18.500 9.500v8M3.500 20.500h17M4.500 17.500h15"/>',
  kBoat: '<path class="f" d="M3.500 14.500h17l-2.500 5h-12z"/><path d="M11.500 14.500V4l6 7.500h-6"/>',
  kBird: '<path class="f" d="M4 14c2-5 7-6.500 10-4l5.500-2-2.500 4.500c.5 4-3 7-7.500 6.500C6 18.500 4 16.500 4 14z"/><path d="M10 19v2M13 18.500v2.500M15.500 10.200v.1"/>',
  kRock: '<path class="f" d="M3.500 19.500l3-8 4.500-5 4 3 2.500 5 3 5z"/><path d="M11 6.500l1.500 6-2.500 3M15 9.500l-2.500 3"/>',
  kGem: '<path class="f" d="M6.500 4.500h11l3.500 5-9 10.500-9-10.500z"/><path d="M3 9.500h18M9 4.500l-1.500 5 4.500 10.500 4.500-10.500-1.500-5"/>',
  kStar: '<path d="M12 4v16M4 12h16M6.500 6.500l11 11M17.500 6.500l-11 11"/>',
  kLift: '<path d="M3 6l18-2.500M12 5v4"/><path class="f" d="M7.500 9h9a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2v-6a2 2 0 0 1 2-2z"/><path d="M5.500 13.500h13M12 9v4.500"/>'
});
// which of them stands for a place: by its emoji (the data's own picture of it), then by its type
const KIND_OF_EMOJI = { '♨️': 'kOnsen', '⛩️': 'kShrine', '🛕': 'kTemple', '🏯': 'kCastle', '🏔️': 'kPeak', '⛰️': 'kPeak', '🗻': 'kPeak', '🌋': 'kPeak', '🦆': 'kBird', '🪿': 'kBird', '🏖️': 'kSea', '⛱️': 'kSea', '🎣': 'kFish', '🏟️': 'kHall', '🏭': 'kHall', '⚒️': 'kGem', '⛏️': 'kGem', '🚠': 'kLift', '💧': 'kSea', '🏞️': 'kPeak', '🔭': 'kPeak', '☁️': 'kPeak', '🌅': 'kSea', '🌊': 'kSea', '🏝️': 'kSea',
  '🌸': 'kFlower', '🌺': 'kFlower', '🌷': 'kFlower', '🌼': 'kFlower', '💞': 'kFlower', '🍁': 'kLeaf', '🌿': 'kLeaf', '🌾': 'kLeaf', '🌳': 'kTree',
  '🐟': 'kFish', '🦀': 'kFish', '🍣': 'kFish', '🦪': 'kFish', '🐬': 'kFish', '🐧': 'kFish', '🐢': 'kFish', '🍶': 'kSake', '⛄': 'kSnow', '⛷️': 'kSnow', '🎿': 'kSnow', '🎆': 'kFest', '✨': 'kFest',
  '🏛️': 'kHall', '🎨': 'kHall', '🔨': 'kHall', '🪞': 'kHall', '🛍️': 'town', '🏘️': 'town', '🏡': 'home', '🛥️': 'kBoat', '🛶': 'kBoat', '🦢': 'kBird', '🐦': 'kBird', '🪨': 'kRock', '💎': 'kGem', '🪙': 'kGem', '🚡': 'kLift' };
const KIND_OF_TYPE = { view: 'kPeak', garden: 'kFlower', hall: 'kHall', onsen: 'kOnsen', temple: 'kTemple', shrine: 'kShrine', street: 'town', falls: 'kSea' };
export const placeGlyph = s => KIND_OF_EMOJI[s.emoji] || KIND_OF_TYPE[s.type] || 'pin';

// inline SVG for a glyph; `cls` adds a class for sizing/colour
export const glyph = (name, cls = '') => P[name]
  ? `<svg class="gl${cls ? ' ' + cls : ''}" viewBox="0 0 24 24" aria-hidden="true">${P[name]}</svg>` : '';

// route legs and stations keep their emoji in the data; the interface draws these instead
export const MODE_GLYPH = { shin: 'shin', rail: 'rail', bus: 'bus', ferry: 'ferry', xfer: 'walk', car: 'car' };
