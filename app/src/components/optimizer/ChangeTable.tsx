import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  useReactTable,
} from "@tanstack/react-table";
import { useMemo } from "react";

import { TABLE } from "../sheet/Panel";

export interface ChangeRow {
  id: string;
  label: string;
  current: string;
  next: string;
  /** Null when the two cannot be subtracted, such as a name. */
  change: string | null;
}

const column = createColumnHelper<ChangeRow>();

export const signed = (
  difference: number,
  digits: number,
  unit = ""
): string => {
  const size = Math.abs(difference).toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
  if (Number(size.replaceAll(",", "")) === 0) return "None";
  return `${difference > 0 ? "+" : "−"}${size}${unit ? ` ${unit}` : ""}`;
};

/** The current design beside a found one, a quantity to a row. */
export function ChangeTable({
  rows,
  nextLabel,
}: {
  rows: ChangeRow[];
  nextLabel: string;
}) {
  const columns = useMemo(
    () => [
      column.accessor("label", { header: "Quantity" }),
      column.accessor("current", { header: "Current design" }),
      column.accessor("next", {
        header: nextLabel,
        cell: ({ getValue }) => (
          <span className="font-medium text-ink">{getValue()}</span>
        ),
      }),
      column.accessor("change", { header: "Change" }),
    ],
    [nextLabel]
  );
  const table = useReactTable({
    data: rows,
    columns,
    getCoreRowModel: getCoreRowModel(),
  });

  return (
    <div className="overflow-x-auto">
      <table
        className={`${TABLE.table} text-right [&_td:first-child]:text-left [&_th:first-child]:text-left`}
      >
        <thead className={TABLE.head}>
          {table.getHeaderGroups().map((group) => (
            <tr key={group.id}>
              {group.headers.map((header) => (
                <th key={header.id} scope="col">
                  {flexRender(
                    header.column.columnDef.header,
                    header.getContext()
                  )}
                </th>
              ))}
            </tr>
          ))}
        </thead>
        <tbody className={TABLE.body}>
          {table.getRowModel().rows.map((row) => (
            <tr key={row.id}>
              {row.getVisibleCells().map((cell) => (
                <td key={cell.id}>
                  {flexRender(cell.column.columnDef.cell, cell.getContext())}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
