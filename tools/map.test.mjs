import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, sep } from 'node:path';
import test from 'node:test';

const pages = ['index.html', 'app/stage/index.html', 'app/art-lab/index.html'];
const dataPath = /(?:^|\/)(?:[^/]*-)?map\/|(?:^|\/)(?:trips?|itinerar(?:y|ies)|stops?|stations?)(?:[./_-]|$)|\.(?:gpx|kml|kmz|geojson)$/i;
// Match renamed JSON, inline scripts and stringified data without logging content.
// Exclude gradient assignments such as stops = [[offset, color], ...].
const lists = /\b(?:trips|stops|stations|itinerary|itineraries|waypoints|stationNames)\b["']?\s*(?::|=(?!\s*\[\s*\[))\s*[\[{]/i;
const details = /\b(?:lonlat|byTrain|roadFeatures)\b["']?\s*:/i;

function checkTree(root) {
  for (const path of readdirSync(root, { recursive: true, withFileTypes: true })) {
    if (path.isDirectory()) continue;
    const file = join(path.parentPath, path.name);
    const relative = file.slice(root.length + 1).replaceAll(sep, '/');
    const bytes = readFileSync(file);
    if (dataPath.test(relative) && !pages.some(page => relative === 'map/' + page)) {
      assert.fail(`Unexpected map path in ${root}`);
    }
    if (bytes.includes(0) && !/\.(?:json|js|html)$/i.test(file)) continue;
    const text = bytes.toString().replaceAll('\\', '');
    assert.ok(!lists.test(text) && !details.test(text), `Possible travel data in ${root}`);
  }
}

test('public and the build contain only the map notice and no copied travel data', () => {
  checkTree('public');
  checkTree('dist');
  for (const page of pages) {
    const file = 'map/' + page;
    assert.ok(readFileSync('dist/' + file).equals(readFileSync('public/' + file)), file);
  }
});
