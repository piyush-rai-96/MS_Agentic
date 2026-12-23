import { useEffect, useState } from 'react';

const ACTIVE_PRODUCTS = [
  { name: 'PriceSmart', color: '#f5b82e' },
  { name: 'AssortSmart', color: '#5b7cf0' },
  { name: 'AllocationSmart', color: '#e77fc0' },
  { name: 'MarkSmart', color: '#2bb5a5' },
];

const OTHER_PRODUCTS = [
  'AttributeSmart',
  'PlanSmart',
  'InventorySmart',
  'TradeSmart',
  'TestSmart',
  'SpaceSmart',
  'AuditSmart',
  'PackSmart',
  'ADA',
  'ForecastSmart',
  'SourceSmart',
  'ColorSmart',
];

function ProductsScreen() {
  return (
    <div className="mock">
      <p className="mock-heading">Your active products</p>
      <div className="mock-grid">
        {ACTIVE_PRODUCTS.map((p) => (
          <div key={p.name} className="mock-product">
            <span className="mock-icon" style={{ background: p.color }} />
            <span className="mock-product-text">
              <b>{p.name}</b>
              <i />
            </span>
            <span className="mock-toggle on" />
          </div>
        ))}
      </div>
      <p className="mock-heading">Other products</p>
      <div className="mock-grid">
        {OTHER_PRODUCTS.map((name) => (
          <div key={name} className="mock-product">
            <span className="mock-icon muted" />
            <span className="mock-product-text">
              <b>{name}</b>
              <i />
            </span>
            <span className="mock-toggle" />
          </div>
        ))}
      </div>
    </div>
  );
}

function WorkbenchScreen() {
  return (
    <div className="mock">
      <div className="mock-toolbar">
        <p className="mock-heading">Markdown workbench</p>
        <span className="mock-pill" />
      </div>
      <div className="mock-filters">
        {Array.from({ length: 4 }).map((_, i) => (
          <span key={i} />
        ))}
      </div>
      <div className="mock-table">
        {Array.from({ length: 9 }).map((_, row) => (
          <div key={row} className={row === 0 ? 'mock-row header' : 'mock-row'}>
            {Array.from({ length: 5 }).map((__, col) => (
              <span key={col} style={{ width: `${[28, 16, 16, 18, 12][col]}%` }} />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

const KPIS = [
  ['Total revenue', '2.0M'],
  ['Units sold', '29.2K'],
  ['Net sales', '$ 6.4M'],
  ['Net margin', '$ 4M'],
  ['Inventory', '4M'],
];

function DashboardScreen() {
  return (
    <div className="mock">
      <div className="mock-kpis">
        {KPIS.map(([label, value]) => (
          <div key={label} className="mock-kpi">
            <i>{label}</i>
            <b>{value}</b>
          </div>
        ))}
      </div>
      <div className="mock-charts">
        {[
          [55, 70, 82, 48],
          [38, 22, 30, 18, 10],
        ].map((bars, panel) => (
          <div key={panel} className="mock-chart">
            <span className="mock-chart-title" />
            <div className="mock-bars">
              {bars.map((h, i) => (
                <span key={i} style={{ height: `${h}%` }} />
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

const SLIDES = [ProductsScreen, WorkbenchScreen, DashboardScreen];

export default function ProductCarousel({ interval = 4000 }) {
  const [active, setActive] = useState(0);

  useEffect(() => {
    const id = setTimeout(() => setActive((i) => (i + 1) % SLIDES.length), interval);
    return () => clearTimeout(id);
  }, [active, interval]);

  return (
    <div className="carousel">
      <div className="imac" aria-hidden="true">
        <div className="imac-display">
          <div className="imac-screen">
            {SLIDES.map((Slide, i) => (
              <div key={i} className={i === active ? 'slide active' : 'slide'}>
                <Slide />
              </div>
            ))}
          </div>
          <div className="imac-chin">
            <span className="imac-badge" />
          </div>
        </div>
        <div className="imac-neck" />
        <div className="imac-base" />
      </div>

      <div className="carousel-dots" role="tablist" aria-label="Product previews">
        {SLIDES.map((_, i) => (
          <button
            key={i}
            type="button"
            role="tab"
            aria-selected={i === active}
            aria-label={`Show preview ${i + 1}`}
            className={i === active ? 'active' : undefined}
            onClick={() => setActive(i)}
          />
        ))}
      </div>
    </div>
  );
}
