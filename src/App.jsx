import { useEffect, useMemo, useState } from 'react';

import { bfs } from './algorithms/bfs';
import { dfs } from './algorithms/dfs';
import { ucs } from './algorithms/ucs';
import { ids } from './algorithms/ids';
import { greedyBFS } from './algorithms/greedyBFS';
import { astar } from './algorithms/astar';
import { calculateTraversalCost } from './algorithms/routingCosts';
import SidebarControls from './modules/SidebarControls';
import InteractiveMap from './modules/InteractiveMap';
import MetricsPanel from './modules/MetricsPanel';

export default function App() {
  const [mirpurGraph, setMirpurGraph] = useState(null);
  const [graphLoadError, setGraphLoadError] = useState('');
  const [selectedAlgo, setSelectedAlgo] = useState('A*');
  const [isSimulating, setIsSimulating] = useState(false);
  const [hourOfDay, setHourOfDay] = useState(12);
  const [trafficWeight, setTrafficWeight] = useState(1.2);
  const [waterlogWeight, setWaterlogWeight] = useState(1.5);
  const [waterlogConfig, setWaterlogConfig] = useState({
    active: false,
    centerLat: 23.7955,
    centerLng: 90.3551,
    radius: 250,
    intensity: 2
  });
  const [startNodeSelection, setStartNodeSelection] = useState('');
  const [goalNodeSelection, setGoalNodeSelection] = useState('');
  const [pendingNodeId, setPendingNodeId] = useState(null);
  const [darkMode, setDarkMode] = useState(false);
  const [animationSpeed, setAnimationSpeed] = useState('medium');
  const [searchResult, setSearchResult] = useState(null);
  const [runHistory, setRunHistory] = useState([]);

  const algorithms = ['BFS', 'DFS', 'UCS', 'IDS', 'Greedy Best-First Search', 'A*'];
  const nodeIds = useMemo(() => Object.keys(mirpurGraph?.nodes ?? {}), [mirpurGraph]);
  const defaultEndpoints = useMemo(() => {
    if (!mirpurGraph) return { start: '', goal: '' };
    const findClosest = (latitude, longitude) => nodeIds.reduce((closestId, nodeId) => {
      if (!closestId) return nodeId;
      const node = mirpurGraph.nodes[nodeId];
      const closest = mirpurGraph.nodes[closestId];
      const nodeDistance = (node.lat - latitude) ** 2 + (node.lon - longitude) ** 2;
      const closestDistance = (closest.lat - latitude) ** 2 + (closest.lon - longitude) ** 2;
      return nodeDistance < closestDistance ? nodeId : closestId;
    }, null) ?? '';
    return {
      start: findClosest(23.7955, 90.3551),
      goal: findClosest(23.8062, 90.3634)
    };
  }, [mirpurGraph, nodeIds]);
  const startNode = mirpurGraph?.nodes[startNodeSelection] ? startNodeSelection : defaultEndpoints.start;
  const goalNode = mirpurGraph?.nodes[goalNodeSelection] ? goalNodeSelection : defaultEndpoints.goal;
  const nodeOptions = useMemo(() => {
    if (!mirpurGraph) return [];
    const isCuratedGraph = !mirpurGraph.source?.includes('OpenStreetMap');
    const selectableIds = nodeIds.filter((nodeId) => {
      const node = mirpurGraph.nodes[nodeId];
      return isCuratedGraph || node.isBlocked || node.tags?.name || node.tags?.ref;
    });
    return [...new Set([...selectableIds, defaultEndpoints.start, defaultEndpoints.goal])]
      .filter((nodeId) => nodeId && mirpurGraph.nodes[nodeId])
      .map((id) => ({ id, label: mirpurGraph.nodes[id].label ?? id }));
  }, [mirpurGraph, nodeIds, defaultEndpoints]);

  useEffect(() => {
    let active = true;
    import('./data/mirpurGraph.js')
      .then(({ MIRPUR_GRAPH: loadedGraph }) => {
        if (active) {
          setMirpurGraph(loadedGraph);
          const bounds = Object.values(loadedGraph.nodes).reduce((current, node) => ({
            south: Math.min(current.south, node.lat),
            north: Math.max(current.north, node.lat),
            west: Math.min(current.west, node.lon),
            east: Math.max(current.east, node.lon)
          }), { south: Infinity, north: -Infinity, west: Infinity, east: -Infinity });
          setWaterlogConfig((config) => ({
            ...config,
            centerLat: (bounds.south + bounds.north) / 2,
            centerLng: (bounds.west + bounds.east) / 2
          }));
        }
      })
      .catch((error) => {
        if (active) setGraphLoadError(error.message || 'Unable to load the road network.');
      });
    return () => {
      active = false;
    };
  }, []);

  const confirmNodeSelection = (nodeId, endpoint) => {
    if (endpoint === 'start') setStartNodeSelection(nodeId);
    else setGoalNodeSelection(nodeId);
    setPendingNodeId(null);
    setSearchResult(null);
  };

  const runAlgorithm = (algorithmName = selectedAlgo) => {
    if (!mirpurGraph) return;
    setIsSimulating(true);
    setSearchResult(null);

    setTimeout(() => {
      const algorithmByName = {
        BFS: bfs,
        DFS: dfs,
        UCS: ucs,
        IDS: ids,
        'Greedy Best-First Search': greedyBFS,
        'A*': astar
      };
      const algorithm = algorithmByName[algorithmName] ?? astar;
      const startedAt = performance.now();
      const routingConfig = { hourOfDay, trafficWeight, waterlogWeight, waterlogConfig };
      const rawResult = algorithmName === 'IDS'
        ? algorithm(mirpurGraph, startNode, goalNode)
        : algorithm(mirpurGraph, startNode, goalNode, routingConfig);
      const duration = performance.now() - startedAt;
      const path = rawResult.path ?? [];
      const calculatedCost = path.slice(1).reduce((total, nodeId, index) => {
        const edge = mirpurGraph.adjacency[path[index]]?.find(neighbor => neighbor.nodeId === nodeId);
        if (!edge) return total;
        return total + calculateTraversalCost(
          mirpurGraph.nodes[path[index]],
          mirpurGraph.nodes[nodeId],
          routingConfig
        );
      }, 0);

      const result = {
        path,
        visitedSequence: rawResult.visitedSequence ?? [],
        cost: Number((rawResult.totalCost ?? calculatedCost).toFixed(2)),
        algorithm: algorithmName,
        duration,
        completedAt: Date.now()
      };
      setSearchResult(result);
      setRunHistory((history) => [result, ...history].slice(0, 6));
      setIsSimulating(false);
    }, 1000);
  };

  return (
    <div className="app-shell">
      <header className="app-header">
        <h1>MIRPUR_SECTOR <span>// TACTICAL_GIS_COMMAND</span></h1>
        <div className="header-status">
          <span>GPS: MIRPUR, DHAKA</span>
          <strong>ACTIVE: {selectedAlgo}</strong>
        </div>
      </header>

      <main className="workspace-grid">
        <aside className="workspace-sidebar left-sidebar">
          <SidebarControls
            algorithm={selectedAlgo}
            algorithms={algorithms}
            onAlgorithmChange={(algorithmName) => {
              setSelectedAlgo(algorithmName);
              runAlgorithm(algorithmName);
            }}
            startNode={startNode}
            onStartNodeChange={setStartNodeSelection}
            goalNode={goalNode}
            onGoalNodeChange={setGoalNodeSelection}
            nodeOptions={nodeOptions}
            hourOfDay={hourOfDay}
            onHourChange={setHourOfDay}
            trafficFactor={trafficWeight}
            onTrafficChange={setTrafficWeight}
            waterlogFactor={waterlogWeight}
            onWaterlogChange={setWaterlogWeight}
            waterlogConfig={waterlogConfig}
            onWaterlogConfigChange={setWaterlogConfig}
            darkMode={darkMode}
            onDarkModeChange={setDarkMode}
            speed={animationSpeed}
            onSpeedChange={setAnimationSpeed}
            isSimulating={isSimulating || !mirpurGraph}
            onExecute={() => runAlgorithm()}
          />
        </aside>

        {mirpurGraph ? (
          <InteractiveMap
            graph={mirpurGraph}
            path={searchResult?.path ?? []}
            visitedOrder={searchResult?.visitedSequence ?? []}
            startNode={startNode}
            goalNode={goalNode}
            waterlogConfig={waterlogConfig}
            onWaterlogCenterChange={(center) => setWaterlogConfig((config) => ({
              ...config,
              centerLat: center.lat,
              centerLng: center.lng
            }))}
            pendingNodeId={pendingNodeId}
            onNodeClick={setPendingNodeId}
            onPendingChange={setPendingNodeId}
            onNodeConfirm={confirmNodeSelection}
            darkMode={darkMode}
            speed={animationSpeed}
            algorithm={selectedAlgo}
            isExecuting={isSimulating}
          />
        ) : (
          <div className="graph-loading" role="status">
            {graphLoadError || 'Loading Mirpur road network…'}
          </div>
        )}

        <aside className="workspace-sidebar right-sidebar">
          <MetricsPanel result={searchResult} runs={runHistory} />
        </aside>
      </main>
    </div>
  );
}