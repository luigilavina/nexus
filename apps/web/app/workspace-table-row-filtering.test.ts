import assert from "node:assert/strict";
import { test } from "node:test";
import { filterTableRows } from "./workspace-table-row-filtering.ts";
import {
	sortTableRows,
	type TableColumn,
	type TableRow,
} from "./workspace-table-row-sorting.ts";

const columns: TableColumn[] = [
	{ id: "name", name: "Name", type: "TEXT" },
	{ id: "notes", name: "Notes", type: "TEXT" },
	{ id: "amount", name: "Amount", type: "NUMBER" },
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
