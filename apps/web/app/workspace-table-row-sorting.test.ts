import assert from "node:assert/strict";
import { test } from "node:test";
import {
	type RowSort,
	sortTableRows,
	type TableColumn,
	type TableRow,
} from "./workspace-table-row-sorting.ts";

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
