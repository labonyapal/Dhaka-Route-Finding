export function getEdgeKey(fromId, toId) {
  return JSON.stringify([String(fromId), String(toId)].sort());
}

export function normalizeSearchGraph(inputGraph) {
  if (!inputGraph?.nodes || !inputGraph?.adjacency) return inputGraph;
  const blockedEdges = inputGraph.blockedEdges instanceof Set ? inputGraph.blockedEdges : null;

  const nodeEntries = inputGraph.nodes instanceof Map
    ? [...inputGraph.nodes.entries()]
    : Object.entries(inputGraph.nodes);
  const nodes = Object.fromEntries(nodeEntries.map(([rawId, node]) => {
    const nodeId = String(node.id ?? node.nodeId ?? rawId);
    const adjacency = inputGraph.adjacency instanceof Map
      ? inputGraph.adjacency.get(rawId) ?? inputGraph.adjacency.get(nodeId)
      : inputGraph.adjacency[rawId] ?? inputGraph.adjacency[nodeId];
    const neighbors = node.neighbors ?? adjacency ?? [];
    return [nodeId, {
      ...node,
      neighbors: blockedEdges?.size
        ? neighbors.map((edge) => ({
          ...edge,
          blocked: Boolean(edge.blocked)
            || (edge.nodeId != null && blockedEdges.has(getEdgeKey(nodeId, edge.nodeId)))
        }))
        : neighbors
    }];
  }));

  return nodes;
}

export function canTraverseEdge(graph, edge) {
  const destination = edge?.nodeId == null ? null : graph[String(edge.nodeId)];
  return Boolean(edge)
    && !edge.blocked
    && Boolean(destination)
    && !destination.isBlocked;
}

export function canTraverseWeightedEdge(graph, edge) {
  const destination = edge?.nodeId == null ? null : graph[String(edge.nodeId)];
  return canTraverseEdge(graph, edge)
    && Number.isFinite(destination.lat)
    && Number.isFinite(destination.lon)
    && Number.isFinite(edge.baseWeight)
    && edge.baseWeight > 0;
}

export function hasBlockedEndpoint(graph, startNodeId, goalNodeId) {
  return Boolean(graph[startNodeId]?.isBlocked || graph[goalNodeId]?.isBlocked);
}
