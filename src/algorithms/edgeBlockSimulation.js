import { getEdgeKey, normalizeSearchGraph } from './graphAdapter.js';
import { haversineDistance } from './routingCosts.js';

const EARTH_RADIUS_METERS = 6371008.8;
const MIN_CORRIDOR_WIDTH_METERS = 200;
const MAX_CORRIDOR_WIDTH_METERS = 500;

function hasValidCoordinates(node) {
  return Number.isFinite(node?.lat)
    && Number.isFinite(node?.lon)
    && node.lat >= -90
    && node.lat <= 90
    && node.lon >= -180
    && node.lon <= 180;
}

function distanceToSegmentMeters(point, start, goal) {
  const referenceLatitude = ((start.lat + goal.lat) / 2) * (Math.PI / 180);
  const toPoint = (node) => ({
    x: EARTH_RADIUS_METERS * Math.cos(referenceLatitude) * (node.lon * (Math.PI / 180)),
    y: EARTH_RADIUS_METERS * (node.lat * (Math.PI / 180))
  });
  const pointXY = toPoint(point);
  const startXY = toPoint(start);
  const goalXY = toPoint(goal);
  const segmentX = goalXY.x - startXY.x;
  const segmentY = goalXY.y - startXY.y;
  const segmentLengthSquared = (segmentX * segmentX) + (segmentY * segmentY);
  const projection = segmentLengthSquared === 0
    ? 0
    : Math.max(0, Math.min(1, (
      ((pointXY.x - startXY.x) * segmentX) + ((pointXY.y - startXY.y) * segmentY)
    ) / segmentLengthSquared));
  const nearestX = startXY.x + (projection * segmentX);
  const nearestY = startXY.y + (projection * segmentY);
  return Math.hypot(pointXY.x - nearestX, pointXY.y - nearestY);
}

function getCorridorWidth(routeDistance) {
  return Math.min(
    MAX_CORRIDOR_WIDTH_METERS,
    Math.max(MIN_CORRIDOR_WIDTH_METERS, routeDistance * 0.2)
  );
}

export function selectRandomBlockedEdges(graph, startNodeId, goalNodeId, requestedCount, random = Math.random) {
  const count = Number.isFinite(Number(requestedCount))
    ? Math.max(0, Math.floor(Number(requestedCount)))
    : 0;
  if (count === 0 || String(startNodeId) === String(goalNodeId)) return new Set();

  const searchGraph = normalizeSearchGraph(graph);
  const start = searchGraph?.[String(startNodeId)];
  const goal = searchGraph?.[String(goalNodeId)];
  if (!start || !goal || !hasValidCoordinates(start) || !hasValidCoordinates(goal)) return new Set();

  const routeDistance = haversineDistance(start, goal);
  if (!Number.isFinite(routeDistance)) return new Set();
  const corridorWidth = getCorridorWidth(routeDistance);
  const physicalEdges = new Map();

  for (const [fromId, fromNode] of Object.entries(searchGraph)) {
    for (const edge of fromNode.neighbors ?? []) {
      if (edge?.nodeId == null) continue;
      const toId = String(edge.nodeId);
      const toNode = searchGraph[toId];
      if (!toNode) continue;

      const key = getEdgeKey(fromId, toId);
      const physicalEdge = physicalEdges.get(key) ?? {
        fromId,
        toId,
        fromNode,
        toNode,
        permanentlyBlocked: false,
        valid: true
      };
      physicalEdge.permanentlyBlocked ||= Boolean(edge.blocked);
      physicalEdge.valid &&= hasValidCoordinates(fromNode)
        && hasValidCoordinates(toNode)
        && Number.isFinite(edge.baseWeight)
        && edge.baseWeight > 0
        && !fromNode.isBlocked
        && !toNode.isBlocked;
      physicalEdges.set(key, physicalEdge);
    }
  }

  const candidates = [...physicalEdges.entries()]
    .filter(([, edge]) => edge.valid
      && !edge.permanentlyBlocked
      && edge.fromId !== String(startNodeId)
      && edge.toId !== String(startNodeId)
      && edge.fromId !== String(goalNodeId)
      && edge.toId !== String(goalNodeId))
    .filter(([, edge]) => {
      const midpoint = {
        lat: (edge.fromNode.lat + edge.toNode.lat) / 2,
        lon: (edge.fromNode.lon + edge.toNode.lon) / 2
      };
      return distanceToSegmentMeters(midpoint, start, goal) <= corridorWidth;
    })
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
