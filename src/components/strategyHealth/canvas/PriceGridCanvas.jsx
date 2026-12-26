// The Step 3 price grid in the Canvas. Bulk mode is the Use Case 1 bulk edit on the live strategy:
// classes pre-filtered to the deep discounts, pick rows and PCDs, set a new maximum (or edit any
// cell), and save it as a draft — live prices never change. Clone mode is a read-only view.

import { useMemo, useState } from 'react';
import { Button } from 'impact-ui/Button';
import { Checkbox } from 'impact-ui/Checkbox';
import { Input } from 'impact-ui/Input';
import { TableV36 } from 'impact-ui/TableV36';
import { canvasActions, getCanvas } from '../../../data/strategyHealth/canvasStore';
import { scenarioById, unitMoney } from '../../../data/strategyHealth/engine';
import { STRATEGY } from '../../../data/strategyHealth/seed';
import { DISCOUNT_CAP, OPEN_PCDS, workbenchRows } from '../../../data/strategyHealth/workbench';
import { Pill, Tiles } from '../parts';
import CanvasShell, { IrisNote } from './CanvasShell';

const integer = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const priced = (row, discount) => `${discount}% · ${unitMoney(row.price * (1 - discount / 100))}`;
const ROW_SELECTION = { mode: 'multiRow', headerCheckbox: true };
const SELECTION_COLUMN = { pinned: 'left', width: 48 };
const plural = (n, word, many = `${word}s`) => `${n} ${n === 1 ? word : many}`;

const BASE_COLUMNS = [
  { headerName: 'Product', field: 'product', pinned: 'left', width: 150 },
  { headerName: 'Units', field: 'units', type: 'rightAligned', valueFormatter: (p) => integer.format(p.value), width: 82 },
  { headerName: 'Ticket', field: 'price', type: 'rightAligned', valueFormatter: (p) => unitMoney(p.value), width: 82 },
  { headerName: 'PCD 1 · done', colId: 'pcd1', type: 'rightAligned', valueGetter: (p) => p.data.pcd1, valueFormatter: (p) => priced(p.data, p.value), cellClass: 'ag-right-aligned-cell sh-past', width: 124 },
];

const finalClass = (i) => (p) =>
  ['ag-right-aligned-cell', p.value > DISCOUNT_CAP && 'sh-deep', p.value !== p.data.original[i] && 'sh-changed'].filter(Boolean).join(' ');

function bulkColumns() {
  return [
    ...BASE_COLUMNS,
    ...OPEN_PCDS.map((pcd, i) => ({
      headerName: pcd,
      colId: `final-${i}`,
      type: 'rightAligned',
      editable: true,
      valueGetter: (p) => p.data.final[i],
      valueFormatter: (p) => priced(p.data, p.value),
      cellClass: finalClass(i),
      width: 124,
    })),
  ];
}

function cloneColumns() {
  return [
    ...BASE_COLUMNS,
    ...OPEN_PCDS.map((pcd, i) => ({
      headerName: pcd,
      children: [
        { headerName: 'IA Reco.', colId: `reco-${i}`, type: 'rightAligned', valueGetter: (p) => p.data.reco[i], valueFormatter: (p) => priced(p.data, p.value), width: 124 },
        { headerName: 'Finalized', colId: `final-${i}`, type: 'rightAligned', valueGetter: (p) => p.data.final[i], valueFormatter: (p) => priced(p.data, p.value), cellClass: finalClass(i), width: 124 },
      ],
    })),
  ];
}

/** Count of open-PCD cells that differ from what's live. */
const changedCells = (rows) => rows.reduce((n, r) => n + r.final.filter((d, i) => d !== r.original[i]).length, 0);

export default function PriceGridCanvas({ open, mode, filter = '50', cloneId }) {
  const bulk = mode === 'bulk';
  const scenario = bulk ? null : scenarioById(cloneId);
  const minShown = filter === '60' ? 60 : 50;
  const columnDefs = useMemo(() => (bulk ? bulkColumns() : cloneColumns()), [bulk]);

  // Filtered on the live prices, so capped rows stay in view and a saved draft reopens intact.
  const [loaded] = useState(() => {
    const draft = bulk ? getCanvas().draft?.rows : null;
    const all = workbenchRows(scenario).map((r) => ({ ...r, original: r.final, final: draft?.[r.id] ?? r.final }));
    return bulk ? all.filter((r) => r.original.some((d) => d >= minShown)) : all;
  });
  const [rows, setRows] = useState(loaded);
  const [selected, setSelected] = useState(() => loaded.map((r) => r.id));
  const [scope, setScope] = useState(() => OPEN_PCDS.map(() => true));
  const [cap, setCap] = useState(String(DISCOUNT_CAP));

  const capValue = Number(cap);
  const capValid = cap !== '' && Number.isInteger(capValue) && capValue >= 0 && capValue <= 100;
  const affected = capValid
    ? rows.filter((r) => selected.includes(r.id)).reduce((n, r) => n + r.final.filter((d, i) => scope[i] && d > capValue).length, 0)
    : 0;
  const dirty = rows.some((r, k) => r.final.some((d, i) => d !== loaded[k].final[i]));
  const changed = changedCells(rows);
  const deep = rows.reduce((n, r) => n + r.final.filter((d) => d > DISCOUNT_CAP).length, 0);
  const deepest = Math.max(...rows.flatMap((r) => r.final));

  const applyCap = () =>
    setRows((prev) =>
      prev.map((r) => (selected.includes(r.id) ? { ...r, final: r.final.map((d, i) => (scope[i] ? Math.min(d, capValue) : d)) } : r)),
    );

  const editCell = (e) => {
    const i = Number(e.column.getColId().split('-')[1]);
    const value = Number(String(e.newValue).replace('%', '').trim());
    if (e.newValue === '' || !Number.isFinite(value) || value < 0 || value > 100) return;
    setRows((prev) => prev.map((r) => (r.id === e.data.id ? { ...r, final: r.final.map((d, k) => (k === i ? Math.round(value) : d)) } : r)));
  };

  const save = () => {
    const merged = { ...getCanvas().draft?.rows, ...Object.fromEntries(rows.map((r) => [r.id, r.final])) };
    const count = workbenchRows(null).reduce((n, r) => n + (merged[r.id]?.filter((d, i) => d !== r.final[i]).length ?? 0), 0);
    if (count) canvasActions.saveDraft({ rows: merged, count });
    else canvasActions.clearDraft();
    canvasActions.close();
    canvasActions.toast(
      count
        ? `Draft saved: ${plural(count, 'discount')} updated on ${STRATEGY.code}. Live prices are unchanged.`
        : `Draft cleared on ${STRATEGY.code}. Prices match the live plan.`,
    );
  };

  if (!bulk) {
    return (
      <CanvasShell open={open} title={`IA recommended results · ${scenario.short}`} cancelLabel="Close">
        <div className="sh-canvas-head">
          <strong>{scenario.name}</strong>
          <Pill tone="info" label="Sandboxed clone · not live" />
        </div>
        <IrisNote>Per-PCD recommendation for this clone, next to its finalized price. It is read-only; nothing here changes the live strategy.</IrisNote>
        <TableV36 tableHeader="Price path by product class" columnDefs={columnDefs} rowData={rows} getRowId={(p) => p.data.id} height="380px" rowHeight="comfort" />
      </CanvasShell>
    );
  }

  return (
    <CanvasShell open={open} title={`Bulk-edit · ${minShown}%+ discounts`} saveLabel="Save update" saveDisabled={!dirty} onSave={save}>
      <div className="sh-canvas-head">
        <strong>
          {STRATEGY.name} <span className="sh-muted">({STRATEGY.code})</span>
        </strong>
        <Pill tone="warn" label="Saves as a draft · live prices unchanged" />
      </div>
      <IrisNote>
        I pre-filtered to the {plural(loaded.length, 'product class', 'product classes')} with {minShown}%+ markdowns and set the new maximum to{' '}
        {DISCOUNT_CAP}%, the break-even point. Apply it, or double-click any PCD cell to change it.
      </IrisNote>

      <Tiles
        columns={3}
        rows={[
          [`Above ${DISCOUNT_CAP}%`, plural(deep, 'price')],
          ['Deepest discount', `${deepest}%`],
          ['Changed from live', plural(changed, 'price')],
        ]}
      />

      <div className="sh-bulk-bar">
        <div className="sh-bulk-cap">
          <span className="sh-field-label">New max discount</span>
          <Input
            id="bulk-cap"
            type="number"
            size="small"
            value={cap}
            onChange={(e) => setCap(e.target.value)}
            isError={!capValid}
            rightIcon={<span className="sh-suffix">%</span>}
            inputProps={{ min: 0, max: 100, 'aria-label': 'New max discount percent' }}
          />
        </div>
        <div className="sh-bulk-scope">
          <span className="sh-field-label">Apply to</span>
          <div>
            {OPEN_PCDS.map((pcd, i) => (
              <Checkbox key={pcd} label={pcd} checked={scope[i]} onChange={() => setScope((s) => s.map((on, k) => (k === i ? !on : on)))} />
            ))}
          </div>
        </div>
        <Button variant="secondary" size="medium" disabled={!affected} onClick={applyCap}>
          {affected ? `Cap ${plural(affected, 'price')} at ${capValue}%` : capValid ? `Nothing above ${capValue}%` : 'Enter 0–100'}
        </Button>
      </div>

      <TableV36
        tableHeader={`${selected.length} of ${rows.length} classes selected`}
        columnDefs={columnDefs}
        rowData={rows}
        getRowId={(p) => p.data.id}
        rowSelection={ROW_SELECTION}
        selectionColumnDef={SELECTION_COLUMN}
        onFirstDataRendered={(e) => e.api.selectAll()}
        onSelectionChanged={(e) => setSelected(e.api.getSelectedRows().map((r) => r.id))}
        readOnlyEdit
        stopEditingWhenCellsLoseFocus
        onCellEditRequest={editCell}
        height="320px"
        rowHeight="comfort"
      />
    </CanvasShell>
  );
}
