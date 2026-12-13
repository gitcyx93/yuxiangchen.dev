// Small, serializable trip edits. Map markers and GPU objects never enter undo or shared links.
export function copyStops(stops) {
  return (stops || []).map(s => ({ ll: [...s.ll], ...(s.placeId ? { placeId: s.placeId } : {}),
    ...(s.name ? { name: typeof s.name === 'object' ? { ...s.name } : s.name } : {}),
    ...(s.station ? { station: true } : {}), ...(s.spot ? { spot: true } : {}), stay: Math.max(0, Math.min(480, Math.round(Number(s.stay) || 0))) }));
}
export function editStops(stops, action, index, value) {
  if (!Number.isInteger(index) || index < 0 || index >= stops.length) return null;
  const next = copyStops(stops);
  if (action === 'remove') { if (next.length <= 2) return null; next.splice(index, 1); }
  else if (action === 'up' || action === 'down') {
    const other = index + (action === 'up' ? -1 : 1); if (other < 0 || other >= next.length) return null;
    [next[index], next[other]] = [next[other], next[index]];
  } else if (action === 'stay') {
    if (!Number.isFinite(value) || value < 0 || value > 480 || index === 0 || index === next.length - 1) return null;
    next[index].stay = Math.round(value);
  } else return null;
  return next;
}
export function createTripHistory(limit = 25) {
  const entries = [];
  return { push(stops, mode) { entries.push({ stops: stops ? copyStops(stops) : null, mode }); if (entries.length > limit) entries.shift(); },
    pop: () => entries.pop() || null, clear: () => { entries.length = 0; }, get size() { return entries.length; } };
}
