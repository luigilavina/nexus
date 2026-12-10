"use client";

import {
	type FormEvent,
	useCallback,
	useEffect,
	useRef,
	useState,
} from "react";
import WorkspaceTableRows from "./workspace-table-rows";
import {
	getFormulaReferenceColumns,
	insertFormulaReference,
} from "./workspace-table-formula-editor.ts";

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
				Formula expression
			</label>
			<select
				aria-label="Insert numeric column reference"
				className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
				disabled={disabled || referenceColumns.length === 0}
				onChange={(event) => insertReference(event.target.value)}
				value={referenceColumnId}
			>
				<option value="">Insert numeric column reference</option>
				{referenceColumns.map((column) => (
					<option key={column.id} value={column.id}>
						{column.name}
					</option>
				))}
			</select>
			<textarea
				className="min-h-24 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-sm"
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
			<p className="text-xs text-slate-400">
				Use numeric references, finite numbers, parentheses, and +, -, *, or /.
				The API validates the expression before saving.
			</p>
		</div>
	);
}

export default function WorkspaceCustomTables({
	workspaceId,
	onSessionExpired,
}: Props) {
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
	const [submitting, setSubmitting] = useState(false);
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

			setTables([...payload].sort(compareTables));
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
						"Nexus could not confirm whether the table was created. Refreshing the list before another attempt.",
				});
				await loadTables();
				return;
			}

			const payload: unknown = await response.json();
			if (!isCustomTable(payload, workspaceId)) {
				setFeedback({
					kind: "error",
					message:
						"Nexus could not confirm whether the table was created. Refreshing the list before another attempt.",
				});
				await loadTables();
				return;
			}

			setTables((current) => [...current, payload].sort(compareTables));
			setStatus("ready");
			setName("");
			setFeedback({ kind: "success", message: "Table created." });
		} catch {
			setFeedback({
				kind: "error",
				message:
					"Nexus could not confirm whether the table was created. Refreshing the list before another attempt.",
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
						"Nexus could not confirm whether the column was created. Refreshing the list before another attempt.",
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
						"Nexus could not confirm whether the column was created. Refreshing the list before another attempt.",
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
					"Nexus could not confirm whether the column was created. Refreshing the list before another attempt.",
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
						"Nexus could not confirm whether the formula was saved. The column list was refreshed; review the saved formula before retrying.",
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
						"Nexus could not confirm whether the formula was saved. The column list was refreshed; review the saved formula before retrying.",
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
					"Nexus could not confirm whether the formula was saved. The column list was refreshed; review the saved formula before retrying.",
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

	return (
		<section
			aria-labelledby="workspace-tables-heading"
			className="rounded-lg border border-slate-700 bg-slate-900/50 p-4"
		>
			<h2 className="font-medium" id="workspace-tables-heading">
				Workspace tables
			</h2>
			{status === "loading" ? (
				<p className="mt-3 text-sm text-slate-300" role="status">
					Loading tables…
				</p>
			) : status === "error" ? (
				<div className="mt-3 space-y-3" role="alert">
					<p className="text-sm text-rose-200">
						Nexus could not load these tables. Check workspace access or your
						connection, then try again.
					</p>
					<button
						className="rounded-lg border border-slate-600 px-4 py-2 text-sm"
						onClick={() => void loadTables()}
						type="button"
					>
						Try again
					</button>
				</div>
			) : tables.length === 0 ? (
				<p className="mt-3 text-sm text-slate-300" role="status">
					This workspace has no tables yet.
				</p>
			) : (
				<ul
					aria-label="Custom tables"
					className="mt-3 grid gap-2 sm:grid-cols-2"
				>
					{tables.map((table) => (
						<li
							className="rounded-lg border border-slate-700 px-4 py-3 text-sm"
							key={table.id}
						>
							<button
								aria-pressed={selectedTableId === table.id}
								className={`w-full text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-300 ${selectedTableId === table.id ? "font-semibold text-emerald-200" : ""}`}
								disabled={columnSubmitting}
								onClick={() => {
									if (table.id !== selectedTableId) {
										columnsRequestId.current += 1;
										setColumns([]);
										setColumnsStatus("loading");
										setColumnFeedback(null);
									}
									setSelectedTableId(table.id);
								}}
								type="button"
							>
								{table.name}
							</button>
						</li>
					))}
				</ul>
			)}

			<form className="mt-4 space-y-3" onSubmit={createTable}>
				<label className="sr-only" htmlFor="workspace-table-name">
					Table name
				</label>
				<input
					className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-3 text-sm focus:border-emerald-400 focus:ring-2 focus:ring-emerald-400/20"
					disabled={status === "loading" || submitting}
					id="workspace-table-name"
					maxLength={100}
					minLength={1}
					onChange={(event) => setName(event.target.value)}
					placeholder="Table name"
					required
					value={name}
				/>
				{feedback ? (
					<p
						className={
							feedback.kind === "error"
								? "text-sm text-rose-200"
								: "text-sm text-emerald-200"
						}
						role={feedback.kind === "error" ? "alert" : "status"}
					>
						{feedback.message}
					</p>
				) : null}
				<button
					className="w-full rounded-lg bg-emerald-400 px-4 py-3 text-sm font-semibold text-slate-950 disabled:opacity-60 sm:w-auto"
					disabled={status === "loading" || submitting}
					type="submit"
				>
					{submitting ? "Creating table…" : "Create table"}
				</button>
			</form>

			{selectedTableId ? (
				<section
					aria-labelledby="workspace-table-columns-heading"
					className="mt-5 border-t border-slate-700 pt-4"
				>
					<h3 className="font-medium" id="workspace-table-columns-heading">
						Columns for{" "}
						{tables.find((table) => table.id === selectedTableId)?.name}
					</h3>
					{columnsStatus === "loading" ? (
						<p className="mt-3 text-sm text-slate-300" role="status">
							Loading columns…
						</p>
					) : columnsStatus === "error" ? (
						<div className="mt-3 space-y-3" role="alert">
							<p className="text-sm text-rose-200">
								Nexus could not load these columns. Check table access or your
								connection, then try again.
							</p>
							<button
								className="rounded-lg border border-slate-600 px-4 py-2 text-sm"
								onClick={() => void loadColumns()}
								type="button"
							>
								Try again
							</button>
						</div>
					) : columnsStatus === "ready" && columns.length === 0 ? (
						<p className="mt-3 text-sm text-slate-300" role="status">
							This table has no columns yet.
						</p>
					) : columnsStatus === "ready" ? (
						<ul aria-label="Table columns" className="mt-3 space-y-2">
							{columns.map((column) => (
								<li
									className="space-y-3 rounded-lg border border-slate-700 px-4 py-3 text-sm"
									key={column.id}
								>
									<div className="flex flex-wrap items-center justify-between gap-2">
										<div className="space-x-2">
											<span>{column.name}</span>
											<span className="text-slate-300">
												{column.formula
													? `${column.type} · Formula · read-only`
													: column.type}
											</span>
										</div>
										{column.formula ? (
											<div className="flex flex-wrap gap-2">
												<button
													className="rounded-lg border border-slate-600 px-3 py-1 disabled:opacity-60"
													disabled={columnSubmitting}
													onClick={() => startFormulaEdit(column)}
													type="button"
												>
													Edit formula
												</button>
												<button
													className="rounded-lg border border-slate-600 px-3 py-1 disabled:opacity-60"
													disabled={columnSubmitting}
													onClick={() => void updateFormula(column.id, null)}
													type="button"
												>
													Clear formula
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
													className="rounded-lg bg-emerald-400 px-3 py-2 font-semibold text-slate-950 disabled:opacity-60"
													disabled={columnSubmitting}
													type="submit"
												>
													{columnSubmitting
														? "Saving formula…"
														: "Save formula"}
												</button>
												<button
													className="rounded-lg border border-slate-600 px-3 py-2 disabled:opacity-60"
													disabled={columnSubmitting}
													onClick={cancelFormulaEdit}
													type="button"
												>
													Cancel
												</button>
											</div>
										</form>
									) : null}
								</li>
							))}
						</ul>
					) : null}

					<form className="mt-4 space-y-3" onSubmit={createColumn}>
						<div className="grid gap-3 sm:grid-cols-2">
							<div>
								<label
									className="sr-only"
									htmlFor="workspace-table-column-mode"
								>
									Column mode
								</label>
								<select
									className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-3 text-sm"
									disabled={columnsStatus === "loading" || columnSubmitting}
									id="workspace-table-column-mode"
									onChange={(event) => {
										const nextMode = event.target.value as "input" | "formula";
										setColumnMode(nextMode);
										if (nextMode === "formula") setColumnType("NUMBER");
									}}
									value={columnMode}
								>
									<option value="input">Input column</option>
									<option value="formula">Formula column</option>
								</select>
							</div>
							<div>
								<label
									className="sr-only"
									htmlFor="workspace-table-column-name"
								>
									Column name
								</label>
								<input
									className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-3 text-sm focus:border-emerald-400 focus:ring-2 focus:ring-emerald-400/20"
									disabled={columnsStatus === "loading" || columnSubmitting}
									id="workspace-table-column-name"
									maxLength={100}
									minLength={1}
									onChange={(event) => setColumnName(event.target.value)}
									placeholder="Column name"
									required
									value={columnName}
								/>
							</div>
							<div>
								<label
									className="sr-only"
									htmlFor="workspace-table-column-type"
								>
									Column type
								</label>
								<select
									className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-3 text-sm focus:border-emerald-400 focus:ring-2 focus:ring-emerald-400/20"
									disabled={
										columnsStatus === "loading" ||
										columnSubmitting ||
										columnMode === "formula"
									}
									id="workspace-table-column-type"
									onChange={(event) =>
										setColumnType(event.target.value as ColumnType)
									}
									value={columnType}
								>
									{columnTypes.map(({ value, label }) => (
										<option key={value} value={value}>
											{label}
										</option>
									))}
								</select>
							</div>
						</div>
						{columnMode === "formula" ? (
							<FormulaField
								columns={columns}
								disabled={columnsStatus === "loading" || columnSubmitting}
								id="workspace-table-column-formula"
								onChange={setColumnFormula}
								value={columnFormula}
							/>
						) : null}
						{columnFeedback ? (
							<p
								className={
									columnFeedback.kind === "error"
										? "text-sm text-rose-200"
										: "text-sm text-emerald-200"
								}
								role={columnFeedback.kind === "error" ? "alert" : "status"}
							>
								{columnFeedback.message}
							</p>
						) : null}
						<button
							className="w-full rounded-lg bg-emerald-400 px-4 py-3 text-sm font-semibold text-slate-950 disabled:opacity-60 sm:w-auto"
							disabled={
								columnsStatus === "loading" ||
								columnsStatus === "error" ||
								columnSubmitting
							}
							type="submit"
						>
							{columnSubmitting ? "Creating column…" : "Add column"}
						</button>
					</form>
					{columnsStatus === "ready" && columns.length > 0 ? (
						<WorkspaceTableRows
							key={selectedTableId}
							columns={columns}
							onSessionExpired={onSessionExpired}
							tableId={selectedTableId}
							workspaceId={workspaceId}
						/>
					) : null}
				</section>
			) : null}
		</section>
	);
}
