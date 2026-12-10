import assert from "node:assert/strict";
import { test } from "node:test";
import {
	type RowSort,
	sortTableRows,
	type TableColumn,
	type TableRow,
} from "./workspace-table-row-sorting.ts";
import {
	getTableCellDisplayValue,
	getWritableColumns,
	hasValidFormulaErrors,
	isFormulaColumn,
	isFormulaErrorMap,
} from "./workspace-table-formula-display.ts";
import {
	getFormulaReferenceColumns,
	insertFormulaReference,
} from "./workspace-table-formula-editor.ts";

const columns: TableColumn[] = [
	{ id: "text", name: "Text", type: "TEXT" },
	{ id: "number", name: "Number", type: "NUMBER" },
	{ id: "date", name: "Date", type: "DATE" },
	{ id: "boolean", name: "Boolean", type: "BOOLEAN" },
];

function row(id: string, values: TableRow["values"]): TableRow {
	return {
		id,
		tableId: "table-1",
		values,
		createdAt: "2026-01-01T00:00:00.000Z",
		updatedAt: "2026-01-01T00:00:00.000Z",
	};
}

function ids(rows: TableRow[]): string[] {
	return rows.map(({ id }) => id);
}

function sort(columnId: string, direction: RowSort["direction"]): RowSort {
	return { columnId, direction };
}

test("sorts text without case and preserves equal-value order", () => {
	const rows = [
		row("first-apple", { text: "apple" }),
		row("banana", { text: "Banana" }),
		row("second-apple", { text: "Apple" }),
	];

	assert.deepEqual(
		ids(sortTableRows(rows, columns, sort("text", "ascending"))),
		["first-apple", "second-apple", "banana"],
	);
	assert.deepEqual(
		ids(sortTableRows(rows, columns, sort("text", "descending"))),
		["banana", "first-apple", "second-apple"],
	);
});

test("sorts numbers naturally and keeps missing values last both ways", () => {
	const rows = [
		row("ten", { number: 10 }),
		row("missing", {}),
		row("two-a", { number: 2 }),
		row("two-b", { number: 2 }),
	];

	assert.deepEqual(
		ids(sortTableRows(rows, columns, sort("number", "ascending"))),
		["two-a", "two-b", "ten", "missing"],
	);
	assert.deepEqual(
		ids(sortTableRows(rows, columns, sort("number", "descending"))),
		["ten", "two-a", "two-b", "missing"],
	);
});

test("sorts dates chronologically and booleans false before true", () => {
	const rows = [
		row("true", { date: "2026-03-01", boolean: true }),
		row("false", { date: "2026-01-01", boolean: false }),
	];

	assert.deepEqual(
		ids(sortTableRows(rows, columns, sort("date", "ascending"))),
		["false", "true"],
	);
	assert.deepEqual(
		ids(sortTableRows(rows, columns, sort("boolean", "ascending"))),
		["false", "true"],
	);
	assert.deepEqual(
		ids(sortTableRows(rows, columns, sort("boolean", "descending"))),
		["true", "false"],
	);
});

test("clearing the sort returns the original row order", () => {
	const rows = [row("second", { number: 2 }), row("first", { number: 1 })];

	assert.deepEqual(ids(sortTableRows(rows, columns, null)), [
		"second",
		"first",
	]);
});

test("identifies computed columns and displays computed results as read-only values", () => {
	const formulaColumn: TableColumn = {
		id: "total",
		name: "Total",
		type: "NUMBER",
		formula: "@number * 2",
	};
	const inputColumn = columns[1];
	const result = row("with-result", { total: 20 });
	const blank = row("blank", {});

	assert.equal(isFormulaColumn(formulaColumn), true);
	assert.equal(isFormulaColumn(inputColumn), false);
	assert.deepEqual(getWritableColumns([...columns, formulaColumn]), columns);
	assert.equal(getTableCellDisplayValue(formulaColumn, result), "20");
	assert.equal(getTableCellDisplayValue(formulaColumn, blank), "—");
	assert.equal(
		getTableCellDisplayValue(inputColumn, row("input", { number: 4 })),
		"4",
	);
});

test("displays only stable formula errors and validates their column IDs", () => {
	const formulaColumn: TableColumn = {
		id: "total",
		name: "Total",
		type: "NUMBER",
		formula: "@number / 0",
	};
	const formulaRow: TableRow = {
		...row("error", {}),
		formulaErrors: { total: "#DIV/0!" },
	};

	assert.equal(getTableCellDisplayValue(formulaColumn, formulaRow), "#DIV/0!");
	assert.equal(
		isFormulaErrorMap(formulaRow.formulaErrors, [formulaColumn]),
		true,
	);
	assert.equal(
		isFormulaErrorMap({ total: "internal error" }, [formulaColumn]),
		false,
	);
	assert.equal(isFormulaErrorMap({ number: "#NUM!" }, [formulaColumn]), false);
	assert.equal(hasValidFormulaErrors(undefined, [formulaColumn]), true);
	assert.equal(hasValidFormulaErrors({}, [formulaColumn]), true);
	assert.equal(hasValidFormulaErrors(null, [formulaColumn]), false);
});

test("formula reference picker excludes formulas and inserts at the selection", () => {
	const formulaColumns: TableColumn[] = [
		...columns,
		{
			id: "computed",
			name: "Computed",
			type: "NUMBER",
			formula: "@number * 2",
		},
	];
	assert.deepEqual(
		getFormulaReferenceColumns(formulaColumns).map((column) => column.id),
		["number"],
	);
	assert.deepEqual(insertFormulaReference("@number + 1", "@amount", 1, 7), {
		formula: "@amount + 1",
		caretPosition: 7,
	});
});
