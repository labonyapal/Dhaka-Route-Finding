import { getEdgeKey, normalizeSearchGraph } from './graphAdapter.js';

const EARTH_RADIUS_METERS = 6371008.8;
const junctionNeighborCache = new WeakMap();

function hasValidCoordinates(node) {
  return Number.isFinite(node?.lat)
    && Number.isFinite(node?.lon)
    && node.lat >= -90
    && node.lat <= 90
    && node.lon >= -180
    && node.lon <= 180;
}

export function haversineDistance(fromNode, toNode) {
  if (!hasValidCoordinates(fromNode) || !hasValidCoordinates(toNode)) return NaN;
  const toRadians = (angle) => (angle * Math.PI) / 180;
  const latitudeDelta = toRadians(toNode.lat - fromNode.lat);
  const longitudeDelta = toRadians(toNode.lon - fromNode.lon);
  const fromLatitude = toRadians(fromNode.lat);
  const toLatitude = toRadians(toNode.lat);
  const haversine = Math.min(1, Math.max(0,
    Math.sin(latitudeDelta / 2) ** 2
      + Math.cos(fromLatitude) * Math.cos(toLatitude) * Math.sin(longitudeDelta / 2) ** 2
  ));
  return EARTH_RADIUS_METERS * 2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine));
}

export function getTrafficIntensity(hourOfDay = 12) {
  const hour = ((Number(hourOfDay) % 24) + 24) % 24;
  if (hour >= 8 && hour < 9) return 1.25;
  if (hour >= 9 && hour < 10) return 1.5;
  if (hour >= 10 && hour < 11) return 1.25;
  if (hour >= 11 && hour < 16) return 1;
  if (hour >= 16 && hour < 17) return 1.25;
  if (hour >= 17 && hour < 18) return 1.5;
  if (hour >= 18 && hour < 19) return 1.25;
  if (hour >= 19 && hour < 22) return 1;
  return 0.75;
}

export function getTrafficPenalty(routingConfig = {}) {
  const weight = Number(routingConfig.trafficWeight ?? 1);
  return Number.isFinite(weight) && weight > 0
    ? getTrafficIntensity(routingConfig.hourOfDay) * weight
    : 0;
}

export function isNightTime(hourOfDay) {
  const hour = Number(hourOfDay);
  if (!Number.isFinite(hour)) return false;
  const normalizedHour = ((hour % 24) + 24) % 24;
  return normalizedHour >= 22 || normalizedHour < 6;
}

export function getNightSafetyMultiplier(fromNode, toNode, routingConfig = {}) {
  const fromId = fromNode?.id ?? fromNode?.nodeId;
  const toId = toNode?.id ?? toNode?.nodeId;
  const riskyEdges = routingConfig.nightRiskyEdges;
  const weight = Number(routingConfig.nightSafetyWeight ?? 0.5);
  if (routingConfig.nightSafetyEnabled === false
    || !isNightTime(routingConfig.hourOfDay)
    || fromId == null
    || toId == null
    || !(riskyEdges instanceof Set)
    || !riskyEdges.has(getEdgeKey(fromId, toId))
    || !Number.isFinite(weight)
    || weight <= 0) return 1;
  return 1 + weight;
}

export function getNightSafetyCost(fromNode, toNode, routingConfig = {}) {
  const safetyWeight = getNightSafetyMultiplier(fromNode, toNode, routingConfig) - 1;
  if (safetyWeight === 0) return 0;
  const distance = haversineDistance(fromNode, toNode);
  const edgePenalty = getTrafficPenalty(routingConfig) + getWaterloggedPenalty(toNode, routingConfig);
  const normalEdgeMultiplier = 1 + (edgePenalty * 0.01);
  if (!Number.isFinite(distance) || !Number.isFinite(normalEdgeMultiplier) || normalEdgeMultiplier < 1) {
    return Infinity;
  }
  return distance * safetyWeight;
}

export function getWaterloggedPenalty(node, routingConfig = {}) {
  const { waterlogConfig = {} } = routingConfig;
  const weight = Number(routingConfig.waterlogWeight) || 0;
  const radius = Number(waterlogConfig.radius) || 0;
  const intensity = Number(waterlogConfig.intensity) || 0;
  const center = { lat: Number(waterlogConfig.centerLat), lon: Number(waterlogConfig.centerLng) };
  if (!waterlogConfig.active || !Number.isFinite(weight) || weight <= 0
    || !Number.isFinite(radius) || radius <= 0
    || !Number.isFinite(intensity) || intensity <= 0
    || !hasValidCoordinates(center)) return 0;
  const distance = haversineDistance(node, center);
  return Number.isFinite(distance) && distance <= radius ? intensity * radius * 2 * weight : 0;
}

function getJunctionNeighbors(graph) {
  if (!graph || typeof graph !== 'object') return new Map();
  const cachedNeighbors = junctionNeighborCache.get(graph);
  if (cachedNeighbors) return cachedNeighbors;

  const searchGraph = normalizeSearchGraph(graph);
  const adjacentNodes = new Map();
  for (const nodeId of Object.keys(searchGraph)) {
    adjacentNodes.set(String(nodeId), new Set());
  }
  for (const [nodeId, node] of Object.entries(searchGraph)) {
    for (const edge of node.neighbors ?? []) {
      if (edge?.nodeId == null) continue;
      const neighborId = String(edge.nodeId);
      if (neighborId === String(nodeId) || !searchGraph[neighborId]) continue;
      adjacentNodes.get(String(nodeId)).add(neighborId);
      adjacentNodes.get(neighborId).add(String(nodeId));
    }
  }

  junctionNeighborCache.set(graph, adjacentNodes);
  return adjacentNodes;
}

export function junctionPenalty(node, graph, routingConfig = {}) {
  const nodeId = node?.id ?? node?.nodeId;
  const weight = Number(routingConfig.junctionWeight ?? 0);
  if (nodeId == null || !Number.isFinite(weight) || weight <= 0) return 0;

  const adjacentNodes = getJunctionNeighbors(graph).get(String(nodeId));
  return adjacentNodes?.size > 3 ? 10*adjacentNodes?.size : 0;
}

export function calculateTraversalCost(
  fromNode,
  toNode,
  routingConfig = {},
  graph,
  countedJunctions
) {
  const fromId = fromNode?.id ?? fromNode?.nodeId;
  const toId = toNode?.id ?? toNode?.nodeId;
  if (graph && fromId != null && toId != null) {
    const searchGraph = normalizeSearchGraph(graph);
    const edge = searchGraph?.[String(fromId)]?.neighbors?.find(
      (neighbor) => String(neighbor.nodeId) === String(toId)
    );
    if (edge?.blocked) return Infinity;
  }

  const penalty = getTrafficPenalty(routingConfig) + getWaterloggedPenalty(toNode, routingConfig);
  const multiplier = 1 + (penalty * 0.01);
  const distance = haversineDistance(fromNode, toNode);
  if (!Number.isFinite(multiplier) || multiplier < 1 || !Number.isFinite(distance)) return Infinity;
  if (distance === 0 && fromId != null && toId != null && String(fromId) !== String(toId)) return Infinity;

  const destinationId = toId;
  const normalizedDestinationId = destinationId == null ? null : String(destinationId);
  const alreadyCounted = normalizedDestinationId != null
    && countedJunctions?.has(normalizedDestinationId);
  const junctionCost = alreadyCounted ? 0 : junctionPenalty(toNode, graph, routingConfig);
  if (junctionCost > 0 && normalizedDestinationId != null) {
    countedJunctions?.add(normalizedDestinationId);
  }

  const safetyMultiplier = getNightSafetyMultiplier(fromNode, toNode, routingConfig);
  const cost = (multiplier * distance * safetyMultiplier) + junctionCost;
  return Number.isFinite(cost) && cost >= 0 ? cost : Infinity;
}

export function calculateRouteCost(path, graph, routingConfig = {}) {
  if (!Array.isArray(path) || path.length === 0) return null;
  const searchGraph = normalizeSearchGraph(graph);
  const startId = String(path[0]);
  if (!searchGraph[startId] || searchGraph[startId].isBlocked || !hasValidCoordinates(searchGraph[startId])) return null;

  const countedJunctions = new Set([startId]);
  let totalCost = 0;
  for (let index = 1; index < path.length; index += 1) {
    const fromId = String(path[index - 1]);
    const toId = String(path[index]);
    const fromNode = searchGraph[fromId];
    const toNode = searchGraph[toId];
    if (!fromNode || !toNode || !hasValidCoordinates(fromNode) || !hasValidCoordinates(toNode)
      || toNode.isBlocked) return null;
    const edge = (fromNode.neighbors ?? []).find((neighbor) => String(neighbor.nodeId) === toId);
    if (!edge || edge.blocked) return null;

    const edgeCost = calculateTraversalCost(
      fromNode,
      toNode,
      routingConfig,
      searchGraph,
      countedJunctions
    );
    if (!Number.isFinite(edgeCost) || edgeCost < 0) return null;
    totalCost += edgeCost;
    if (!Number.isFinite(totalCost)) return null;
  }
  return totalCost;
}

export function calculateHeuristic(currentNode, goalNode, routingConfig = {}, options = {}) {
  const waterloggingPenalty = options.includeWaterlogging === false
    ? 0
    : getWaterloggedPenalty(currentNode, routingConfig);
  const penalty = getTrafficPenalty(routingConfig) + waterloggingPenalty;
  const multiplier = 1 + (penalty * 0.01);
  const distance = haversineDistance(currentNode, goalNode);
  return Number.isFinite(multiplier) && multiplier >= 1 && Number.isFinite(distance)
    ? multiplier * distance
    : Infinity;
}
