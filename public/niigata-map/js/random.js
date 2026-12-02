// Stable streams keyed by purpose and position: adding one prop never moves another district.
export function seedFor(...parts) {
  // one step per character (a pair of surrogates counts once, by its first half), parts joined by ':' — written
  // out because this runs hundreds of thousands of times while the map is built
  let h = 2166136261;
  for (let k = 0; k < parts.length; k++) {
    if (k) h = Math.imul(h ^ 58, 16777619);
    const text = String(parts[k]);
    for (let i = 0; i < text.length; i++) {
      const c = text.charCodeAt(i);
      h = Math.imul(h ^ c, 16777619);
      if (c >= 0xd800 && c <= 0xdbff && i + 1 < text.length && (text.charCodeAt(i + 1) & 0xfc00) === 0xdc00) i++;
    }
  }
  return h >>> 0;
}
export function rngFor(...parts) {
  let state = seedFor(...parts);
  return () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 4294967296; };
}
