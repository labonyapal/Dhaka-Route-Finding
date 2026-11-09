import { CustomMinHeap } from './minHeap.js';
import { canTraverseWeightedEdge, hasBlockedEndpoint, normalizeSearchGraph } from './graphAdapter.js';
import { calculateHeuristic, calculateTraversalCost } from './routingCosts.js';

export function runAStar(graph, startNodeId, goalNodeId, routingConfig = {}) {
    const searchGraph = normalizeSearchGraph(graph);
    if (!searchGraph[startNodeId] || !searchGraph[goalNodeId] || hasBlockedEndpoint(searchGraph, startNodeId, goalNodeId)) {
        return { path: [], visitedSequence: [], totalCost: null, found: false };
    }
    if (startNodeId === goalNodeId) {
        return { path: [startNodeId], visitedSequence: [startNodeId], totalCost: 0, found: true };
    }

    const frontier = new CustomMinHeap();
    const costRegistry = {};
    const tracebackMap = {};
    const visitedNodes = new Set();
    const searchSequence = [];

    costRegistry[startNodeId] = 0;
    frontier.insert({
        id: startNodeId,
        priority: calculateHeuristic(searchGraph[startNodeId], searchGraph[goalNodeId], routingConfig, { includeWaterlogging: false })
    });
    tracebackMap[startNodeId] = null;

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
            if (!canTraverseWeightedEdge(searchGraph, edge)) continue;
            if (visitedNodes.has(nextNode)) continue;

            const dynamicWeight = calculateTraversalCost(
                searchGraph[currentNode],
                searchGraph[nextNode],
                routingConfig,
                searchGraph
            );
            if (!Number.isFinite(dynamicWeight) || dynamicWeight < 0) continue;
            const tentativeCost = costRegistry[currentNode] + dynamicWeight;

            if (tentativeCost < (costRegistry[nextNode] ?? Infinity)) {
                costRegistry[nextNode] = tentativeCost;
                const heuristicCost = calculateHeuristic(
                    searchGraph[nextNode],
                    searchGraph[goalNodeId],
                    routingConfig,
                    { includeWaterlogging: false }
                );
                const totalPriority = tentativeCost + heuristicCost;
                
                tracebackMap[nextNode] = currentNode;
                frontier.insert({ id: nextNode, priority: totalPriority });
            }
        }
    }

    const path = reconstructPath(tracebackMap, goalNodeId);
    const totalCost = costRegistry[goalNodeId];
    const found = path.length > 0 && Number.isFinite(totalCost) && totalCost >= 0;
    return { path: found ? path : [], visitedSequence: searchSequence, totalCost: found ? totalCost : null, found };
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

// At the bottom of src/algorithms/astar.js
export { runAStar as astar };