"use client";

import {
	type FormEvent,
	useCallback,
	useEffect,
	useRef,
	useState,
} from "react";
import { useLocale } from "./locale";
import DeleteAction from "./delete-action";
import TrashIcon from "./trash-icon";
import {
	getFormulaReferenceColumns,
	insertFormulaReference,
} from "./workspace-table-formula-editor.ts";
import WorkspaceTableRows from "./workspace-table-rows";

type CustomTable = {
	id: string;
	workspaceId: string;
	name: string;
	createdAt: string;
	updatedAt: string;
};

type ColumnType = "TEXT" | "NUMBER" | "DATE" | "BOOLEAN";
type CustomTableColumn = {
	id: string;
	tableId: string;
	name: string;
	type: ColumnType;
	formula?: string | null;
	createdAt: string;
};

type LoadStatus = "idle" | "loading" | "ready" | "error";
type Feedback = { kind: "error" | "success"; message: string };
const columnTypes: { value: ColumnType; label: string }[] = [
	{ value: "TEXT", label: "Text" },
	{ value: "NUMBER", label: "Number" },
	{ value: "DATE", label: "Date" },
	{ value: "BOOLEAN", label: "Boolean" },
];

type Props = {
	workspaceId: string;
	onSessionExpired: () => void;
};

const API_BASE_URL = (
	process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001"
).replace(/\/+$/, "");

function isCustomTable(
	value: unknown,
	workspaceId: string,
): value is CustomTable {
	if (typeof value !== "object" || value === null) return false;
	const table = value as Record<string, unknown>;
	return (
		typeof table.id === "string" &&
		table.workspaceId === workspaceId &&
		typeof table.name === "string" &&
		typeof table.createdAt === "string" &&
		typeof table.updatedAt === "string"
	);
}

function compareTables(left: CustomTable, right: CustomTable): number {
	return (
		left.createdAt.localeCompare(right.createdAt) ||
		left.id.localeCompare(right.id)
	);
}

function isTableColumn(
	value: unknown,
	tableId: string,
): value is CustomTableColumn {
	if (typeof value !== "object" || value === null) return false;
	const column = value as Record<string, unknown>;
	return (
		typeof column.id === "string" &&
		column.tableId === tableId &&
		typeof column.name === "string" &&
		typeof column.createdAt === "string" &&
		(column.formula === undefined ||
			column.formula === null ||
			typeof column.formula === "string") &&
		columnTypes.some(({ value: type }) => column.type === type)
	);
}

function compareColumns(
	left: CustomTableColumn,
	right: CustomTableColumn,
): number {
	return (
		left.createdAt.localeCompare(right.createdAt) ||
		left.id.localeCompare(right.id)
	);
}

type FormulaFieldProps = {
	id: string;
	value: string;
	columns: CustomTableColumn[];
	disabled: boolean;
	onChange: (value: string) => void;
};

function FormulaField({
	id,
	value,
	columns,
	disabled,
	onChange,
}: FormulaFieldProps) {
	const { t } = useLocale();
	const inputRef = useRef<HTMLTextAreaElement>(null);
	const [referenceColumnId, setReferenceColumnId] = useState("");
	const referenceColumns = getFormulaReferenceColumns(columns);

	function insertReference(columnId: string) {
		const column = referenceColumns.find(
			({ id: candidateId }) => candidateId === columnId,
		);
		if (!column) return;

		const selectionStart = inputRef.current?.selectionStart ?? value.length;
		const selectionEnd = inputRef.current?.selectionEnd ?? value.length;
		const insertion = insertFormulaReference(
			value,
			`@${column.id}`,
			selectionStart,
			selectionEnd,
		);
		onChange(insertion.formula);
		setReferenceColumnId("");
		requestAnimationFrame(() => {
			inputRef.current?.setSelectionRange(
				insertion.caretPosition,
				insertion.caretPosition,
			);
		});
	}

	return (
		<div className="space-y-2">
			<label className="block text-sm font-medium" htmlFor={id}>
				{t("Formula expression")}
			</label>
			<select
				aria-label={t("Insert numeric column reference")}
				className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm"
				disabled={disabled || referenceColumns.length === 0}
				onChange={(event) => insertReference(event.target.value)}
				value={referenceColumnId}
			>
				<option value="">{t("Insert numeric column reference")}</option>
				{referenceColumns.map((column) => (
					<option key={column.id} value={column.id}>
						{column.name}
					</option>
				))}
			</select>
			<textarea
				className="min-h-24 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-sm"
				disabled={disabled}
				id={id}
				maxLength={256}
				minLength={1}
				onChange={(event) => onChange(event.target.value)}
				placeholder="@column-id * 2 + 1"
				ref={inputRef}
				required
				value={value}
			/>
			<p className="text-xs text-slate-500">
				{t(
					"Use numeric references, finite numbers, parentheses, and +, -, *, or /. The API validates the expression before saving.",
				)}
			</p>
		</div>
	);
}

export default function WorkspaceCustomTables({
	workspaceId,
	onSessionExpired,
}: Props) {
	const { t } = useLocale();
	const [tables, setTables] = useState<CustomTable[]>([]);
	const [status, setStatus] = useState<LoadStatus>("loading");
	const [selectedTableId, setSelectedTableId] = useState("");
	const [columns, setColumns] = useState<CustomTableColumn[]>([]);
	const [columnsStatus, setColumnsStatus] = useState<LoadStatus>("idle");
	const [columnName, setColumnName] = useState("");
	const [columnType, setColumnType] = useState<ColumnType>("TEXT");
	const [columnMode, setColumnMode] = useState<"input" | "formula">("input");
	const [columnFormula, setColumnFormula] = useState("");
	const [editingFormulaColumnId, setEditingFormulaColumnId] = useState<
		string | null
	>(null);
	const [formulaDraft, setFormulaDraft] = useState("");
	const [columnSubmitting, setColumnSubmitting] = useState(false);
	const [columnFeedback, setColumnFeedback] = useState<Feedback | null>(null);
	const [name, setName] = useState("");
	const [creatingTable, setCreatingTable] = useState(false);
	const tableNameInput = useRef<HTMLInputElement>(null);
	const [submitting, setSubmitting] = useState(false);
	const [deletingTable, setDeletingTable] = useState(false);
	const [feedback, setFeedback] = useState<Feedback | null>(null);
	const requestId = useRef(0);
	const columnsRequestId = useRef(0);

	const loadTables = useCallback(async () => {
		const currentRequestId = ++requestId.current;
		setStatus("loading");
		try {
			const response = await fetch(
				`${API_BASE_URL}/workspaces/${workspaceId}/tables`,
				{ credentials: "include", cache: "no-store" },
			);
			if (response.status === 401) {
				onSessionExpired();
				return;
			}
			if (!response.ok) throw new Error("Table lookup failed.");

			const payload: unknown = await response.json();
			if (
				!Array.isArray(payload) ||
				!payload.every((table) => isCustomTable(table, workspaceId))
			) {
				throw new Error("Table response was invalid.");
			}
			if (currentRequestId !== requestId.current) return;

			const sortedTables = [...payload].sort(compareTables);
			setTables(sortedTables);
			setSelectedTableId((current) =>
				sortedTables.some((table) => table.id === current)
					? current
					: (sortedTables[0]?.id ?? ""),
			);
			setStatus("ready");
		} catch {
			if (currentRequestId === requestId.current) setStatus("error");
		}
	}, [onSessionExpired, workspaceId]);

	const loadColumns = useCallback(async () => {
		if (!selectedTableId) {
			setColumns([]);
			setColumnsStatus("idle");
			return;
		}

		const currentRequestId = ++columnsRequestId.current;
		const tableId = selectedTableId;
		setColumnsStatus("loading");
		setColumnFeedback(null);
		try {
			const response = await fetch(
				`${API_BASE_URL}/workspaces/${workspaceId}/tables/${tableId}/columns`,
				{ credentials: "include", cache: "no-store" },
			);
			if (response.status === 401) {
				onSessionExpired();
				return;
			}
			if (!response.ok) throw new Error("Table columns lookup failed.");

			const payload: unknown = await response.json();
			if (
				!Array.isArray(payload) ||
				!payload.every((column) => isTableColumn(column, tableId))
			) {
				throw new Error("Table columns response was invalid.");
			}
			if (currentRequestId !== columnsRequestId.current) {
				return;
			}

			setColumns([...payload].sort(compareColumns));
			setColumnsStatus("ready");
		} catch {
			if (currentRequestId === columnsRequestId.current) {
				setColumnsStatus("error");
			}
		}
	}, [onSessionExpired, selectedTableId, workspaceId]);

	useEffect(() => {
		void loadTables();
		return () => {
			requestId.current += 1;
			columnsRequestId.current += 1;
		};
	}, [loadTables]);

	useEffect(() => {
		setColumns([]);
		setColumnName("");
		setColumnMode("input");
		setColumnFormula("");
		setEditingFormulaColumnId(null);
		setFormulaDraft("");
		setColumnFeedback(null);
		void loadColumns();
	}, [loadColumns]);

	useEffect(() => {
		if (creatingTable) tableNameInput.current?.focus();
	}, [creatingTable]);

	function selectTable(tableId: string) {
		if (tableId === selectedTableId) return;
		columnsRequestId.current += 1;
		setColumns([]);
		setColumnsStatus("loading");
		setColumnFeedback(null);
		setSelectedTableId(tableId);
	}

	async function createTable(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		const trimmedName = name.trim();
		if (trimmedName.length < 1 || trimmedName.length > 100) {
			setFeedback({
				kind: "error",
				message: "Enter a table name from 1 to 100 characters.",
			});
			return;
		}

		setSubmitting(true);
		setFeedback(null);
		try {
			const response = await fetch(
				`${API_BASE_URL}/workspaces/${workspaceId}/tables`,
				{
					method: "POST",
					credentials: "include",
					headers: { "content-type": "application/json" },
					body: JSON.stringify({ name: trimmedName }),
				},
			);

			if (response.status === 401) {
				onSessionExpired();
				return;
			}
			if (response.status === 400) {
				setFeedback({
					kind: "error",
					message: "Check the table name and try again.",
				});
				return;
			}
			if (response.status === 404) {
				setFeedback({
					kind: "error",
					message: "This workspace is no longer available.",
				});
				return;
			}
			if (!response.ok) {
				setFeedback({
					kind: "error",
					message:
						"Unfoldd could not confirm whether the table was created. Refreshing the list before another attempt.",
				});
				await loadTables();
				return;
			}

			const payload: unknown = await response.json();
			if (!isCustomTable(payload, workspaceId)) {
				setFeedback({
					kind: "error",
					message:
						"Unfoldd could not confirm whether the table was created. Refreshing the list before another attempt.",
				});
				await loadTables();
				return;
			}

			setTables((current) => [...current, payload].sort(compareTables));
			setStatus("ready");
			setName("");
			setCreatingTable(false);
			selectTable(payload.id);
			setFeedback({ kind: "success", message: "Table created." });
		} catch {
			setFeedback({
				kind: "error",
				message:
					"Unfoldd could not confirm whether the table was created. Refreshing the list before another attempt.",
			});
			await loadTables();
		} finally {
			setSubmitting(false);
		}
	}

	async function createColumn(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		const trimmedName = columnName.trim();
		const formula = columnMode === "formula" ? columnFormula.trim() : null;
		if (
			trimmedName.length < 1 ||
			trimmedName.length > 100 ||
			!columnTypes.some(({ value }) => value === columnType) ||
			(columnMode === "formula" && (columnType !== "NUMBER" || formula === ""))
		) {
			setColumnFeedback({
				kind: "error",
				message:
					columnMode === "formula" && formula === ""
						? "Enter a formula expression."
						: "Enter a column name from 1 to 100 characters and a supported type.",
			});
			return;
		}

		setColumnSubmitting(true);
		setColumnFeedback(null);
		try {
			const response = await fetch(
				`${API_BASE_URL}/workspaces/${workspaceId}/tables/${selectedTableId}/columns`,
				{
					method: "POST",
					credentials: "include",
					headers: { "content-type": "application/json" },
					body: JSON.stringify({
						name: trimmedName,
						type: columnType,
						formula,
					}),
				},
			);

			if (response.status === 401) {
				onSessionExpired();
				return;
			}
			if (response.status === 400) {
				setColumnFeedback({
					kind: "error",
					message:
						columnMode === "formula"
							? "Check the formula syntax and numeric input references, then try again."
							: "Check the column name and type, then try again.",
				});
				return;
			}
			if (response.status === 404) {
				setColumnFeedback({
					kind: "error",
					message: "This table is no longer available in this workspace.",
				});
				return;
			}
			if (!response.ok) {
				await loadColumns();
				setColumnFeedback({
					kind: "error",
					message:
						"Unfoldd could not confirm whether the column was created. Refreshing the list before another attempt.",
				});
				return;
			}

			const payload: unknown = await response.json();
			if (
				!isTableColumn(payload, selectedTableId) ||
				payload.formula !== formula
			) {
				await loadColumns();
				setColumnFeedback({
					kind: "error",
					message:
						"Unfoldd could not confirm whether the column was created. Refreshing the list before another attempt.",
				});
				return;
			}

			setColumns((current) => [...current, payload].sort(compareColumns));
			setColumnsStatus("ready");
			setColumnName("");
			setColumnFormula("");
			setColumnMode("input");
			setColumnFeedback({ kind: "success", message: "Column created." });
		} catch {
			await loadColumns();
			setColumnFeedback({
				kind: "error",
				message:
					"Unfoldd could not confirm whether the column was created. Refreshing the list before another attempt.",
			});
		} finally {
			setColumnSubmitting(false);
		}
	}

	function startFormulaEdit(column: CustomTableColumn) {
		if (!column.formula) return;
		setEditingFormulaColumnId(column.id);
		setFormulaDraft(column.formula);
		setColumnFeedback(null);
	}

	function cancelFormulaEdit() {
		setEditingFormulaColumnId(null);
		setFormulaDraft("");
		setColumnFeedback(null);
	}

	async function updateFormula(columnId: string, formula: string | null) {
		setColumnSubmitting(true);
		setColumnFeedback(null);
		try {
			const response = await fetch(
				`${API_BASE_URL}/workspaces/${workspaceId}/tables/${selectedTableId}/columns/${columnId}`,
				{
					method: "PATCH",
					credentials: "include",
					headers: { "content-type": "application/json" },
					body: JSON.stringify({ formula }),
				},
			);
			if (response.status === 401) {
				onSessionExpired();
				return;
			}
			if (response.status === 400) {
				setColumnFeedback({
					kind: "error",
					message:
						"Check the formula syntax and numeric input references, then try again.",
				});
				return;
			}
			if (response.status === 404) {
				await loadColumns();
				setColumnFeedback({
					kind: "error",
					message:
						"This formula column is no longer available in this workspace.",
				});
				return;
			}
			if (!response.ok) {
				await loadColumns();
				setColumnFeedback({
					kind: "error",
					message:
						"Unfoldd could not confirm whether the formula was saved. The column list was refreshed; review the saved formula before retrying.",
				});
				return;
			}

			const payload: unknown = await response.json();
			if (
				!isTableColumn(payload, selectedTableId) ||
				payload.id !== columnId ||
				payload.formula !== formula
			) {
				await loadColumns();
				setColumnFeedback({
					kind: "error",
					message:
						"Unfoldd could not confirm whether the formula was saved. The column list was refreshed; review the saved formula before retrying.",
				});
				return;
			}

			setColumns((current) =>
				current.map((column) => (column.id === columnId ? payload : column)),
			);
			setEditingFormulaColumnId(null);
			setFormulaDraft("");
			setColumnFeedback({
				kind: "success",
				message: formula === null ? "Formula cleared." : "Formula saved.",
			});
		} catch {
			await loadColumns();
			setColumnFeedback({
				kind: "error",
				message:
					"Unfoldd could not confirm whether the formula was saved. The column list was refreshed; review the saved formula before retrying.",
			});
		} finally {
			setColumnSubmitting(false);
		}
	}

	async function saveFormula(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (!editingFormulaColumnId) return;
		const formula = formulaDraft.trim();
		if (!formula) {
			setColumnFeedback({
				kind: "error",
				message: "Enter a formula or use Clear formula to remove it.",
			});
			return;
		}
		await updateFormula(editingFormulaColumnId, formula);
	}

	async function deleteTable(table: CustomTable) {
		if (submitting || deletingTable || columnSubmitting) return;

		setDeletingTable(true);
		setFeedback(null);
		try {
			const response = await fetch(
				`${API_BASE_URL}/workspaces/${workspaceId}/tables/${table.id}`,
				{ method: "DELETE", credentials: "include" },
			);
			if (response.status === 401) {
				onSessionExpired();
				return;
			}
			if (response.status !== 204)
				throw new Error("Spreadsheet deletion not confirmed.");

			requestId.current += 1;
			const remainingTables = tables.filter(({ id }) => id !== table.id);
			setTables(remainingTables);
			selectTable(remainingTables[0]?.id ?? "");
			setFeedback({ kind: "success", message: "Spreadsheet deleted." });
		} catch {
			await loadTables();
			setFeedback({
				kind: "error",
				message:
					"Unfoldd could not confirm whether the spreadsheet was deleted. Check the list before trying again.",
			});
		} finally {
			setDeletingTable(false);
		}
	}

	const selectedTable = tables.find((table) => table.id === selectedTableId);
	const needsColumns = columnsStatus === "ready" && columns.length === 0;
	const canCreateTable =
		status === "ready" && !columnSubmitting && !deletingTable;

	return (
		<section
			aria-labelledby="workspace-tables-heading"
			className="min-w-0 space-y-4"
		>
			<div className="flex flex-wrap items-end justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
				<div className="min-w-0">
					<h2
						className="text-xl font-semibold tracking-tight"
						id="workspace-tables-heading"
					>
						{t("Your spreadsheets")}
					</h2>
					<p className="mt-1 text-sm text-slate-600">
						{t("Organize lists and numbers in one place.")}
					</p>
				</div>
				{status === "ready" && tables.length > 0 ? (
					<div className="flex w-full flex-wrap items-end gap-2 sm:w-auto">
						<label className="min-w-0 flex-1 space-y-1 text-sm font-medium">
							<span className="block text-xs text-slate-600">
								{t("Open spreadsheet")}
							</span>
							<select
								className="sheet-control w-full max-w-72 font-semibold"
								id="workspace-table-select"
								value={selectedTableId}
								disabled={submitting || columnSubmitting || deletingTable}
								onChange={(event) => selectTable(event.target.value)}
							>
								{tables.map((table) => (
									<option key={table.id} value={table.id}>
										{table.name}
									</option>
								))}
							</select>
						</label>
						<button
							className="sheet-control"
							aria-expanded={creatingTable}
							disabled={!canCreateTable || submitting}
							onClick={() => {
								setFeedback(null);
								setCreatingTable(!creatingTable);
							}}
							type="button"
						>
							{t("New spreadsheet")}
						</button>
					</div>
				) : null}
			</div>
			{status === "loading" ? (
				<p className="sheet-panel text-sm text-slate-600" role="status">
					{t("Loading tables?")}
				</p>
			) : null}
			{status === "error" ? (
				<div className="sheet-panel space-y-3" role="alert">
					<p className="text-sm text-rose-700">
						{t(
							"Unfoldd could not load these tables. Check workspace access or your connection, then try again.",
						)}
					</p>
					<button
						className="sheet-control"
						onClick={() => void loadTables()}
						type="button"
					>
						{t("Try again")}
					</button>
				</div>
			) : null}
			{status === "ready" && tables.length === 0 && !creatingTable ? (
				<div className="rounded-2xl border border-dashed border-brand-200 bg-white px-5 py-10 text-center">
					<h3 className="text-lg font-semibold">
						{t("Create your first spreadsheet")}
					</h3>
					<p className="mx-auto mb-5 mt-2 max-w-md text-sm leading-6 text-slate-600">
						{t(
							"Start with a name, such as Monthly expenses. Then add columns and fill in your first row.",
						)}
					</p>
					<button
						className="sheet-primary"
						onClick={() => setCreatingTable(true)}
						type="button"
					>
						{t("New spreadsheet")}
					</button>
				</div>
			) : null}
			{creatingTable ? (
				<form
					className="sheet-panel flex flex-wrap items-end gap-2"
					onSubmit={createTable}
				>
					<label className="min-w-0 flex-1 space-y-1 text-sm font-medium">
						<span className="block">{t("Spreadsheet name")}</span>
						<input
							className="sheet-control w-full min-w-40"
							disabled={!canCreateTable || submitting}
							maxLength={100}
							onChange={(event) => setName(event.target.value)}
							placeholder={t("e.g. Monthly expenses")}
							ref={tableNameInput}
							required
							value={name}
						/>
					</label>
					<button
						className="sheet-primary"
						disabled={!canCreateTable || submitting}
						type="submit"
					>
						{submitting ? t("Creating table?") : t("Create spreadsheet")}
					</button>
					<button
						className="sheet-control"
						disabled={submitting}
						onClick={() => {
							setCreatingTable(false);
							setFeedback(null);
							setName("");
						}}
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
			{status === "ready" && selectedTable ? (
				<section
					aria-labelledby="workspace-table-columns-heading"
					className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6"
				>
					<div className="flex flex-wrap items-center justify-between gap-2">
						<h3
							className="break-words text-2xl font-semibold tracking-tight"
							id="workspace-table-columns-heading"
						>
							{selectedTable.name}
						</h3>
						<DeleteAction
							label="Delete spreadsheet"
							itemName={selectedTable.name}
							key={selectedTable.id}
							consequence="This also permanently deletes all its columns and rows."
							className="danger-action"
							disabled={submitting || columnSubmitting || deletingTable}
							onConfirm={() => void deleteTable(selectedTable)}
						>
							<TrashIcon />
							{deletingTable ? t("Deleting…") : t("Delete spreadsheet")}
						</DeleteAction>
					</div>
					<fieldset className="min-w-0" disabled={deletingTable}>
						{needsColumns ? (
							<p className="mt-2 text-sm leading-6 text-slate-600">
								{t(
									"Add a column for each kind of information you want to track, such as Description or Amount.",
								)}
							</p>
						) : null}
						{columnsStatus === "loading" ? (
							<p className="mt-3 text-sm text-slate-600" role="status">
								{t("Loading columns…")}
							</p>
						) : columnsStatus === "error" ? (
							<div className="mt-3 space-y-3" role="alert">
								<p className="text-sm text-rose-700">
									{t(
										"Unfoldd could not load these columns. Check table access or your connection, then try again.",
									)}
								</p>
								<button
									className="rounded-lg border border-slate-200 px-4 py-2 text-sm"
									onClick={() => void loadColumns()}
									type="button"
								>
									{t("Try again")}
								</button>
							</div>
						) : null}
						{columnsStatus === "ready" ? (
							<details
								key={`columns-${selectedTableId}`}
								className="mt-4 rounded-xl border border-slate-200 bg-slate-50/70"
								open={needsColumns || undefined}
							>
								<summary className="sheet-disclosure">
									{needsColumns ? t("Set up columns") : t("Manage columns")}
								</summary>
								<div className="px-3 pb-4 sm:px-4">
									{columns.length > 0 ? (
										<ul
											aria-label={t("Table columns")}
											className="mt-3 space-y-2"
										>
											{columns.map((column) => (
												<li
													className="space-y-3 rounded-lg border border-slate-200 px-4 py-3 text-sm"
													key={column.id}
												>
													<div className="flex flex-wrap items-center justify-between gap-2">
														<div className="space-x-2">
															<span>{column.name}</span>
															<span className="text-slate-600">
																{column.formula
																	? `${t(column.type)} · ${t("Formula column")} · ${t("read-only")}`
																	: t(
																			columnTypes.find(
																				({ value }) => value === column.type,
																			)?.label ?? column.type,
																		)}
															</span>
														</div>
														{column.formula ? (
															<div className="flex flex-wrap gap-2">
																<button
																	className="rounded-lg border border-slate-200 px-3 py-1 disabled:opacity-60"
																	disabled={columnSubmitting}
																	onClick={() => startFormulaEdit(column)}
																	type="button"
																>
																	{t("Edit formula")}
																</button>
																<button
																	className="rounded-lg border border-slate-200 px-3 py-1 disabled:opacity-60"
																	disabled={columnSubmitting}
																	onClick={() =>
																		void updateFormula(column.id, null)
																	}
																	type="button"
																>
																	{t("Clear formula")}
																</button>
															</div>
														) : null}
													</div>
													{editingFormulaColumnId === column.id ? (
														<form className="space-y-3" onSubmit={saveFormula}>
															<FormulaField
																columns={columns}
																disabled={columnSubmitting}
																id={`formula-${column.id}`}
																onChange={setFormulaDraft}
																value={formulaDraft}
															/>
															<div className="flex flex-wrap gap-2">
																<button
																	className="rounded-lg bg-brand-600 hover:bg-brand-700 px-3 py-2 font-semibold text-white disabled:opacity-60"
																	disabled={columnSubmitting}
																	type="submit"
																>
																	{columnSubmitting
																		? t("Saving formula…")
																		: t("Save formula")}
																</button>
																<button
																	className="rounded-lg border border-slate-200 px-3 py-2 disabled:opacity-60"
																	disabled={columnSubmitting}
																	onClick={cancelFormulaEdit}
																	type="button"
																>
																	{t("Cancel")}
																</button>
															</div>
														</form>
													) : null}
												</li>
											))}
										</ul>
									) : null}

									<form className="mt-4 space-y-3" onSubmit={createColumn}>
										<div className="grid gap-3 sm:grid-cols-3">
											<div>
												<label
													className="mb-1 block text-xs font-semibold text-slate-600"
													htmlFor="workspace-table-column-mode"
												>
													{t("Column mode")}
												</label>
												<select
													className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-3 text-sm"
													disabled={columnSubmitting}
													id="workspace-table-column-mode"
													onChange={(event) => {
														const nextMode = event.target.value as
															| "input"
															| "formula";
														setColumnMode(nextMode);
														if (nextMode === "formula") setColumnType("NUMBER");
													}}
													value={columnMode}
												>
													<option value="input">{t("Input column")}</option>
													<option value="formula">{t("Formula column")}</option>
												</select>
											</div>
											<div>
												<label
													className="mb-1 block text-xs font-semibold text-slate-600"
													htmlFor="workspace-table-column-name"
												>
													{t("Column name")}
												</label>
												<input
													className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-3 text-sm focus:border-brand-400 focus:ring-4 focus:ring-brand-100"
													disabled={columnSubmitting}
													id="workspace-table-column-name"
													maxLength={100}
													minLength={1}
													onChange={(event) =>
														setColumnName(event.target.value)
													}
													placeholder={t("Column name")}
													required
													value={columnName}
												/>
											</div>
											<div>
												<label
													className="mb-1 block text-xs font-semibold text-slate-600"
													htmlFor="workspace-table-column-type"
												>
													{t("Column type")}
												</label>
												<select
													className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-3 text-sm focus:border-brand-400 focus:ring-4 focus:ring-brand-100"
													disabled={
														columnSubmitting || columnMode === "formula"
													}
													id="workspace-table-column-type"
													onChange={(event) =>
														setColumnType(event.target.value as ColumnType)
													}
													value={columnType}
												>
													{columnTypes.map(({ value, label }) => (
														<option key={value} value={value}>
															{t(label)}
														</option>
													))}
												</select>
											</div>
										</div>
										{columnMode === "formula" ? (
											<FormulaField
												columns={columns}
												disabled={columnSubmitting}
												id="workspace-table-column-formula"
												onChange={setColumnFormula}
												value={columnFormula}
											/>
										) : null}
										{columnFeedback ? (
											<p
												className={
													columnFeedback.kind === "error"
														? "text-sm text-rose-700"
														: "text-sm text-emerald-700"
												}
												role={
													columnFeedback.kind === "error" ? "alert" : "status"
												}
											>
												{t(columnFeedback.message)}
											</p>
										) : null}
										<button
											className="w-full rounded-lg bg-brand-600 hover:bg-brand-700 px-4 py-3 text-sm font-semibold text-white disabled:opacity-60 sm:w-auto"
											disabled={columnSubmitting}
											type="submit"
										>
											{columnSubmitting
												? t("Creating column…")
												: t("Add column")}
										</button>
									</form>
								</div>
							</details>
						) : null}
						{columnsStatus === "ready" && columns.length > 0 ? (
							<WorkspaceTableRows
								key={selectedTableId}
								columns={columns}
								onSessionExpired={onSessionExpired}
								tableId={selectedTableId}
								workspaceId={workspaceId}
							/>
						) : null}
					</fieldset>
				</section>
			) : null}
		</section>
	);
}
