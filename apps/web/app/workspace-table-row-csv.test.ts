import assert from "node:assert/strict";
import { test } from "node:test";
import { csvFilename, serializeRowsToCsv } from "./workspace-table-row-csv.ts";
import type { TableColumn, TableRow } from "./workspace-table-row-sorting.ts";

const columns: TableColumn[] = [
	{ id: "name", name: "Name", type: "TEXT" },
	{ id: "amount", name: "Amount", type: "NUMBER" },
	{ id: "active", name: "Active", type: "BOOLEAN" },
	{ id: "empty", name: "Empty", type: "TEXT" },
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

test("serializes headers, missing values, booleans, and negative numbers", () => {
	const csv = serializeRowsToCsv(columns, [
		row("one", { name: "Plan", amount: -2, active: false }),
	]);

	assert.equal(csv, "Name,Amount,Active,Empty\r\nPlan,-2,false,\r\n");
});

test("escapes commas, quotes, and embedded line breaks", () => {
	const csv = serializeRowsToCsv(columns, [
		row("one", { name: 'He said, "go"\r\nnext' }),
	]);

	assert.equal(
		csv,
		'Name,Amount,Active,Empty\r\n"He said, ""go""\r\nnext",,,\r\n',
	);
});

test("prefixes formula-like text but preserves numeric values", () => {
	const csv = serializeRowsToCsv(columns, [
		row("one", { name: "  =SUM(1,2)", amount: -5, active: true }),
	]);

	assert.equal(csv, 'Name,Amount,Active,Empty\r\n"\'  =SUM(1,2)",-5,true,\r\n');
});

test("exports computed values, blank cells, and stable formula errors", () => {
	const formulaColumns: TableColumn[] = [
		...columns,
		{
			id: "total",
			name: "Total",
			type: "NUMBER",
			formula: "@amount * 2",
		},
	];
	const csv = serializeRowsToCsv(formulaColumns, [
		row("computed", { amount: 3, total: 6 }),
		row("blank", { amount: 0 }),
		{
			...row("error", { amount: 0 }),
			formulaErrors: { total: "#DIV/0!" },
		},
	]);

	assert.equal(
		csv,
		"Name,Amount,Active,Empty,Total\r\n,3,,,6\r\n,0,,,\r\n,0,,,#DIV/0!\r\n",
	);
});

test("creates a filename from safe table ID characters only", () => {
	assert.equal(
		csvFilename("table/with spaces"),
		"unfoldd-table-table_with_spaces.csv",
	);
	assert.equal(csvFilename("///"), "unfoldd-table-___.csv");
});
