import { canTraverseEdge, hasBlockedEndpoint, normalizeSearchGraph } from './graphAdapter';

export function runDFS(graph, startNodeId, goalNodeId) {
    const searchGraph = normalizeSearchGraph(graph);
    if (!searchGraph[startNodeId] || !searchGraph[goalNodeId] || hasBlockedEndpoint(searchGraph, startNodeId, goalNodeId)) {
        return { path: [], visitedSequence: [] };
    }

    const stack = [startNodeId];
    const visitedNodes = new Set();
    const tracebackMap = { [startNodeId]: null };
    const searchSequence = [];

    while (stack.length > 0) {
        const currentNode = stack.pop();

        if (!visitedNodes.has(currentNode)) {
            visitedNodes.add(currentNode);
            searchSequence.push(currentNode);

            if (currentNode === goalNodeId) break;

            const neighbors = searchGraph[currentNode]?.neighbors || [];
            // Iterate in reverse to maintain standard directional stacking order
            for (let i = neighbors.length - 1; i >= 0; i--) {
                const nextNode = neighbors[i].nodeId;
                if (!canTraverseEdge(searchGraph, neighbors[i])) continue;
                if (!visitedNodes.has(nextNode)) {
                    tracebackMap[nextNode] = currentNode;
                    stack.push(nextNode);
                }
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

// At the bottom of src/algorithms/dfs.js
export { runDFS as dfs };