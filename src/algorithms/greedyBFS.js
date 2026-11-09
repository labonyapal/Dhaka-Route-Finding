import { CustomMinHeap } from './minHeap.js';
import { canTraverseEdge, hasBlockedEndpoint, normalizeSearchGraph } from './graphAdapter.js';
import { calculateHeuristic, getNightSafetyCost, junctionPenalty } from './routingCosts.js';

export function runGreedyBFS(graph, startNodeId, goalNodeId, routingConfig = {}) {
    const searchGraph = normalizeSearchGraph(graph);
    if (!searchGraph[startNodeId] || !searchGraph[goalNodeId] || hasBlockedEndpoint(searchGraph, startNodeId, goalNodeId)) {
        return { path: [], visitedSequence: [], found: false };
    }
    if (startNodeId === goalNodeId) {
        return { path: [startNodeId], visitedSequence: [startNodeId], found: true };
    }

    const frontier = new CustomMinHeap();
    const visitedNodes = new Set();
    const tracebackMap = { [startNodeId]: null };
    const searchSequence = [];

    frontier.insert({ id: startNodeId, priority: calculateHeuristic(searchGraph[startNodeId], searchGraph[goalNodeId], routingConfig) });

    while (!frontier.isEmpty()) {
        const currentEntry = frontier.extractMin();
        const currentNode = currentEntry.id;

        if (visitedNodes.has(currentNode)) continue;
        visitedNodes.add(currentNode);
        searchSequence.push(currentNode);

        if (currentNode === goalNodeId) break;

        const neighbors = searchGraph[currentNode]?.neighbors || [];
        for (const edge of neighbors) {
            const nextNode = edge.nodeId;
            if (!canTraverseEdge(searchGraph, edge)) continue;
            if (!visitedNodes.has(nextNode)) {
                if (tracebackMap[nextNode] === undefined) {
                    tracebackMap[nextNode] = currentNode;
                    const heuristicVal = calculateHeuristic(searchGraph[nextNode], searchGraph[goalNodeId], routingConfig)
                       // + getNightSafetyCost(searchGraph[currentNode], searchGraph[nextNode], routingConfig)
                        //+ junctionPenalty(searchGraph[nextNode], searchGraph, routingConfig);
                    frontier.insert({ id: nextNode, priority: heuristicVal });
                }
            }
        }
    }

    const path = reconstructPath(tracebackMap, goalNodeId);
    return { path, visitedSequence: searchSequence, found: path.length > 0 };
}

function reconstructPath(tracebackMap, goalId) {
    const pathList = [];
    let curr = goalId;
    while (curr !== null && tracebackMap[curr] !== undefined) {
        pathList.unshift(curr);
        curr = tracebackMap[curr];
    }
    return pathList;
}

// At the bottom of src/algorithms/greedyBFS.js
export { runGreedyBFS as greedyBFS };