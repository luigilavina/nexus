export type ColumnType = "TEXT" | "NUMBER" | "DATE" | "BOOLEAN";
export type FormulaErrorCode = "#DIV/0!" | "#NUM!";
export type TableColumn = {
	id: string;
	name: string;
	type: ColumnType;
	formula?: string | null;
};
export type RowValue = string | number | boolean;
export type TableRow = {
	id: string;
	tableId: string;
	values: Record<string, RowValue>;
	formulaErrors?: Record<string, FormulaErrorCode>;
	createdAt: string;
	updatedAt: string;
};
export type RowSort = {
	columnId: string;
	direction: "ascending" | "descending";
};

const textCollator = new Intl.Collator("en", { sensitivity: "base" });

export function sortTableRows(
	rows: TableRow[],
	columns: TableColumn[],
	sort: RowSort | null,
): TableRow[] {
	if (!sort) return rows;
	const column = columns.find((candidate) => candidate.id === sort.columnId);
	if (!column) return rows;

	return rows
		.map((row, index) => ({ row, index }))
		.sort(
			({ row: left, index: leftIndex }, { row: right, index: rightIndex }) => {
				const leftValue = left.values[column.id];
				const rightValue = right.values[column.id];
				if (leftValue === undefined || rightValue === undefined) {
					if (leftValue === rightValue) return leftIndex - rightIndex;
					return leftValue === undefined ? 1 : -1;
				}

				let comparison = 0;
				switch (column.type) {
					case "TEXT":
						comparison = textCollator.compare(
							String(leftValue),
							String(rightValue),
						);
						break;
					case "NUMBER":
						comparison = Number(leftValue) - Number(rightValue);
						break;
					case "DATE":
						comparison = String(leftValue).localeCompare(String(rightValue));
						break;
					case "BOOLEAN":
						comparison = Number(leftValue) - Number(rightValue);
						break;
				}

				if (comparison === 0) return leftIndex - rightIndex;
				return sort.direction === "ascending" ? comparison : -comparison;
			},
		)
		.map(({ row }) => row);
}
