import test from 'node:test';
import assert from 'node:assert/strict';

import { runAStar } from './astar.js';
import { runBFS } from './bfs.js';
import { runDFS } from './dfs.js';
import { selectRandomBlockedEdges } from './edgeBlockSimulation.js';
import { runGreedyBFS } from './greedyBFS.js';
import { getEdgeKey, normalizeSearchGraph } from './graphAdapter.js';
import { runIDS } from './ids.js';
import { calculateRouteCost, calculateTraversalCost } from './routingCosts.js';
import { runUCS } from './ucs.js';

const algorithmRunners = [
  (graph, start, goal) => runBFS(graph, start, goal),
  (graph, start, goal) => runDFS(graph, start, goal),
  (graph, start, goal) => runIDS(graph, start, goal),
  (graph, start, goal) => runUCS(graph, start, goal),
  (graph, start, goal) => runGreedyBFS(graph, start, goal),
  (graph, start, goal) => runAStar(graph, start, goal)
];

function makeGraph() {
  const nodes = {
    S: { id: 'S', lat: 23.8, lon: 90.4 },
    A: { id: 'A', lat: 23.8002, lon: 90.4005 },
    B: { id: 'B', lat: 23.8007, lon: 90.4005 },
    G: { id: 'G', lat: 23.801, lon: 90.401 },
    C: { id: 'C', lat: 23.81, lon: 90.41 },
    D: { id: 'D', lat: 23.811, lon: 90.41 }
  };
  const adjacency = Object.fromEntries(Object.keys(nodes).map((id) => [id, []]));
  const connect = (from, to, { blocked = false, baseWeight = 100 } = {}) => {
    adjacency[from].push({ nodeId: to, blocked, baseWeight });
    adjacency[to].push({ nodeId: from, blocked, baseWeight });
  };

  connect('S', 'A');
  connect('A', 'G');
  connect('S', 'B');
  connect('B', 'G');
  connect('A', 'B', { blocked: true });
  connect('C', 'D');
  return { nodes, adjacency };
}

test('selects unique eligible roads in the endpoint corridor and ignores permanent blocks', () => {
  const graph = {
    nodes: {
      S: { id: 'S', lat: 23.8, lon: 90.4 },
      A: { id: 'A', lat: 23.8002, lon: 90.4005 },
      B: { id: 'B', lat: 23.8005, lon: 90.4007 },
      C: { id: 'C', lat: 23.8008, lon: 90.4009 },
      G: { id: 'G', lat: 23.801, lon: 90.401 },
      X: { id: 'X', lat: 23.81, lon: 90.41 },
      Y: { id: 'Y', lat: 23.811, lon: 90.41 }
    },
    adjacency: {
      S: [{ nodeId: 'A', blocked: false, baseWeight: 100 }],
      A: [
        { nodeId: 'S', blocked: false, baseWeight: 100 },
        { nodeId: 'B', blocked: false, baseWeight: 100 }
      ],
      B: [
        { nodeId: 'A', blocked: false, baseWeight: 100 },
        { nodeId: 'C', blocked: true, baseWeight: 100 }
      ],
      C: [
        { nodeId: 'B', blocked: false, baseWeight: 100 },
        { nodeId: 'G', blocked: false, baseWeight: 100 }
      ],
      G: [{ nodeId: 'C', blocked: false, baseWeight: 100 }],
      X: [{ nodeId: 'Y', blocked: false, baseWeight: 100 }],
      Y: [{ nodeId: 'X', blocked: false, baseWeight: 100 }]
    }
  };
  const selected = selectRandomBlockedEdges(graph, 'S', 'G', 10, () => 0.5);

  assert.equal(selected.size, 1);
  assert.ok(selected.has(getEdgeKey('A', 'B')));
  assert.ok(selected.has(getEdgeKey('B', 'C')) === false);
  assert.ok(selected.has(getEdgeKey('X', 'Y')) === false);
  assert.equal(new Set(selected).size, selected.size);
});

test('limits selection to the requested count and supports zero, one, five, and ten roads', () => {
  const nodes = {};
  const adjacency = {};
  for (let index = 0; index <= 12; index += 1) {
    const id = `N${index}`;
    nodes[id] = { id, lat: 23.8 + (index * 0.0001), lon: 90.4 };
    adjacency[id] = [];
  }
  for (let index = 0; index < 12; index += 1) {
    const from = `N${index}`;
    const to = `N${index + 1}`;
    adjacency[from].push({ nodeId: to, blocked: false, baseWeight: 100 });
    adjacency[to].push({ nodeId: from, blocked: false, baseWeight: 100 });
  }
  const graph = { nodes, adjacency };

  for (const count of [1, 5, 10]) {
    const selected = selectRandomBlockedEdges(graph, 'N0', 'N12', count, () => 0.5);
    assert.equal(selected.size, count);
    assert.equal(new Set(selected).size, count);
    assert.deepEqual(selected, selectRandomBlockedEdges(graph, 'N0', 'N12', count, () => 0.5));
  }
  assert.equal(selectRandomBlockedEdges(graph, 'N0', 'N12', 0).size, 0);
});

test('returns no blocks when the corridor has no eligible roads or endpoints are identical', () => {
  const graph = makeGraph();
  assert.equal(selectRandomBlockedEdges(graph, 'S', 'G', 10).size, 0);
  assert.equal(selectRandomBlockedEdges(graph, 'S', 'S', 10).size, 0);
});

test('all six algorithms skip both directions of temporary blocks and find an alternative', () => {
  const sourceGraph = makeGraph();
  const blockedEdges = new Set([getEdgeKey('S', 'A')]);
  const graph = { ...sourceGraph, blockedEdges };
  const normalized = normalizeSearchGraph(graph);

  assert.equal(normalized.S.neighbors.find((edge) => edge.nodeId === 'A').blocked, true);
  assert.equal(normalized.A.neighbors.find((edge) => edge.nodeId === 'S').blocked, true);
  assert.equal(calculateTraversalCost(normalized.S, normalized.A, {}, normalized), Infinity);
  assert.equal(calculateTraversalCost(normalized.A, normalized.S, {}, normalized), Infinity);
  assert.equal(calculateTraversalCost(normalized.A, normalized.B, {}, normalized), Infinity);
  assert.equal(sourceGraph.adjacency.S.find((edge) => edge.nodeId === 'A').blocked, false);

  for (const run of algorithmRunners) {
    const result = run(graph, 'S', 'G');
    assert.equal(result.found, true);
    assert.deepEqual(result.path, ['S', 'B', 'G']);
    const routeCost = calculateRouteCost(result.path, graph);
    assert.notEqual(routeCost, null);
    if (Object.hasOwn(result, 'totalCost')) {
      assert.ok(Math.abs(result.totalCost - routeCost) <= 1e-8 * Math.max(1, routeCost));
    }
  }
});

test('all six algorithms return explicit failure when every valid route is blocked', () => {
  const sourceGraph = makeGraph();
  const graph = {
    ...sourceGraph,
    blockedEdges: new Set([
      getEdgeKey('S', 'A'),
      getEdgeKey('A', 'G'),
      getEdgeKey('S', 'B'),
      getEdgeKey('B', 'G')
    ])
  };

  for (const run of algorithmRunners) {
    const result = run(graph, 'S', 'G');
    assert.equal(result.found, false);
    assert.deepEqual(result.path, []);
  }
});

test('route-cost validation rejects temporary blocks and preserves start-equals-goal behavior', () => {
  const sourceGraph = makeGraph();
  const graph = { ...sourceGraph, blockedEdges: new Set([getEdgeKey('S', 'A')]) };

  assert.equal(calculateRouteCost(['S', 'A', 'G'], graph), null);
  assert.equal(calculateRouteCost(['S'], graph), 0);
  assert.equal(sourceGraph.adjacency.S.find((edge) => edge.nodeId === 'A').blocked, false);
});
