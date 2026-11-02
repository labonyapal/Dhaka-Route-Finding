import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROUTABLE_HIGHWAYS = new Set([
  'motorway', 'motorway_link', 'trunk', 'trunk_link', 'primary', 'primary_link',
  'secondary', 'secondary_link', 'tertiary', 'tertiary_link', 'unclassified',
  'residential', 'living_street', 'service', 'road', 'track'
]);
const RESTRICTED_HIGHWAYS = new Set(['construction', 'proposed', 'abandoned', 'disused']);
const RESTRICTED_VALUES = new Set(['no', 'private', 'restricted']);
const BLOCKING_BARRIERS = new Set([
  'block', 'bollard', 'cycle_barrier', 'fence', 'jersey_barrier', 'kissing_gate',
  'lift_gate', 'stile', 'wall'
]);
const INTERSECTION_TAGS = new Set([
  'give_way', 'mini_roundabout', 'stop', 'traffic_signals', 'turning_circle',
  'turning_loop'
]);

function hasRestrictedAccess(tags = {}) {
  return ['access', 'vehicle', 'motor_vehicle'].some((key) => RESTRICTED_VALUES.has(String(tags[key] ?? '').toLowerCase()));
}

function getWayRestriction(tags) {
  if (['construction', 'proposed', 'abandoned', 'disused'].includes(tags.highway)) return tags.highway;
  if (tags.construction) return `construction:${tags.construction}`;
  if (hasRestrictedAccess(tags)) {
    if (RESTRICTED_VALUES.has(String(tags.access ?? '').toLowerCase())) return 'access';
    if (RESTRICTED_VALUES.has(String(tags.vehicle ?? '').toLowerCase())) return 'vehicle_access';
    return 'motor_vehicle_access';
  }
  return null;
}

function getNodeObstruction(tags = {}) {
  if (!tags.barrier && !hasRestrictedAccess(tags)) return null;
  const barrier = tags.barrier ?? null;
  const blockedBarrier = barrier && BLOCKING_BARRIERS.has(String(barrier).toLowerCase());
  const lockedBarrier = barrier && ['yes', 'true', '1'].includes(String(tags.locked ?? '').toLowerCase());
  const blocked = Boolean(blockedBarrier || lockedBarrier || hasRestrictedAccess(tags));
  return { blocked, type: barrier ?? 'restricted_access' };
}

function isIntersectionNode(tags, wayCount) {
  return wayCount > 1 || INTERSECTION_TAGS.has(String(tags.highway ?? '').toLowerCase())
    || tags.junction === 'roundabout' || tags.junction === 'circular';
}

function distanceMeters(start, end) {
  const radians = (degrees) => degrees * Math.PI / 180;
  const latitudeDelta = radians(end.lat - start.lat);
  const longitudeDelta = radians(end.lon - start.lon);
  const startLatitude = radians(start.lat);
  const endLatitude = radians(end.lat);
  const haversine = Math.sin(latitudeDelta / 2) ** 2
    + Math.cos(startLatitude) * Math.cos(endLatitude) * Math.sin(longitudeDelta / 2) ** 2;
  return Number((6371008.8 * 2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine))).toFixed(1));
}

function parseTrafficMultiplier(tags) {
  const candidate = Number(tags.traffic_multiplier ?? tags.traffic);
  return Number.isFinite(candidate) && candidate > 0 ? candidate : 1;
}

export function buildMirpurGraph(osmData) {
  if (!Array.isArray(osmData?.elements)) {
    throw new TypeError('Expected OSM JSON with an elements array. Include road ways and all referenced nodes.');
  }

  const sourceNodes = new Map();
  for (const element of osmData.elements) {
    if (element.type !== 'node' || !Number.isFinite(element.lat) || !Number.isFinite(element.lon)) continue;
    if (element.lat < -90 || element.lat > 90 || element.lon < -180 || element.lon > 180) continue;
    sourceNodes.set(String(element.id), element);
  }

  const roadWays = osmData.elements.filter((element) => (
    element.type === 'way'
    && (ROUTABLE_HIGHWAYS.has(String(element.tags?.highway ?? '').toLowerCase())
      || RESTRICTED_HIGHWAYS.has(String(element.tags?.highway ?? '').toLowerCase()))
    && Array.isArray(element.nodes)
    && element.nodes.length >= 2
  ));
  if (roadWays.length === 0) throw new Error('No routable highway ways found in the OSM input.');

  const wayMembership = new Map();
  for (const way of roadWays) {
    for (const sourceId of way.nodes) {
      const nodeId = String(sourceId);
      if (!sourceNodes.has(nodeId)) throw new Error(`OSM way ${way.id} references missing node ${nodeId}. Re-export with recursive node output.`);
      if (!wayMembership.has(nodeId)) wayMembership.set(nodeId, new Set());
      wayMembership.get(nodeId).add(String(way.id));
    }
  }

  const graphNodes = {};
  const adjacency = {};
  const physicalNeighbors = new Map();
  const createNode = (sourceNode) => {
    const sourceId = String(sourceNode.id);
    if (graphNodes[`osm-${sourceId}`]) return `osm-${sourceId}`;
    const tags = sourceNode.tags ?? {};
    const obstruction = getNodeObstruction(tags);
    const memberships = wayMembership.get(sourceId) ?? new Set();
    const isRoadPoint = memberships.size > 0;
    const isBlocked = Boolean(obstruction?.blocked);
    const nodeId = `osm-${sourceId}`;
    graphNodes[nodeId] = {
      id: nodeId,
      osmId: sourceId,
      lat: sourceNode.lat,
      lon: sourceNode.lon,
      label: tags.name ?? tags.ref ?? tags.highway ?? tags.barrier ?? `OSM junction ${sourceId}`,
      isIntersection: isIntersectionNode(tags, memberships.size),
      isDeadEnd: false,
      isBlocked,
      obstructionType: obstruction?.type ?? null,
      sourceWayIds: [...memberships],
      tags
    };
    adjacency[nodeId] = [];
    physicalNeighbors.set(nodeId, new Set());
    return nodeId;
  };

  for (const sourceId of wayMembership.keys()) createNode(sourceNodes.get(sourceId));
  for (const sourceNode of sourceNodes.values()) {
    if (getNodeObstruction(sourceNode.tags)) createNode(sourceNode);
  }

  const addEdge = (fromSourceId, toSourceId, way) => {
    const fromId = `osm-${fromSourceId}`;
    const toId = `osm-${toSourceId}`;
    const start = graphNodes[fromId];
    const end = graphNodes[toId];
    const tags = way.tags ?? {};
    const obstructionType = getWayRestriction(tags);
    const waterlogged = ['yes', 'true', '1'].includes(String(tags.waterlogged ?? tags.waterlog ?? '').toLowerCase());
    const edge = {
      nodeId: toId,
      baseWeight: distanceMeters(start, end),
      traffic: parseTrafficMultiplier(tags),
      trafficStatus: tags.traffic ? 'source-tagged' : 'unknown',
      waterlog: waterlogged,
      waterlogStatus: tags.waterlogged || tags.waterlog ? 'source-tagged' : 'unknown',
      blocked: Boolean(obstructionType),
      obstructionType,
      wayId: String(way.id),
      roadName: tags.name ?? null,
      highway: tags.highway,
      tags
    };
    adjacency[fromId].push(edge);
    physicalNeighbors.get(fromId).add(toId);
    physicalNeighbors.get(toId).add(fromId);
  };

  for (const way of roadWays) {
    const nodes = way.nodes.map(String);
    const tags = way.tags ?? {};
    const oneway = String(tags.oneway ?? '').toLowerCase();
    const isOneway = ['yes', '1', 'true', '-1'].includes(oneway)
      || (tags.junction === 'roundabout' && tags.oneway !== 'no');
    const nodePairs = [];
    for (let index = 0; index < nodes.length - 1; index += 1) nodePairs.push([nodes[index], nodes[index + 1]]);
    if (oneway === '-1') nodePairs.reverse();

    for (const [fromId, toId] of nodePairs) {
      addEdge(fromId, toId, way);
      if (!isOneway) addEdge(toId, fromId, way);
    }
  }

  for (const [nodeId, node] of Object.entries(graphNodes)) {
    const physicalDegree = physicalNeighbors.get(nodeId)?.size ?? 0;
    node.isDeadEnd = physicalDegree === 1;
    node.isRoadPoint = wayMembership.has(node.osmId);
    node.connectedWays = wayMembership.get(node.osmId)?.size ?? 0;
  }

  return {
    region: 'Mirpur, Dhaka',
    source: 'OpenStreetMap OSM JSON extract',
    coverage: 'Includes every OSM node referenced by included routable highway ways and tagged obstruction nodes in the input extract.',
    weightUnits: 'meters, computed from consecutive OSM road-node coordinates',
    sourceBounds: osmData.bounds ?? null,
    nodes: graphNodes,
    adjacency
  };
}

function makeModuleSource(graph) {
  return `export const MIRPUR_GRAPH = ${JSON.stringify(graph, null, 2)};\n\nexport default MIRPUR_GRAPH;\n`;
}

async function run() {
  const inputPath = process.argv[2];
  if (!inputPath) {
    throw new Error('Usage: npm run graph:mirpur -- <overpass-export.json> [output-module.js]');
  }

  const outputPath = resolve(process.argv[3] ?? 'src/data/mirpurGraph.js');
  const osmData = JSON.parse(await readFile(resolve(inputPath), 'utf8'));
  const graph = buildMirpurGraph(osmData);
  const output = makeModuleSource(graph);
  await writeFile(outputPath, output, 'utf8');

  const nodeCount = Object.keys(graph.nodes).length;
  const edgeCount = Object.values(graph.adjacency).reduce((count, edges) => count + edges.length, 0);
  const blockedNodeCount = Object.values(graph.nodes).filter((node) => node.isBlocked).length;
  const blockedEdgeCount = Object.values(graph.adjacency).flat().filter((edge) => edge.blocked).length;
  console.log(`Wrote ${nodeCount} nodes and ${edgeCount} directed edges to ${outputPath}.`);
  console.log(`Blocked metadata: ${blockedNodeCount} nodes, ${blockedEdgeCount} edges.`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  run().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
