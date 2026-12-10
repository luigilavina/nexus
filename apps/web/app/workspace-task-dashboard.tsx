"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useLocale } from "./locale";

type TaskStatus = "TODO" | "IN_PROGRESS" | "DONE";
type DashboardStatus = "idle" | "loading" | "ready" | "error";

type Props = {
	workspaceId: string;
	projects: { id: string; name: string }[];
	onSessionExpired: () => void;
	defaultOpen?: boolean;
};

type Counts = Record<TaskStatus, number>;
type ActivityRange = 3 | 6 | 12;
type Summary = {
	totalTasks: number;
	countsByStatus: Counts;
	completionRate: number;
	overdueTasks: number;
};
type ActivityPoint = { month: string; createdTasks: number };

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

function isActivitySeries(
	value: unknown,
	expectedMonths: number,
): value is ActivityPoint[] {
	if (!Array.isArray(value) || value.length !== expectedMonths) return false;
	let previousMonth = "";
	for (const item of value) {
		if (typeof item !== "object" || item === null) return false;
		const point = item as Record<string, unknown>;
		if (
			typeof point.month !== "string" ||
			!/^\d{4}-(0[1-9]|1[0-2])$/.test(point.month) ||
			point.month <= previousMonth ||
			!Number.isInteger(point.createdTasks) ||
			(point.createdTasks as number) < 0
		) {
			return false;
		}
		previousMonth = point.month;
	}
	return true;
}

export default function WorkspaceTaskDashboard({
	workspaceId,
	projects,
	onSessionExpired,
	defaultOpen = false,
}: Props) {
	const { locale, t } = useLocale();
	const [isOpen, setIsOpen] = useState(defaultOpen);
	const [status, setStatus] = useState<DashboardStatus>("idle");
	const [summary, setSummary] = useState<Summary | null>(null);
	const [activity, setActivity] = useState<ActivityPoint[]>([]);
	const [selectedProjectId, setSelectedProjectId] = useState("");
	const [activityMonths, setActivityMonths] = useState<ActivityRange>(12);
	const requestId = useRef(0);

	const loadSummary = useCallback(async () => {
		const currentRequestId = ++requestId.current;
		setStatus("loading");
		let sessionExpired = false;

		try {
			const projectParameters = new URLSearchParams();
			if (selectedProjectId) {
				projectParameters.set("projectId", selectedProjectId);
			}
			const projectQuery = projectParameters.toString();
			const analyticsQuery = projectQuery ? `?${projectQuery}` : "";
			const activityParameters = new URLSearchParams(projectParameters);
			activityParameters.set("months", String(activityMonths));
			const [response, activityResponse] = await Promise.all([
				fetch(
					`${API_BASE_URL}/workspaces/${workspaceId}/analytics/tasks${analyticsQuery}`,
					{ credentials: "include", cache: "no-store" },
				),
				fetch(
					`${API_BASE_URL}/workspaces/${workspaceId}/analytics/tasks/activity?${activityParameters.toString()}`,
					{ credentials: "include", cache: "no-store" },
				),
			]);

			if (response.status === 401 || activityResponse.status === 401) {
				if (!sessionExpired) {
					sessionExpired = true;
					onSessionExpired();
				}
				throw new Error("Session expired.");
			}
			if (!response.ok || !activityResponse.ok) {
				throw new Error("Analytics lookup failed.");
			}

			const [payload, activityPayload]: [unknown, unknown] = await Promise.all([
				response.json(),
				activityResponse.json(),
			]);
			if (
				!isAnalyticsSummary(payload) ||
				!isActivitySeries(activityPayload, activityMonths)
			) {
				throw new Error("Analytics response was invalid.");
			}

			if (currentRequestId !== requestId.current) return;
			setSummary(payload);
			setActivity(activityPayload);
			setStatus("ready");
		} catch {
			if (currentRequestId === requestId.current && !sessionExpired) {
				setStatus("error");
			}
		}
	}, [activityMonths, onSessionExpired, selectedProjectId, workspaceId]);

	useEffect(() => {
		if (isOpen) void loadSummary();
		return () => {
			requestId.current += 1;
		};
	}, [isOpen, loadSummary]);
	const maxActivity = Math.max(
		0,
		...activity.map((point) => point.createdTasks),
	);
	const monthFormatter = new Intl.DateTimeFormat(locale, {
		month: "short",
		year: "2-digit",
		timeZone: "UTC",
	});
	const numberFormatter = new Intl.NumberFormat(locale, {
		maximumFractionDigits: 1,
	});

	return (
		<details
			className="rounded-lg border border-slate-200 bg-white p-4"
			open={isOpen}
			onToggle={(event) => setIsOpen(event.currentTarget.open)}
		>
			<summary className="cursor-pointer font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-400">
				{t("Workspace progress")}
			</summary>
			<div className="mt-4 space-y-3">
				<div>
					<label
						className="mb-2 block text-sm font-medium"
						htmlFor="workspace-analytics-project"
					>
						{t("Project filter")}
					</label>
					<select
						className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-3 text-sm focus:border-indigo-400 focus:ring-4 focus:ring-indigo-100 disabled:opacity-60 sm:max-w-sm"
						disabled={status === "loading"}
						id="workspace-analytics-project"
						onChange={(event) => setSelectedProjectId(event.target.value)}
						value={selectedProjectId}
					>
						<option value="">{t("All projects")}</option>
						{projects.map((project) => (
							<option key={project.id} value={project.id}>
								{project.name}
							</option>
						))}
					</select>
				</div>
				<div>
					<label
						className="mb-2 block text-sm font-medium"
						htmlFor="workspace-analytics-months"
					>
						{t("Activity range")}
					</label>
					<select
						className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-3 text-sm focus:border-indigo-400 focus:ring-4 focus:ring-indigo-100 disabled:opacity-60 sm:max-w-sm"
						disabled={status === "loading"}
						id="workspace-analytics-months"
						onChange={(event) => {
							const value = Number(event.target.value);
							if (value === 3 || value === 6 || value === 12) {
								setActivityMonths(value);
							}
						}}
						value={activityMonths}
					>
						<option value={3}>{t("3 months")}</option>
						<option value={6}>{t("6 months")}</option>
						<option value={12}>{t("12 months")}</option>
					</select>
				</div>
				{status === "loading" ? (
					<p className="text-sm text-slate-600" role="status">
						{t("Loading workspace analytics…")}
					</p>
				) : status === "error" ? (
					<div className="space-y-3" role="alert">
						<p className="text-sm text-rose-700">
							{t(
								"Nexus could not load workspace analytics. Check your connection and try again.",
							)}
						</p>
						<button
							className="rounded-lg border border-slate-200 px-4 py-2 text-sm"
							onClick={() => void loadSummary()}
							type="button"
						>
							{t("Try again")}
						</button>
					</div>
				) : (
					<>
						<fieldset className="grid gap-3 border-0 p-0 sm:grid-cols-3">
							<legend className="sr-only">
								{t("Workspace task analytics")}
							</legend>
							<div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3">
								<p className="text-sm text-slate-600">{t("Total tasks")}</p>
								<p className="mt-1 text-2xl font-semibold" aria-live="polite">
									{numberFormatter.format(summary?.totalTasks ?? 0)}
								</p>
							</div>
							{statusColumns.map((column) => (
								<div
									className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3"
									key={column.status}
								>
									<p className="text-sm text-slate-600">{t(column.label)}</p>
									<p className="mt-1 text-2xl font-semibold" aria-live="polite">
										{numberFormatter.format(
											summary?.countsByStatus[column.status] ?? 0,
										)}
									</p>
								</div>
							))}
							<div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3">
								<p className="text-sm text-slate-600">{t("Completion rate")}</p>
								<p className="mt-1 text-2xl font-semibold" aria-live="polite">
									{numberFormatter.format(summary?.completionRate ?? 0)}%
								</p>
							</div>
							<div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3">
								<p className="text-sm text-slate-600">{t("Overdue tasks")}</p>
								<p className="mt-1 text-2xl font-semibold" aria-live="polite">
									{numberFormatter.format(summary?.overdueTasks ?? 0)}
								</p>
							</div>
						</fieldset>
						<section
							aria-labelledby="task-activity-heading"
							className="space-y-2"
						>
							<h3 className="text-sm font-medium" id="task-activity-heading">
								{t("Task creation activity")}
							</h3>
							<div
								aria-hidden="true"
								className="grid h-36 grid-cols-12 items-end gap-1 rounded-lg border border-slate-200 bg-slate-50 p-2 sm:gap-2"
							>
								{activity.map((point) => {
									const height =
										maxActivity === 0
											? "2%"
											: `${Math.max((point.createdTasks / maxActivity) * 82, 2)}%`;
									const monthDate = new Date(`${point.month}-01T00:00:00Z`);
									const monthLabel = monthFormatter.format(monthDate);
									return (
										<div
											className="flex h-full min-w-0 flex-col justify-end"
											key={point.month}
										>
											<div
												className="w-full rounded-t bg-indigo-400"
												style={{ height }}
											/>
											<time
												className="mt-1 truncate text-center text-[9px] text-slate-600"
												dateTime={`${point.month}-01`}
											>
												{monthLabel.slice(0, 3)}
											</time>
										</div>
									);
								})}
							</div>
							<table className="sr-only">
								<caption>
									{t("Monthly task creation counts for the selected range")}
								</caption>
								<thead>
									<tr>
										<th scope="col">{t("Month")}</th>
										<th scope="col">{t("Tasks created")}</th>
									</tr>
								</thead>
								<tbody>
									{activity.map((point) => (
										<tr key={point.month}>
											<th scope="row">
												{monthFormatter.format(
													new Date(`${point.month}-01T00:00:00Z`),
												)}
											</th>
											<td>{point.createdTasks}</td>
										</tr>
									))}
								</tbody>
							</table>
						</section>
					</>
				)}
				{status !== "error" ? (
					<button
						className="rounded-lg border border-slate-200 px-4 py-2 text-sm disabled:opacity-60"
						disabled={status === "loading"}
						onClick={() => void loadSummary()}
						type="button"
					>
						{t("Refresh progress")}
					</button>
				) : null}
			</div>
		</details>
	);
}
