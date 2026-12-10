import type {
	FormulaErrorCode,
	TableColumn,
	TableRow,
} from "./workspace-table-row-sorting";

const formulaErrorCodes: FormulaErrorCode[] = ["#DIV/0!", "#NUM!"];

export function isFormulaColumn(column: Pick<TableColumn, "formula">): boolean {
	return typeof column.formula === "string" && column.formula.trim() !== "";
}

export function getWritableColumns(columns: TableColumn[]): TableColumn[] {
	return columns.filter((column) => !isFormulaColumn(column));
}

export function isFormulaErrorMap(
	value: unknown,
	columns: TableColumn[],
): value is Record<string, FormulaErrorCode> {
	if (typeof value !== "object" || value === null || Array.isArray(value)) {
		return false;
	}

	const formulaColumnIds = new Set(
		columns.filter(isFormulaColumn).map((column) => column.id),
	);
	return Object.entries(value).every(
		([columnId, error]) =>
			formulaColumnIds.has(columnId) &&
			formulaErrorCodes.includes(error as FormulaErrorCode),
	);
}

export function hasValidFormulaErrors(
	value: unknown,
	columns: TableColumn[],
): boolean {
	return value === undefined || isFormulaErrorMap(value, columns);
}

export function getTableCellDisplayValue(
	column: TableColumn,
	row: TableRow,
): string {
	const formulaError = row.formulaErrors?.[column.id];
	if (formulaError) return formulaError;

	const value = row.values[column.id];
	if (value === undefined) return "—";
	if (column.type === "BOOLEAN") return value ? "Yes" : "No";
	return String(value);
}
