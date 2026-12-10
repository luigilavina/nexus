"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type TaskStatus = "TODO" | "IN_PROGRESS" | "DONE";
type DashboardStatus = "idle" | "loading" | "ready" | "error";

type Props = {
	workspaceId: string;
	projects: { id: string }[];
	onSessionExpired: () => void;
};

type Counts = Record<TaskStatus, number>;

const API_BASE_URL = (
	process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001"
).replace(/\/+$/, "");

const statusColumns: { status: TaskStatus; label: string }[] = [
	{ status: "TODO", label: "To do" },
	{ status: "IN_PROGRESS", label: "In progress" },
	{ status: "DONE", label: "Done" },
];

function isTaskStatus(value: unknown): value is TaskStatus {
	return value === "TODO" || value === "IN_PROGRESS" || value === "DONE";
}

function isTaskForProject(
	value: unknown,
	projectId: string,
): value is {
	projectId: string;
	status: TaskStatus;
} {
	if (typeof value !== "object" || value === null) return false;
	const task = value as Record<string, unknown>;
	return task.projectId === projectId && isTaskStatus(task.status);
}

export default function WorkspaceTaskDashboard({
	workspaceId,
	projects,
	onSessionExpired,
}: Props) {
	const [isOpen, setIsOpen] = useState(false);
	const [status, setStatus] = useState<DashboardStatus>("idle");
	const [counts, setCounts] = useState<Counts>({
		TODO: 0,
		IN_PROGRESS: 0,
		DONE: 0,
	});
	const requestId = useRef(0);

	const loadSummary = useCallback(async () => {
		const currentRequestId = ++requestId.current;
		setStatus("loading");
		let sessionExpired = false;

		try {
			const taskLists = await Promise.all(
				projects.map(async (project) => {
					const response = await fetch(
						`${API_BASE_URL}/workspaces/${workspaceId}/projects/${project.id}/tasks`,
						{ credentials: "include", cache: "no-store" },
					);

					if (response.status === 401) {
						if (!sessionExpired) {
							sessionExpired = true;
							onSessionExpired();
						}
						throw new Error("Session expired.");
					}
					if (!response.ok) throw new Error("Task lookup failed.");

					const payload: unknown = await response.json();
					if (
						!Array.isArray(payload) ||
						!payload.every((task) => isTaskForProject(task, project.id))
					) {
						throw new Error("Task response was invalid.");
					}
					return payload as { status: TaskStatus }[];
				}),
			);

			if (currentRequestId !== requestId.current) return;
			const nextCounts: Counts = { TODO: 0, IN_PROGRESS: 0, DONE: 0 };
			for (const tasks of taskLists) {
				for (const task of tasks) nextCounts[task.status] += 1;
			}
			setCounts(nextCounts);
			setStatus("ready");
		} catch {
			if (currentRequestId === requestId.current && !sessionExpired) {
				setStatus("error");
			}
		}
	}, [onSessionExpired, projects, workspaceId]);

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
						Loading task counts…
					</p>
				) : status === "error" ? (
					<div className="space-y-3" role="alert">
						<p className="text-sm text-rose-200">
							Nexus could not load workspace task counts. Check your connection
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
						<legend className="sr-only">Task counts by status</legend>
						{statusColumns.map((column) => (
							<div
								className="rounded-lg border border-slate-700 bg-slate-950 px-4 py-3"
								key={column.status}
							>
								<p className="text-sm text-slate-300">{column.label}</p>
								<p className="mt-1 text-2xl font-semibold" aria-live="polite">
									{counts[column.status]}
								</p>
							</div>
						))}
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
