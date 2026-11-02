import { canTraverseEdge, hasBlockedEndpoint, normalizeSearchGraph } from './graphAdapter';

export function runBFS(graph, startNodeId, goalNodeId) {
    const searchGraph = normalizeSearchGraph(graph);
    if (!searchGraph[startNodeId] || !searchGraph[goalNodeId] || hasBlockedEndpoint(searchGraph, startNodeId, goalNodeId)) {
        return { path: [], visitedSequence: [] };
    }

    const queue = [startNodeId];
    const visitedNodes = new Set([startNodeId]);
    const tracebackMap = { [startNodeId]: null };
    const searchSequence = [];

    while (queue.length > 0) {
        const currentNode = queue.shift();
        searchSequence.push(currentNode);

        if (currentNode === goalNodeId) break;

        const neighbors = searchGraph[currentNode]?.neighbors || [];
        for (const edge of neighbors) {
            const nextNode = edge.nodeId;
            if (!canTraverseEdge(searchGraph, edge)) continue;
            if (!visitedNodes.has(nextNode)) {
                visitedNodes.add(nextNode);
                tracebackMap[nextNode] = currentNode;
                queue.push(nextNode);
            }
        }
    }

    return {
        path: reconstructPath(tracebackMap, goalNodeId),
        visitedSequence: searchSequence
    };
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

// At the bottom of src/algorithms/bfs.js
export { runBFS as bfs };