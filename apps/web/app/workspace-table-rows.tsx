"use client";

import {
	type ChangeEvent,
	type FormEvent,
	useCallback,
	useEffect,
	useRef,
	useState,
} from "react";
import { useLocale } from "./locale";
import LocalizedDateInput from "./localized-date-input";
import DeleteAction from "./delete-action";
import TrashIcon from "./trash-icon";
import {
	getTableCellDisplayValue,
	getWritableColumns,
	hasValidFormulaErrors,
	isFormulaColumn,
} from "./workspace-table-formula-display";
import {
	createNumericChartPoints,
	getNumericBarLayout,
	getNumericChartRange,
	type NumericChartPoint,
	type NumericChartRange,
} from "./workspace-table-row-chart.ts";
import { csvFilename, serializeRowsToCsv } from "./workspace-table-row-csv";
import {
	filterTableRows,
	filterTableRowsByTypedValue,
	type TypedRowFilter,
} from "./workspace-table-row-filtering";
import {
	type CsvImportPreview,
	MAX_CSV_IMPORT_BYTES,
	parseCustomTableCsv,
} from "./workspace-table-row-import";
import {
	type ColumnType,
	type RowSort,
	type RowValue,
	sortTableRows,
	type TableColumn,
	type TableRow,
} from "./workspace-table-row-sorting";

type LoadStatus = "loading" | "ready" | "error";

const columnTypeLabels: Record<ColumnType, string> = {
	TEXT: "Text",
	NUMBER: "Number",
	DATE: "Date",
	BOOLEAN: "Boolean",
};

type Props = {
	workspaceId: string;
	tableId: string;
	columns: TableColumn[];
	onSessionExpired: () => void;
};

type NumericBarChartProps = {
	columnName: string;
	points: NumericChartPoint[];
	range: NumericChartRange | null;
};

function NumericBarChart({ columnName, points, range }: NumericBarChartProps) {
	const { t } = useLocale();
	const headingId = "workspace-table-chart-heading";
	return (
		<figure aria-labelledby={headingId} className="space-y-3 p-3">
			<figcaption>
				<h5 className="font-medium" id={headingId}>
					{columnName} {t("by row")}
				</h5>
				<p className="text-xs text-slate-500">
					{t("Bars share a scale from")} {range?.min ?? 0} {t("to")}{" "}
					{range?.max ?? 0}
					{t(
						", with zero as the baseline. The table below provides the same data as text.",
					)}
				</p>
			</figcaption>
			{range === null ? (
				<p className="text-sm text-slate-600" role="status">
					{t("No plottable numeric values in the visible rows.")}
				</p>
			) : null}
			<div className="overflow-x-auto">
				<table className="min-w-full text-left text-sm">
					<caption className="sr-only">
						{t("Accessible values for the")} {columnName}{" "}
						{t("horizontal bar chart")}
					</caption>
					<thead className="sticky top-0 z-10 bg-brand-50 text-slate-700">
						<tr>
							<th className="px-3 py-2" scope="col">
								{t("Row")}
							</th>
							<th className="px-3 py-2" scope="col">
								{t("Value")}
							</th>
							<th className="px-3 py-2" scope="col">
								{t("Bar")}
							</th>
						</tr>
					</thead>
					<tbody className="divide-y divide-slate-200">
						{points.map((point) => {
							const layout =
								range === null ? null : getNumericBarLayout(point.value, range);
							return (
								<tr key={point.id}>
									<th className="px-3 py-2 font-normal" scope="row">
										{point.label}
									</th>
									<td className="px-3 py-2">
										{point.error
											? `${point.error} (not plotted)`
											: point.value === null
												? t("Blank (not plotted)")
												: String(point.value)}
									</td>
									<td className="px-3 py-2">
										<div
											aria-hidden="true"
											className="relative h-5 min-w-48 rounded bg-slate-100"
										>
											{range && layout ? (
												<>
													<span
														className="absolute bottom-0 top-0 w-px bg-slate-300"
														style={{ left: `${range.zeroPosition}%` }}
													/>
													{point.value === 0 ? (
														<span
															className="absolute top-1 h-3 w-2 -translate-x-1 rounded bg-slate-100"
															style={{ left: `${range.zeroPosition}%` }}
														/>
													) : null}
													{point.value !== null && point.value !== 0 ? (
														<span
															className={`absolute bottom-1 top-1 rounded ${point.value < 0 ? "bg-rose-400" : "bg-brand-600 hover:bg-brand-700"}`}
															style={{
																left: `${layout.left}%`,
																width: `${layout.width}%`,
															}}
														/>
													) : null}
												</>
											) : null}
										</div>
									</td>
								</tr>
							);
						})}
					</tbody>
				</table>
			</div>
		</figure>
	);
}

const API_BASE_URL = (
	process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001"
).replace(/\/+$/, "");

function isCalendarDate(value: string): boolean {
	if (!/^(?!0000)\d{4}-\d{2}-\d{2}$/.test(value)) return false;
	const date = new Date(`${value}T00:00:00.000Z`);
	return (
		!Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value
	);
}

function matchesColumnType(
	value: unknown,
	type: ColumnType,
): value is RowValue {
	switch (type) {
		case "TEXT":
			return typeof value === "string";
		case "NUMBER":
			return typeof value === "number" && Number.isFinite(value);
		case "DATE":
			return typeof value === "string" && isCalendarDate(value);
		case "BOOLEAN":
			return typeof value === "boolean";
	}
}

function isTableRow(
	value: unknown,
	tableId: string,
	columns: TableColumn[],
): value is TableRow {
	if (typeof value !== "object" || value === null) return false;
	const row = value as Record<string, unknown>;
	if (
		typeof row.id !== "string" ||
		row.tableId !== tableId ||
		typeof row.createdAt !== "string" ||
		typeof row.updatedAt !== "string" ||
		typeof row.values !== "object" ||
		row.values === null ||
		Array.isArray(row.values)
	) {
		return false;
	}

	const values = row.values as Record<string, unknown>;
	const columnsById = new Map(columns.map((column) => [column.id, column]));
	const validValues = Object.entries(values).every(([columnId, entry]) => {
		const column = columnsById.get(columnId);
		return column !== undefined && matchesColumnType(entry, column.type);
	});
	return validValues && hasValidFormulaErrors(row.formulaErrors, columns);
}

function compareRows(left: TableRow, right: TableRow): number {
	return (
		left.createdAt.localeCompare(right.createdAt) ||
		left.id.localeCompare(right.id)
	);
}

export default function WorkspaceTableRows({
	workspaceId,
	tableId,
	columns,
	onSessionExpired,
}: Props) {
	const { locale, t } = useLocale();
	const [rows, setRows] = useState<TableRow[]>([]);
	const [status, setStatus] = useState<LoadStatus>("loading");
	const [viewMode, setViewMode] = useState<"table" | "chart">("table");
	const [chartColumnId, setChartColumnId] = useState(
		() => columns.find((column) => column.type === "NUMBER")?.id ?? "",
	);
	const [chartLabelColumnId, setChartLabelColumnId] = useState("");
	const [inputValues, setInputValues] = useState<
		Record<string, string | boolean>
	>({});
	const [editorOpen, setEditorOpen] = useState(false);
	const editorHeading = useRef<HTMLHeadingElement>(null);
	const addRowButton = useRef<HTMLButtonElement>(null);
	const [editingRowId, setEditingRowId] = useState<string | null>(null);
	const [rowSort, setRowSort] = useState<RowSort | null>(null);
	const [searchQuery, setSearchQuery] = useState("");
	const [typedFilterColumnId, setTypedFilterColumnId] = useState("");
	const [typedFilterInput, setTypedFilterInput] = useState("");
	const [activeTypedFilter, setActiveTypedFilter] =
		useState<TypedRowFilter | null>(null);
	const [filterFeedback, setFilterFeedback] = useState<string | null>(null);
	const [exportFeedback, setExportFeedback] = useState<string | null>(null);
	const [csvPreview, setCsvPreview] = useState<{
		fileName: string;
		preview: CsvImportPreview;
	} | null>(null);
	const [csvImporting, setCsvImporting] = useState(false);
	const [csvImportFeedback, setCsvImportFeedback] = useState<string | null>(
		null,
	);
	const [submitting, setSubmitting] = useState(false);
	const [deletingRowId, setDeletingRowId] = useState<string | null>(null);
	const [feedback, setFeedback] = useState<{
		kind: "error" | "success";
		message: string;
	} | null>(null);
	const requestId = useRef(0);
	const csvSelectionId = useRef(0);

	useEffect(() => {
		if (editorOpen) editorHeading.current?.focus();
	}, [editorOpen]);

	const loadRows = useCallback(async () => {
		const currentRequestId = ++requestId.current;
		setStatus("loading");
		try {
			const response = await fetch(
				`${API_BASE_URL}/workspaces/${workspaceId}/tables/${tableId}/rows`,
				{ credentials: "include", cache: "no-store" },
			);
			if (response.status === 401) {
				onSessionExpired();
				return;
			}
			if (!response.ok) throw new Error("Table rows lookup failed.");

			const payload: unknown = await response.json();
			if (
				!Array.isArray(payload) ||
				!payload.every((row) => isTableRow(row, tableId, columns))
			) {
				throw new Error("Table rows response was invalid.");
			}
			if (currentRequestId !== requestId.current) return;

			setRows([...payload].sort(compareRows));
			setStatus("ready");
		} catch {
			if (currentRequestId === requestId.current) setStatus("error");
		}
	}, [columns, onSessionExpired, tableId, workspaceId]);

	useEffect(() => {
		csvSelectionId.current += 1;
		setRows([]);
		setInputValues({});
		setEditingRowId(null);
		setRowSort(null);
		setSearchQuery("");
		setTypedFilterColumnId("");
		setTypedFilterInput("");
		setActiveTypedFilter(null);
		setFilterFeedback(null);
		setExportFeedback(null);
		setCsvPreview(null);
		setCsvImportFeedback(null);
		setFeedback(null);
		void loadRows();
		return () => {
			requestId.current += 1;
		};
	}, [loadRows]);

	useEffect(() => {
		const numericColumns = columns.filter((column) => column.type === "NUMBER");
		if (!numericColumns.some((column) => column.id === chartColumnId)) {
			setChartColumnId(numericColumns[0]?.id ?? "");
		}
		if (
			chartLabelColumnId &&
			!columns.some(
				(column) => column.id === chartLabelColumnId && column.type === "TEXT",
			)
		) {
			setChartLabelColumnId("");
		}
	}, [chartColumnId, chartLabelColumnId, columns]);

	const filteredRows = filterTableRows(rows, columns, searchQuery);
	const typedFilteredRows = filterTableRowsByTypedValue(
		filteredRows,
		columns,
		activeTypedFilter,
	);
	const displayedRows = sortTableRows(typedFilteredRows, columns, rowSort);
	const typedFilterColumn = columns.find(
		(column) => column.id === typedFilterColumnId,
	);
	const typedFilterColumns = columns.filter((column) => column.type !== "TEXT");
	const numericChartColumns = columns.filter(
		(column) => column.type === "NUMBER",
	);
	const textLabelColumns = columns.filter((column) => column.type === "TEXT");
	const chartColumn = numericChartColumns.find(
		(column) => column.id === chartColumnId,
	);
	const chartLabelColumn = textLabelColumns.find(
		(column) => column.id === chartLabelColumnId,
	);
	const chartPoints = chartColumn
		? createNumericChartPoints(displayedRows, chartColumn, chartLabelColumn)
		: [];
	const chartRange = getNumericChartRange(chartPoints);
	const hasActiveFilter =
		searchQuery.trim() !== "" || activeTypedFilter !== null;

	function toggleSort(columnId: string) {
		setRowSort((current) =>
			current?.columnId === columnId
				? {
						columnId,
						direction:
							current.direction === "ascending" ? "descending" : "ascending",
					}
				: { columnId, direction: "ascending" },
		);
	}

	function applyTypedFilter(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (!typedFilterColumn || typedFilterColumn.type === "TEXT") return;

		let value: string | number | boolean = typedFilterInput;
		if (typedFilterColumn.type === "NUMBER") {
			const number = Number(typedFilterInput);
			if (typedFilterInput.trim() === "" || !Number.isFinite(number)) {
				setFilterFeedback("Enter a finite number to filter this column.");
				return;
			}
			value = number;
		} else if (typedFilterColumn.type === "DATE") {
			if (!isCalendarDate(typedFilterInput)) {
				setFilterFeedback("Enter a valid date to filter this column.");
				return;
			}
		} else {
			if (typedFilterInput !== "true" && typedFilterInput !== "false") {
				setFilterFeedback("Choose true or false to filter this column.");
				return;
			}
			value = typedFilterInput === "true";
		}

		setActiveTypedFilter({ columnId: typedFilterColumn.id, value });
		setFilterFeedback(null);
	}

	function clearTypedFilter() {
		setActiveTypedFilter(null);
		setTypedFilterInput("");
		setFilterFeedback(null);
	}

	function downloadCsv() {
		try {
			const csv = serializeRowsToCsv(columns, displayedRows);
			const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
			const downloadUrl = URL.createObjectURL(blob);
			const link = document.createElement("a");
			link.href = downloadUrl;
			link.download = csvFilename(tableId);
			link.hidden = true;
			document.body.append(link);
			link.click();
			link.remove();
			window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000);
			setExportFeedback("CSV download started.");
		} catch {
			setExportFeedback("Unfoldd could not prepare the CSV download.");
		}
	}

	async function selectCsvFile(event: ChangeEvent<HTMLInputElement>) {
		const input = event.currentTarget;
		const file = input.files?.[0];
		input.value = "";
		if (!file) return;
		const selectionId = ++csvSelectionId.current;
		setCsvPreview(null);
		setCsvImportFeedback(null);
		if (file.size > MAX_CSV_IMPORT_BYTES) {
			setCsvPreview({
				fileName: file.name,
				preview: {
					rows: [],
					errors: ["CSV files must be 64 KiB or smaller."],
				},
			});
			return;
		}

		try {
			const preview = parseCustomTableCsv(await file.text(), columns);
			if (selectionId !== csvSelectionId.current) return;
			setCsvPreview({ fileName: file.name, preview });
		} catch {
			if (selectionId !== csvSelectionId.current) return;
			setCsvPreview({
				fileName: file.name,
				preview: { rows: [], errors: ["The CSV file could not be read."] },
			});
		}
	}

	async function importCsvRows() {
		if (!csvPreview || csvPreview.preview.errors.length > 0) return;
		const { rows } = csvPreview.preview;
		if (rows.length === 0) return;
		if (
			!window.confirm(
				t("Import {count} rows into this table?").replace(
					"{count}",
					String(rows.length),
				),
			)
		)
			return;

		const importRequestId = requestId.current;
		setCsvImporting(true);
		setCsvImportFeedback(null);
		try {
			const response = await fetch(
				`${API_BASE_URL}/workspaces/${workspaceId}/tables/${tableId}/rows/bulk`,
				{
					method: "POST",
					credentials: "include",
					headers: { "content-type": "application/json" },
					body: JSON.stringify({
						rows: rows.map(({ values }) => ({ values })),
					}),
				},
			);
			if (response.status === 401) {
				onSessionExpired();
				return;
			}
			if (importRequestId !== requestId.current) return;
			if (response.status === 400) {
				setCsvImportFeedback(
					"The API rejected this CSV import. Review the file and try again.",
				);
				return;
			}
			if (response.status === 404) {
				setCsvImportFeedback("This table is no longer available.");
				return;
			}
			if (!response.ok) throw new Error("CSV import outcome is uncertain.");

			const payload: unknown = await response.json();
			if (
				importRequestId !== requestId.current ||
				!Array.isArray(payload) ||
				payload.length !== rows.length ||
				!payload.every((row) => isTableRow(row, tableId, columns))
			) {
				if (importRequestId !== requestId.current) return;
				throw new Error("CSV import outcome is uncertain.");
			}

			setRows((current) => [...current, ...payload].sort(compareRows));
			setStatus("ready");
			setCsvPreview(null);
			setCsvImportFeedback(
				t("Imported {count} rows.").replace("{count}", String(payload.length)),
			);
		} catch {
			if (importRequestId !== requestId.current) return;
			setCsvPreview(null);
			setCsvImportFeedback(
				"Unfoldd could not confirm whether the import completed. The row list was refreshed; select and review the file again before another attempt.",
			);
			await loadRows();
		} finally {
			setCsvImporting(false);
		}
	}

	async function saveRow(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		const rowId = editingRowId;
		const isEditing = rowId !== null;
		const values: Record<string, RowValue> = {};
		for (const column of getWritableColumns(columns)) {
			const value = inputValues[column.id];
			switch (column.type) {
				case "TEXT":
					if (typeof value === "string" && value.length > 0) {
						values[column.id] = value;
					}
					break;
				case "NUMBER":
					if (typeof value === "string" && value.trim() !== "") {
						const number = Number(value);
						if (!Number.isFinite(number)) {
							setFeedback({
								kind: "error",
								message: `Enter a finite number for ${column.name}.`,
							});
							return;
						}
						values[column.id] = number;
					}
					break;
				case "DATE":
					if (typeof value === "string" && value !== "") {
						if (!isCalendarDate(value)) {
							setFeedback({
								kind: "error",
								message: `Enter a valid date for ${column.name}.`,
							});
							return;
						}
						values[column.id] = value;
					}
					break;
				case "BOOLEAN":
					values[column.id] = value === true;
					break;
			}
		}

		setSubmitting(true);
		setFeedback(null);
		try {
			const response = await fetch(
				`${API_BASE_URL}/workspaces/${workspaceId}/tables/${tableId}/rows${isEditing ? `/${rowId}` : ""}`,
				{
					method: isEditing ? "PATCH" : "POST",
					credentials: "include",
					headers: { "content-type": "application/json" },
					body: JSON.stringify({ values }),
				},
			);
			if (response.status === 401) {
				onSessionExpired();
				return;
			}
			if (response.status === 400) {
				setFeedback({
					kind: "error",
					message: "Check the row values and try again.",
				});
				return;
			}
			if (response.status === 404) {
				setFeedback({
					kind: "error",
					message: isEditing
						? "This row or table is no longer available in this workspace."
						: "This table is no longer available in this workspace.",
				});
				return;
			}
			if (!response.ok) {
				setFeedback({
					kind: "error",
					message: `Unfoldd could not confirm whether the row was ${isEditing ? "updated" : "created"}. Refreshing the list before another attempt.`,
				});
				await loadRows();
				if (isEditing) {
					setEditingRowId(null);
					setInputValues({});
				}
				return;
			}

			const payload: unknown = await response.json();
			if (!isTableRow(payload, tableId, columns)) {
				setFeedback({
					kind: "error",
					message: `Unfoldd could not confirm whether the row was ${isEditing ? "updated" : "created"}. Refreshing the list before another attempt.`,
				});
				await loadRows();
				if (isEditing) {
					setEditingRowId(null);
					setInputValues({});
				}
				return;
			}

			setRows((current) =>
				(isEditing
					? current.map((row) => (row.id === rowId ? payload : row))
					: [...current, payload]
				).sort(compareRows),
			);
			setStatus("ready");
			setInputValues({});
			setEditingRowId(null);
			setEditorOpen(false);
			setFeedback({
				kind: "success",
				message: isEditing ? "Row updated." : "Row created.",
			});
		} catch {
			setFeedback({
				kind: "error",
				message: `Unfoldd could not confirm whether the row was ${isEditing ? "updated" : "created"}. Refreshing the list before another attempt.`,
			});
			await loadRows();
			if (isEditing) {
				setEditingRowId(null);
				setInputValues({});
			}
		} finally {
			setSubmitting(false);
		}
	}

	function beginEdit(row: TableRow) {
		const values: Record<string, string | boolean> = {};
		for (const column of getWritableColumns(columns)) {
			const value = row.values[column.id];
			values[column.id] =
				column.type === "BOOLEAN"
					? value === true
					: value === undefined
						? ""
						: String(value);
		}
		setInputValues(values);
		setEditingRowId(row.id);
		setEditorOpen(true);
		setFeedback(null);
	}

	function cancelEdit() {
		setEditorOpen(false);
		addRowButton.current?.focus();
		setEditingRowId(null);
		setInputValues({});
		setFeedback(null);
	}

	async function deleteRow(rowId: string) {
		setDeletingRowId(rowId);
		setFeedback(null);
		try {
			const response = await fetch(
				`${API_BASE_URL}/workspaces/${workspaceId}/tables/${tableId}/rows/${rowId}`,
				{
					method: "DELETE",
					credentials: "include",
				},
			);
			if (response.status === 401) {
				onSessionExpired();
				return;
			}
			if (response.status === 404) {
				setFeedback({
					kind: "error",
					message: "This row is no longer available.",
				});
				await loadRows();
				if (editingRowId === rowId) cancelEdit();
				return;
			}
			if (!response.ok) {
				setFeedback({
					kind: "error",
					message:
						"Unfoldd could not confirm whether the row was deleted. Refreshing the list before another attempt.",
				});
				await loadRows();
				if (editingRowId === rowId) cancelEdit();
				return;
			}

			setRows((current) => current.filter((row) => row.id !== rowId));
			if (rows.length === 1) {
				setRowSort(null);
				setSearchQuery("");
				clearTypedFilter();
			}
			if (editingRowId === rowId) cancelEdit();
			setFeedback({ kind: "success", message: "Row deleted." });
		} catch {
			setFeedback({
				kind: "error",
				message:
					"Unfoldd could not confirm whether the row was deleted. Refreshing the list before another attempt.",
			});
			await loadRows();
			if (editingRowId === rowId) cancelEdit();
		} finally {
			setDeletingRowId(null);
		}
	}

	function renderValue(column: TableColumn, row: TableRow): string {
		const value = getTableCellDisplayValue(column, row);
		if (column.type === "BOOLEAN") return t(value);
		if (column.type === "DATE" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
			return new Intl.DateTimeFormat(locale, {
				dateStyle: "medium",
				timeZone: "UTC",
			}).format(new Date(`${value}T00:00:00Z`));
		}
		return value;
	}

	return (
		<section aria-labelledby="workspace-table-rows-heading" className="mt-5">
			<div className="flex flex-wrap items-center justify-between gap-3">
				<h4
					className="text-base font-semibold"
					id="workspace-table-rows-heading"
				>
					{t("Spreadsheet data")}
				</h4>
				<button
					className="sheet-primary"
					aria-expanded={editorOpen}
					disabled={
						status !== "ready" ||
						submitting ||
						deletingRowId !== null ||
						csvImporting
					}
					onClick={() => {
						if (editorOpen) {
							cancelEdit();
						} else {
							setFeedback(null);
							setEditorOpen(true);
						}
					}}
					ref={addRowButton}
					type="button"
				>
					{editorOpen ? t("Close row editor") : t("Add a row")}
				</button>
			</div>
			{editorOpen ? (
				<form className="sheet-panel mt-4 space-y-3" onSubmit={saveRow}>
					<h5 className="font-semibold" ref={editorHeading} tabIndex={-1}>
						{editingRowId ? t("Edit row") : t("Add a row")}
					</h5>
					<div className="grid gap-3 sm:grid-cols-2">
						{getWritableColumns(columns).map((column) => (
							<div className="space-y-1" key={column.id}>
								<label
									className="block text-sm font-medium"
									htmlFor={`row-${column.id}`}
								>
									{column.name}
								</label>
								{column.type === "BOOLEAN" ? (
									<input
										checked={inputValues[column.id] === true}
										className="h-5 w-5 rounded border-slate-200 accent-brand-600"
										disabled={
											status === "loading" ||
											submitting ||
											deletingRowId !== null ||
											csvImporting
										}
										id={`row-${column.id}`}
										onChange={(event) =>
											setInputValues((current) => ({
												...current,
												[column.id]: event.target.checked,
											}))
										}
										type="checkbox"
									/>
								) : column.type === "DATE" ? (
									<LocalizedDateInput
										className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-3 text-sm focus:border-brand-400 focus:ring-4 focus:ring-brand-100"
										disabled={
											status === "loading" || submitting || deletingRowId !== null || csvImporting
										}
										id={`row-${column.id}`}
										onValueChange={(value) =>
											setInputValues((current) => ({ ...current, [column.id]: value }))
										}
										value={String(inputValues[column.id] ?? "")}
									/>
								) : (
									<input
										className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-3 text-sm focus:border-brand-400 focus:ring-4 focus:ring-brand-100"
										disabled={
											status === "loading" ||
											submitting ||
											deletingRowId !== null ||
											csvImporting
										}
										id={`row-${column.id}`}
										step={column.type === "NUMBER" ? "any" : undefined}
										onChange={(event) =>
											setInputValues((current) => ({
												...current,
												[column.id]: event.target.value,
											}))
										}
										placeholder={
											column.type === "TEXT" ? t("Optional text") : undefined
										}
										type={column.type === "NUMBER" ? "number" : "text"}
										value={
											typeof inputValues[column.id] === "string"
												? String(inputValues[column.id])
												: ""
										}
									/>
								)}
							</div>
						))}
					</div>
					<button
						className="w-full rounded-lg bg-brand-600 hover:bg-brand-700 px-4 py-3 text-sm font-semibold text-white disabled:opacity-60 sm:w-auto"
						disabled={
							status !== "ready" ||
							submitting ||
							deletingRowId !== null ||
							csvImporting
						}
						type="submit"
					>
						{submitting
							? editingRowId
								? t("Saving row…")
								: t("Creating row…")
							: editingRowId
								? t("Save row")
								: t("Create row")}
					</button>
					<button
						className="rounded-lg border border-slate-200 px-4 py-3 text-sm font-semibold disabled:opacity-60"
						disabled={submitting || deletingRowId !== null || csvImporting}
						onClick={cancelEdit}
						type="button"
					>
						{t("Cancel")}
					</button>
				</form>
			) : null}
			{feedback ? (
				<p
					className={
						feedback.kind === "error"
							? "text-sm text-rose-700"
							: "text-sm text-emerald-700"
					}
					role={feedback.kind === "error" ? "alert" : "status"}
				>
					{t(feedback.message)}
				</p>
			) : null}

			{status === "loading" ? (
				<p className="mt-3 text-sm text-slate-600" role="status">
					{t("Loading rows…")}
				</p>
			) : status === "error" ? (
				<div className="mt-3 space-y-3" role="alert">
					<p className="text-sm text-rose-700">
						{t(
							"Unfoldd could not load these rows. Check table access or your connection, then try again.",
						)}
					</p>
					<button
						className="rounded-lg border border-slate-200 px-4 py-2 text-sm"
						onClick={() => void loadRows()}
						type="button"
					>
						{t("Try again")}
					</button>
				</div>
			) : rows.length === 0 ? (
				<p
					className="mt-3 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-sm text-slate-600"
					role="status"
				>
					{t(
						"Your first row goes here. Add it above or import rows from a CSV file.",
					)}
				</p>
			) : (
				<div className="mt-3 space-y-3">
					{columns.some((column) => column.type === "TEXT") ? (
						<div className="flex flex-col gap-2 sm:flex-row sm:items-end">
							<div className="flex min-w-0 flex-1 flex-col gap-1">
								<label className="text-sm font-medium" htmlFor="row-search">
									{t("Filter rows by text")}
								</label>
								<input
									className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm focus:border-brand-400 focus:ring-4 focus:ring-brand-100"
									id="row-search"
									onChange={(event) => setSearchQuery(event.target.value)}
									placeholder={t("Search text columns")}
									type="search"
									value={searchQuery}
								/>
							</div>
							{searchQuery.trim() ? (
								<button
									className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
									onClick={() => setSearchQuery("")}
									type="button"
								>
									{t("Clear filter")}
								</button>
							) : null}
						</div>
					) : null}
					{typedFilterColumns.length > 0 ? (
						<details className="rounded-xl border border-slate-200">
							<summary className="sheet-disclosure">
								{activeTypedFilter
									? t("Column filter active")
									: t("Filter by column")}
							</summary>
							<div className="space-y-2 border-t border-slate-200 p-3">
								<form
									className="flex flex-col gap-2 sm:flex-row sm:items-end"
									onSubmit={applyTypedFilter}
								>
									<div className="flex min-w-0 flex-1 flex-col gap-1">
										<label
											className="text-sm font-medium"
											htmlFor="typed-filter-column"
										>
											{t("Filter by column")}
										</label>
										<select
											className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm"
											id="typed-filter-column"
											onChange={(event) => {
												setTypedFilterColumnId(event.target.value);
												setTypedFilterInput("");
												setFilterFeedback(null);
											}}
											value={typedFilterColumnId}
										>
											<option value="">{t("Choose a column")}</option>
											{typedFilterColumns.map((column) => (
												<option key={column.id} value={column.id}>
													{column.name} ({column.type.toLowerCase()})
												</option>
											))}
										</select>
									</div>
									{typedFilterColumn ? (
										<div className="flex min-w-0 flex-1 flex-col gap-1">
											<label
												className="text-sm font-medium"
												htmlFor="typed-filter-value"
											>
												{t("Match value")}
											</label>
											{typedFilterColumn.type === "BOOLEAN" ? (
												<select
													className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm"
													id="typed-filter-value"
													onChange={(event) =>
														setTypedFilterInput(event.target.value)
													}
													value={typedFilterInput}
												>
													<option value="">{t("Choose true or false")}</option>
													<option value="true">{t("True")}</option>
													<option value="false">{t("False")}</option>
												</select>
											) : typedFilterColumn.type === "DATE" ? (
												<LocalizedDateInput
													className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm"
													id="typed-filter-value"
													key={typedFilterColumn.id}
													onValueChange={setTypedFilterInput}
													value={typedFilterInput}
												/>
											) : (
												<input
													className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm"
													id="typed-filter-value"
													onChange={(event) =>
														setTypedFilterInput(event.target.value)
													}
													step="any"
													type="number"
													value={typedFilterInput}
												/>
											)}
										</div>
									) : null}
									<button
										className="rounded-lg bg-brand-600 hover:bg-brand-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-60"
										disabled={!typedFilterColumn}
										type="submit"
									>
										{t("Apply filter")}
									</button>
								</form>
								{activeTypedFilter ? (
									<div className="flex flex-wrap items-center gap-3">
										<p className="text-sm text-slate-600" role="status">
											{t("Typed filter active on")}{" "}
											{
												columns.find(
													(column) => column.id === activeTypedFilter.columnId,
												)?.name
											}
											.
										</p>
										<button
											className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
											onClick={clearTypedFilter}
											type="button"
										>
											{t("Clear typed filter")}
										</button>
									</div>
								) : null}
								{filterFeedback ? (
									<p className="text-sm text-rose-700" role="alert">
										{t(filterFeedback)}
									</p>
								) : null}
							</div>
						</details>
					) : null}
					{numericChartColumns.length > 0 ? (
						<div className="grid gap-3 sm:grid-cols-3 sm:items-end">
							<div className="space-y-1">
								<label className="text-sm font-medium" htmlFor="table-row-view">
									{t("View rows as")}
								</label>
								<select
									className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm"
									id="table-row-view"
									onChange={(event) =>
										setViewMode(event.target.value as "table" | "chart")
									}
									value={viewMode}
								>
									<option value="table">{t("Table")}</option>
									<option value="chart">{t("Bar chart")}</option>
								</select>
							</div>
							{viewMode === "chart" ? (
								<>
									<div className="space-y-1">
										<label
											className="text-sm font-medium"
											htmlFor="table-chart-numeric-column"
										>
											{t("Numeric column")}
										</label>
										<select
											className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm"
											id="table-chart-numeric-column"
											onChange={(event) => setChartColumnId(event.target.value)}
											value={chartColumnId}
										>
											{numericChartColumns.map((column) => (
												<option key={column.id} value={column.id}>
													{column.name}
												</option>
											))}
										</select>
									</div>
									{textLabelColumns.length > 0 ? (
										<div className="space-y-1">
											<label
												className="text-sm font-medium"
												htmlFor="table-chart-label-column"
											>
												{t("Row labels")}
											</label>
											<select
												className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm"
												id="table-chart-label-column"
												onChange={(event) =>
													setChartLabelColumnId(event.target.value)
												}
												value={chartLabelColumnId}
											>
												<option value="">{t("Row order")}</option>
												{textLabelColumns.map((column) => (
													<option key={column.id} value={column.id}>
														{column.name}
													</option>
												))}
											</select>
										</div>
									) : null}
								</>
							) : null}
						</div>
					) : null}
					{hasActiveFilter && typedFilteredRows.length === 0 ? (
						<p
							className="rounded-lg border border-slate-200 px-3 py-4 text-sm text-slate-600"
							role="status"
						>
							{t("No rows match these filters.")}
						</p>
					) : (
						<div className="max-h-[60vh] overflow-auto rounded-xl border border-slate-200">
							{rowSort ? (
								<div className="flex items-center justify-between gap-3 border-b border-slate-200 px-3 py-2">
									<p aria-live="polite" className="sr-only">
										{t("Sorted by")}{" "}
										{
											columns.find((column) => column.id === rowSort.columnId)
												?.name
										}{" "}
										{rowSort.direction}.
									</p>
									<button
										className="rounded-lg border border-slate-200 px-3 py-1 text-sm"
										onClick={() => setRowSort(null)}
										type="button"
									>
										{t("Clear sorting")}
									</button>
								</div>
							) : null}
							<table
								hidden={viewMode === "chart"}
								className="min-w-full text-left text-sm"
								id="workspace-table-rows"
							>
								<caption className="sr-only">
									{t("Rows in the selected table")}
								</caption>
								<thead className="sticky top-0 z-10 bg-brand-50 text-slate-700">
									<tr>
										{columns.map((column) => {
											const isSorted = rowSort?.columnId === column.id;
											return (
												<th
													aria-sort={isSorted ? rowSort.direction : "none"}
													className="px-3 py-2 font-medium"
													key={column.id}
													scope="col"
												>
													<button
														aria-label={`${t("Sort by")} ${column.name}${isSorted ? `, ${t(rowSort.direction)}` : ""}`}
														className="inline-flex items-center gap-1 text-left"
														onClick={() => toggleSort(column.id)}
														type="button"
													>
														<span>
															<span className="block font-semibold">
																{column.name}
															</span>
															<span className="block text-xs text-slate-600">
																{isFormulaColumn(column)
																	? t("Formula column")
																	: t(columnTypeLabels[column.type])}
															</span>
														</span>
														<span aria-hidden="true">
															{isSorted
																? rowSort.direction === "ascending"
																	? "↑"
																	: "↓"
																: "↕"}
														</span>
													</button>
												</th>
											);
										})}
										<th
											className="w-px whitespace-nowrap px-3 py-2 font-medium"
											scope="col"
										>
											{t("Actions")}
										</th>
									</tr>
								</thead>
								<tbody className="divide-y divide-slate-200">
									{displayedRows.map((row, rowIndex) => (
										<tr
											className="odd:bg-white even:bg-slate-50/70 hover:bg-brand-50"
											key={row.id}
										>
											{columns.map((column) => (
												<td
													className="min-w-28 max-w-80 break-words border-r border-slate-100 px-4 py-3"
													key={column.id}
												>
													{row.formulaErrors?.[column.id] ? (
														<span
															aria-label={`${t("formula error")}: ${t(row.formulaErrors[column.id])}`}
															className="text-amber-700"
															role="img"
														>
															{renderValue(column, row)}
														</span>
													) : (
														renderValue(column, row)
													)}
												</td>
											))}
											<td className="px-3 py-2">
												<div className="flex gap-2 whitespace-nowrap">
													<button
														aria-label={`${t("Edit row")} ${rowIndex + 1}`}
														className="rounded-lg border border-slate-200 px-3 py-1 text-sm disabled:opacity-60"
														disabled={
															editorOpen ||
															submitting ||
															deletingRowId !== null ||
															csvImporting
														}
														onClick={() => beginEdit(row)}
														type="button"
													>
														{t("Edit")}
													</button>
													<DeleteAction
														label="Delete row"
														itemName={`${t("Row")} ${rowIndex + 1}`}
														aria-label={`${t("Delete row")} ${rowIndex + 1}`}
														className="danger-action"
														disabled={
															submitting ||
															deletingRowId !== null ||
															csvImporting
														}
														onConfirm={() => void deleteRow(row.id)}
													>
														<TrashIcon />
														{t("Delete")}
													</DeleteAction>
												</div>
											</td>
										</tr>
									))}
								</tbody>
							</table>
							{viewMode === "chart" ? (
								chartColumn ? (
									<NumericBarChart
										columnName={chartColumn.name}
										points={chartPoints}
										range={chartRange}
									/>
								) : (
									<p className="p-3 text-sm text-slate-600" role="status">
										{t("Choose a numeric column to display a chart.")}
									</p>
								)
							) : null}
						</div>
					)}
				</div>
			)}

			<details className="mt-2 rounded-xl border border-slate-200">
				<summary className="sheet-disclosure">{t("CSV files")}</summary>
				<div className="space-y-3 border-t border-slate-200 p-4">
					<h5 className="font-semibold">{t("Import rows from CSV")}</h5>
					<div className="flex flex-col gap-1">
						<label className="text-sm font-medium" htmlFor="table-row-csv-file">
							{t("Choose a CSV file")}
						</label>
						<input
							accept=".csv,text/csv"
							className="block w-full max-w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-slate-700 file:px-3 file:py-2 file:text-slate-100"
							disabled={
								status !== "ready" ||
								submitting ||
								deletingRowId !== null ||
								csvImporting
							}
							id="table-row-csv-file"
							aria-describedby="table-row-csv-help"
							onChange={(event) => void selectCsvFile(event)}
							type="file"
						/>
						<p className="text-xs text-slate-500" id="table-row-csv-help">
							{t(
								"CSV files up to 64 KiB with 1 to 100 data rows are supported. The file is read in this browser and sent only after confirmation.",
							)}
						</p>
					</div>
					{csvPreview ? (
						<div className="space-y-3 rounded-lg border border-slate-200 p-3">
							<p className="text-sm" role="status">
								{t("Preview for")} {csvPreview.fileName}:{" "}
								{csvPreview.preview.rows.length} {t("valid rows.")}
							</p>
							{csvPreview.preview.errors.length > 0 ? (
								<ul
									className="list-inside list-disc space-y-1 text-sm text-rose-700"
									role="alert"
								>
									{csvPreview.preview.errors.map((error) => (
										<li key={error}>{t(error)}</li>
									))}
								</ul>
							) : null}
							{csvPreview.preview.rows.length > 0 ? (
								<div className="space-y-2">
									<p className="text-xs text-slate-500">
										{t("Previewing the first")}{" "}
										{Math.min(5, csvPreview.preview.rows.length)} {t("of")}{" "}
										{csvPreview.preview.rows.length} {t("rows.")}
									</p>
									<div className="overflow-x-auto rounded-lg border border-slate-200">
										<table className="min-w-full text-left text-sm">
											<caption className="sr-only">
												{t("CSV import preview")}
											</caption>
											<thead className="bg-slate-100 text-slate-700">
												<tr>
													{columns.map((column) => (
														<th
															className="px-3 py-2"
															key={column.id}
															scope="col"
														>
															{column.name}
														</th>
													))}
												</tr>
											</thead>
											<tbody className="divide-y divide-slate-200">
												{csvPreview.preview.rows.slice(0, 5).map((row) => (
													<tr key={`csv-preview-${row.rowNumber}`}>
														{columns.map((column) => (
															<td
																className="max-w-64 px-3 py-2"
																key={column.id}
															>
																{row.values[column.id] === undefined
																	? "—"
																	: String(row.values[column.id])}
															</td>
														))}
													</tr>
												))}
											</tbody>
										</table>
									</div>
								</div>
							) : null}
							<div className="flex flex-wrap gap-2">
								<button
									className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
									disabled={csvImporting}
									onClick={() => {
										csvSelectionId.current += 1;
										setCsvPreview(null);
									}}
									type="button"
								>
									{t("Clear preview")}
								</button>
								<button
									className="rounded-lg bg-brand-600 hover:bg-brand-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-60"
									disabled={
										csvImporting ||
										csvPreview.preview.errors.length > 0 ||
										csvPreview.preview.rows.length === 0
									}
									onClick={() => void importCsvRows()}
									type="button"
								>
									{csvImporting
										? t("Importing rows…")
										: csvPreview.preview.rows.length === 1
											? t("Import 1 row")
											: t("Import {count} rows").replace(
													"{count}",
													String(csvPreview.preview.rows.length),
												)}
								</button>
							</div>
						</div>
					) : null}
					{csvImportFeedback ? (
						<p className="text-sm text-slate-600" role="status">
							{t(csvImportFeedback)}
						</p>
					) : null}
					<div className="border-t border-slate-200 pt-3">
						<button
							className="rounded-lg border border-slate-200 px-3 py-2 text-sm disabled:opacity-60"
							disabled={status !== "ready" || displayedRows.length === 0}
							onClick={downloadCsv}
							type="button"
						>
							{t("Export visible rows as CSV")}
						</button>
					</div>
					{exportFeedback ? (
						<p className="text-sm text-slate-600" role="status">
							{t(exportFeedback)}
						</p>
					) : null}
				</div>
			</details>
		</section>
	);
}
