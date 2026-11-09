import { useEffect, useMemo, useRef, useState } from 'react';
import * as L from 'leaflet';
import { getEdgeKey } from '../algorithms/graphAdapter.js';
import { MAP_THEMES } from './theme';

const EMPTY_LIST = [];
const EMPTY_SET = new Set();
const SPEED_INTERVALS = { slow: 520, medium: 260, fast: 100 };
const ALGORITHM_COLORS = {
  'A*': '#22d3ee',
  UCS: '#34d399',
  BFS: '#60a5fa',
  DFS: '#fb923c',
  IDS: '#f472b6',
  'Greedy Best-First Search': '#a78bfa'
};

function normalizeGraph(graph) {
  const sourceNodes = graph?.nodes ?? graph;
  const entries = Array.isArray(sourceNodes)
    ? sourceNodes.map((node, index) => [String(node.id ?? node.nodeId ?? index), node])
    : sourceNodes instanceof Map ? [...sourceNodes.entries()] : Object.entries(sourceNodes ?? {});
  const nodes = entries.map(([key, node]) => ({
    ...node,
    id: String(node.id ?? node.nodeId ?? key),
    lat: Number(node.lat ?? node.latitude),
    lon: Number(node.lon ?? node.lng ?? node.longitude),
    neighbors: node.neighbors ?? (graph?.adjacency instanceof Map
      ? graph.adjacency.get(key) ?? graph.adjacency.get(String(node.id ?? key))
      : graph?.adjacency?.[key] ?? graph?.adjacency?.[node.id]) ?? []
  })).filter((node) => Number.isFinite(node.lat) && Number.isFinite(node.lon));
  const nodesById = new Map(nodes.map((node) => [node.id, node]));
  const seenEdges = new Set();
  const edges = [];

  for (const node of nodes) {
    for (const neighborEntry of node.neighbors) {
      const neighborId = String(typeof neighborEntry === 'object'
        ? neighborEntry.nodeId ?? neighborEntry.neighborId ?? neighborEntry.to ?? neighborEntry.target ?? neighborEntry.id
        : neighborEntry);
      const neighbor = nodesById.get(neighborId);
      const edgeKey = [node.id, neighborId].sort().join('\u0000');
      if (!neighbor || seenEdges.has(edgeKey)) continue;
      seenEdges.add(edgeKey);
      edges.push({ ...(typeof neighborEntry === 'object' ? neighborEntry : {}), from: node, to: neighbor });
    }
  }

  const graphBounds = nodes.reduce((bounds, node) => ({
    south: Math.min(bounds.south, node.lat),
    west: Math.min(bounds.west, node.lon),
    north: Math.max(bounds.north, node.lat),
    east: Math.max(bounds.east, node.lon)
  }), { south: Infinity, west: Infinity, north: -Infinity, east: -Infinity });

  return { nodes, nodesById, edges, graphBounds };
}

function isStrictlyInside(node, bounds) {
  return node.lat > bounds.south
    && node.lat < bounds.north
    && node.lon > bounds.west
    && node.lon < bounds.east;
}

function makePopup(node, callbacksRef) {
  const card = document.createElement('div');
  card.className = 'map-popup-card';

  const title = document.createElement('strong');
  title.textContent = node.label ?? node.id;
  const coordinates = document.createElement('span');
  coordinates.textContent = `${node.lat.toFixed(5)}, ${node.lon.toFixed(5)}`;
  const actions = document.createElement('div');
  actions.className = 'map-popup-actions';

  for (const [label, endpoint] of [['Set as FROM', 'start'], ['Set as TO', 'goal']]) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    L.DomEvent.on(button, 'click', (event) => {
      L.DomEvent.stop(event);
      callbacksRef.current.onNodeConfirm?.(node.id, endpoint);
    });
    actions.append(button);
  }

  card.append(title, coordinates, actions);
  L.DomEvent.disableClickPropagation(card);
  return card;
}

export default function InteractiveMap({
  graph,
  temporaryBlockedEdges = new Set(),
  nightRiskyEdges = EMPTY_SET,
  nightSafetyActive = false,
  path = EMPTY_LIST,
  visitedSequence = EMPTY_LIST,
  visitedOrder,
  startNode,
  goalNode,
  pendingNodeId,
  onNodeClick,
  onNodeConfirm,
  onPendingChange,
  waterlogConfig = {},
  onWaterlogCenterChange,
  darkMode = false,
  speed = 'medium',
  algorithm = 'A*',
  isExecuting = false
}) {
  const containerRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const tileLayerRef = useRef(null);
  const networkLayerRef = useRef(null);
  const overlayLayerRef = useRef(null);
  const waterlogLayerRef = useRef(null);
  const graphBoundsAppliedRef = useRef(false);
  const callbacksRef = useRef({});
  const [localPendingId, setLocalPendingId] = useState(null);
  const [selectionTarget, setSelectionTarget] = useState('start');
  const [originConfirmed, setOriginConfirmed] = useState(false);
  const [destinationConfirmed, setDestinationConfirmed] = useState(false);
  const [animationProgress, setAnimationProgress] = useState({ key: '', revealed: EMPTY_LIST });
  const [mapViewport, setMapViewport] = useState(null);
  const normalized = useMemo(() => normalizeGraph(graph), [graph]);
  const nodesById = normalized.nodesById;
  const detailsVisible = mapViewport?.zoom >= 15;
  const visibleNodes = useMemo(() => {
    if (!detailsVisible || !mapViewport?.bounds) return EMPTY_LIST;
    return normalized.nodes.filter((node) => isStrictlyInside(node, mapViewport.bounds));
  }, [detailsVisible, mapViewport, normalized]);
  const visibleNodeIds = useMemo(() => new Set(visibleNodes.map((node) => node.id)), [visibleNodes]);
  const visibleEdges = useMemo(() => normalized.edges.filter((edge) => (
    visibleNodeIds.has(edge.from.id) && visibleNodeIds.has(edge.to.id)
  )), [normalized, visibleNodeIds]);
  const sequence = visitedOrder ?? visitedSequence;
  const sequenceIds = useMemo(() => sequence.map((entry) => String(
    typeof entry === 'object' ? entry.nodeId ?? entry.id : entry
  )), [sequence]);
  const visibleSequenceIds = useMemo(() => (
    detailsVisible ? sequenceIds.filter((id) => visibleNodeIds.has(id)) : EMPTY_LIST
  ), [detailsVisible, sequenceIds, visibleNodeIds]);
  const animationKey = visibleSequenceIds;
  const pendingId = pendingNodeId ?? localPendingId;
  const speedMs = SPEED_INTERVALS[speed] ?? SPEED_INTERVALS.medium;
  const routeColor = ALGORITHM_COLORS[algorithm] ?? '#22d3ee';
  const animatedVisitedIds = animationProgress.key === animationKey ? animationProgress.revealed : EMPTY_LIST;
  const expansionComplete = visibleSequenceIds.length === 0 || animatedVisitedIds.length >= visibleSequenceIds.length;

  useEffect(() => {
    callbacksRef.current = { onNodeClick, onNodeConfirm, onPendingChange, onWaterlogCenterChange, waterlogConfig };
  }, [onNodeClick, onNodeConfirm, onPendingChange, onWaterlogCenterChange, waterlogConfig]);

  useEffect(() => {
    if (!containerRef.current) return undefined;

    const map = L.map(containerRef.current, { zoomControl: false }).setView([23.8103, 90.4125], 13);
    mapInstanceRef.current = map;
    L.control.zoom({ position: 'topright' }).addTo(map);
    networkLayerRef.current = L.layerGroup().addTo(map);
    overlayLayerRef.current = L.layerGroup().addTo(map);
    waterlogLayerRef.current = L.layerGroup().addTo(map);
    const updateViewport = () => {
      const bounds = map.getBounds();
      setMapViewport({
        zoom: map.getZoom(),
        bounds: {
          south: bounds.getSouth(),
          west: bounds.getWest(),
          north: bounds.getNorth(),
          east: bounds.getEast()
        }
      });
    };
    map.on('moveend zoomend resize', updateViewport);

    let frameId;
    const invalidateSize = () => {
      cancelAnimationFrame(frameId);
      frameId = requestAnimationFrame(() => {
        map.invalidateSize({ pan: false });
        frameId = requestAnimationFrame(() => {
          map.invalidateSize({ pan: false });
          updateViewport();
        });
      });
    };
    const observer = typeof ResizeObserver === 'undefined'
      ? null
      : new ResizeObserver(invalidateSize);
    observer?.observe(containerRef.current.parentElement ?? containerRef.current);
    window.addEventListener('resize', invalidateSize);
    invalidateSize();
    updateViewport();

    return () => {
      cancelAnimationFrame(frameId);
      observer?.disconnect();
      window.removeEventListener('resize', invalidateSize);
      map.off('moveend zoomend resize', updateViewport);
      map.remove();
      mapInstanceRef.current = null;
      tileLayerRef.current = null;
      networkLayerRef.current = null;
      overlayLayerRef.current = null;
      waterlogLayerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;
    tileLayerRef.current?.remove();
    const theme = darkMode ? MAP_THEMES.dark : MAP_THEMES.light;
    const tileLayer = L.tileLayer(theme.url, {
      attribution: theme.attribution,
      maxZoom: 19
    }).addTo(map);
    tileLayer.getContainer()?.classList.add(theme.className);
    tileLayerRef.current = tileLayer;
  }, [darkMode]);

  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || graphBoundsAppliedRef.current || normalized.nodes.length === 0) return;
    graphBoundsAppliedRef.current = true;
    const { south, west, north, east } = normalized.graphBounds;
    map.fitBounds([[south, west], [north, east]], { padding: [28, 28], maxZoom: 13, animate: false });
  }, [normalized]);

  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return undefined;

    const handleClick = (event) => {
      if (!event.latlng) return;
      if (callbacksRef.current.waterlogConfig?.active) {
        callbacksRef.current.onWaterlogCenterChange?.({ lat: event.latlng.lat, lng: event.latlng.lng });
        return;
      }
      map.invalidateSize({ pan: false });
      const clickPoint = event.containerPoint ?? map.latLngToContainerPoint(event.latlng);
      if (!Number.isFinite(clickPoint.x) || !Number.isFinite(clickPoint.y)) return;

      let nearestId = null;
      let nearestDistance = Infinity;
      for (const node of normalized.nodes) {
        const nodePoint = map.latLngToContainerPoint([node.lat, node.lon]);
        const xDelta = nodePoint.x - clickPoint.x;
        const yDelta = nodePoint.y - clickPoint.y;
        const distance = xDelta * xDelta + yDelta * yDelta;
        if (distance < nearestDistance) {
          nearestId = node.id;
          nearestDistance = distance;
        }
      }
      if (nearestId === null) return;
      setLocalPendingId(nearestId);
      callbacksRef.current.onNodeClick?.(nearestId);
    };

    map.on('click', handleClick);
    return () => map.off('click', handleClick);
  }, [normalized]);

  useEffect(() => {
    const layer = waterlogLayerRef.current;
    if (!layer) return;
    layer.clearLayers();
    const centerLat = Number(waterlogConfig.centerLat);
    const centerLng = Number(waterlogConfig.centerLng);
    const radius = Number(waterlogConfig.radius);
    if (!waterlogConfig.active || !Number.isFinite(centerLat) || !Number.isFinite(centerLng) || radius <= 0) return;

    const circle = L.circle([centerLat, centerLng], {
      radius,
      color: '#f97316',
      weight: 2,
      fillColor: '#fb923c',
      fillOpacity: 0.2,
      interactive: false
    }).addTo(layer);
    const centerMarker = L.marker([centerLat, centerLng], {
      icon: L.divIcon({ className: 'waterlog-center-icon', html: '<span></span>', iconSize: [20, 20], iconAnchor: [10, 10] }),
      draggable: true,
      bubblingMouseEvents: false
    }).addTo(layer);
    centerMarker.on('drag', (event) => circle.setLatLng(event.target.getLatLng()));
    centerMarker.on('dragend', (event) => {
      const center = event.target.getLatLng();
      callbacksRef.current.onWaterlogCenterChange?.({ lat: center.lat, lng: center.lng });
    });
  }, [waterlogConfig.active, waterlogConfig.centerLat, waterlogConfig.centerLng, waterlogConfig.radius]);

  useEffect(() => {
    const layer = networkLayerRef.current;
    if (!layer) return;
    layer.clearLayers();
    if (!detailsVisible) return;
    const darkColors = darkMode;

    for (const edge of visibleEdges) {
      const isTemporarilyBlocked = temporaryBlockedEdges.has(getEdgeKey(edge.from.id, edge.to.id));
      const isBlocked = isTemporarilyBlocked || edge.blocked;
      const isNightRisky = nightRiskyEdges.has(getEdgeKey(edge.from.id, edge.to.id));
      const road = L.polyline([[edge.from.lat, edge.from.lon], [edge.to.lat, edge.to.lon]], {
        color: isBlocked ? '#ef4444' : isNightRisky ? '#facc15' : darkColors ? '#64748b' : '#475569',
        weight: isBlocked ? 4 : isNightRisky ? 3 : 2,
        opacity: isBlocked ? 1 : isNightRisky ? 0.95 : darkColors ? 0.8 : 0.55,
        dashArray: isBlocked ? '8 5' : isNightRisky ? '4 4' : null
      }).addTo(layer);
      if (isTemporarilyBlocked) road.bindTooltip('Temporarily blocked road');
      else if (isBlocked) road.bindTooltip('Permanently blocked road');
      else if (isNightRisky) {
        road.bindTooltip(nightSafetyActive
          ? 'Night-risky road (night penalty active)'
          : 'Night-risky road (normal cost outside nighttime or disabled)');
      }
    }

    for (const node of visibleNodes) {
      const isStart = node.id === startNode;
      const isGoal = node.id === goalNode;
      const markerColor = node.isBlocked ? '#ef4444' : isStart ? '#38bdf8' : isGoal ? '#fb923c' : darkColors ? '#cbd5e1' : '#334155';
      const marker = L.circleMarker([node.lat, node.lon], {
        radius: node.isBlocked || isStart || isGoal ? 9 : 5,
        color: markerColor,
        weight: node.isBlocked || isStart || isGoal ? 3 : 1.5,
        fillColor: markerColor,
        fillOpacity: isStart || isGoal ? 0.95 : 0.8,
        dashArray: node.isBlocked ? '3 3' : null,
        bubblingMouseEvents: false
      }).addTo(layer);
      if (isStart) marker.bindTooltip('FROM', { permanent: true, direction: 'top', offset: [0, -7], className: 'endpoint-tooltip' });
      if (isGoal) marker.bindTooltip('TO', { permanent: true, direction: 'top', offset: [0, -7], className: 'endpoint-tooltip' });
      if (node.isBlocked) marker.bindTooltip(`BLOCKED${node.obstructionType ? `: ${node.obstructionType}` : ''}`);
      marker.bindPopup(makePopup(node, callbacksRef));
    }
  }, [
    detailsVisible,
    visibleEdges,
    visibleNodes,
    darkMode,
    startNode,
    goalNode,
    temporaryBlockedEdges,
    nightRiskyEdges,
    nightSafetyActive
  ]);

  useEffect(() => {
    let timerId;
    let index = 0;
    if (visibleSequenceIds.length === 0) return undefined;

    const revealNext = () => {
      timerId = window.setTimeout(() => {
        index += 1;
        setAnimationProgress({ key: animationKey, revealed: visibleSequenceIds.slice(0, index) });
        if (index < visibleSequenceIds.length) revealNext();
      }, speedMs);
    };
    revealNext();
    return () => window.clearTimeout(timerId);
  }, [animationKey, visibleSequenceIds, speedMs]);

  useEffect(() => {
    const layer = overlayLayerRef.current;
    if (!layer) return;
    layer.clearLayers();

    animatedVisitedIds.forEach((id, index) => {
      const node = nodesById.get(id);
      if (!node) return;
      L.circleMarker([node.lat, node.lon], {
        radius: 6,
        color: routeColor,
        weight: 2,
        fillColor: routeColor,
        fillOpacity: 0.75,
        bubblingMouseEvents: false
      }).bindTooltip(`Visit ${index + 1}: ${id}`).addTo(layer);
    });

    if (pendingId && nodesById.has(String(pendingId))) {
      const node = nodesById.get(String(pendingId));
      L.marker([node.lat, node.lon], {
        icon: L.divIcon({ className: 'pending-node-icon', html: '<span>?</span>', iconSize: [32, 32], iconAnchor: [16, 16] }),
        zIndexOffset: 1000,
        bubblingMouseEvents: false
      }).addTo(layer);
    }

    if (detailsVisible && expansionComplete) {
      let visibleRouteSegment = [];
      const drawSegment = () => {
        if (visibleRouteSegment.length > 1) {
          L.polyline(visibleRouteSegment, {
            color: routeColor,
            weight: 6,
            opacity: 0.95,
            lineCap: 'round',
            lineJoin: 'round',
            smoothFactor: 1.2,
            className: 'route-line'
          }).addTo(layer);
        }
        visibleRouteSegment = [];
      };

      for (const id of path) {
        const node = nodesById.get(String(id));
        if (!node || !visibleNodeIds.has(node.id)) {
          drawSegment();
          continue;
        }
        visibleRouteSegment.push([node.lat, node.lon]);
      }
      drawSegment();
    }
  }, [animatedVisitedIds, pendingId, path, expansionComplete, detailsVisible, visibleNodeIds, nodesById, routeColor]);

  const pendingNode = pendingId == null ? null : nodesById.get(String(pendingId));
  const confirmPending = () => {
    if (!pendingNode) return;
    callbacksRef.current.onNodeConfirm?.(pendingNode.id, selectionTarget);
    setLocalPendingId(null);
    callbacksRef.current.onPendingChange?.(null);
    if (selectionTarget === 'start') setOriginConfirmed(true);
    else setDestinationConfirmed(true);
    setSelectionTarget(selectionTarget === 'start' ? 'goal' : 'start');
  };
  const cancelPending = () => {
    setLocalPendingId(null);
    callbacksRef.current.onPendingChange?.(null);
  };

  return (
    <section className={`map-panel${darkMode ? ' map-panel-dark' : ''}`} aria-label="Routing map">
      <div className="map-canvas" ref={containerRef} />
      <div className="map-route-legend" aria-label="Route legend">
        <span><i className="legend-route" style={{ backgroundColor: routeColor }} /> {algorithm} route</span>
        <span><i className="legend-visited" style={{ backgroundColor: routeColor }} /> Expansion</span>
        {temporaryBlockedEdges.size > 0 && <span><i className="legend-blocked" /> Temporary block</span>}
        {nightRiskyEdges.size > 0 && <span><i className="legend-night-risk" /> Night-risky road</span>}
      </div>
      <div className="map-legend" aria-label="Map legend">
        <span><i className="legend-from" /> FROM</span>
        <span><i className="legend-to" /> TO</span>
      </div>
      {isExecuting && <div className="map-status-banner"><span /> Tracing routes…</div>}
      <div className="map-step-prompts" aria-live="polite">
        <strong>{waterlogConfig.active ? 'Waterlogging placement' : originConfirmed && destinationConfirmed ? 'Endpoints selected' : `Step ${selectionTarget === 'start' ? '1' : '2'}`}</strong>
        <span>{waterlogConfig.active
          ? 'Click the map or drag the orange marker to position the waterlogged area.'
          : originConfirmed && destinationConfirmed
          ? 'Click a junction to change an endpoint.'
          : `Click a junction to choose the ${selectionTarget === 'start' ? 'origin' : 'destination'}.`}</span>
      </div>
      {pendingNode && (
        <div className="map-modal-backdrop" role="presentation">
          <section className="map-confirm-card" role="dialog" aria-modal="true" aria-labelledby="confirm-node-title">
            <p className="panel-kicker">PENDING JUNCTION</p>
            <h2 id="confirm-node-title">{pendingNode.label ?? pendingNode.id}</h2>
            <p className="confirm-coordinates">ID: {pendingNode.id}<br />LAT: {pendingNode.lat.toFixed(5)}<br />LON: {pendingNode.lon.toFixed(5)}</p>
            <p className="confirm-prompt">Set as {selectionTarget === 'start' ? 'origin (FROM)' : 'destination (TO)'}?</p>
            <div className="confirm-actions">
              <button type="button" className="confirm-button" onClick={confirmPending}>Confirm</button>
              <button type="button" className="cancel-button" onClick={cancelPending}>Cancel</button>
            </div>
          </section>
        </div>
      )}
    </section>
  );
}
