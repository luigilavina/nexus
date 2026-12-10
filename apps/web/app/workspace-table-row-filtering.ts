import type { TableColumn, TableRow } from "./workspace-table-row-sorting.ts";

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
