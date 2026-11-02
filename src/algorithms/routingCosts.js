const EARTH_RADIUS_METERS = 6371008.8;

export function haversineDistance(fromNode, toNode) {
  if (!fromNode || !toNode) return 0;
  const toRadians = (angle) => (angle * Math.PI) / 180;
  const latitudeDelta = toRadians(toNode.lat - fromNode.lat);
  const longitudeDelta = toRadians(toNode.lon - fromNode.lon);
  const fromLatitude = toRadians(fromNode.lat);
  const toLatitude = toRadians(toNode.lat);
  const haversine = Math.sin(latitudeDelta / 2) ** 2
    + Math.cos(fromLatitude) * Math.cos(toLatitude) * Math.sin(longitudeDelta / 2) ** 2;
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
  return getTrafficIntensity(routingConfig.hourOfDay) * (Number(routingConfig.trafficWeight ?? 1) || 0);
}

export function getWaterloggedPenalty(node, routingConfig = {}) {
  const { waterlogConfig = {} } = routingConfig;
  const weight = Number(routingConfig.waterlogWeight) || 0;
  const radius = Number(waterlogConfig.radius) || 0;
  const intensity = Number(waterlogConfig.intensity) || 0;
  const center = { lat: Number(waterlogConfig.centerLat), lon: Number(waterlogConfig.centerLng) };
  if (!waterlogConfig.active || weight <= 0 || radius <= 0 || intensity <= 0
    || !Number.isFinite(center.lat) || !Number.isFinite(center.lon)) return 0;
  return haversineDistance(node, center) <= radius ? intensity * radius * 2 * weight : 0;
}

export function calculateTraversalCost(fromNode, toNode, routingConfig = {}) {
  const penalty = getTrafficPenalty(routingConfig) + getWaterloggedPenalty(toNode, routingConfig);
  return penalty * haversineDistance(fromNode, toNode);
}

export function calculateHeuristic(currentNode, goalNode, routingConfig = {}) {
  const penalty = getTrafficPenalty(routingConfig) + getWaterloggedPenalty(currentNode, routingConfig);
  return penalty * haversineDistance(currentNode, goalNode);
}