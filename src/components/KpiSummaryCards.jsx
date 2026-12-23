import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button } from 'impact-ui/Button';
import { Card } from 'impact-ui/Card';
import { getKpiCards } from '../data/dashboardData';
import { ChevronLeftIcon, ChevronRightIcon, CloseFullscreenIcon, OpenInFullIcon } from '../icons';

function KpiCard({ label, icon, metrics }) {
  return (
    <Card className="kpi-card" padding="12px" minHeight="auto">
      <div className="kpi-card-title">
        <span className="kpi-card-icon" aria-hidden="true">
          {icon}
        </span>
        {label}
      </div>
      <dl className="kpi-card-metrics">
        {metrics.map((metric) => (
          <div key={metric.label} className="kpi-card-metric">
            <dt>{metric.label}</dt>
            <dd>{metric.value}</dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}

function useScrollEdges(trackRef, enabled) {
  const [edges, setEdges] = useState({ start: true, end: true });

  const update = useCallback(() => {
    const track = trackRef.current;
    if (!track) return;
    setEdges({
      start: track.scrollLeft <= 1,
      end: track.scrollLeft + track.clientWidth >= track.scrollWidth - 1,
    });
  }, [trackRef]);

  useEffect(() => {
    if (!enabled) return undefined;
    update();
    const observer = new ResizeObserver(update);
    observer.observe(trackRef.current);
    return () => observer.disconnect();
  }, [enabled, trackRef, update]);

  return [edges, update];
}

/**
 * KPI totals for the chart mode on screen: a scrollable strip by default,
 * or every card in a grid when expanded.
 */
export default function KpiSummaryCards({ mode }) {
  const cards = useMemo(() => getKpiCards(mode), [mode]);
  const [expanded, setExpanded] = useState(false);
  const trackRef = useRef(null);
  const [edges, updateEdges] = useScrollEdges(trackRef, !expanded);
  const variant = mode === 'businessReport' ? 'business' : 'strategy';

  useEffect(() => {
    trackRef.current?.scrollTo({ left: 0 });
    updateEdges();
  }, [mode, updateEdges]);

  const scrollBy = (direction) =>
    trackRef.current.scrollBy({ left: direction * trackRef.current.clientWidth * 0.8, behavior: 'smooth' });

  return (
    <section className={`kpi-summary kpi-summary--${variant}`} aria-label="KPI">
      <div className="kpi-summary-header">
        <h3 className="kpi-summary-title">KPI</h3>
        <Button
          variant="secondary"
          size="small"
          icon={expanded ? <CloseFullscreenIcon /> : <OpenInFullIcon />}
          aria-label={expanded ? 'Collapse KPIs' : 'Expand KPIs'}
          aria-expanded={expanded}
          onClick={() => setExpanded((v) => !v)}
        />
      </div>

      {expanded ? (
        <div className="kpi-summary-grid">
          {cards.map((card) => (
            <KpiCard key={card.id} {...card} />
          ))}
        </div>
      ) : (
        <div className="kpi-summary-strip">
          {!edges.start && (
            <div className="kpi-summary-nav kpi-summary-nav--prev">
              <Button
                variant="secondary"
                size="small"
                icon={<ChevronLeftIcon />}
                aria-label="Previous KPIs"
                onClick={() => scrollBy(-1)}
              />
            </div>
          )}
          <div className="kpi-summary-track" ref={trackRef} onScroll={updateEdges}>
            {cards.map((card) => (
              <KpiCard key={card.id} {...card} />
            ))}
          </div>
          {!edges.end && (
            <div className="kpi-summary-nav kpi-summary-nav--next">
              <Button
                variant="secondary"
                size="small"
                icon={<ChevronRightIcon />}
                aria-label="Next KPIs"
                onClick={() => scrollBy(1)}
              />
            </div>
          )}
        </div>
      )}
    </section>
  );
}
