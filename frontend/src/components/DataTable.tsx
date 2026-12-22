import {
  columnFilteringFeature,
  createFilteredRowModel,
  createPaginatedRowModel,
  createSortedRowModel,
  filterFns,
  flexRender,
  rowPaginationFeature,
  rowSelectionFeature,
  rowSortingFeature,
  sortFns,
  tableFeatures,
  useTable,
  type ColumnDef,
} from "@tanstack/react-table";
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight } from "lucide-react";
import { useMemo } from "react";
import { Button } from "./ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "./ui/table";

const features = tableFeatures({
  columnFilteringFeature,
  rowSortingFeature,
  rowPaginationFeature,
  rowSelectionFeature,
  filteredRowModel: createFilteredRowModel(),
  sortedRowModel: createSortedRowModel(),
  paginatedRowModel: createPaginatedRowModel(),
  filterFns,
  sortFns,
});

type Row = Record<string, unknown>;
export type DataColumn = ColumnDef<typeof features, Row>;

export function DataTable({
  columns,
  data,
  empty,
  pageSize = 12,
}: {
  columns: DataColumn[];
  data: Row[];
  empty: string;
  pageSize?: number;
}) {
  const table = useTable({
    features,
    columns,
    data,
    initialState: { pagination: { pageIndex: 0, pageSize } },
    getRowId: (row, index) => String(row.id ?? index),
  });

  const selected = table.getSelectedRowModel().rows.length;
  const pageCount = Math.max(1, table.getPageCount());
  const pageIndex = table.state.pagination.pageIndex;
  const rows = table.getRowModel().rows;

  const mobileRows = useMemo(() => rows, [rows]);

  return (
    <div className="grid gap-3">
      {selected > 0 && (
        <p className="text-sm font-semibold text-sea">{selected} registro{selected === 1 ? "" : "s"} seleccionado{selected === 1 ? "" : "s"}</p>
      )}
      <div className="hidden overflow-x-auto rounded-3xl border border-[#d7e3ea] bg-white md:block">
        <Table>
          <TableHeader>
            {table.getHeaderGroups().map((group) => (
              <TableRow key={group.id} className="hover:bg-foam">
                {group.headers.map((header) => (
                  <TableHead key={header.id}>
                    {header.isPlaceholder ? null : flexRender(header.column.columnDef.header, header.getContext())}
                  </TableHead>
                ))}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {rows.length === 0 ? (
              <TableRow>
                <TableCell className="py-10 text-center text-[#5b717a]" colSpan={columns.length}>
                  <p className="font-semibold text-navy">Sin registros para mostrar</p>
                  <p className="mt-1 text-sm">{empty}</p>
                </TableCell>
              </TableRow>
            ) : (
              rows.map((row) => (
                <TableRow key={row.id} className={row.getIsSelected() ? "bg-foam" : ""}>
                  {row.getAllCells().map((cell) => (
                    <TableCell key={cell.id}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</TableCell>
                  ))}
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      <div className="grid gap-3 md:hidden">
        {mobileRows.length === 0 ? (
          <div className="rounded-3xl border border-[#d7e3ea] bg-white p-5 text-sm text-[#5b717a]">
            <p className="font-semibold text-navy">Sin registros para mostrar</p>
            <p className="mt-1">{empty}</p>
          </div>
        ) : (
          mobileRows.map((row) => (
            <article key={row.id} className="rounded-3xl border border-[#d7e3ea] bg-white p-4 shadow-sm">
              {row.getAllCells().map((cell) => (
                <div key={cell.id} className="flex items-start justify-between gap-3 border-t border-[#eef3f6] py-2 first:border-t-0 first:pt-0">
                  <span className="text-xs font-bold uppercase tracking-wide text-sea">
                    {typeof cell.column.columnDef.header === "string" ? cell.column.columnDef.header : cell.column.id}
                  </span>
                  <span className="text-right text-sm">{flexRender(cell.column.columnDef.cell, cell.getContext())}</span>
                </div>
              ))}
            </article>
          ))
        )}
      </div>

      {data.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-[#5b717a]">
          <p>{data.length} registro{data.length === 1 ? "" : "s"} · página {pageIndex + 1} de {pageCount}</p>
          <div className="flex gap-2">
            <Button variant="secondary" size="sm" disabled={!table.getCanPreviousPage()} onClick={() => table.previousPage()}>
              <ChevronLeft size={14} /> Anterior
            </Button>
            <Button variant="secondary" size="sm" disabled={!table.getCanNextPage()} onClick={() => table.nextPage()}>
              Siguiente <ChevronRight size={14} />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

export function SortButton({ label, sorted, onClick }: { label: string; sorted: false | "asc" | "desc"; onClick: () => void }) {
  return (
    <button type="button" className="inline-flex items-center gap-1" onClick={onClick}>
      {label}
      {sorted === "asc" ? <ArrowUp size={12} /> : sorted === "desc" ? <ArrowDown size={12} /> : <ArrowUpDown size={12} className="opacity-40" />}
    </button>
  );
}
