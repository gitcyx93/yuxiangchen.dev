// Batch eligibility checks run per source and pass. Like Object.keys(...).length,
// only own enumerable string keys count, but no array is needed for an empty set.
export function hasMorphAttributes(attributes) {
  if (attributes == null) throw new TypeError('Cannot convert undefined or null to object');
  for (const key in attributes) if (Object.hasOwn(attributes, key)) return true;
  return false;
}
