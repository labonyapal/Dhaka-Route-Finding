import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const OUTPUT_PATH = resolve(process.argv[2] ?? 'data/raw/mirpur.osm.json');
const BOUNDS = { south: 23.77, west: 90.34, north: 23.86, east: 90.43 };
const HIGHWAYS = 'motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street|service|road|track|construction|proposed|abandoned|disused';
const QUERY = `[out:json][timeout:180][bbox:${BOUNDS.south},${BOUNDS.west},${BOUNDS.north},${BOUNDS.east}];(way["highway"~"^(${HIGHWAYS})$"];node["barrier"];node["access"~"^(no|private|restricted)$"];node["vehicle"~"^(no|private|restricted)$"];);out body;>;out skel qt;`;
const ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://overpass.private.coffee/api/interpreter'
];

async function fetchExtract(endpoint) {
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'content-type': 'application/x-www-form-urlencoded;charset=UTF-8',
      accept: 'application/json',
      'user-agent': 'MirpurRoadGraphBuilder/1.0 (local research tool)'
    },
    body: new URLSearchParams({ data: QUERY }),
    signal: AbortSignal.timeout(210_000)
  });

  if (!response.ok) {
    const detail = (await response.text()).slice(0, 240).replace(/\s+/g, ' ');
    throw new Error(`${response.status} ${response.statusText}${detail ? `: ${detail}` : ''}`);
  }

  const data = await response.json();
  if (!Array.isArray(data.elements)) throw new Error('Overpass response did not contain an elements array.');
  return data;
}

async function main() {
  const failures = [];
  for (const endpoint of ENDPOINTS) {
    for (let attempt = 1; attempt <= 2; attempt += 1) {
      try {
        const data = await fetchExtract(endpoint);
        const roadWays = data.elements.filter((element) => element.type === 'way' && element.tags?.highway);
        if (roadWays.length === 0) throw new Error('The extract contained no road ways.');
        await mkdir(resolve(OUTPUT_PATH, '..'), { recursive: true });
        await writeFile(OUTPUT_PATH, `${JSON.stringify(data)}\n`, 'utf8');
        console.log(`Saved ${roadWays.length} road ways and ${data.elements.length - roadWays.length} referenced/tagged elements to ${OUTPUT_PATH}.`);
        console.log(`OSM bounds: ${BOUNDS.south},${BOUNDS.west},${BOUNDS.north},${BOUNDS.east}`);
        return;
      } catch (error) {
        failures.push(`${endpoint} (attempt ${attempt}): ${error.message}`);
      }
    }
  }

  throw new Error(`Could not retrieve an OpenStreetMap extract.\n${failures.join('\n')}\nProvide a local OSM JSON export to the graph generator instead.`);
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
