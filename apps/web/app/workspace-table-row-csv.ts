import type { TableColumn, TableRow } from "./workspace-table-row-sorting";
import { isFormulaColumn } from "./workspace-table-formula-display.ts";

function escapeCsvCell(value: string, protectFormula: boolean): string {
	const safeValue =
		protectFormula && /^[=+\-@]/.test(value.trimStart()) ? `'${value}` : value;
	if (/[",\r\n]/.test(safeValue)) {
		return `"${safeValue.replaceAll('"', '""')}"`;
	}
	return safeValue;
}

function serializeValue(value: string | number | boolean | undefined): string {
	if (value === undefined) return "";
	return String(value);
}

export function serializeRowsToCsv(
	columns: TableColumn[],
	rows: TableRow[],
): string {
	const header = columns
		.map((column) => escapeCsvCell(column.name, true))
		.join(",");
	const records = rows.map((row) =>
		columns
			.map((column) => {
				const value = row.formulaErrors?.[column.id] ?? row.values[column.id];
				return escapeCsvCell(
					serializeValue(value),
					column.type === "TEXT" && !isFormulaColumn(column),
				);
			})
			.join(","),
	);
	return `${[header, ...records].join("\r\n")}\r\n`;
}

export function csvFilename(tableId: string): string {
	const safeTableId = tableId.replace(/[^a-zA-Z0-9_-]/g, "_") || "table";
	return `unfoldd-table-${safeTableId}.csv`;
}
