import type { TableColumn, TableRow } from "./workspace-table-row-sorting";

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
			.map((column) =>
				escapeCsvCell(
					serializeValue(row.values[column.id]),
					column.type === "TEXT",
				),
			)
			.join(","),
	);
	return `${[header, ...records].join("\r\n")}\r\n`;
}

export function csvFilename(tableId: string): string {
	const safeTableId = tableId.replace(/[^a-zA-Z0-9_-]/g, "_") || "table";
	return `nexus-table-${safeTableId}.csv`;
}
