"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type TaskStatus = "TODO" | "IN_PROGRESS" | "DONE";
type DashboardStatus = "idle" | "loading" | "ready" | "error";

type Props = {
	workspaceId: string;
	onSessionExpired: () => void;
};

type Counts = Record<TaskStatus, number>;
type Summary = {
	totalTasks: number;
	countsByStatus: Counts;
	completionRate: number;
	overdueTasks: number;
};

const API_BASE_URL = (
	process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001"
).replace(/\/+$/, "");

const statusColumns: { status: TaskStatus; label: string }[] = [
	{ status: "TODO", label: "To do" },
	{ status: "IN_PROGRESS", label: "In progress" },
	{ status: "DONE", label: "Done" },
];

function isAnalyticsSummary(value: unknown): value is Summary {
	if (typeof value !== "object" || value === null) return false;
	const summary = value as Record<string, unknown>;
	if (
		!Number.isInteger(summary.totalTasks) ||
		(summary.totalTasks as number) < 0 ||
		!Number.isInteger(summary.overdueTasks) ||
		(summary.overdueTasks as number) < 0 ||
		typeof summary.completionRate !== "number" ||
		!Number.isFinite(summary.completionRate) ||
		summary.completionRate < 0 ||
		summary.completionRate > 100 ||
		typeof summary.countsByStatus !== "object" ||
		summary.countsByStatus === null
	) {
		return false;
	}

	const counts = summary.countsByStatus as Record<string, unknown>;
	const todo = counts.TODO;
	const inProgress = counts.IN_PROGRESS;
	const done = counts.DONE;
	if (
		typeof todo !== "number" ||
		!Number.isInteger(todo) ||
		todo < 0 ||
		typeof inProgress !== "number" ||
		!Number.isInteger(inProgress) ||
		inProgress < 0 ||
		typeof done !== "number" ||
		!Number.isInteger(done) ||
		done < 0
	) {
		return false;
	}

	return (summary.totalTasks as number) === todo + inProgress + done;
}

export default function WorkspaceTaskDashboard({
	workspaceId,
	onSessionExpired,
}: Props) {
	const [isOpen, setIsOpen] = useState(false);
	const [status, setStatus] = useState<DashboardStatus>("idle");
	const [summary, setSummary] = useState<Summary | null>(null);
	const requestId = useRef(0);

	const loadSummary = useCallback(async () => {
		const currentRequestId = ++requestId.current;
		setStatus("loading");
		let sessionExpired = false;

		try {
			const response = await fetch(
				`${API_BASE_URL}/workspaces/${workspaceId}/analytics/tasks`,
				{ credentials: "include", cache: "no-store" },
			);

			if (response.status === 401) {
				if (!sessionExpired) {
					sessionExpired = true;
					onSessionExpired();
				}
				throw new Error("Session expired.");
			}
			if (!response.ok) throw new Error("Analytics lookup failed.");

			const payload: unknown = await response.json();
			if (!isAnalyticsSummary(payload)) {
				throw new Error("Analytics response was invalid.");
			}

			if (currentRequestId !== requestId.current) return;
			setSummary(payload);
			setStatus("ready");
		} catch {
			if (currentRequestId === requestId.current && !sessionExpired) {
				setStatus("error");
			}
		}
	}, [onSessionExpired, workspaceId]);

	useEffect(() => {
		if (isOpen) void loadSummary();
		return () => {
			requestId.current += 1;
		};
	}, [isOpen, loadSummary]);

	return (
		<details
			className="rounded-lg border border-slate-700 bg-slate-900/50 p-4"
			open={isOpen}
			onToggle={(event) => setIsOpen(event.currentTarget.open)}
		>
			<summary className="cursor-pointer font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-300">
				Workspace progress
			</summary>
			<div className="mt-4 space-y-3">
				{status === "loading" ? (
					<p className="text-sm text-slate-300" role="status">
						Loading workspace analytics…
					</p>
				) : status === "error" ? (
					<div className="space-y-3" role="alert">
						<p className="text-sm text-rose-200">
							Nexus could not load workspace analytics. Check your connection
							and try again.
						</p>
						<button
							className="rounded-lg border border-slate-600 px-4 py-2 text-sm"
							onClick={() => void loadSummary()}
							type="button"
						>
							Try again
						</button>
					</div>
				) : (
					<fieldset className="grid gap-3 border-0 p-0 sm:grid-cols-3">
						<legend className="sr-only">Workspace task analytics</legend>
						<div className="rounded-lg border border-slate-700 bg-slate-950 px-4 py-3">
							<p className="text-sm text-slate-300">Total tasks</p>
							<p className="mt-1 text-2xl font-semibold" aria-live="polite">
								{summary?.totalTasks ?? 0}
							</p>
						</div>
						{statusColumns.map((column) => (
							<div
								className="rounded-lg border border-slate-700 bg-slate-950 px-4 py-3"
								key={column.status}
							>
								<p className="text-sm text-slate-300">{column.label}</p>
								<p className="mt-1 text-2xl font-semibold" aria-live="polite">
									{summary?.countsByStatus[column.status] ?? 0}
								</p>
							</div>
						))}
						<div className="rounded-lg border border-slate-700 bg-slate-950 px-4 py-3">
							<p className="text-sm text-slate-300">Completion rate</p>
							<p className="mt-1 text-2xl font-semibold" aria-live="polite">
								{summary?.completionRate ?? 0}%
							</p>
						</div>
						<div className="rounded-lg border border-slate-700 bg-slate-950 px-4 py-3">
							<p className="text-sm text-slate-300">Overdue tasks</p>
							<p className="mt-1 text-2xl font-semibold" aria-live="polite">
								{summary?.overdueTasks ?? 0}
							</p>
						</div>
					</fieldset>
				)}
				{status !== "error" ? (
					<button
						className="rounded-lg border border-slate-600 px-4 py-2 text-sm disabled:opacity-60"
						disabled={status === "loading"}
						onClick={() => void loadSummary()}
						type="button"
					>
						Refresh progress
					</button>
				) : null}
			</div>
		</details>
	);
}
