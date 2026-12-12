"use client";

import {
	type DragEvent,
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

interface Task {
	id: string;
	projectId: string;
	title: string;
	status: "TODO" | "IN_PROGRESS" | "DONE";
	priority: "LOW" | "MEDIUM" | "HIGH";
	dueDate: string | null;
	createdAt: string;
}

type TaskState =
	| { status: "loading" | "empty" | "error"; items: Task[] }
	| { status: "ready"; items: Task[] };

type TaskDetailState =
	| { status: "idle" | "loading" | "error" }
	| { status: "ready"; task: Task };

type Props = {
	workspaceId: string;
	projectId: string;
	onSessionExpired: () => void;
};

type Feedback = {
	kind: "error" | "success";
	message: string;
};

const API_BASE_URL = (
	process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001"
).replace(/\/+$/, "");
const taskStatusLabels: Record<Task["status"], string> = {
	TODO: "To do",
	IN_PROGRESS: "In progress",
	DONE: "Done",
};
const taskStatuses: Task["status"][] = ["TODO", "IN_PROGRESS", "DONE"];
const taskPriorityLabels: Record<Task["priority"], string> = {
	LOW: "Low",
	MEDIUM: "Medium",
	HIGH: "High",
};
const SELECTED_TASK_STORAGE_KEY = "nexus.selectedTaskId";

function readSelectedTaskId(): string {
	try {
		return window.sessionStorage.getItem(SELECTED_TASK_STORAGE_KEY) ?? "";
	} catch {
		return "";
	}
}

function saveSelectedTaskId(taskId: string) {
	try {
		if (taskId) {
			window.sessionStorage.setItem(SELECTED_TASK_STORAGE_KEY, taskId);
		} else {
			window.sessionStorage.removeItem(SELECTED_TASK_STORAGE_KEY);
		}
	} catch {
		// The task remains usable when browser storage is unavailable.
	}
}

function isTask(value: unknown): value is Task {
	if (typeof value !== "object" || value === null) {
		return false;
	}

	const task = value as Record<string, unknown>;
	return (
		typeof task.id === "string" &&
		typeof task.projectId === "string" &&
		typeof task.title === "string" &&
		(task.status === "TODO" ||
			task.status === "IN_PROGRESS" ||
			task.status === "DONE") &&
		(task.priority === "LOW" ||
			task.priority === "MEDIUM" ||
			task.priority === "HIGH") &&
		(task.dueDate === null || typeof task.dueDate === "string") &&
		typeof task.createdAt === "string"
	);
}

export default function ProjectTasks({
	workspaceId,
	projectId,
	onSessionExpired,
}: Props) {
	const { locale, t } = useLocale();
	const dueDateFormatter = new Intl.DateTimeFormat(locale, {
		dateStyle: "medium",
		timeZone: "UTC",
	});
	const [taskState, setTaskState] = useState<TaskState>({
		status: "loading",
		items: [],
	});
	const [title, setTitle] = useState("");
	const [submitting, setSubmitting] = useState(false);
	const [feedback, setFeedback] = useState<Feedback | null>(null);
	const requestId = useRef(0);
	const [selectedTaskId, setSelectedTaskId] = useState("");
	const [taskDetailState, setTaskDetailState] = useState<TaskDetailState>({
		status: "idle",
	});
	const [editedTitle, setEditedTitle] = useState("");
	const [editedStatus, setEditedStatus] = useState<Task["status"]>("TODO");
	const [editedPriority, setEditedPriority] =
		useState<Task["priority"]>("MEDIUM");
	const [editedDueDate, setEditedDueDate] = useState("");
	const [updating, setUpdating] = useState(false);
	const [movingTaskId, setMovingTaskId] = useState("");
	const [draggedTaskId, setDraggedTaskId] = useState("");
	const [dragOverStatus, setDragOverStatus] = useState<Task["status"] | null>(
		null,
	);
	const [statusFeedback, setStatusFeedback] = useState<Feedback | null>(null);
	const [deleting, setDeleting] = useState(false);
	const [detailFeedback, setDetailFeedback] = useState<Feedback | null>(null);
	const [deleteFeedback, setDeleteFeedback] = useState<Feedback | null>(null);
	const detailRequestId = useRef(0);

	const loadTasks = useCallback(async () => {
		const currentRequestId = ++requestId.current;
		setTaskState({ status: "loading", items: [] });

		try {
			const response = await fetch(
				`${API_BASE_URL}/workspaces/${workspaceId}/projects/${projectId}/tasks`,
				{ credentials: "include", cache: "no-store" },
			);

			if (currentRequestId !== requestId.current) return;
			if (response.status === 401) {
				onSessionExpired();
				return;
			}
			if (!response.ok) throw new Error("Task list could not be loaded.");

			const payload: unknown = await response.json();
			if (
				!Array.isArray(payload) ||
				!payload.every((task) => isTask(task) && task.projectId === projectId)
			) {
				throw new Error("Task list response was invalid.");
			}

			setTaskState({
				status: payload.length === 0 ? "empty" : "ready",
				items: payload,
			});
			const savedTaskId = readSelectedTaskId();
			const selectedTaskId = payload.some((task) => task.id === savedTaskId)
				? savedTaskId
				: "";
			saveSelectedTaskId(selectedTaskId);
			setSelectedTaskId(selectedTaskId);
			setFeedback(null);
		} catch {
			if (currentRequestId === requestId.current) {
				setTaskState({ status: "error", items: [] });
			}
		}
	}, [onSessionExpired, projectId, workspaceId]);

	useEffect(() => {
		void loadTasks();
		return () => {
			requestId.current += 1;
		};
	}, [loadTasks]);

	const loadTaskDetails = useCallback(async () => {
		if (!selectedTaskId) {
			setTaskDetailState({ status: "idle" });
			return;
		}

		const currentRequestId = ++detailRequestId.current;
		setTaskDetailState({ status: "loading" });
		try {
			const response = await fetch(
				`${API_BASE_URL}/workspaces/${workspaceId}/projects/${projectId}/tasks/${selectedTaskId}`,
				{ credentials: "include", cache: "no-store" },
			);

			if (currentRequestId !== detailRequestId.current) return;
			if (response.status === 401) {
				onSessionExpired();
				return;
			}
			if (!response.ok) throw new Error("Task details could not be loaded.");

			const payload: unknown = await response.json();
			if (
				!isTask(payload) ||
				payload.id !== selectedTaskId ||
				payload.projectId !== projectId
			) {
				throw new Error("Task detail response was invalid.");
			}

			setTaskDetailState({ status: "ready", task: payload });
			setEditedTitle(payload.title);
			setEditedStatus(payload.status);
			setEditedPriority(payload.priority);
			setEditedDueDate(payload.dueDate ?? "");
			setDetailFeedback(null);
		} catch {
			if (currentRequestId === detailRequestId.current) {
				setTaskDetailState({ status: "error" });
			}
		}
	}, [onSessionExpired, projectId, selectedTaskId, workspaceId]);

	useEffect(() => {
		if (taskState.status !== "ready" || !selectedTaskId) {
			setTaskDetailState({ status: "idle" });
			return;
		}

		void loadTaskDetails();
		return () => {
			detailRequestId.current += 1;
		};
	}, [loadTaskDetails, selectedTaskId, taskState.status]);

	async function createTask(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (movingTaskId) return;
		setSubmitting(true);
		setFeedback(null);
		setDeleteFeedback(null);
		setStatusFeedback(null);

		try {
			const response = await fetch(
				`${API_BASE_URL}/workspaces/${workspaceId}/projects/${projectId}/tasks`,
				{
					method: "POST",
					credentials: "include",
					headers: { "content-type": "application/json" },
					body: JSON.stringify({ title }),
				},
			);

			if (response.status === 401) {
				onSessionExpired();
				return;
			}
			if (response.status === 404) {
				setTaskState({ status: "error", items: [] });
				setFeedback({
					kind: "error",
					message: "This project is no longer available in this workspace.",
				});
				return;
			}
			if (!response.ok) {
				if (response.status >= 500) {
					setFeedback({
						kind: "error",
						message:
							"Unfoldd could not confirm whether task creation completed. Refresh the list before trying again.",
					});
					void loadTasks();
					return;
				}
				setFeedback({
					kind: "error",
					message:
						response.status === 400
							? "Enter a task title from 1 to 200 characters."
							: "Unfoldd could not create the task. Try again later.",
				});
				return;
			}

			const payload: unknown = await response.json();
			if (!isTask(payload) || payload.projectId !== projectId) {
				setFeedback({
					kind: "error",
					message:
						"Unfoldd could not confirm whether task creation completed. Refresh the list before trying again.",
				});
				void loadTasks();
				return;
			}

			setTitle("");
			setTaskState((current) => ({
				status: "ready",
				items: [...current.items, payload],
			}));
			saveSelectedTaskId(payload.id);
			setSelectedTaskId(payload.id);
		} catch {
			setFeedback({
				kind: "error",
				message:
					"Unfoldd could not confirm whether task creation completed. Refresh the list before trying again.",
			});
			void loadTasks();
		} finally {
			setSubmitting(false);
		}
	}

	async function updateTask(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (movingTaskId) return;
		setUpdating(true);
		setDetailFeedback(null);
		setStatusFeedback(null);

		try {
			const response = await fetch(
				`${API_BASE_URL}/workspaces/${workspaceId}/projects/${projectId}/tasks/${selectedTaskId}`,
				{
					method: "PATCH",
					credentials: "include",
					headers: { "content-type": "application/json" },
					body: JSON.stringify({
						title: editedTitle,
						status: editedStatus,
						priority: editedPriority,
						dueDate: editedDueDate || null,
					}),
				},
			);

			if (response.status === 401) {
				onSessionExpired();
				return;
			}
			if (response.status === 404) {
				setTaskDetailState({ status: "error" });
				setDetailFeedback({
					kind: "error",
					message: "This task is no longer available in this project.",
				});
				return;
			}
			if (!response.ok) {
				if (response.status >= 500) {
					setDetailFeedback({
						kind: "error",
						message:
							"Unfoldd could not confirm whether the update completed. Refresh the task before trying again.",
					});
					void loadTaskDetails();
					void loadTasks();
					return;
				}
				setDetailFeedback({
					kind: "error",
					message:
						response.status === 400
							? "Check the title, status, priority, and due date."
							: "Unfoldd could not update the task. Try again later.",
				});
				return;
			}

			const payload: unknown = await response.json();
			if (
				!isTask(payload) ||
				payload.id !== selectedTaskId ||
				payload.projectId !== projectId
			) {
				setDetailFeedback({
					kind: "error",
					message:
						"Unfoldd could not confirm whether the update completed. Refresh the task before trying again.",
				});
				void loadTaskDetails();
				void loadTasks();
				return;
			}

			setTaskDetailState({ status: "ready", task: payload });
			setEditedTitle(payload.title);
			setEditedStatus(payload.status);
			setEditedPriority(payload.priority);
			setEditedDueDate(payload.dueDate ?? "");
			setTaskState((current) => ({
				status: "ready",
				items: current.items.map((task) =>
					task.id === payload.id ? payload : task,
				),
			}));
			setDetailFeedback({
				kind: "success",
				message: "Task updated.",
			});
		} catch {
			setDetailFeedback({
				kind: "error",
				message:
					"Unfoldd could not confirm whether the update completed. Refresh the task before trying again.",
			});
			void loadTaskDetails();
			void loadTasks();
		} finally {
			setUpdating(false);
		}
	}

	async function moveTask(task: Task, status: Task["status"]) {
		if (status === task.status || movingTaskId) return;

		setMovingTaskId(task.id);
		setStatusFeedback(null);
		if (selectedTaskId === task.id) setDetailFeedback(null);
		try {
			const response = await fetch(
				`${API_BASE_URL}/workspaces/${workspaceId}/projects/${projectId}/tasks/${task.id}`,
				{
					method: "PATCH",
					credentials: "include",
					headers: { "content-type": "application/json" },
					body: JSON.stringify({ status }),
				},
			);

			if (response.status === 401) {
				onSessionExpired();
				return;
			}
			if (response.status === 404) {
				setStatusFeedback({
					kind: "error",
					message:
						"This task is no longer available. Refreshing the task board.",
				});
				await loadTasks();
				return;
			}
			if (!response.ok) {
				if (response.status >= 500) {
					setStatusFeedback({
						kind: "error",
						message:
							"Unfoldd could not confirm the status change. Refreshing the task board before another attempt.",
					});
					await loadTasks();
					return;
				}
				setStatusFeedback({
					kind: "error",
					message: "Unfoldd could not move this task. Try again later.",
				});
				return;
			}

			const payload: unknown = await response.json();
			if (
				!isTask(payload) ||
				payload.id !== task.id ||
				payload.projectId !== projectId ||
				payload.status !== status
			) {
				setStatusFeedback({
					kind: "error",
					message:
						"Unfoldd could not confirm the status change. Refreshing the task board before another attempt.",
				});
				await loadTasks();
				return;
			}

			setTaskState((current) => ({
				status: "ready",
				items: current.items.map((item) =>
					item.id === payload.id ? payload : item,
				),
			}));
			if (selectedTaskId === task.id) {
				setTaskDetailState({ status: "ready", task: payload });
				setEditedTitle(payload.title);
				setEditedStatus(payload.status);
				setEditedPriority(payload.priority);
				setEditedDueDate(payload.dueDate ?? "");
			}
			setStatusFeedback({
				kind: "success",
				message: `Task moved to ${taskStatusLabels[status]}.`,
			});
		} catch {
			setStatusFeedback({
				kind: "error",
				message:
					"Unfoldd could not confirm the status change. Refreshing the task board before another attempt.",
			});
			await loadTasks();
		} finally {
			setMovingTaskId("");
		}
	}

	function dropTask(event: DragEvent<HTMLElement>, status: Task["status"]) {
		event.preventDefault();
		const taskId = event.dataTransfer.getData("text/plain") || draggedTaskId;
		const task =
			taskState.status === "ready"
				? taskState.items.find((item) => item.id === taskId)
				: undefined;

		setDraggedTaskId("");
		setDragOverStatus(null);
		if (task) void moveTask(task, status);
	}

	async function deleteTask() {
		if (taskDetailState.status !== "ready") return;

		setDeleting(true);
		setDeleteFeedback(null);
		setStatusFeedback(null);

		try {
			const response = await fetch(
				`${API_BASE_URL}/workspaces/${workspaceId}/projects/${projectId}/tasks/${selectedTaskId}`,
				{ method: "DELETE", credentials: "include" },
			);

			if (response.status === 401) {
				onSessionExpired();
				return;
			}
			if (response.status === 404) {
				setDeleteFeedback({
					kind: "error",
					message:
						"This task is no longer available. Refreshing the task list.",
				});
				void loadTasks();
				return;
			}
			if (!response.ok) {
				if (response.status >= 500) {
					setDeleteFeedback({
						kind: "error",
						message:
							"Unfoldd could not confirm whether deletion completed. The task list is being refreshed before another attempt.",
					});
					void loadTasks();
					return;
				}
				setDeleteFeedback({
					kind: "error",
					message: "Unfoldd could not delete the task. Try again later.",
				});
				return;
			}

			saveSelectedTaskId("");
			setSelectedTaskId("");
			setTaskDetailState({ status: "idle" });
			setTaskState((current) => {
				const items = current.items.filter(
					(task) => task.id !== selectedTaskId,
				);
				return { status: items.length === 0 ? "empty" : "ready", items };
			});
			setDeleteFeedback({ kind: "success", message: "Task deleted." });
		} catch {
			setDeleteFeedback({
				kind: "error",
				message:
					"Unfoldd could not confirm whether deletion completed. The task list is being refreshed before another attempt.",
			});
			void loadTasks();
		} finally {
			setDeleting(false);
		}
	}

	return (
		<section aria-labelledby="tasks-heading" className="space-y-4">
			<h3 className="text-lg font-semibold" id="tasks-heading">
				{t("Tasks")}
			</h3>
			<p className="text-sm text-slate-500">
				{t("Drag task cards between columns to change status.")}
			</p>
			{deleteFeedback ? (
				<p
					className={`text-sm ${deleteFeedback.kind === "error" ? "text-rose-700" : "text-emerald-700"}`}
					role={deleteFeedback.kind === "error" ? "alert" : "status"}
				>
					{t(deleteFeedback.message)}
				</p>
			) : null}
			{statusFeedback ? (
				<p
					className={`text-sm ${statusFeedback.kind === "error" ? "text-rose-700" : "text-emerald-700"}`}
					role={statusFeedback.kind === "error" ? "alert" : "status"}
				>
					{t(statusFeedback.message)}
				</p>
			) : null}

			{taskState.status === "loading" ? (
				<p className="text-sm text-slate-600" role="status">
					{t("Loading tasks…")}
				</p>
			) : taskState.status === "error" ? (
				<div className="space-y-3" role="alert">
					<p className="text-sm text-rose-700">
						{t(
							feedback?.message ??
								t(
									"Unfoldd could not load tasks. Check project access or your connection, then try again.",
								),
						)}
					</p>
					<button
						className="rounded-lg border border-slate-200 px-4 py-2 text-sm"
						onClick={() => void loadTasks()}
						type="button"
					>
						{t("Try again")}
					</button>
				</div>
			) : (
				<div className="grid grid-cols-1 gap-4 overflow-x-auto pb-2 md:grid-cols-3">
					{taskStatuses.map((status) => {
						const tasks = taskState.items.filter(
							(task) => task.status === status,
						);
						const headingId = `task-column-${status.toLowerCase()}`;

						return (
							<section
								aria-labelledby={headingId}
								className={`min-w-0 rounded-xl border bg-white p-4 transition-colors md:min-w-[18rem] ${dragOverStatus === status ? "border-brand-400 bg-brand-50 ring-2 ring-brand-100" : "border-slate-200"}`}
								onDragOver={(event) => {
									if (!draggedTaskId) return;
									event.preventDefault();
									event.dataTransfer.dropEffect = "move";
									setDragOverStatus(status);
								}}
								onDrop={(event) => dropTask(event, status)}
								key={status}
							>
								<h4
									className="mb-4 flex items-center justify-between text-lg font-semibold"
									id={headingId}
								>
									<span>{t(taskStatusLabels[status])}</span>
									<span
										aria-hidden="true"
										className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600"
									>
										{tasks.length}
									</span>
									<span className="sr-only">
										{tasks.length}{" "}
										{t(tasks.length === 1 ? t("task") : t("tasks"))}
									</span>
								</h4>
								{tasks.length === 0 ? (
									<p className="text-sm text-slate-500">{t("No tasks")}</p>
								) : (
									<ul className="space-y-3">
										{tasks.map((task) => (
											<li
												className={`space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4 transition-opacity ${draggedTaskId === task.id ? "opacity-50" : ""}`}
												draggable={
													!submitting && !updating && !deleting && !movingTaskId
												}
												onDragEnd={() => {
													setDraggedTaskId("");
													setDragOverStatus(null);
												}}
												onDragStart={(event) => {
													event.dataTransfer.effectAllowed = "move";
													event.dataTransfer.setData("text/plain", task.id);
													setDraggedTaskId(task.id);
												}}
												key={task.id}
											>
												<button
													aria-pressed={selectedTaskId === task.id}
													className={`w-full text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-400 disabled:opacity-60 ${selectedTaskId === task.id ? "text-emerald-700" : ""}`}
													disabled={
														submitting ||
														updating ||
														deleting ||
														Boolean(movingTaskId)
													}
													onClick={() => {
														saveSelectedTaskId(task.id);
														setSelectedTaskId(task.id);
														setTaskDetailState({ status: "loading" });
														setDetailFeedback(null);
														setDeleteFeedback(null);
														setStatusFeedback(null);
													}}
													type="button"
												>
													<span className="block cursor-grab text-left text-base font-semibold active:cursor-grabbing">
														{task.title}
													</span>
													<span className="mt-1 block text-left text-sm text-slate-500">
														{t(taskPriorityLabels[task.priority])}
														{task.dueDate
															? `${t("Due")}: ${dueDateFormatter.format(new Date(`${task.dueDate}T00:00:00Z`))}`
															: t("No due date")}
													</span>
												</button>
												<label
													className="sr-only"
													htmlFor={`task-status-${task.id}`}
												>
													{t("Move")} {task.title}
												</label>
												<select
													className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-brand-400 focus:ring-4 focus:ring-brand-100 disabled:opacity-60"
													disabled={
														submitting ||
														updating ||
														deleting ||
														Boolean(movingTaskId)
													}
													id={`task-status-${task.id}`}
													onChange={(event) =>
														void moveTask(
															task,
															event.target.value as Task["status"],
														)
													}
													value={task.status}
												>
													{taskStatuses.map((option) => (
														<option key={option} value={option}>
															{t(taskStatusLabels[option])}
														</option>
													))}
												</select>
											</li>
										))}
									</ul>
								)}
							</section>
						);
					})}
				</div>
			)}

			{taskState.status === "ready" && selectedTaskId ? (
				<section
					aria-labelledby="task-detail-heading"
					className="space-y-3 rounded-lg border border-slate-200 p-4"
				>
					<h4 className="font-medium" id="task-detail-heading">
						{t("Task details")}
					</h4>
					{taskDetailState.status === "loading" ? (
						<p className="text-sm text-slate-600" role="status">
							{t("Loading task details…")}
						</p>
					) : taskDetailState.status === "error" ? (
						<div className="space-y-3" role="alert">
							<p className="text-sm text-rose-700">
								{t(
									detailFeedback?.message ??
										t(
											"Unfoldd could not load this task. Check project access or your connection, then try again.",
										),
								)}
							</p>
							<button
								className="rounded-lg border border-slate-200 px-4 py-2 text-sm"
								onClick={() => void loadTaskDetails()}
								type="button"
							>
								{t("Try again")}
							</button>
						</div>
					) : taskDetailState.status === "ready" ? (
						<form className="space-y-3" onSubmit={updateTask}>
							<div>
								<label
									className="mb-2 block text-sm font-medium"
									htmlFor="edit-task-title"
								>
									{t("Task title")}
								</label>
								<input
									className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-3 text-sm focus:border-brand-400 focus:ring-4 focus:ring-brand-100"
									disabled={
										updating || submitting || deleting || Boolean(movingTaskId)
									}
									id="edit-task-title"
									maxLength={200}
									minLength={1}
									onChange={(event) => setEditedTitle(event.target.value)}
									required
									value={editedTitle}
								/>
							</div>
							<div>
								<label
									className="mb-2 block text-sm font-medium"
									htmlFor="edit-task-status"
								>
									{t("Status")}
								</label>
								<select
									className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-3 text-sm focus:border-brand-400 focus:ring-4 focus:ring-brand-100"
									disabled={
										updating || submitting || deleting || Boolean(movingTaskId)
									}
									id="edit-task-status"
									onChange={(event) =>
										setEditedStatus(event.target.value as Task["status"])
									}
									value={editedStatus}
								>
									<option value="TODO">{t("To do")}</option>
									<option value="IN_PROGRESS">{t("In progress")}</option>
									<option value="DONE">{t("Done")}</option>
								</select>
							</div>
							<div>
								<label
									className="mb-2 block text-sm font-medium"
									htmlFor="edit-task-priority"
								>
									{t("Priority")}
								</label>
								<select
									className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-3 text-sm focus:border-brand-400 focus:ring-4 focus:ring-brand-100"
									disabled={
										updating || submitting || deleting || Boolean(movingTaskId)
									}
									id="edit-task-priority"
									onChange={(event) =>
										setEditedPriority(event.target.value as Task["priority"])
									}
									value={editedPriority}
								>
									<option value="LOW">{t("Low")}</option>
									<option value="MEDIUM">{t("Medium")}</option>
									<option value="HIGH">{t("High")}</option>
								</select>
							</div>
							<div>
								<label
									className="mb-2 block text-sm font-medium"
									htmlFor="edit-task-due-date"
								>
									{t("Due date (optional)")}
								</label>
								<LocalizedDateInput
									className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-3 text-sm focus:border-brand-400 focus:ring-4 focus:ring-brand-100"
									disabled={
										updating || submitting || deleting || Boolean(movingTaskId)
									}
									id="edit-task-due-date"
									onValueChange={setEditedDueDate}
									value={editedDueDate}
								/>
							</div>
							{detailFeedback ? (
								<p
									className={`text-sm ${detailFeedback.kind === "error" ? "text-rose-700" : "text-emerald-700"}`}
									role={detailFeedback.kind === "error" ? "alert" : "status"}
								>
									{t(detailFeedback.message)}
								</p>
							) : null}
							<div className="grid grid-cols-2 gap-3">
								<button
									className="rounded-lg bg-brand-600 hover:bg-brand-700 px-4 py-3 text-sm font-semibold text-white disabled:opacity-60"
									disabled={
										updating || submitting || deleting || Boolean(movingTaskId)
									}
									type="submit"
								>
									{updating ? t("Saving…") : t("Save task")}
								</button>
								<DeleteAction
									label="Delete task"
									itemName={taskDetailState.task.title}
									key={taskDetailState.task.id}
									className="danger-action border-rose-200 px-4 py-3"
									disabled={
										updating || submitting || deleting || Boolean(movingTaskId)
									}
									onConfirm={() => void deleteTask()}
								>
									<TrashIcon />
									{deleting ? t("Deleting…") : t("Delete task")}
								</DeleteAction>
							</div>
						</form>
					) : null}
				</section>
			) : null}

			<form className="space-y-3" onSubmit={createTask}>
				<label className="sr-only" htmlFor="task-title">
					{t("Task title")}
				</label>
				<input
					className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-3 text-sm focus:border-brand-400 focus:ring-4 focus:ring-brand-100"
					disabled={
						taskState.status === "loading" ||
						taskState.status === "error" ||
						submitting ||
						updating ||
						deleting ||
						Boolean(movingTaskId)
					}
					id="task-title"
					maxLength={200}
					minLength={1}
					onChange={(event) => setTitle(event.target.value)}
					placeholder={t("Task title")}
					required
					value={title}
				/>
				{feedback && taskState.status !== "error" ? (
					<p className="text-sm text-rose-700" role="alert">
						{t(feedback.message)}
					</p>
				) : null}
				<button
					className="w-full rounded-lg bg-brand-600 hover:bg-brand-700 px-4 py-3 text-sm font-semibold text-white disabled:opacity-60"
					disabled={
						submitting ||
						taskState.status === "loading" ||
						taskState.status === "error" ||
						updating ||
						deleting ||
						Boolean(movingTaskId)
					}
					type="submit"
				>
					{submitting ? t("Creating task…") : t("Create task")}
				</button>
			</form>
		</section>
	);
}
