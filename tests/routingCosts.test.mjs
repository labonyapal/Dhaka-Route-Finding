import assert from 'node:assert/strict';
import test from 'node:test';
import { ucs } from '../src/algorithms/ucs.js';
import {
  calculateHeuristic,
  calculateTraversalCost,
  getTrafficIntensity,
  getWaterloggedPenalty,
  haversineDistance
} from '../src/algorithms/routingCosts.js';

test('traffic intensity follows the requested Dhaka time bands', () => {
  for (const [hour, intensity] of [
    [0, 0.75], [7.99, 0.75], [8, 1.25], [9, 1.5], [10, 1.25], [11, 1],
    [15.99, 1], [16, 1.25], [17, 1.5], [18, 1.25], [19, 1], [21.99, 1], [22, 0.75], [24, 0.75]
  ]) assert.equal(getTrafficIntensity(hour), intensity, `hour ${hour}`);
});

test('cost and heuristic use haversine distance plus node waterlogging penalty', () => {
  const fromNode = { lat: 23.8, lon: 90.36 };
  const toNode = { lat: 23.801, lon: 90.36 };
  const routingConfig = {
    hourOfDay: 9,
    trafficWeight: 2,
    waterlogWeight: 0.5,
    waterlogConfig: { active: true, centerLat: toNode.lat, centerLng: toNode.lon, radius: 100, intensity: 3 }
  };
  const distance = haversineDistance(fromNode, toNode);
  const waterPenalty = 3 * 100 * 2 * 0.5;
  assert.equal(getWaterloggedPenalty(toNode, routingConfig), waterPenalty);
  assert.equal(calculateTraversalCost(fromNode, toNode, routingConfig), (1.5 * 2 + waterPenalty) * distance);
  assert.equal(calculateHeuristic(toNode, fromNode, routingConfig), (1.5 * 2 + waterPenalty) * distance);
  assert.equal(getWaterloggedPenalty(toNode, { ...routingConfig, waterlogConfig: { ...routingConfig.waterlogConfig, active: false } }), 0);
  assert.equal(getWaterloggedPenalty({ lat: 24, lon: 90.36 }, routingConfig), 0);
});

test('UCS avoids the waterlogged node when its dynamic penalty is active', () => {
  const graph = {
    nodes: {
      start: { lat: 23.8, lon: 90.36 },
      wet: { lat: 23.801, lon: 90.36 },
      dry: { lat: 23.8, lon: 90.361 },
      goal: { lat: 23.802, lon: 90.36 }
    },
    adjacency: {
      start: [{ nodeId: 'wet', baseWeight: 1 }, { nodeId: 'dry', baseWeight: 1 }],
      wet: [{ nodeId: 'goal', baseWeight: 1 }],
      dry: [{ nodeId: 'goal', baseWeight: 1 }],
      goal: []
    }
  };
  const baseConfig = { hourOfDay: 12, trafficWeight: 1, waterlogWeight: 1 };
  const ordinaryRoute = ucs(graph, 'start', 'goal', baseConfig);
  const waterloggedRoute = ucs(graph, 'start', 'goal', {
    ...baseConfig,
    waterlogConfig: { active: true, centerLat: graph.nodes.wet.lat, centerLng: graph.nodes.wet.lon, radius: 100, intensity: 5 }
  });
  assert.deepEqual(ordinaryRoute.path, ['start', 'wet', 'goal']);
  assert.deepEqual(waterloggedRoute.path, ['start', 'dry', 'goal']);
});