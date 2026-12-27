import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, sep } from 'node:path';
import test from 'node:test';

const pages = ['index.html', 'app/stage/index.html', 'app/art-lab/index.html'];
const dataPath = /(?:^|\/)(?:[^/]*-)?map\/|(?:^|\/)(?:trips?|itinerar(?:y|ies)|stops?|stations?)(?:[./_-]|$)|\.(?:gpx|kml|kmz|geojson)$/i;
// Match renamed JSON, inline scripts and stringified data without logging content.
const lists = /\b(?:trips|stations|itinerary|itineraries|waypoints|stationNames)\b["']?\s*[:=]\s*[\[{]/i;
// Gradient stops can be assigned directly or stored in a theme object.
const stops = /\bstops\b["']?\s*[:=]\s*(?!\[\s*\[\s*[^,\]\n]{1,24},\s*(?:\[|["'](?:#|[a-z]+["']|(?:rgb|hsl)a?\()))[\[{]/i;
const details = /\btrip["\x27]?\s*:\s*[\[{]|\b(?:lonlat|byTrain|roadFeatures)\b["']?\s*:/i;

function hasData(text) {
  text = text.replaceAll('\\', '');
  return lists.test(text) || stops.test(text) || details.test(text);
}

test('renamed data and embedded sources are distinct from gradient stops', () => {
  assert.ok(hasData('{"trip":{"hub":0}}'));
  assert.ok(hasData('trips = [["x"]]'));
  assert.ok(hasData(JSON.stringify({ sourcesContent: ['{"stops":[[1,2]]}'] })));
  assert.ok(!hasData('const theme = { stops: [[0,"red"], [1,"blue"]] }'));
  assert.ok(!hasData('stops = [[0, "#fff"]]'));
});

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
    assert.ok(!hasData(bytes.toString()), `Possible travel data in ${root}`);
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
