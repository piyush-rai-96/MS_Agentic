import { useMemo } from 'react';
import { TableV36 } from 'impact-ui/TableV36';

const COLUMNS = [
  { field: 'strategy', headerName: 'Strategy Name', flex: 1.6, minWidth: 200 },
  { field: 'start', headerName: 'Start Date', flex: 1, minWidth: 110 },
  { field: 'end', headerName: 'End Date', flex: 1, minWidth: 110 },
  { field: 'createdBy', headerName: 'Created By', flex: 1.2, minWidth: 140 },
];

/** Compact strategy list for chat replies, with an optional extra column. */
export function StrategyTable({ rows, title, extra }) {
  const columnDefs = useMemo(() => (extra ? [...COLUMNS, { flex: 1, minWidth: 140, ...extra }] : COLUMNS), [extra]);
  return (
    <div className="copilot-table-wrap">
      <TableV36
        tableHeader={title}
        columnDefs={columnDefs}
        defaultColDef={{ sortable: true, resizable: true }}
        rowData={rows}
        getRowId={(p) => p.data.id}
        rowHeight="compact"
        domLayout="autoHeight"
        hideTableSetting
        hideTableFormat
        hideTableActions
        hideRowHeightOptionMenu
        emptyStateText="No strategies"
      />
    </div>
  );
}
