// Shared local view levels. Span is the full width of a place in map units;
// neither the orbit target nor selection changes what is visible at that place.
const profiles = {
  city: { span: 4.4, district: [12, 34, 95, 380], detail: [6, 14, 240, 700], small: [1.4, 5, 900, 1800] },
  village: { span: 2.4, district: [18, 42, 50, 130], detail: [11, 24, 90, 200], small: [9, 14, 160, 320] },
  grove: { span: 1.8, district: [18, 38, 44, 110], detail: [11, 24, 70, 170], small: [9, 13, 140, 280] },
  facility: { span: 1.6, district: [18, 40, 44, 110], detail: [11, 24, 70, 150], small: [9, 14, 130, 260] }
};
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (v, a, b) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const xyz = v => Array.isArray(v) ? v : [v.x, v.y, v.z];

export function placeViewState(camera, focus, { kind = 'village', span, viewportHeight = globalThis.innerHeight || 800 } = {}) {
  const profile = profiles[kind] || profiles.village, eye = xyz(camera.position), at = xyz(focus);
  const distance = Math.hypot(...eye.map((v, i) => v - at[i]));
  const focal = viewportHeight * (camera.zoom || 1) / (2 * Math.tan((camera.fov || 32) * Math.PI / 360));
  const pixels = (span ?? profile.span) * focal / Math.max(.05, distance);
  const level = ([near, far, lowPixels, fullPixels]) => {
    const byDistance = 1 - smooth(distance, near, far), byPixels = smooth(pixels, lowPixels, fullPixels);
    // The closest supported map view must expose its main facilities even on a
    // short viewport. Pixel size still controls the approach to that view.
    return Math.max(1 - smooth(distance, near, near * 1.35), Math.min(byDistance, byPixels));
  };
  const district = level(profile.district), detail = Math.min(district, level(profile.detail));
  return { distance, pixels, overview: 1 - district, district, detail, small: Math.min(detail, level(profile.small)) };
}
