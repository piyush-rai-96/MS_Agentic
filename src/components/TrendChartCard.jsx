import { useMemo, useState } from 'react';
import { Button } from 'impact-ui/Button';
import { Chart } from 'impact-ui/Chart';
import { Select } from 'impact-ui/Select';
import useSelectState from '../hooks/useSelectState';
import LevelFiltersPanel from './LevelFiltersPanel';
import { buildBusinessReportCsv, CHART_MODES, FORMATTERS, VIEW_BY_OPTIONS } from '../data/dashboardData';

function downloadCsv(filename, csv) {
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const link = Object.assign(document.createElement('a'), { href: url, download: filename });
  link.click();
  URL.revokeObjectURL(url);
}

function ModeChart({ mode, onSwitch }) {
  const config = CHART_MODES[mode];
  const kpi = useSelectState(config.kpiOptions);
  const viewBy = useSelectState(VIEW_BY_OPTIONS);
  const [panelOpen, setPanelOpen] = useState(false);

  const kpiKey = kpi.selectedOptions.value;
  const rotateLabels = config.rotateLabels && viewBy.selectedOptions.value === 'week';
  const kpiConfig = config.kpis[kpiKey];
  const format = FORMATTERS[kpiConfig.format];
  const { categories, series } = useMemo(
    () => config.getChart(kpiKey, viewBy.selectedOptions.value),
    [config, kpiKey, viewBy.selectedOptions.value],
  );

  const controls = (
    <div className="chart-controls">
      <Button variant="tertiary" size="medium" onClick={onSwitch}>
        {config.switchLabel}
      </Button>
      <Select {...kpi} label="Select KPI" labelOrientation="left" width="130px" minWidth="130px" />
      <Select {...viewBy} label="View By" labelOrientation="left" width="120px" minWidth="120px" />
    </div>
  );

  return (
    <>
      <Chart
        graphType="line"
        graphTitle={config.title}
        topRightOptions={controls}
        xAxisCategories={categories}
        xAxisTitle=""
        yAxisTitle={kpiConfig.label}
        seriesData={series}
        height={380}
        chartMarginBottom={rotateLabels ? 130 : 100}
        showDownloadButton={config.showDownload}
        showDownloadMenu={false}
        onChartDownload={() => setPanelOpen(true)}
        showExpandButton
        sharedTooltip
        xAxisOptions={{
          labels: rotateLabels ? { rotation: -45, style: { whiteSpace: 'nowrap' } } : { rotation: 0 },
        }}
        yAxisOptions={{ min: 0, labels: { formatter() { return format(this.value); } } }}
        customTooltipFormatter={(ctx) =>
          `<b>${ctx.points[0].category}</b><br/>` +
          ctx.points
            .map((p) => `<span style="color:${p.color}">●</span> ${p.series.name}: <b>${format(p.y)}</b>`)
            .join('<br/>')
        }
      />
      {config.showDownload && (
        <LevelFiltersPanel
          open={panelOpen}
          onClose={() => setPanelOpen(false)}
          onDownload={(levels) => {
            downloadCsv(
              `total-business-report-${kpiConfig.label.replace(/\W+/g, '-').toLowerCase()}.csv`,
              buildBusinessReportCsv(kpiKey, levels),
            );
            setPanelOpen(false);
          }}
        />
      )}
    </>
  );
}

/** KPI Overview / Total Business Report card; each mode keeps its own selections fresh on switch. */
export default function TrendChartCard({ mode, onModeChange }) {
  return (
    <section className="trend-chart-card">
      <ModeChart key={mode} mode={mode} onSwitch={() => onModeChange(CHART_MODES[mode].switchTo)} />
    </section>
  );
}
