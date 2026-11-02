import { CustomMinHeap } from './minHeap';
import { canTraverseWeightedEdge, hasBlockedEndpoint, normalizeSearchGraph } from './graphAdapter';
import { calculateHeuristic, calculateTraversalCost } from './routingCosts';

export function runAStar(graph, startNodeId, goalNodeId, routingConfig = {}) {
    const searchGraph = normalizeSearchGraph(graph);
    if (!searchGraph[startNodeId] || !searchGraph[goalNodeId] || hasBlockedEndpoint(searchGraph, startNodeId, goalNodeId)) {
        return { path: [], visitedSequence: [], totalCost: Infinity };
    }

    const frontier = new CustomMinHeap();
    const costRegistry = {};
    const tracebackMap = {};
    const visitedNodes = new Set();
    const searchSequence = [];

    costRegistry[startNodeId] = 0;
    frontier.insert({ id: startNodeId, priority: calculateHeuristic(searchGraph[startNodeId], searchGraph[goalNodeId], routingConfig) });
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

            const dynamicWeight = calculateTraversalCost(searchGraph[currentNode], searchGraph[nextNode], routingConfig);
            const tentativeCost = costRegistry[currentNode] + dynamicWeight;

            if (tentativeCost < (costRegistry[nextNode] ?? Infinity)) {
                costRegistry[nextNode] = tentativeCost;
                const heuristicCost = calculateHeuristic(searchGraph[nextNode], searchGraph[goalNodeId], routingConfig);
                const totalPriority = tentativeCost + heuristicCost;
                
                tracebackMap[nextNode] = currentNode;
                frontier.insert({ id: nextNode, priority: totalPriority });
            }
        }
    }

    return {
        path: reconstructPath(tracebackMap, goalNodeId),
        visitedSequence: searchSequence,
        totalCost: costRegistry[goalNodeId] ?? Infinity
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

// At the bottom of src/algorithms/astar.js
export { runAStar as astar };