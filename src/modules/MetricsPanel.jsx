function ResultsTable({ runs }) {
  return (
    <section className="workspace-panel results-table-panel" aria-labelledby="comparison-title">
      <div className="panel-heading">
        <div>
          <p className="panel-kicker">RECENT EXECUTIONS</p>
          <h2 id="comparison-title">Comparison</h2>
        </div>
      </div>
      {runs.length === 0 ? (
        <p className="empty-state">Run an algorithm to start comparing results.</p>
      ) : (
        <div className="table-scroll">
          <table className="results-table">
            <thead>
              <tr><th>Algorithm</th><th>Cost</th><th>Nodes</th><th>Time</th></tr>
            </thead>
            <tbody>
              {runs.map((run, index) => (
                <tr key={`${run.algorithm}-${run.completedAt}-${index}`}>
                  <td title={run.algorithm}>{run.algorithm}</td>
                  <td>{run.found ? run.cost.toFixed(1) : 'No route'}</td>
                  <td>{run.visitedSequence.length}</td>
                  <td>{run.duration.toFixed(1)} ms</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function ResultsCharts({ runs }) {
  const metrics = [
    { key: 'cost', label: 'Route cost', color: 'chart-cyan' },
    { key: 'explored', label: 'Explored nodes', color: 'chart-amber' }
  ];

  return (
    <section className="workspace-panel charts-panel" aria-labelledby="charts-title">
      <div className="panel-heading">
        <div>
          <p className="panel-kicker">RUN METRICS</p>
          <h2 id="charts-title">Performance</h2>
        </div>
      </div>
      {runs.length === 0 ? (
        <p className="empty-state">Performance graphs will appear after a run.</p>
      ) : metrics.map((metric) => {
        const values = runs.map((run) => metric.key === 'cost'
          ? run.found ? run.cost : 0
          : run.visitedSequence.length);
        const maximum = Math.max(...values, 1);
        return (
          <div className="chart-block" key={metric.key}>
            <h3>{metric.label}</h3>
            <div className="chart-bars" role="img" aria-label={`${metric.label} by algorithm`}>
              {runs.map((run, index) => {
                const value = values[index];
                return (
                  <div className="chart-column" key={`${run.algorithm}-${run.completedAt}-${index}`} title={`${run.algorithm}: ${run.found ? value : 'No route'}`}>
                    <span className="chart-value">{Number(value).toFixed(metric.key === 'cost' ? 1 : 0)}</span>
                    <div className={`chart-bar ${metric.color}`} style={{ height: `${Math.max(8, (value / maximum) * 100)}%` }} />
                    <span className="chart-label">{run.algorithm === 'Greedy Best-First Search' ? 'Greedy' : run.algorithm}</span>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </section>
  );
}

export default function MetricsPanel({ result, runs }) {
  return (
    <>
      {result && (
        <section className="workspace-panel telemetry-panel" aria-labelledby="telemetry-title">
          <div className="panel-heading">
            <div>
              <p className="panel-kicker">LATEST RESULT</p>
              <h2 id="telemetry-title">Route telemetry</h2>
            </div>
            <span className="status-pill">{result.found ? 'SUCCESS' : 'NO ROUTE'}</span>
          </div>
          <dl className="telemetry-list">
            <div><dt>Route</dt><dd>{result.path.join(' → ') || 'No route found'}</dd></div>
            <div><dt>Total cost</dt><dd>{result.found ? result.cost.toFixed(2) : 'N/A'}</dd></div>
            <div><dt>Explored</dt><dd>{result.visitedSequence.length} nodes</dd></div>
            <div><dt>Search sequence</dt><dd>{result.visitedSequence.join(' → ')}</dd></div>
          </dl>
        </section>
      )}
      <ResultsTable runs={runs} />
      <ResultsCharts runs={runs} />
    </>
  );
}
