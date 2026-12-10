import type { TableColumn, TableRow } from "./workspace-table-row-sorting.ts";

export type TypedRowFilter = {
	columnId: string;
	value: string | number | boolean;
};

export function filterTableRows(
	rows: TableRow[],
	columns: TableColumn[],
	query: string,
): TableRow[] {
	const normalizedQuery = query.trim().toLocaleLowerCase("en");
	if (!normalizedQuery) return rows;

	const textColumnIds = columns
		.filter((column) => column.type === "TEXT")
		.map((column) => column.id);
	return rows.filter((row) =>
		textColumnIds.some((columnId) => {
			const value = row.values[columnId];
			return (
				typeof value === "string" &&
				value.toLocaleLowerCase("en").includes(normalizedQuery)
			);
		}),
	);
}

export function filterTableRowsByTypedValue(
	rows: TableRow[],
	columns: TableColumn[],
	filter: TypedRowFilter | null,
): TableRow[] {
	if (!filter) return rows;
	const column = columns.find((candidate) => candidate.id === filter.columnId);
	if (!column || column.type === "TEXT") return rows;

	return rows.filter((row) => {
		const value = row.values[column.id];
		if (column.type === "NUMBER") {
			return typeof value === "number" && value === filter.value;
		}
		if (column.type === "DATE") {
			return typeof value === "string" && value === filter.value;
		}
		return typeof value === "boolean" && value === filter.value;
	});
}
