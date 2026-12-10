"use client";

import {
	type FormEvent,
	useCallback,
	useEffect,
	useRef,
	useState,
} from "react";

type ColumnType = "TEXT" | "NUMBER" | "DATE" | "BOOLEAN";
type TableColumn = { id: string; name: string; type: ColumnType };
type RowValue = string | number | boolean;
type TableRow = {
	id: string;
	tableId: string;
	values: Record<string, RowValue>;
	createdAt: string;
	updatedAt: string;
};
type LoadStatus = "loading" | "ready" | "error";

type Props = {
	workspaceId: string;
	tableId: string;
	columns: TableColumn[];
	onSessionExpired: () => void;
};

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
	return Object.entries(values).every(([columnId, entry]) => {
		const column = columnsById.get(columnId);
		return column !== undefined && matchesColumnType(entry, column.type);
	});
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
	const [rows, setRows] = useState<TableRow[]>([]);
	const [status, setStatus] = useState<LoadStatus>("loading");
	const [inputValues, setInputValues] = useState<
		Record<string, string | boolean>
	>({});
	const [submitting, setSubmitting] = useState(false);
	const [feedback, setFeedback] = useState<{
		kind: "error" | "success";
		message: string;
	} | null>(null);
	const requestId = useRef(0);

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
		setRows([]);
		setInputValues({});
		setFeedback(null);
		void loadRows();
		return () => {
			requestId.current += 1;
		};
	}, [loadRows]);

	async function createRow(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		const values: Record<string, RowValue> = {};
		for (const column of columns) {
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
				`${API_BASE_URL}/workspaces/${workspaceId}/tables/${tableId}/rows`,
				{
					method: "POST",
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
					message: "This table is no longer available in this workspace.",
				});
				return;
			}
			if (!response.ok) {
				setFeedback({
					kind: "error",
					message:
						"Nexus could not confirm whether the row was created. Refreshing the list before another attempt.",
				});
				await loadRows();
				return;
			}

			const payload: unknown = await response.json();
			if (!isTableRow(payload, tableId, columns)) {
				setFeedback({
					kind: "error",
					message:
						"Nexus could not confirm whether the row was created. Refreshing the list before another attempt.",
				});
				await loadRows();
				return;
			}

			setRows((current) => [...current, payload].sort(compareRows));
			setStatus("ready");
			setInputValues({});
			setFeedback({ kind: "success", message: "Row created." });
		} catch {
			setFeedback({
				kind: "error",
				message:
					"Nexus could not confirm whether the row was created. Refreshing the list before another attempt.",
			});
			await loadRows();
		} finally {
			setSubmitting(false);
		}
	}

	function renderValue(column: TableColumn, row: TableRow): string {
		const value = row.values[column.id];
		if (value === undefined) return "—";
		if (column.type === "BOOLEAN") return value ? "Yes" : "No";
		return String(value);
	}

	return (
		<section aria-labelledby="workspace-table-rows-heading" className="mt-5">
			<h4 className="font-medium" id="workspace-table-rows-heading">
				Rows
			</h4>
			{status === "loading" ? (
				<p className="mt-3 text-sm text-slate-300" role="status">
					Loading rows…
				</p>
			) : status === "error" ? (
				<div className="mt-3 space-y-3" role="alert">
					<p className="text-sm text-rose-200">
						Nexus could not load these rows. Check table access or your
						connection, then try again.
					</p>
					<button
						className="rounded-lg border border-slate-600 px-4 py-2 text-sm"
						onClick={() => void loadRows()}
						type="button"
					>
						Try again
					</button>
				</div>
			) : rows.length === 0 ? (
				<p className="mt-3 text-sm text-slate-300" role="status">
					This table has no rows yet.
				</p>
			) : (
				<div className="mt-3 overflow-x-auto rounded-lg border border-slate-700">
					<table className="min-w-full text-left text-sm">
						<caption className="sr-only">Rows in the selected table</caption>
						<thead className="bg-slate-800 text-slate-200">
							<tr>
								{columns.map((column) => (
									<th
										className="px-3 py-2 font-medium"
										key={column.id}
										scope="col"
									>
										{column.name}{" "}
										<span className="text-xs">({column.type})</span>
									</th>
								))}
							</tr>
						</thead>
						<tbody className="divide-y divide-slate-700">
							{rows.map((row) => (
								<tr key={row.id}>
									{columns.map((column) => (
										<td className="px-3 py-2" key={column.id}>
											{renderValue(column, row)}
										</td>
									))}
								</tr>
							))}
						</tbody>
					</table>
				</div>
			)}

			<form className="mt-4 space-y-3" onSubmit={createRow}>
				<div className="grid gap-3 sm:grid-cols-2">
					{columns.map((column) => (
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
									className="h-5 w-5 rounded border-slate-600 accent-emerald-400"
									disabled={status === "loading" || submitting}
									id={`row-${column.id}`}
									onChange={(event) =>
										setInputValues((current) => ({
											...current,
											[column.id]: event.target.checked,
										}))
									}
									type="checkbox"
								/>
							) : (
								<input
									className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-3 text-sm focus:border-emerald-400 focus:ring-2 focus:ring-emerald-400/20"
									disabled={status === "loading" || submitting}
									id={`row-${column.id}`}
									step={column.type === "NUMBER" ? "any" : undefined}
									onChange={(event) =>
										setInputValues((current) => ({
											...current,
											[column.id]: event.target.value,
										}))
									}
									placeholder={
										column.type === "TEXT" ? "Optional text" : undefined
									}
									type={
										column.type === "NUMBER"
											? "number"
											: column.type === "DATE"
												? "date"
												: "text"
									}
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
					disabled={status !== "ready" || submitting}
					type="submit"
				>
					{submitting ? "Creating row…" : "Create row"}
				</button>
			</form>
		</section>
	);
}
