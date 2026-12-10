import { isFormulaColumn } from "./workspace-table-formula-display.ts";
import type { TableColumn } from "./workspace-table-row-sorting.ts";

export function getFormulaReferenceColumns(
	columns: TableColumn[],
): TableColumn[] {
	return columns.filter(
		(column) => column.type === "NUMBER" && !isFormulaColumn(column),
	);
}

export function insertFormulaReference(
	formula: string,
	token: string,
	selectionStart: number,
	selectionEnd: number,
): { formula: string; caretPosition: number } {
	const start = Math.max(0, Math.min(selectionStart, formula.length));
	const end = Math.max(start, Math.min(selectionEnd, formula.length));
	const prefix = formula.slice(0, start);
	const insertion =
		prefix.endsWith("@") && token.startsWith("@") ? token.slice(1) : token;
	const nextFormula = `${prefix}${insertion}${formula.slice(end)}`;
	return { formula: nextFormula, caretPosition: start + insertion.length };
}
