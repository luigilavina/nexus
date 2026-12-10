import type {
	ColumnType,
	RowValue,
	TableColumn,
} from "./workspace-table-row-sorting";
import {
	getWritableColumns,
	isFormulaColumn,
} from "./workspace-table-formula-display.ts";

export const MAX_CSV_IMPORT_BYTES = 64 * 1024;
export const MAX_CSV_IMPORT_ROWS = 100;

export type CsvImportPreview = {
	rows: Array<{ rowNumber: number; values: Record<string, RowValue> }>;
	errors: string[];
};

function isCalendarDate(value: string): boolean {
	if (!/^(?!0000)\d{4}-\d{2}-\d{2}$/.test(value)) return false;
	const date = new Date(`${value}T00:00:00.000Z`);
	return (
		!Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value
	);
}

function parseCsvRecords(csv: string): string[][] {
	const input = csv.startsWith("\uFEFF") ? csv.slice(1) : csv;
	const records: string[][] = [];
	let record: string[] = [];
	let value = "";
	let quoted = false;
	let afterQuote = false;
	let endedWithNewline = false;

	for (let index = 0; index < input.length; index += 1) {
		const character = input[index];
		if (quoted) {
			if (character === '"') {
				if (input[index + 1] === '"') {
					value += '"';
					index += 1;
				} else {
					quoted = false;
					afterQuote = true;
				}
			} else {
				value += character;
			}
			endedWithNewline = false;
			continue;
		}

		if (
			afterQuote &&
			character !== "," &&
			character !== "\r" &&
			character !== "\n"
		) {
			throw new Error("Malformed CSV.");
		}
		if (character === '"') {
			if (value.length > 0 || afterQuote) throw new Error("Malformed CSV.");
			quoted = true;
			endedWithNewline = false;
		} else if (character === ",") {
			record.push(value);
			value = "";
			afterQuote = false;
			endedWithNewline = false;
		} else if (character === "\r" || character === "\n") {
			record.push(value);
			records.push(record);
			record = [];
			value = "";
			afterQuote = false;
			if (character === "\r" && input[index + 1] === "\n") index += 1;
			endedWithNewline = true;
		} else {
			value += character;
			afterQuote = false;
			endedWithNewline = false;
		}
	}

	if (quoted) throw new Error("Malformed CSV.");
	if (
		!endedWithNewline ||
		record.length > 0 ||
		value.length > 0 ||
		afterQuote
	) {
		record.push(value);
		records.push(record);
	}
	return records;
}

function parseValue(value: string, type: ColumnType): RowValue | undefined {
	if (value === "") return undefined;
	if (type !== "TEXT" && value.trim() === "") return undefined;
	switch (type) {
		case "TEXT":
			return value;
		case "NUMBER": {
			const numericValue = value.trim();
			if (!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(numericValue)) {
				return undefined;
			}
			const number = Number(numericValue);
			return Number.isFinite(number) ? number : undefined;
		}
		case "DATE": {
			const date = value.trim();
			return isCalendarDate(date) ? date : undefined;
		}
		case "BOOLEAN": {
			const boolean = value.trim().toLowerCase();
			if (boolean === "true") return true;
			if (boolean === "false") return false;
			return undefined;
		}
	}
}

export function parseCustomTableCsv(
	csv: string,
	columns: TableColumn[],
): CsvImportPreview {
	if (new TextEncoder().encode(csv).byteLength > MAX_CSV_IMPORT_BYTES) {
		return { rows: [], errors: ["CSV files must be 64 KiB or smaller."] };
	}

	let records: string[][];
	try {
		records = parseCsvRecords(csv);
	} catch {
		return { rows: [], errors: ["The CSV file is malformed."] };
	}

	const headers = records[0] ?? [];
	const errors: string[] = [];
	const knownColumnNames = new Set(columns.map((column) => column.name));
	if (
		new Set(headers).size !== headers.length ||
		headers.some((header) => !knownColumnNames.has(header)) ||
		getWritableColumns(columns).some((column) => !headers.includes(column.name))
	) {
		return {
			rows: [],
			errors: [
				"CSV headers must be unique, match table columns, and include every writable column.",
			],
		};
	}

	const dataRecords = records.slice(1);
	if (dataRecords.length < 1 || dataRecords.length > MAX_CSV_IMPORT_ROWS) {
		return {
			rows: [],
			errors: ["CSV files must contain between 1 and 100 data rows."],
		};
	}

	const columnByName = new Map(columns.map((column) => [column.name, column]));
	const rows: CsvImportPreview["rows"] = [];
	dataRecords.forEach((record, index) => {
		const rowNumber = index + 2;
		if (record.length !== headers.length) {
			errors.push(`Row ${rowNumber}: expected ${headers.length} fields.`);
			return;
		}

		const values: Record<string, RowValue> = {};
		let rowIsValid = true;
		for (const [columnIndex, cell] of record.entries()) {
			const column = columnByName.get(headers[columnIndex]);
			if (!column) {
				rowIsValid = false;
				break;
			}
			if (isFormulaColumn(column)) continue;
			const parsed = parseValue(cell, column.type);
			const isBlank =
				cell === "" || (column.type !== "TEXT" && cell.trim() === "");
			if (!isBlank && parsed === undefined) {
				errors.push(
					`Row ${rowNumber}: invalid ${column.type.toLowerCase()} value.`,
				);
				rowIsValid = false;
				break;
			}
			if (parsed !== undefined) values[column.id] = parsed;
		}
		if (rowIsValid) rows.push({ rowNumber, values });
	});

	return { rows, errors };
}
