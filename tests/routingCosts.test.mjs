import assert from 'node:assert/strict';
import test from 'node:test';
import { astar } from '../src/algorithms/astar.js';
import { bfs } from '../src/algorithms/bfs.js';
import { dfs } from '../src/algorithms/dfs.js';
import { greedyBFS } from '../src/algorithms/greedyBFS.js';
import { ids } from '../src/algorithms/ids.js';
import { ucs } from '../src/algorithms/ucs.js';
import {
  calculateHeuristic,
  calculateRouteCost,
  calculateTraversalCost,
  getTrafficIntensity,
  getWaterloggedPenalty,
  haversineDistance,
  junctionPenalty
} from '../src/algorithms/routingCosts.js';

function enumerateSimpleRouteCosts(graph, currentId, goalId, routingConfig, path = [currentId], costs = []) {
  if (currentId === goalId) {
    const cost = calculateRouteCost(path, graph, routingConfig);
    if (cost !== null) costs.push(cost);
    return costs;
  }
  for (const edge of graph.adjacency[currentId] ?? []) {
    if (edge.blocked || graph.nodes[edge.nodeId]?.isBlocked || path.includes(edge.nodeId)) continue;
    enumerateSimpleRouteCosts(graph, edge.nodeId, goalId, routingConfig, [...path, edge.nodeId], costs);
  }
  return costs;
}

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
  const multiplier = 1 + ((1.5 * 2 + waterPenalty) * 0.01);
  assert.equal(getWaterloggedPenalty(toNode, routingConfig), waterPenalty);
  assert.equal(calculateTraversalCost(fromNode, toNode, routingConfig), multiplier * distance);
  assert.equal(calculateHeuristic(toNode, fromNode, routingConfig), multiplier * distance);
  assert.equal(calculateTraversalCost(fromNode, toNode, { trafficWeight: 0 }), distance);
  assert.equal(getWaterloggedPenalty(toNode, { ...routingConfig, waterlogConfig: { ...routingConfig.waterlogConfig, active: false } }), 0);
  assert.equal(getWaterloggedPenalty({ lat: 24, lon: 90.36 }, routingConfig), 0);
});

test('junctions count distinct incoming and outgoing neighbors', () => {
  const graph = {
    nodes: {
      hub: { id: 'hub', lat: 23.8, lon: 90.36 },
      north: { id: 'north', lat: 23.801, lon: 90.36 },
      east: { id: 'east', lat: 23.8, lon: 90.361 },
      south: { id: 'south', lat: 23.799, lon: 90.36 },
      west: { id: 'west', lat: 23.8, lon: 90.359 },
      three: { id: 'three', lat: 23.81, lon: 90.36 },
      one: { id: 'one', lat: 23.811, lon: 90.36 },
      two: { id: 'two', lat: 23.81, lon: 90.361 },
      incoming: { id: 'incoming', lat: 23.809, lon: 90.36 }
    },
    adjacency: {
      hub: [{ nodeId: 'north' }, { nodeId: 'east' }, { nodeId: 'north' }],
      south: [{ nodeId: 'hub' }],
      west: [{ nodeId: 'hub' }],
      three: [{ nodeId: 'one' }, { nodeId: 'two' }],
      incoming: [{ nodeId: 'three' }],
      north: [{ nodeId: 'hub' }],
      east: [],
      one: [],
      two: []
    }
  };
  assert.equal(junctionPenalty(graph.nodes.hub, graph, { junctionWeight: 7 }), 7);
  assert.equal(junctionPenalty(graph.nodes.three, graph, { junctionWeight: 7 }), 0);
  assert.equal(junctionPenalty(graph.nodes.hub, graph, { junctionWeight: 0 }), 0);
});

test('junction weight is additive, can be counted once per path, and defaults to zero', () => {
  const graph = {
    nodes: {
      start: { id: 'start', lat: 23.8, lon: 90.36 },
      hub: { id: 'hub', lat: 23.801, lon: 90.36 },
      goal: { id: 'goal', lat: 23.802, lon: 90.36 },
      north: { id: 'north', lat: 23.801, lon: 90.361 },
      east: { id: 'east', lat: 23.802, lon: 90.361 },
      west: { id: 'west', lat: 23.8, lon: 90.361 }
    },
    adjacency: {
      start: [{ nodeId: 'hub' }],
      hub: [{ nodeId: 'start' }, { nodeId: 'goal' }, { nodeId: 'north' }, { nodeId: 'east' }, { nodeId: 'west' }],
      goal: [{ nodeId: 'hub' }],
      north: [{ nodeId: 'hub' }],
      east: [{ nodeId: 'hub' }],
      west: [{ nodeId: 'hub' }]
    }
  };
  const start = graph.nodes.start;
  const hub = graph.nodes.hub;
  const configWithoutJunctionWeight = { hourOfDay: 12, trafficWeight: 1 };
  const configWithJunctionWeight = { ...configWithoutJunctionWeight, junctionWeight: 10 };
  const distance = haversineDistance(start, hub);
  const oldScaledBaseCost = calculateTraversalCost(start, hub, configWithoutJunctionWeight, graph);
  const addedJunctionCost = calculateTraversalCost(start, hub, configWithJunctionWeight, graph);
  assert.equal(oldScaledBaseCost, 1.01 * distance);
  assert.equal(addedJunctionCost, oldScaledBaseCost + 10);

  const counted = new Set(['start']);
  const firstArrival = calculateTraversalCost(start, hub, configWithJunctionWeight, graph, counted);
  const repeatedArrival = calculateTraversalCost(start, hub, configWithJunctionWeight, graph, counted);
  assert.equal(firstArrival - repeatedArrival, 10);
  assert.equal(counted.has('start'), true);

  const loopRoute = ['start', 'hub', 'north', 'hub', 'goal'];
  const loopCost = calculateRouteCost(loopRoute, graph, configWithJunctionWeight);
  const expectedLoopCost = loopRoute.slice(1).reduce((sum, nodeId, index) => {
    return sum + haversineDistance(graph.nodes[loopRoute[index]], graph.nodes[nodeId]) * 1.01
      + (nodeId === 'hub' && index === 0 ? 10 : 0);
  }, 0);
  assert.equal(loopCost, expectedLoopCost);
});

test('alternative routes sharing a junction get independent route-local charges', () => {
  const graph = {
    nodes: {
      start: { id: 'start', lat: 23.8, lon: 90.36 },
      left: { id: 'left', lat: 23.801, lon: 90.359 },
      right: { id: 'right', lat: 23.801, lon: 90.361 },
      hub: { id: 'hub', lat: 23.802, lon: 90.36 },
      goal: { id: 'goal', lat: 23.803, lon: 90.36 },
      spur1: { id: 'spur1', lat: 23.802, lon: 90.361 },
      spur2: { id: 'spur2', lat: 23.802, lon: 90.359 }
    },
    adjacency: {
      start: [{ nodeId: 'left', baseWeight: 1 }, { nodeId: 'right', baseWeight: 1 }],
      left: [{ nodeId: 'hub', baseWeight: 1 }],
      right: [{ nodeId: 'hub', baseWeight: 1 }],
      hub: [{ nodeId: 'goal', baseWeight: 1 }, { nodeId: 'spur1', baseWeight: 1 }, { nodeId: 'spur2', baseWeight: 1 }],
      goal: [],
      spur1: [{ nodeId: 'hub', baseWeight: 1 }],
      spur2: [{ nodeId: 'hub', baseWeight: 1 }]
    }
  };
  const config = { hourOfDay: 12, trafficWeight: 0, junctionWeight: 25 };
  const leftPath = ['start', 'left', 'hub', 'goal'];
  const rightPath = ['start', 'right', 'hub', 'goal'];
  for (const path of [leftPath, rightPath]) {
    const distanceCost = path.slice(1).reduce((sum, nodeId, index) => (
      sum + haversineDistance(graph.nodes[path[index]], graph.nodes[nodeId])
    ), 0);
    assert.equal(calculateRouteCost(path, graph, config), distanceCost + 25);
  }
  const referenceCosts = enumerateSimpleRouteCosts(graph, 'start', 'goal', config);
  assert.equal(ucs(graph, 'start', 'goal', config).totalCost, Math.min(...referenceCosts));
  assert.equal(astar(graph, 'start', 'goal', config).totalCost, Math.min(...referenceCosts));
});

test('UCS and A* match exhaustive simple-route costs with junction costs', () => {
  const graph = {
    nodes: {
      start: { id: 'start', lat: 23.8, lon: 90.36 },
      hub: { id: 'hub', lat: 23.801, lon: 90.36 },
      goal: { id: 'goal', lat: 23.802, lon: 90.36 },
      alternate: { id: 'alternate', lat: 23.8, lon: 90.361 },
      spur1: { id: 'spur1', lat: 23.801, lon: 90.361 },
      spur2: { id: 'spur2', lat: 23.802, lon: 90.361 }
    },
    adjacency: {
      start: [{ nodeId: 'hub', baseWeight: 1 }, { nodeId: 'alternate', baseWeight: 1 }],
      hub: [{ nodeId: 'start', baseWeight: 1 }, { nodeId: 'goal', baseWeight: 1 }, { nodeId: 'spur1', baseWeight: 1 }, { nodeId: 'spur2', baseWeight: 1 }],
      goal: [{ nodeId: 'hub', baseWeight: 1 }, { nodeId: 'alternate', baseWeight: 1 }],
      alternate: [{ nodeId: 'start', baseWeight: 1 }, { nodeId: 'goal', baseWeight: 1 }],
      spur1: [{ nodeId: 'hub', baseWeight: 1 }],
      spur2: [{ nodeId: 'hub', baseWeight: 1 }]
    }
  };
  const config = {
    hourOfDay: 12,
    trafficWeight: 1,
    junctionWeight: 500,
    waterlogWeight: 1,
    waterlogConfig: { active: true, centerLat: 23.801, centerLng: 90.36, radius: 150, intensity: 1 }
  };
  const junctionFreeConfig = {
    ...config,
    junctionWeight: 0,
    waterlogConfig: { active: false, centerLat: 23.801, centerLng: 90.36, radius: 150, intensity: 1 }
  };
  const junctionAwareConfig = {
    ...junctionFreeConfig,
    junctionWeight: 500
  };
  const junctionFreeUcs = ucs(graph, 'start', 'goal', junctionFreeConfig);
  const junctionAwareUcs = ucs(graph, 'start', 'goal', junctionAwareConfig);
  assert.ok(junctionFreeUcs.path.includes('hub'));
  assert.ok(!junctionAwareUcs.path.includes('hub'));

  const weightedUcs = ucs(graph, 'start', 'goal', config);
  const weightedAStar = astar(graph, 'start', 'goal', config);
  const referenceCosts = enumerateSimpleRouteCosts(graph, 'start', 'goal', config);
  assert.ok(referenceCosts.length > 0);
  assert.equal(weightedUcs.totalCost, Math.min(...referenceCosts));
  assert.equal(weightedAStar.totalCost, Math.min(...referenceCosts));
  assert.deepEqual(weightedAStar.path, weightedUcs.path);
  assert.equal(weightedAStar.totalCost, weightedUcs.totalCost);
  assert.ok(!weightedUcs.path.includes('hub'));
  assert.ok(calculateHeuristic(graph.nodes.hub, graph.nodes.goal, config, { includeWaterlogging: false })
    <= haversineDistance(graph.nodes.hub, graph.nodes.goal) * 1.01);
});

test('all six search algorithms still execute on a simple directed graph', () => {
  const graph = {
    nodes: {
      start: { id: 'start', lat: 23.8, lon: 90.36 },
      middle: { id: 'middle', lat: 23.801, lon: 90.36 },
      goal: { id: 'goal', lat: 23.802, lon: 90.36 }
    },
    adjacency: {
      start: [{ nodeId: 'middle', baseWeight: 1 }],
      middle: [{ nodeId: 'goal', baseWeight: 1 }],
      goal: []
    }
  };
  const config = { hourOfDay: 12, trafficWeight: 1, junctionWeight: 0 };
  for (const algorithm of [bfs, dfs, ids, ucs, greedyBFS, astar]) {
    const result = algorithm === ids
      ? algorithm(graph, 'start', 'goal')
      : algorithm(graph, 'start', 'goal', config);
    assert.deepEqual(result.path, ['start', 'middle', 'goal']);
    assert.equal(result.found, true);
    assert.ok(calculateRouteCost(result.path, graph, config) > 0);
  }
});

test('unreachable routes and invalid costs are explicitly rejected', () => {
  const graph = {
    nodes: {
      start: { id: 'start', lat: 23.8, lon: 90.36 },
      goal: { id: 'goal', lat: 23.801, lon: 90.36 },
      malformed: { id: 'malformed', lat: NaN, lon: 90.36 }
    },
    adjacency: {
      start: [],
      goal: [],
      malformed: [{ nodeId: 'goal', baseWeight: 1 }]
    }
  };
  const config = { hourOfDay: 12, trafficWeight: 0, junctionWeight: 0 };
  for (const algorithm of [bfs, dfs, ids, ucs, greedyBFS, astar]) {
    const result = algorithm === ids
      ? algorithm(graph, 'start', 'goal')
      : algorithm(graph, 'start', 'goal', config);
    assert.equal(result.found, false);
    assert.deepEqual(result.path, []);
    assert.notEqual(result.totalCost, Infinity);
  }
  assert.equal(calculateRouteCost(['start', 'goal'], graph, config), null);
  assert.equal(calculateRouteCost(['malformed', 'goal'], graph, config), null);
  assert.ok(Number.isNaN(haversineDistance(graph.nodes.malformed, graph.nodes.goal)));
  assert.ok(!Number.isFinite(ucs(graph, 'malformed', 'goal', config).totalCost));

  const coincidentGraph = {
    nodes: {
      first: { id: 'first', lat: 23.8, lon: 90.36 },
      second: { id: 'second', lat: 23.8, lon: 90.36 }
    },
    adjacency: { first: [{ nodeId: 'second' }], second: [] }
  };
  assert.equal(calculateRouteCost(['first', 'second'], coincidentGraph, config), null);
});

test('all algorithms preserve a valid zero-edge start-equals-goal route', () => {
  const graph = {
    nodes: { start: { id: 'start', lat: 23.8, lon: 90.36 } },
    adjacency: { start: [] }
  };
  for (const algorithm of [bfs, dfs, ids, ucs, greedyBFS, astar]) {
    const result = algorithm === ids
      ? algorithm(graph, 'start', 'start')
      : algorithm(graph, 'start', 'start', { trafficWeight: 0, junctionWeight: 0 });
    assert.equal(result.found, true);
    assert.deepEqual(result.path, ['start']);
    if (Object.hasOwn(result, 'totalCost')) assert.equal(result.totalCost, 0);
    assert.equal(calculateRouteCost(result.path, graph), 0);
  }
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