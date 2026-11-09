export default function SidebarControls({
  algorithm,
  algorithms,
  onAlgorithmChange,
  startNode,
  onStartNodeChange,
  goalNode,
  onGoalNodeChange,
  nodeOptions,
  requestedBlockCount,
  onBlockCountChange,
  blockedRoadCount,
  blockSimulationMessage,
  onApplyRandomBlocks,
  onClearTemporaryBlocks,
  requestedNightRiskyCount,
  nightRiskyRoadCount,
  onNightRiskyCountChange,
  onRegenerateNightRiskyRoads,
  nightSafetyEnabled,
  onNightSafetyEnabledChange,
  nightSafetyPercentage,
  onNightSafetyPercentageChange,
  nightSafetyActive,
  nightTime,
  hourOfDay,
  onHourChange,
  trafficFactor,
  onTrafficChange,
  junctionWeight,
  onJunctionWeightChange,
  waterlogFactor,
  onWaterlogChange,
  waterlogConfig,
  onWaterlogConfigChange,
  darkMode,
  onDarkModeChange,
  speed,
  onSpeedChange,
  isSimulating,
  onExecute
}) {
  return (
    <section className="workspace-panel control-panel" aria-labelledby="controls-title">
      <div className="panel-heading">
        <div>
          <p className="panel-kicker">ROUTE CONFIGURATION</p>
          <h2 id="controls-title">Controls</h2>
        </div>
      </div>

      <label className="control-field">
        <span>Algorithm</span>
        <select value={algorithm} onChange={(event) => onAlgorithmChange(event.target.value)}>
          {algorithms.map((name) => <option key={name} value={name}>{name}</option>)}
        </select>
      </label>

      <label className="control-field">
        <span>Start node</span>
        <select value={startNode} onChange={(event) => onStartNodeChange(event.target.value)}>
          {nodeOptions.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
        </select>
      </label>

      <label className="control-field">
        <span>Destination</span>
        <select value={goalNode} onChange={(event) => onGoalNodeChange(event.target.value)}>
          {nodeOptions.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
        </select>
      </label>

      <section className="road-block-section" aria-labelledby="road-block-title">
        <h3 id="road-block-title">Road Block Simulation</h3>
        <label className="control-field slider-field">
          <span>Roads to block <strong>{requestedBlockCount}</strong></span>
          <input
            type="range"
            min="0"
            max="10"
            step="1"
            value={requestedBlockCount}
            onChange={(event) => onBlockCountChange(Number(event.target.value))}
          />
        </label>
        <p className="road-block-count">Currently blocked: {blockedRoadCount}</p>
        {blockSimulationMessage && <p className="road-block-message" role="status">{blockSimulationMessage}</p>}
        <button className="road-block-button" type="button" onClick={onApplyRandomBlocks} disabled={isSimulating}>
          Apply Random Blocks
        </button>
        <button className="road-block-clear-button" type="button" onClick={onClearTemporaryBlocks} disabled={isSimulating}>
          Clear All Blocks
        </button>
        <p className="road-block-hint">Blocks clear automatically when either endpoint changes.</p>
      </section>

      <section className="night-safety-section" aria-labelledby="night-safety-title">
        <h3 id="night-safety-title">Night Safety Simulation</h3>
        <label className="control-field slider-field">
          <span>Risky roads <strong>{requestedNightRiskyCount}</strong></span>
          <input
            type="range"
            min="0"
            max="20"
            step="1"
            value={requestedNightRiskyCount}
            onChange={(event) => onNightRiskyCountChange(Number(event.target.value))}
          />
        </label>
        <p className="night-safety-count">Selected risky roads: {nightRiskyRoadCount}</p>
        <label className="night-safety-toggle">
          <input
            type="checkbox"
            checked={nightSafetyEnabled}
            onChange={(event) => onNightSafetyEnabledChange(event.target.checked)}
          />
          <span>Enable night safety penalty</span>
        </label>
        <label className="control-field slider-field">
          <span>Night penalty <strong>{nightSafetyPercentage}%</strong></span>
          <input
            type="range"
            min="0"
            max="200"
            step="5"
            value={nightSafetyPercentage}
            onChange={(event) => onNightSafetyPercentageChange(Number(event.target.value))}
          />
        </label>
        <p className={`night-safety-status${nightSafetyActive ? ' is-active' : ''}`} role="status">
          {!nightSafetyEnabled
            ? 'Night safety is disabled.'
            : !nightTime
              ? 'Selected roads currently have normal cost (nighttime is 22:00–06:00).'
              : nightRiskyRoadCount === 0
                ? 'Night window active; no risky roads selected.'
                : nightSafetyPercentage === 0
                  ? 'Night window active; penalty is set to 0%.'
                  : 'Night safety penalties active (22:00–06:00).'}
        </p>
        <button
          className="night-safety-button"
          type="button"
          onClick={onRegenerateNightRiskyRoads}
          disabled={isSimulating}
        >
          Regenerate Risky Roads
        </button>
      </section>

      <label className="control-field slider-field">
        <span>Time of day <strong>{Number(hourOfDay).toFixed(2)} h</strong></span>
        <input type="range" min="0" max="24" step="0.25" value={hourOfDay} onChange={(event) => onHourChange(Number(event.target.value))} />
      </label>

      <label className="control-field slider-field">
        <span>Traffic weight <strong>{Number(trafficFactor).toFixed(1)}x</strong></span>
        <input type="range" min="0" max="3" step="0.1" value={trafficFactor} onChange={(event) => onTrafficChange(Number(event.target.value))} />
      </label>

      <label className="control-field">
        <span>Junction penalty <strong>{Number(junctionWeight).toFixed(1)}</strong></span>
        <input
          type="number"
          min="0"
          step="1"
          value={junctionWeight}
          onChange={(event) => {
            const value = Number(event.target.value);
            onJunctionWeightChange(Number.isFinite(value) ? Math.max(0, value) : 0);
          }}
        />
      </label>

      <button
        className="waterlog-toggle-button"
        type="button"
        aria-pressed={waterlogConfig.active}
        onClick={() => onWaterlogConfigChange((config) => ({ ...config, active: !config.active }))}
      >
        Toggle Waterlogged Area <strong>{waterlogConfig.active ? 'ON' : 'OFF'}</strong>
      </button>

      <label className="control-field slider-field">
        <span>Waterlog intensity <strong>{waterlogConfig.intensity}</strong></span>
        <input type="range" min="1" max="5" step="1" value={waterlogConfig.intensity} onChange={(event) => onWaterlogConfigChange((config) => ({ ...config, intensity: Number(event.target.value) }))} />
      </label>

      <label className="control-field slider-field">
        <span>Waterlog radius <strong>{waterlogConfig.radius} m</strong></span>
        <input type="range" min="50" max="1000" step="10" value={waterlogConfig.radius} onChange={(event) => onWaterlogConfigChange((config) => ({ ...config, radius: Number(event.target.value) }))} />
      </label>

      <label className="control-field slider-field">
        <span>Waterlog weight <strong>{Number(waterlogFactor).toFixed(1)}x</strong></span>
        <input type="range" min="0" max="3" step="0.1" value={waterlogFactor} onChange={(event) => onWaterlogChange(Number(event.target.value))} />
      </label>

      <label className="control-field">
        <span>Animation speed</span>
        <select value={speed} onChange={(event) => onSpeedChange(event.target.value)}>
          <option value="slow">Slow</option>
          <option value="medium">Medium</option>
          <option value="fast">Fast</option>
        </select>
      </label>

      <label className="map-theme-toggle">
        <input type="checkbox" checked={darkMode} onChange={(event) => onDarkModeChange(event.target.checked)} />
        <span>Dark map tiles</span>
      </label>

      <button className="execute-button" type="button" onClick={onExecute} disabled={isSimulating}>
        {isSimulating ? 'COMPUTING...' : 'EXECUTE ROUTING'}
      </button>
    </section>
  );
}
