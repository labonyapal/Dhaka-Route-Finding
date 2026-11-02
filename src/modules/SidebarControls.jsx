export default function SidebarControls({
  algorithm,
  algorithms,
  onAlgorithmChange,
  startNode,
  onStartNodeChange,
  goalNode,
  onGoalNodeChange,
  nodeOptions,
  hourOfDay,
  onHourChange,
  trafficFactor,
  onTrafficChange,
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

      <label className="control-field slider-field">
        <span>Time of day <strong>{Number(hourOfDay).toFixed(2)} h</strong></span>
        <input type="range" min="0" max="24" step="0.25" value={hourOfDay} onChange={(event) => onHourChange(Number(event.target.value))} />
      </label>

      <label className="control-field slider-field">
        <span>Traffic weight <strong>{Number(trafficFactor).toFixed(1)}x</strong></span>
        <input type="range" min="0" max="3" step="0.1" value={trafficFactor} onChange={(event) => onTrafficChange(Number(event.target.value))} />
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
