import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, sep } from 'node:path';
import test from 'node:test';
import { brotliDecompressSync, gunzipSync, gzipSync } from 'node:zlib';
import { unzipSync, zipSync } from 'fflate';

const pages = ['index.html', 'app/stage/index.html', 'app/art-lab/index.html'];
const mapPath = /^(?:[^/]*-)?map\/|(?:^|\/)[^/]+-map\/|\/map\/(?:app\/|index\.html$)/i;
const travelName = /(?:^|[./_-])(?:trips?|itinerar(?:y|ies)|waypoints?)(?:[./_-]|$)/i;
const dataPath = /(?:^|\/)(?:stops?|stations?)(?:[./_-]|$)|\.(?:gpx|kml|kmz|geojson)$/i;

function flaggedPath(path) {
  if (pages.some(page => path === 'map/' + page)) return false;
  return mapPath.test(path) || travelName.test(path) ||
    (dataPath.test(path) && !/\.(?:css|woff2?)$/i.test(path));
}

test('inspect image and source paths without banning unrelated styles and icons', () => {
  assert.ok(flaggedPath('assets/cover-trip-01.png'));
  assert.ok(flaggedPath('map/extra.js'));
  assert.ok(!flaggedPath('theme/stops.css'));
  assert.ok(!flaggedPath('theme/map/icon.svg'));
});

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

// Inspect archives in memory. Never extract member paths to the filesystem.
function checkAsset(root, name, bytes, depth = 0) {
  assert.ok(depth <= 4, 'Archive nesting limit exceeded');
  assert.ok(!flaggedPath(name), `Unexpected map path in ${root}`);
  const maxOutputLength = 64 * 1024 * 1024;
  if (bytes[0] === 0x1f && bytes[1] === 0x8b || /\.br$/i.test(name)) {
    const decompress = /\.br$/i.test(name) ? brotliDecompressSync : gunzipSync;
    return checkAsset(root, name.replace(/\.(gz|br)$/i, ''), decompress(bytes, { maxOutputLength }), depth + 1);
  }
  if (bytes.toString('latin1', 0, 4) === 'PK\x03\x04' || /\.zip$/i.test(name)) {
    let total = 0;
    const entries = unzipSync(bytes, {
      filter(entry) {
        total += entry.originalSize;
        assert.ok(total <= maxOutputLength, 'Archive size limit exceeded');
        return true;
      }
    });
    for (const [path, content] of Object.entries(entries)) {
      if (!path.endsWith('/')) checkAsset(root, path, Buffer.from(content), depth + 1);
    }
    return;
  }
  if (bytes.includes(0) && /\.(png|webp|jpe?g|mp4|m4a|glb|woff2?)$/i.test(name)) return;
  const text = bytes.toString();
  const inline = /sourceMappingURL=data:application\/json(?:;charset=[\w-]+)?(;base64)?,([^\s*"'<>]+)/gi;
  for (const [, base64, payload] of text.matchAll(inline)) {
    const decoded = base64 ? Buffer.from(payload, 'base64') : Buffer.from(decodeURIComponent(payload));
    checkAsset(root, 'inline.map', decoded, depth + 1);
  }
  if (text.includes('"sources"')) {
    let sourceMap;
    try { sourceMap = JSON.parse(text); } catch { /* ordinary script */ }
    if (Array.isArray(sourceMap?.sources)) {
      assert.ok(!sourceMap.sources.some(source => typeof source === 'string' && flaggedPath(source)),
        `Unexpected source path in ${root}`);
    }
  }
  assert.ok(!hasData(text), `Possible travel data in ${root}`);
}

test('inline source maps cannot conceal a renamed copy or source path', () => {
  const source = JSON.stringify({ sourcesContent: ['{"trips":[]}'] });
  const prefix = '//# sourceMappingURL=data:application/json;charset=utf-8;base64,';
  const script = Buffer.from(prefix + Buffer.from(source).toString('base64'));
  assert.throws(() => checkAsset('test', 'app.js', script), /Possible travel data/);
  const paths = Buffer.from('{"sources":["cover-trip-01.png"]}');
  assert.throws(() => checkAsset('test', 'bundle.map', paths), /Unexpected source path/);
});

test('inspect compressed copies by content, including nested files', () => {
  const data = Buffer.from('{"trips":[]}');
  const archive = Buffer.from(zipSync({ 'cache.bin': gzipSync(data) }));
  assert.throws(() => checkAsset('test', 'cache.dat', archive), /Possible travel data/);
  assert.throws(() => checkAsset('test', 'cache.dat', gzipSync(data)), /Possible travel data/);
  checkAsset('test', 'ok.zip', Buffer.from(zipSync({ 'notes.txt': Buffer.from('ok') })));
});

function checkTree(root) {
  for (const path of readdirSync(root, { recursive: true, withFileTypes: true })) {
    if (path.isDirectory()) continue;
    const file = join(path.parentPath, path.name);
    const relative = file.slice(root.length + 1).replaceAll(sep, '/');
    checkAsset(root, relative, readFileSync(file));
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
