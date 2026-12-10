import assert from "node:assert/strict";
import { test } from "node:test";
import {
	MAX_CSV_IMPORT_BYTES,
	parseCustomTableCsv,
} from "./workspace-table-row-import.ts";
import { serializeRowsToCsv } from "./workspace-table-row-csv.ts";
import type { TableColumn } from "./workspace-table-row-sorting.ts";

const columns: TableColumn[] = [
	{ id: "name", name: "Name", type: "TEXT" },
	{ id: "amount", name: "Amount", type: "NUMBER" },
	{ id: "day", name: "Day", type: "DATE" },
	{ id: "active", name: "Active", type: "BOOLEAN" },
];

test("parses BOM, CRLF, reordered headers, quoting, and empty cells", () => {
	const preview = parseCustomTableCsv(
		'\uFEFFActive,Name,Amount,Day\r\ntrue,"First, item",3.5,2026-12-10\r\nfalse,"Say ""Hi""\nagain",  ,2026-12-11\r\n',
		columns,
	);

	assert.deepEqual(preview.errors, []);
	assert.deepEqual(preview.rows, [
		{
			rowNumber: 2,
			values: {
				active: true,
				name: "First, item",
				amount: 3.5,
				day: "2026-12-10",
			},
		},
		{
			rowNumber: 3,
			values: {
				active: false,
				name: 'Say "Hi"\nagain',
				day: "2026-12-11",
			},
		},
	]);
});

test("rejects duplicate or non-matching headers", () => {
	assert.deepEqual(parseCustomTableCsv("Name,Name\na,b", columns).errors, [
		"CSV headers must be unique, match table columns, and include every writable column.",
	]);
	assert.deepEqual(parseCustomTableCsv("Name\na", columns).errors, [
		"CSV headers must be unique, match table columns, and include every writable column.",
	]);
});

test("requires writable headers and ignores included formula values", () => {
	const formulaColumns: TableColumn[] = [
		...columns,
		{
			id: "total",
			name: "Total",
			type: "NUMBER",
			formula: "@amount * 2",
		},
	];
	const exported = serializeRowsToCsv(formulaColumns, [
		{
			id: "computed",
			tableId: "table-1",
			values: {
				name: "Plan",
				amount: 3,
				day: "2026-12-10",
				active: true,
				total: 6,
			},
			createdAt: "2026-01-01T00:00:00.000Z",
			updatedAt: "2026-01-01T00:00:00.000Z",
		},
		{
			id: "formula-error",
			tableId: "table-1",
			values: { amount: 0 },
			formulaErrors: { total: "#DIV/0!" },
			createdAt: "2026-01-02T00:00:00.000Z",
			updatedAt: "2026-01-02T00:00:00.000Z",
		},
	]);
	const preview = parseCustomTableCsv(exported, formulaColumns);

	assert.deepEqual(preview.errors, []);
	assert.deepEqual(preview.rows, [
		{
			rowNumber: 2,
			values: {
				name: "Plan",
				amount: 3,
				day: "2026-12-10",
				active: true,
			},
		},
		{
			rowNumber: 3,
			values: { amount: 0 },
		},
	]);
	assert.deepEqual(
		parseCustomTableCsv(
			"Name,Amount,Day,Active\r\nPlan,3,2026-12-10,true\r\n",
			formulaColumns,
		).errors,
		[],
	);
});

test("reports row width and typed-value errors without returning partial rows", () => {
	const preview = parseCustomTableCsv(
		"Name,Amount,Day,Active\r\nvalid,2,2026-01-01,true\r\nbad,Infinity,2026-02-30,maybe\r\nshort,2\r\n",
		columns,
	);

	assert.deepEqual(preview.errors, [
		"Row 3: invalid number value.",
		"Row 4: expected 4 fields.",
	]);
	assert.deepEqual(preview.rows, [
		{
			rowNumber: 2,
			values: { name: "valid", amount: 2, day: "2026-01-01", active: true },
		},
	]);
});

test("rejects malformed quoting", () => {
	assert.deepEqual(
		parseCustomTableCsv('Name,Amount,Day,Active\n"open', columns),
		{
			rows: [],
			errors: ["The CSV file is malformed."],
		},
	);
});

test("rejects non-decimal numbers, invalid dates, and invalid booleans", () => {
	assert.deepEqual(
		parseCustomTableCsv(
			"Name,Amount,Day,Active\nitem,0x10,2026-01-01,true",
			columns,
		).errors,
		["Row 2: invalid number value."],
	);
	assert.deepEqual(
		parseCustomTableCsv(
			"Name,Amount,Day,Active\nitem,1,2026-02-30,true",
			columns,
		).errors,
		["Row 2: invalid date value."],
	);
	assert.deepEqual(
		parseCustomTableCsv(
			"Name,Amount,Day,Active\nitem,1,2026-02-28,yes",
			columns,
		).errors,
		["Row 2: invalid boolean value."],
	);
});

test("enforces the row and file-size limits", () => {
	const tooManyRows = `Name,Amount,Day,Active\n${"a,1,2026-01-01,true\n".repeat(101)}`;
	assert.deepEqual(parseCustomTableCsv(tooManyRows, columns).errors, [
		"CSV files must contain between 1 and 100 data rows.",
	]);

	const tooLarge = `Name,Amount,Day,Active\n${"x".repeat(MAX_CSV_IMPORT_BYTES)}`;
	assert.deepEqual(parseCustomTableCsv(tooLarge, columns).errors, [
		"CSV files must be 64 KiB or smaller.",
	]);
});
