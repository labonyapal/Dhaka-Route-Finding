export function normalizeSearchGraph(inputGraph) {
  if (!inputGraph?.nodes || !inputGraph?.adjacency) return inputGraph;

  const nodeEntries = inputGraph.nodes instanceof Map
    ? [...inputGraph.nodes.entries()]
    : Object.entries(inputGraph.nodes);
  const nodes = Object.fromEntries(nodeEntries.map(([rawId, node]) => {
    const nodeId = String(node.id ?? node.nodeId ?? rawId);
    const adjacency = inputGraph.adjacency instanceof Map
      ? inputGraph.adjacency.get(rawId) ?? inputGraph.adjacency.get(nodeId)
      : inputGraph.adjacency[rawId] ?? inputGraph.adjacency[nodeId];
    return [nodeId, { ...node, neighbors: node.neighbors ?? adjacency ?? [] }];
  }));

  return nodes;
}

export function canTraverseEdge(graph, edge) {
  return Boolean(edge)
    && !edge.blocked
    && !graph[edge.nodeId]?.isBlocked;
}

export function canTraverseWeightedEdge(graph, edge) {
  return canTraverseEdge(graph, edge)
    && Number.isFinite(edge.baseWeight)
    && edge.baseWeight > 0;
}

export function hasBlockedEndpoint(graph, startNodeId, goalNodeId) {
  return Boolean(graph[startNodeId]?.isBlocked || graph[goalNodeId]?.isBlocked);
}
