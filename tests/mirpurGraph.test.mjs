import assert from 'node:assert/strict';
import test from 'node:test';
import { buildMirpurGraph } from '../scripts/generate-mirpur-graph.mjs';

const osmFixture = {
  elements: [
    { type: 'node', id: 1, lat: 23.8, lon: 90.36 },
    { type: 'node', id: 2, lat: 23.801, lon: 90.36, tags: { highway: 'traffic_signals' } },
    { type: 'node', id: 3, lat: 23.802, lon: 90.36 },
    { type: 'node', id: 4, lat: 23.801, lon: 90.361, tags: { barrier: 'bollard' } },
    { type: 'node', id: 5, lat: 23.802, lon: 90.361 },
    { type: 'node', id: 6, lat: 23.803, lon: 90.361 },
    { type: 'way', id: 101, nodes: [1, 2, 3], tags: { highway: 'residential', name: 'North Road' } },
    { type: 'way', id: 102, nodes: [2, 4, 5], tags: { highway: 'residential', oneway: 'yes' } },
    { type: 'way', id: 103, nodes: [3, 5], tags: { highway: 'construction', construction: 'residential' } },
    { type: 'way', id: 104, nodes: [5, 6], tags: { highway: 'service', access: 'restricted' } }
  ]
};

test('keeps every road vertex and maps valid weighted adjacency', () => {
  const graph = buildMirpurGraph(osmFixture);
  assert.equal(Object.keys(graph.nodes).length, 6);
  assert.equal(graph.nodes['osm-2'].isIntersection, true);
  assert.ok(graph.nodes['osm-1'].isDeadEnd);
  assert.ok(graph.nodes['osm-4'].isBlocked);
  assert.equal(graph.nodes['osm-4'].obstructionType, 'bollard');

  for (const [nodeId, edges] of Object.entries(graph.adjacency)) {
    for (const edge of edges) {
      assert.ok(graph.nodes[edge.nodeId], `${nodeId} points to a missing node`);
      assert.ok(Number.isFinite(edge.baseWeight) && edge.baseWeight > 0);
    }
  }
});

test('preserves one-way direction and represents construction as blocked', () => {
  const graph = buildMirpurGraph(osmFixture);
  assert.equal(graph.adjacency['osm-2'].some((edge) => edge.nodeId === 'osm-4'), true);
  assert.equal(graph.adjacency['osm-4'].some((edge) => edge.nodeId === 'osm-2'), false);
  assert.equal(graph.adjacency['osm-3'].find((edge) => edge.nodeId === 'osm-5').blocked, true);
  assert.equal(graph.adjacency['osm-5'].find((edge) => edge.nodeId === 'osm-6').obstructionType, 'access');
});
