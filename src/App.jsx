import { useEffect, useMemo, useState } from 'react';

import { bfs } from './algorithms/bfs';
import { dfs } from './algorithms/dfs';
import { ucs } from './algorithms/ucs';
import { ids } from './algorithms/ids';
import { greedyBFS } from './algorithms/greedyBFS';
import { astar } from './algorithms/astar';
import { calculateRouteCost, isNightTime } from './algorithms/routingCosts.js';
import { selectRandomBlockedEdges } from './algorithms/edgeBlockSimulation.js';
import { selectRandomNightRiskyEdges } from './algorithms/nightSafetySimulation.js';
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
  const [junctionWeight, setJunctionWeight] = useState(0);
  const [waterlogConfig, setWaterlogConfig] = useState({
    active: false,
    centerLat: 23.7955,
    centerLng: 90.3551,
    radius: 250,
    intensity: 2
  });
  const [startNodeSelection, setStartNodeSelection] = useState('');
  const [goalNodeSelection, setGoalNodeSelection] = useState('');
  const [requestedBlockCount, setRequestedBlockCount] = useState(0);
  const [temporaryBlockedEdges, setTemporaryBlockedEdges] = useState(() => new Set());
  const [blockSimulationMessage, setBlockSimulationMessage] = useState('');
  const [requestedNightRiskyCount, setRequestedNightRiskyCount] = useState(0);
  const [nightRiskyEdges, setNightRiskyEdges] = useState(() => new Set());
  const [nightSafetyEnabled, setNightSafetyEnabled] = useState(true);
  const [nightSafetyWeight, setNightSafetyWeight] = useState(0.5);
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
  const routingGraph = useMemo(() => mirpurGraph
    ? { ...mirpurGraph, blockedEdges: temporaryBlockedEdges }
    : null, [mirpurGraph, temporaryBlockedEdges]);
  const nightSafetyActive = nightSafetyEnabled
    && isNightTime(hourOfDay)
    && nightSafetyWeight > 0
    && nightRiskyEdges.size > 0;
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

  const updateEndpoint = (nodeId, endpoint) => {
    const currentNodeId = endpoint === 'start' ? startNode : goalNode;
    if (String(currentNodeId) !== String(nodeId)) {
      setTemporaryBlockedEdges(new Set());
      setBlockSimulationMessage('Temporary blocks cleared because the endpoints changed.');
    }
    if (endpoint === 'start') setStartNodeSelection(nodeId);
    else setGoalNodeSelection(nodeId);
    setPendingNodeId(null);
    setSearchResult(null);
  };

  const applyRandomBlocks = () => {
    if (!mirpurGraph) return;
    const selectedEdges = selectRandomBlockedEdges(
      mirpurGraph,
      startNode,
      goalNode,
      requestedBlockCount
    );
    setTemporaryBlockedEdges(selectedEdges);
    setNightRiskyEdges((currentEdges) => new Set(
      [...currentEdges].filter((edgeKey) => !selectedEdges.has(edgeKey))
    ));
    setBlockSimulationMessage(selectedEdges.size === 0 && requestedBlockCount > 0
      ? 'No eligible roads found in the selected corridor.'
      : `${selectedEdges.size} temporary road${selectedEdges.size === 1 ? '' : 's'} blocked.`);
    setSearchResult(null);
  };

  const clearTemporaryBlocks = () => {
    setTemporaryBlockedEdges(new Set());
    setBlockSimulationMessage('All temporary road blocks cleared.');
    setSearchResult(null);
  };

  const updateNightRiskyCount = (count) => {
    setRequestedNightRiskyCount(count);
    setNightRiskyEdges(routingGraph
      ? selectRandomNightRiskyEdges(routingGraph, startNode, goalNode, count)
      : new Set());
    setSearchResult(null);
  };

  const regenerateNightRiskyRoads = () => {
    if (!routingGraph) return;
    setNightRiskyEdges(selectRandomNightRiskyEdges(
      routingGraph,
      startNode,
      goalNode,
      requestedNightRiskyCount
    ));
    setSearchResult(null);
  };

  const runAlgorithm = (algorithmName = selectedAlgo) => {
    if (!routingGraph) return;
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
      const routingConfig = {
        hourOfDay,
        trafficWeight,
        waterlogWeight,
        waterlogConfig,
        junctionWeight,
        nightRiskyEdges,
        nightSafetyEnabled,
        nightSafetyWeight
      };
      const rawResult = algorithmName === 'IDS'
        ? algorithm(routingGraph, startNode, goalNode)
        : algorithm(routingGraph, startNode, goalNode, routingConfig);
      const duration = performance.now() - startedAt;
      const path = Array.isArray(rawResult.path) ? rawResult.path : [];
      const matchesEndpoints = path.length > 0
        && String(path[0]) === String(startNode)
        && String(path[path.length - 1]) === String(goalNode);
      const calculatedCost = matchesEndpoints
        ? calculateRouteCost(path, routingGraph, routingConfig)
        : null;
      const hasSearchCost = Object.hasOwn(rawResult, 'totalCost');
      const reportedSearchCost = rawResult.totalCost;
      const searchCostIsValid = !hasSearchCost
        || (Number.isFinite(reportedSearchCost) && reportedSearchCost >= 0);
      const searchCostMatchesPath = !hasSearchCost
        || (searchCostIsValid && calculatedCost !== null
          && Math.abs(reportedSearchCost - calculatedCost) <= 1e-8 * Math.max(1, calculatedCost));
      const found = rawResult.found === true
        && matchesEndpoints
        && calculatedCost !== null
        && searchCostMatchesPath;
      const resultPath = found ? path : [];

      const result = {
        path: resultPath,
        visitedSequence: rawResult.visitedSequence ?? [],
        cost: found ? Number((hasSearchCost ? reportedSearchCost : calculatedCost).toFixed(2)) : null,
        found,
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
            onStartNodeChange={(nodeId) => updateEndpoint(nodeId, 'start')}
            goalNode={goalNode}
            onGoalNodeChange={(nodeId) => updateEndpoint(nodeId, 'goal')}
            nodeOptions={nodeOptions}
            requestedBlockCount={requestedBlockCount}
            onBlockCountChange={setRequestedBlockCount}
            blockedRoadCount={temporaryBlockedEdges.size}
            blockSimulationMessage={blockSimulationMessage}
            onApplyRandomBlocks={applyRandomBlocks}
            onClearTemporaryBlocks={clearTemporaryBlocks}
            requestedNightRiskyCount={requestedNightRiskyCount}
            nightRiskyRoadCount={nightRiskyEdges.size}
            onNightRiskyCountChange={updateNightRiskyCount}
            onRegenerateNightRiskyRoads={regenerateNightRiskyRoads}
            nightSafetyEnabled={nightSafetyEnabled}
            onNightSafetyEnabledChange={setNightSafetyEnabled}
            nightSafetyPercentage={nightSafetyWeight * 100}
            onNightSafetyPercentageChange={(percentage) => setNightSafetyWeight(percentage / 100)}
            nightSafetyActive={nightSafetyActive}
            nightTime={isNightTime(hourOfDay)}
            hourOfDay={hourOfDay}
            onHourChange={setHourOfDay}
            trafficFactor={trafficWeight}
            onTrafficChange={setTrafficWeight}
            junctionWeight={junctionWeight}
            onJunctionWeightChange={setJunctionWeight}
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
            graph={routingGraph}
            temporaryBlockedEdges={temporaryBlockedEdges}
            nightRiskyEdges={nightRiskyEdges}
            nightSafetyActive={nightSafetyActive}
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
            onNodeConfirm={updateEndpoint}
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