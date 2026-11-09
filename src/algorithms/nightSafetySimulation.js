import { getEdgeKey, normalizeSearchGraph } from './graphAdapter.js';

const MAX_NEIGHBORHOOD_DEPTH = 7;

function hasValidCoordinates(node) {
  return Number.isFinite(node?.lat)
    && Number.isFinite(node?.lon)
    && node.lat >= -90
    && node.lat <= 90
    && node.lon >= -180
    && node.lon <= 180;
}

function getEndpointNeighborhood(searchGraph, startNodeId, goalNodeId) {
  const depths = new Map();
  const queue = [];
  for (const endpointId of [startNodeId, goalNodeId]) {
    const nodeId = String(endpointId);
    if (searchGraph[nodeId] && !depths.has(nodeId)) {
      depths.set(nodeId, 0);
      queue.push(nodeId);
    }
  }

  for (let index = 0; index < queue.length; index += 1) {
    const nodeId = queue[index];
    const depth = depths.get(nodeId);
    if (depth >= MAX_NEIGHBORHOOD_DEPTH || searchGraph[nodeId].isBlocked) continue;

    for (const edge of searchGraph[nodeId].neighbors ?? []) {
      if (edge?.blocked || edge?.nodeId == null) continue;
      const neighborId = String(edge.nodeId);
      const neighbor = searchGraph[neighborId];
      if (!neighbor || neighbor.isBlocked || depths.has(neighborId)) continue;
      depths.set(neighborId, depth + 1);
      queue.push(neighborId);
    }
  }

  return new Set(depths.keys());
}

export function selectRandomNightRiskyEdges(
  graph,
  startNodeId,
  goalNodeId,
  requestedCount,
  random = Math.random
) {
  const parsedCount = Number(requestedCount);
  const count = Number.isFinite(parsedCount) ? Math.max(0, Math.floor(parsedCount)) : 0;
  if (count === 0) return new Set();
  if (typeof random !== 'function') throw new TypeError('Random source must be a function.');

  const searchGraph = normalizeSearchGraph(graph);
  if (!searchGraph || typeof searchGraph !== 'object') return new Set();
  const neighborhood = getEndpointNeighborhood(searchGraph, startNodeId, goalNodeId);

  const physicalEdges = new Map();
  for (const [fromId, fromNode] of Object.entries(searchGraph)) {
    for (const edge of fromNode.neighbors ?? []) {
      if (edge?.nodeId == null) continue;
      const toId = String(edge.nodeId);
      if (toId === String(fromId)) continue;
      const toNode = searchGraph[toId];
      if (!toNode || !neighborhood.has(String(fromId)) || !neighborhood.has(toId)) continue;

      const key = getEdgeKey(fromId, toId);
      const physicalEdge = physicalEdges.get(key) ?? { eligible: true };
      physicalEdge.eligible &&= !edge.blocked
        && !fromNode.isBlocked
        && !toNode.isBlocked
        && hasValidCoordinates(fromNode)
        && hasValidCoordinates(toNode)
        && Number.isFinite(edge.baseWeight)
        && edge.baseWeight > 0;
      physicalEdges.set(key, physicalEdge);
    }
  }

  const candidates = [...physicalEdges]
    .filter(([, edge]) => edge.eligible)
    .map(([key]) => key);

  for (let index = candidates.length - 1; index > 0; index -= 1) {
    const sample = random();
    if (!Number.isFinite(sample) || sample < 0 || sample >= 1) {
      throw new RangeError('Random source must return a number in [0, 1).');
    }
    const swapIndex = Math.floor(sample * (index + 1));
    [candidates[index], candidates[swapIndex]] = [candidates[swapIndex], candidates[index]];
  }

  return new Set(candidates.slice(0, count));
}
