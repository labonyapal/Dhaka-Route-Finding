import { canTraverseEdge, hasBlockedEndpoint, normalizeSearchGraph } from './graphAdapter';

export function runIDS(graph, startNodeId, goalNodeId, maxDepthLimit = 50) {
    const searchGraph = normalizeSearchGraph(graph);
    if (!searchGraph[startNodeId] || !searchGraph[goalNodeId] || hasBlockedEndpoint(searchGraph, startNodeId, goalNodeId)) {
        return { path: [], visitedSequence: [] };
    }

    let searchSequence = [];

    for (let depth = 0; depth <= maxDepthLimit; depth++) {
        const visitedNodes = new Set();
        const tracebackMap = { [startNodeId]: null };
        const result = depthLimitedSearch(searchGraph, startNodeId, goalNodeId, depth, visitedNodes, tracebackMap, searchSequence);
        
        if (result.found) {
            return {
                path: reconstructPath(tracebackMap, goalNodeId),
                visitedSequence: searchSequence
            };
        }
    }

    return { path: [], visitedSequence: searchSequence };
}

function depthLimitedSearch(graph, currentNode, goalNodeId, limit, visitedNodes, tracebackMap, searchSequence) {
    searchSequence.push(currentNode);
    if (currentNode === goalNodeId) return { found: true };
    if (limit <= 0) return { found: false };

    visitedNodes.add(currentNode);
    const neighbors = graph[currentNode]?.neighbors || [];

    for (const edge of neighbors) {
        const nextNode = edge.nodeId;
        if (!canTraverseEdge(graph, edge)) continue;
        if (!visitedNodes.has(nextNode)) {
            tracebackMap[nextNode] = currentNode;
            const res = depthLimitedSearch(graph, nextNode, goalNodeId, limit - 1, visitedNodes, tracebackMap, searchSequence);
            if (res.found) return { found: true };
        }
    }

    visitedNodes.delete(currentNode);
    return { found: false };
}

function reconstructPath(tracebackMap, goalId) {
    const pathList = [];
    let curr = goalId;
    while (curr !== null && tracebackMap[curr] !== undefined) {
        pathList.unshift(curr);
        curr = tracebackMap[curr];
    }
    return pathList.length > 1 ? pathList : [];
}

// At the bottom of src/algorithms/ids.js
export { runIDS as ids };