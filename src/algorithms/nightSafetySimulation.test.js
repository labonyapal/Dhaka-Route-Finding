import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { runAStar } from './astar.js';
import { runBFS } from './bfs.js';
import { runDFS } from './dfs.js';
import { selectRandomNightRiskyEdges } from './nightSafetySimulation.js';
import { runGreedyBFS } from './greedyBFS.js';
import { getEdgeKey } from './graphAdapter.js';
import { runIDS } from './ids.js';
import {
  calculateRouteCost,
  calculateTraversalCost,
  getNightSafetyMultiplier
} from './routingCosts.js';
import { runUCS } from './ucs.js';

const algorithmRunners = [
  (graph, start, goal) => runBFS(graph, start, goal),
  (graph, start, goal) => runDFS(graph, start, goal),
  (graph, start, goal) => runIDS(graph, start, goal),
  (graph, start, goal, config) => runGreedyBFS(graph, start, goal, config),
  (graph, start, goal, config) => runUCS(graph, start, goal, config),
  (graph, start, goal, config) => runAStar(graph, start, goal, config)
];

function makeGraph() {
  const nodes = {
    S: { id: 'S', lat: 23.8, lon: 90.4 },
    A: { id: 'A', lat: 23.801, lon: 90.4 },
    G: { id: 'G', lat: 23.802, lon: 90.4 },
    B: { id: 'B', lat: 23.803, lon: 90.4 },
    X: { id: 'X', lat: 23.804, lon: 90.4, isBlocked: true },
    Y: { id: 'Y', lat: 23.805, lon: 90.4 },
    Invalid: { id: 'Invalid', lat: 100, lon: 90.4 }
  };
  const adjacency = Object.fromEntries(Object.keys(nodes).map((id) => [id, []]));
  const connect = (from, to, { blocked = false, baseWeight = 100 } = {}) => {
    adjacency[from].push({ nodeId: to, blocked, baseWeight });
    adjacency[to].push({ nodeId: from, blocked, baseWeight });
  };

  connect('S', 'A');
  connect('A', 'G');
  connect('G', 'B');
  connect('S', 'X');
  connect('Y', 'Invalid');
  connect('S', 'G', { blocked: true });
  adjacency.S.push({ nodeId: 'missing', blocked: false, baseWeight: 100 });
  adjacency.S.push({ nodeId: 'B', blocked: false, baseWeight: 0 });
  adjacency.S.push({ nodeId: 'S', blocked: false, baseWeight: 100 });
  return { nodes, adjacency };
}

function makeLinearGraph() {
  const nodes = {
    S: { id: 'S', lat: 23.8, lon: 90.4 },
    A: { id: 'A', lat: 23.801, lon: 90.4 },
    G: { id: 'G', lat: 23.802, lon: 90.4 }
  };
  const adjacency = {
    S: [{ nodeId: 'A', blocked: false, baseWeight: 100 }],
    A: [
      { nodeId: 'S', blocked: false, baseWeight: 100 },
      { nodeId: 'G', blocked: false, baseWeight: 100 }
    ],
    G: [{ nodeId: 'A', blocked: false, baseWeight: 100 }]
  };
  return { nodes, adjacency };
}

function makeNeighborhoodGraph() {
  const nodes = {
    S: { id: 'S', lat: 23.8, lon: 90.4 },
    G: { id: 'G', lat: 23.8, lon: 90.5 }
  };
  const adjacency = { S: [], G: [] };
  const connect = (from, to) => {
    adjacency[from].push({ nodeId: to, blocked: false, baseWeight: 100 });
    adjacency[to].push({ nodeId: from, blocked: false, baseWeight: 100 });
  };

  for (const root of ['S', 'G']) {
    let previous = root;
    for (let depth = 1; depth <= 8; depth += 1) {
      const current = `${root}${depth}`;
      nodes[current] = { id: current, lat: 23.8, lon: 90.4 + depth * 0.001 };
      adjacency[current] = [];
      connect(previous, current);
      previous = current;
    }
  }

  return { nodes, adjacency };
}

const baseRoutingConfig = {
  hourOfDay: 22,
  trafficWeight: 0,
  waterlogWeight: 0,
  junctionWeight: 0,
  nightSafetyEnabled: true,
  nightSafetyWeight: 0.5
};

test('selects the requested number of unique physical roads, treating reverse entries as one', () => {
  const graph = makeGraph();
  const selected = selectRandomNightRiskyEdges(graph, 'S', 'G', 10, () => 0.5);

  assert.equal(selected.size, 3);
  assert.equal(new Set(selected).size, selected.size);
  assert.ok(selected.has(getEdgeKey('S', 'A')));
  assert.ok(selected.has(getEdgeKey('A', 'G')));
  assert.ok(selected.has(getEdgeKey('G', 'B')));
});

test('excludes permanently blocked and temporarily blocked physical roads', () => {
  const sourceGraph = makeGraph();
  const graph = {
    ...sourceGraph,
    blockedEdges: new Set([getEdgeKey('S', 'A')])
  };
  const selected = selectRandomNightRiskyEdges(graph, 'S', 'G', 20, () => 0);

  assert.equal(selected.has(getEdgeKey('S', 'A')), false);
  assert.equal(selected.has(getEdgeKey('S', 'G')), false);
});

test('excludes invalid edges, missing nodes, and edges connected to blocked nodes', () => {
  const selected = selectRandomNightRiskyEdges(makeGraph(), 'S', 'G', 20, () => 0);

  assert.equal(selected.has(getEdgeKey('S', 'X')), false);
  assert.equal(selected.has(getEdgeKey('Y', 'Invalid')), false);
  assert.equal(selected.has(getEdgeKey('S', 'missing')), false);
  assert.equal(selected.has(getEdgeKey('S', 'B')), false);
  assert.equal(selected.has(getEdgeKey('S', 'S')), false);
});

test('handles zero, invalid, excessive counts and does not mutate the source graph', () => {
  const graph = makeGraph();
  const original = structuredClone(graph);

  assert.deepEqual(selectRandomNightRiskyEdges(graph, 'S', 'G', 0), new Set());
  assert.deepEqual(selectRandomNightRiskyEdges(graph, 'S', 'G', -4), new Set());
  assert.deepEqual(selectRandomNightRiskyEdges(graph, 'S', 'G', Number.NaN), new Set());
  assert.equal(selectRandomNightRiskyEdges(graph, 'S', 'G', 1000, () => 0.5).size, 3);
  assert.deepEqual(graph, original);
});

test('selects eligible roads through level 7 from both Start and Goal, but not level 8', () => {
  const graph = makeNeighborhoodGraph();
  const selected = selectRandomNightRiskyEdges(graph, 'S', 'G', 100, () => 0);

  assert.ok(selected.has(getEdgeKey('S6', 'S7')));
  assert.ok(selected.has(getEdgeKey('G6', 'G7')));
  assert.equal(selected.has(getEdgeKey('S7', 'S8')), false);
  assert.equal(selected.has(getEdgeKey('G7', 'G8')), false);
  assert.equal(selected.size, 14);
});

test('does not mutate the source graph while selecting neighborhood roads', () => {
  const graph = makeNeighborhoodGraph();
  const original = structuredClone(graph);

  selectRandomNightRiskyEdges(graph, 'S', 'G', 5, () => 0);

  assert.deepEqual(graph, original);
});

test('uses the 22:00–06:00 window with the correct inclusive/exclusive boundaries', () => {
  const graph = makeLinearGraph();
  const selected = new Set([getEdgeKey('S', 'A')]);
  const from = graph.nodes.S;
  const to = graph.nodes.A;
  const normalCost = calculateTraversalCost(from, to, {
    ...baseRoutingConfig,
    hourOfDay: 12,
    nightRiskyEdges: selected
  }, graph);

  for (const hourOfDay of [22, 0, 5]) {
    const config = { ...baseRoutingConfig, hourOfDay, nightRiskyEdges: selected };
    assert.equal(getNightSafetyMultiplier(from, to, config), 1.5);
    assert.equal(calculateTraversalCost(from, to, config, graph), normalCost * 1.5);
  }

  for (const hourOfDay of [6, 12]) {
    const config = { ...baseRoutingConfig, hourOfDay, nightRiskyEdges: selected };
    assert.equal(getNightSafetyMultiplier(from, to, config), 1);
    assert.equal(calculateTraversalCost(from, to, config, graph), normalCost);
  }
});

test('applies no safety penalty to unselected roads or when the feature is disabled', () => {
  const graph = makeLinearGraph();
  const config = {
    ...baseRoutingConfig,
    nightRiskyEdges: new Set([getEdgeKey('A', 'G')])
  };
  const selectedCost = calculateTraversalCost(graph.nodes.A, graph.nodes.G, config, graph);
  const unselectedCost = calculateTraversalCost(graph.nodes.S, graph.nodes.A, config, graph);
  const normalCost = calculateTraversalCost(
    graph.nodes.A,
    graph.nodes.G,
    { ...config, hourOfDay: 12 },
    graph
  );
  const disabledCost = calculateTraversalCost(
    graph.nodes.A,
    graph.nodes.G,
    { ...config, nightSafetyEnabled: false },
    graph
  );

  assert.ok(selectedCost > unselectedCost);
  assert.equal(disabledCost, normalCost);
});

test('all six algorithms traverse night-risky roads while blocked roads remain untraversable', () => {
  const sourceGraph = makeLinearGraph();
  const nightRiskyEdges = new Set([getEdgeKey('S', 'A')]);
  const config = { ...baseRoutingConfig, nightRiskyEdges };
  for (const run of algorithmRunners) {
    const result = run(sourceGraph, 'S', 'G', config);
    assert.equal(result.found, true);
    assert.deepEqual(result.path, ['S', 'A', 'G']);
    assert.notEqual(calculateRouteCost(result.path, sourceGraph, config), null);
  }

  const blockedGraph = {
    ...sourceGraph,
    blockedEdges: new Set([getEdgeKey('S', 'A')])
  };
  for (const run of algorithmRunners) {
    const result = run(blockedGraph, 'S', 'G', config);
    assert.equal(result.found, false);
    assert.deepEqual(result.path, []);
  }
});

test('renders risky roads yellow while blocked red styling has priority', () => {
  const mapSource = readFileSync(new URL('../modules/InteractiveMap.jsx', import.meta.url), 'utf8');
  const styleSource = readFileSync(new URL('../index.css', import.meta.url), 'utf8');

  assert.match(
    mapSource,
    /color:\s*isBlocked\s*\?\s*'#ef4444'\s*:\s*isNightRisky\s*\?\s*'#facc15'/
  );
  assert.match(styleSource, /\.legend-night-risk\s*\{[^}]*border-top:\s*3px dashed #facc15;/s);
});

test('UCS and A* costs match route-cost validation without double-counting safety', () => {
  const graph = makeLinearGraph();
  const config = {
    ...baseRoutingConfig,
    nightRiskyEdges: new Set([getEdgeKey('S', 'A'), getEdgeKey('A', 'G')])
  };

  for (const run of [runUCS, runAStar]) {
    const result = run(graph, 'S', 'G', config);
    const recalculatedCost = calculateRouteCost(result.path, graph, config);
    assert.equal(result.found, true);
    assert.ok(Math.abs(result.totalCost - recalculatedCost) <= 1e-8 * Math.max(1, recalculatedCost));
  }
});
