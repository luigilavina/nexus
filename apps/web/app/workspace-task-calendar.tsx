"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

type Task = {
	id: string;
	projectId: string;
	title: string;
	dueDate: string | null;
};

type Project = { id: string; name: string };
type LoadStatus = "idle" | "loading" | "ready" | "error";
type ViewMode = "day" | "week" | "month";

type Props = {
	workspaceId: string;
	projects: Project[];
	onSessionExpired: () => void;
};

const API_BASE_URL = (
	process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001"
).replace(/\/+$/, "");
const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const calendarDateFormatter = new Intl.DateTimeFormat("en-US", {
	month: "long",
	day: "numeric",
	year: "numeric",
	timeZone: "UTC",
});
const monthFormatter = new Intl.DateTimeFormat("en-US", {
	month: "long",
	year: "numeric",
	timeZone: "UTC",
});
const weekDateFormatter = new Intl.DateTimeFormat("en-US", {
	weekday: "short",
	month: "short",
	day: "numeric",
	timeZone: "UTC",
});

function isCalendarDate(value: unknown): value is string {
	if (typeof value !== "string") return false;
	const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
	if (!match) return false;
	const year = Number(match[1]);
	const month = Number(match[2]);
	const day = Number(match[3]);
	const date = new Date(Date.UTC(year, month - 1, day));
	return (
		date.getUTCFullYear() === year &&
		date.getUTCMonth() === month - 1 &&
		date.getUTCDate() === day
	);
}

function isTaskForProject(value: unknown, projectId: string): value is Task {
	if (typeof value !== "object" || value === null) return false;
	const task = value as Record<string, unknown>;
	return (
		typeof task.id === "string" &&
		task.projectId === projectId &&
		typeof task.title === "string" &&
		(task.dueDate === null || isCalendarDate(task.dueDate))
	);
}

function toDateKey(date: Date): string {
	return date.toISOString().slice(0, 10);
}

export default function WorkspaceTaskCalendar({
	workspaceId,
	projects,
	onSessionExpired,
}: Props) {
	const [isOpen, setIsOpen] = useState(false);
	const [loadStatus, setLoadStatus] = useState<LoadStatus>("idle");
	const [tasks, setTasks] = useState<Task[]>([]);
	const [viewMode, setViewMode] = useState<ViewMode>("month");
	const [focusedDateKey, setFocusedDateKey] = useState(() => {
		const today = new Date();
		return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
	});
	const requestId = useRef(0);

	const loadTasks = useCallback(async () => {
		const currentRequestId = ++requestId.current;
		setLoadStatus("loading");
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
					return payload as Task[];
				}),
			);

			if (currentRequestId !== requestId.current) return;
			setTasks(taskLists.flat());
			setLoadStatus("ready");
		} catch {
			if (currentRequestId === requestId.current && !sessionExpired) {
				setLoadStatus("error");
			}
		}
	}, [onSessionExpired, projects, workspaceId]);

	useEffect(() => {
		if (isOpen) void loadTasks();
		return () => {
			requestId.current += 1;
		};
	}, [isOpen, loadTasks]);

	const projectNames = useMemo(
		() => new Map(projects.map((project) => [project.id, project.name])),
		[projects],
	);
	const focusDate = new Date(`${focusedDateKey}T00:00:00Z`);
	const focusYear = focusDate.getUTCFullYear();
	const focusMonth = focusDate.getUTCMonth();
	const focusDay = focusDate.getUTCDate();
	const monthStart = new Date(Date.UTC(focusYear, focusMonth, 1));
	const monthPrefix = `${focusYear}-${String(focusMonth + 1).padStart(2, "0")}`;
	const firstDayOffset = (monthStart.getUTCDay() + 6) % 7;
	const daysInMonth = new Date(
		Date.UTC(focusYear, focusMonth + 1, 0),
	).getUTCDate();
	const cellCount = Math.ceil((firstDayOffset + daysInMonth) / 7) * 7;
	const monthFirstCell = new Date(
		Date.UTC(focusYear, focusMonth, 1 - firstDayOffset),
	);
	const monthDays = Array.from({ length: cellCount }, (_, index) => {
		const date = new Date(monthFirstCell);
		date.setUTCDate(monthFirstCell.getUTCDate() + index);
		return toDateKey(date);
	});
	const weekStartOffset = (focusDate.getUTCDay() + 6) % 7;
	const weekStart = new Date(
		Date.UTC(focusYear, focusMonth, focusDay - weekStartOffset),
	);
	const weekDays = Array.from({ length: 7 }, (_, index) => {
		const date = new Date(weekStart);
		date.setUTCDate(weekStart.getUTCDate() + index);
		return toDateKey(date);
	});
	const dayDays = [focusedDateKey];
	const calendarDays =
		viewMode === "month" ? monthDays : viewMode === "week" ? weekDays : dayDays;
	const tasksByDate = useMemo(() => {
		const byDate = new Map<string, Task[]>();
		for (const task of tasks) {
			if (!task.dueDate) continue;
			const dayTasks = byDate.get(task.dueDate) ?? [];
			dayTasks.push(task);
			byDate.set(task.dueDate, dayTasks);
		}
		for (const dayTasks of byDate.values()) {
			dayTasks.sort((first, second) => first.title.localeCompare(second.title));
		}
		return byDate;
	}, [tasks]);
	const hasPeriodTasks = calendarDays.some(
		(dateKey) =>
			(viewMode !== "month" || dateKey.startsWith(`${monthPrefix}-`)) &&
			tasksByDate.has(dateKey),
	);
	const monthTitle = monthFormatter.format(monthStart);
	const weekTitle = `${calendarDateFormatter.format(new Date(`${weekDays[0]}T00:00:00Z`))} to ${calendarDateFormatter.format(new Date(`${weekDays[6]}T00:00:00Z`))}`;
	const periodTitle =
		viewMode === "month"
			? monthTitle
			: viewMode === "week"
				? weekTitle
				: calendarDateFormatter.format(focusDate);

	function changePeriod(offset: number) {
		const nextDate =
			viewMode === "month"
				? new Date(Date.UTC(focusYear, focusMonth + offset, 1))
				: new Date(
						Date.UTC(
							focusYear,
							focusMonth,
							focusDay + offset * (viewMode === "week" ? 7 : 1),
						),
					);
		setFocusedDateKey(toDateKey(nextDate));
	}
	return (
		<details
			className="rounded-lg border border-slate-700 bg-slate-900/50 p-4"
			open={isOpen}
			onToggle={(event) => setIsOpen(event.currentTarget.open)}
		>
			<summary className="cursor-pointer font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-300">
				Workspace calendar
			</summary>
			<div className="mt-4 space-y-4">
				<fieldset className="flex flex-wrap items-center gap-2 border-0 p-0">
					<legend className="sr-only">Calendar view</legend>
					<button
						aria-pressed={viewMode === "day"}
						className={`rounded-lg border px-3 py-2 text-sm ${viewMode === "day" ? "border-emerald-400 text-emerald-200" : "border-slate-600"}`}
						onClick={() => setViewMode("day")}
						type="button"
					>
						Day
					</button>
					<button
						aria-pressed={viewMode === "month"}
						className={`rounded-lg border px-3 py-2 text-sm ${viewMode === "month" ? "border-emerald-400 text-emerald-200" : "border-slate-600"}`}
						onClick={() => setViewMode("month")}
						type="button"
					>
						Month
					</button>
					<button
						aria-pressed={viewMode === "week"}
						className={`rounded-lg border px-3 py-2 text-sm ${viewMode === "week" ? "border-emerald-400 text-emerald-200" : "border-slate-600"}`}
						onClick={() => setViewMode("week")}
						type="button"
					>
						Week
					</button>
				</fieldset>
				<div className="flex flex-wrap items-center justify-between gap-2">
					<button
						aria-label={`Previous ${viewMode}`}
						className="rounded-lg border border-slate-600 px-3 py-2 text-sm"
						onClick={() => changePeriod(-1)}
						type="button"
					>
						Previous
					</button>
					<h3
						aria-live="polite"
						className="flex-1 text-center text-sm font-medium sm:text-base"
					>
						{periodTitle}
					</h3>
					<button
						aria-label={`Next ${viewMode}`}
						className="rounded-lg border border-slate-600 px-3 py-2 text-sm"
						onClick={() => changePeriod(1)}
						type="button"
					>
						Next
					</button>
				</div>
				{loadStatus === "loading" ? (
					<p className="text-sm text-slate-300" role="status">
						Loading calendar tasksâ€¦
					</p>
				) : loadStatus === "error" ? (
					<div className="space-y-3" role="alert">
						<p className="text-sm text-rose-200">
							Nexus could not load calendar tasks. Check your connection and try
							again.
						</p>
						<button
							className="rounded-lg border border-slate-600 px-4 py-2 text-sm"
							onClick={() => void loadTasks()}
							type="button"
						>
							Try again
						</button>
					</div>
				) : (
					<>
						{loadStatus === "ready" && !hasPeriodTasks ? (
							<p className="text-sm text-slate-300" role="status">
								{viewMode === "day"
									? "No tasks with due dates on this day."
									: `No tasks with due dates in this ${viewMode}.`}
							</p>
						) : null}
						{viewMode === "month" ? (
							<div className="grid grid-cols-7 gap-1 text-center text-xs text-slate-300 sm:gap-2">
								{weekdays.map((weekday) => (
									<p className="py-1 font-medium" key={weekday}>
										{weekday}
									</p>
								))}
							</div>
						) : null}
						<ol
							aria-label={`${periodTitle} calendar days`}
							className={`grid gap-1 sm:gap-2 ${viewMode === "week" ? "grid-cols-1 sm:grid-cols-7" : viewMode === "day" ? "grid-cols-1" : "grid-cols-7"}`}
						>
							{calendarDays.map((dateKey) => {
								const isCurrentMonth =
									viewMode !== "month" || dateKey.startsWith(`${monthPrefix}-`);
								const dayTasks =
									viewMode !== "month" || isCurrentMonth
										? (tasksByDate.get(dateKey) ?? [])
										: [];
								const day = Number(dateKey.slice(-2));
								const date = new Date(`${dateKey}T00:00:00Z`);
								const dateLabel = calendarDateFormatter.format(date);

								return (
									<li
										className={`${viewMode === "week" ? "min-h-20" : "min-h-24 sm:min-h-32"} min-w-0 rounded-md border border-slate-700 p-1 sm:p-2 ${isCurrentMonth ? "bg-slate-950" : "bg-slate-900/40 text-slate-500"}`}
										key={dateKey}
									>
										<time className="text-xs font-medium" dateTime={dateKey}>
											{viewMode !== "month" ? (
												weekDateFormatter.format(date)
											) : (
												<>
													<span aria-hidden="true">{day}</span>
													<span className="sr-only">{dateLabel}</span>
												</>
											)}
										</time>
										{dayTasks.length > 0 ? (
											<ul className="mt-1 space-y-1">
												{dayTasks.map((task) => (
													<li
														className="break-words rounded bg-emerald-950 px-1 py-1 text-left text-[11px] text-emerald-100 sm:px-2 sm:text-xs"
														key={task.id}
													>
														<span className="block font-medium">
															{task.title}
														</span>
														<span className="block text-emerald-200/70">
															{projectNames.get(task.projectId) ?? "Project"}
														</span>
													</li>
												))}
											</ul>
										) : null}
									</li>
								);
							})}
						</ol>
					</>
				)}
				{loadStatus !== "error" ? (
					<button
						className="rounded-lg border border-slate-600 px-4 py-2 text-sm disabled:opacity-60"
						disabled={loadStatus === "loading"}
						onClick={() => void loadTasks()}
						type="button"
					>
						Refresh calendar
					</button>
				) : null}
			</div>
		</details>
	);
}
