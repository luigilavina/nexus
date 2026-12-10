import assert from "node:assert/strict";
import { test } from "node:test";
import {
	filterTableRows,
	filterTableRowsByTypedValue,
} from "./workspace-table-row-filtering.ts";
import {
	sortTableRows,
	type TableColumn,
	type TableRow,
} from "./workspace-table-row-sorting.ts";

const columns: TableColumn[] = [
	{ id: "name", name: "Name", type: "TEXT" },
	{ id: "notes", name: "Notes", type: "TEXT" },
	{ id: "amount", name: "Amount", type: "NUMBER" },
	{ id: "date", name: "Date", type: "DATE" },
	{ id: "active", name: "Active", type: "BOOLEAN" },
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

test("matches a case-insensitive substring in any text column", () => {
	const rows = [
		row("name-match", { name: "Nexus" }),
		row("notes-match", { notes: "A NEXUS project" }),
		row("number-only", { amount: 42 }),
	];

	assert.deepEqual(
		filterTableRows(rows, columns, "nExUs").map(({ id }) => id),
		["name-match", "notes-match"],
	);
	assert.deepEqual(filterTableRows(rows, columns, "no match"), []);
});

test("trims the query and returns all rows when it is empty", () => {
	const rows = [
		row("first", { name: "First" }),
		row("second", { name: "Second" }),
	];

	assert.deepEqual(
		filterTableRows(rows, columns, "  first  ").map(({ id }) => id),
		["first"],
	);
	assert.equal(filterTableRows(rows, columns, "   "), rows);
});

test("preserves input order and composes with the active sort", () => {
	const rows = [
		row("later", { name: "Plan later", amount: 2 }),
		row("earlier", { name: "Plan earlier", amount: 1 }),
	];

	assert.deepEqual(
		filterTableRows(rows, columns, "plan").map(({ id }) => id),
		["later", "earlier"],
	);
	assert.deepEqual(
		sortTableRows(filterTableRows(rows, columns, "plan"), columns, {
			columnId: "amount",
			direction: "ascending",
		}).map(({ id }) => id),
		["earlier", "later"],
	);
});

test("filters numeric columns by exact number and excludes missing values", () => {
	const rows = [
		row("match", { amount: 4 }),
		row("different", { amount: 5 }),
		row("missing", {}),
	];

	assert.deepEqual(
		filterTableRowsByTypedValue(rows, columns, {
			columnId: "amount",
			value: 4,
		}).map(({ id }) => id),
		["match"],
	);
});

test("filters date and boolean columns by exact typed values", () => {
	const rows = [
		row("match", { date: "2026-01-01", active: true }),
		row("different-date", { date: "2026-01-02", active: false }),
		row("missing", {}),
	];

	assert.deepEqual(
		filterTableRowsByTypedValue(rows, columns, {
			columnId: "date",
			value: "2026-01-01",
		}).map(({ id }) => id),
		["match"],
	);
	assert.deepEqual(
		filterTableRowsByTypedValue(rows, columns, {
			columnId: "active",
			value: false,
		}).map(({ id }) => id),
		["different-date"],
	);
	assert.deepEqual(
		filterTableRowsByTypedValue(rows, columns, {
			columnId: "active",
			value: true,
		}).map(({ id }) => id),
		["match"],
	);
});

test("combines typed filtering with text search and sorting", () => {
	const rows = [
		row("target-high", { name: "Target A", amount: 2, active: true }),
		row("target-low", { name: "Target B", amount: 1, active: true }),
		row("target-inactive", { name: "Target C", amount: 0, active: false }),
		row("other", { name: "Other", amount: 0, active: true }),
	];
	const textFiltered = filterTableRows(rows, columns, "target");
	const typedFiltered = filterTableRowsByTypedValue(textFiltered, columns, {
		columnId: "active",
		value: true,
	});

	assert.deepEqual(
		sortTableRows(typedFiltered, columns, {
			columnId: "amount",
			direction: "ascending",
		}).map(({ id }) => id),
		["target-low", "target-high"],
	);
});
