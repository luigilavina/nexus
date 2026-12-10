"use client";

import {
	type FormEvent,
	useCallback,
	useEffect,
	useRef,
	useState,
} from "react";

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
		setSubmitting(true);
		setFeedback(null);
		setDeleteFeedback(null);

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
							"Nexus could not confirm whether task creation completed. Refresh the list before trying again.",
					});
					void loadTasks();
					return;
				}
				setFeedback({
					kind: "error",
					message:
						response.status === 400
							? "Enter a task title from 1 to 200 characters."
							: "Nexus could not create the task. Try again later.",
				});
				return;
			}

			const payload: unknown = await response.json();
			if (!isTask(payload) || payload.projectId !== projectId) {
				setFeedback({
					kind: "error",
					message:
						"Nexus could not confirm whether task creation completed. Refresh the list before trying again.",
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
					"Nexus could not confirm whether task creation completed. Refresh the list before trying again.",
			});
			void loadTasks();
		} finally {
			setSubmitting(false);
		}
	}

	async function updateTask(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		setUpdating(true);
		setDetailFeedback(null);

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
							"Nexus could not confirm whether the update completed. Refresh the task before trying again.",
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
							: "Nexus could not update the task. Try again later.",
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
						"Nexus could not confirm whether the update completed. Refresh the task before trying again.",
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
					"Nexus could not confirm whether the update completed. Refresh the task before trying again.",
			});
			void loadTaskDetails();
			void loadTasks();
		} finally {
			setUpdating(false);
		}
	}

	async function deleteTask() {
		if (taskDetailState.status !== "ready") return;

		const confirmed = window.confirm(
			`Permanently delete "${taskDetailState.task.title}"? This cannot be undone.`,
		);
		if (!confirmed) return;

		setDeleting(true);
		setDeleteFeedback(null);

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
							"Nexus could not confirm whether deletion completed. The task list is being refreshed before another attempt.",
					});
					void loadTasks();
					return;
				}
				setDeleteFeedback({
					kind: "error",
					message: "Nexus could not delete the task. Try again later.",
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
					"Nexus could not confirm whether deletion completed. The task list is being refreshed before another attempt.",
			});
			void loadTasks();
		} finally {
			setDeleting(false);
		}
	}

	return (
		<section aria-labelledby="tasks-heading" className="space-y-4">
			<h3 className="font-medium" id="tasks-heading">
				Tasks
			</h3>
			{deleteFeedback ? (
				<p
					className={`text-sm ${deleteFeedback.kind === "error" ? "text-rose-200" : "text-emerald-200"}`}
					role={deleteFeedback.kind === "error" ? "alert" : "status"}
				>
					{deleteFeedback.message}
				</p>
			) : null}

			{taskState.status === "loading" ? (
				<p className="text-sm text-slate-300" role="status">
					Loading tasks…
				</p>
			) : taskState.status === "error" ? (
				<div className="space-y-3" role="alert">
					<p className="text-sm text-rose-200">
						{feedback?.message ??
							"Nexus could not load tasks. Check project access or your connection, then try again."}
					</p>
					<button
						className="rounded-lg border border-slate-600 px-4 py-2 text-sm"
						onClick={() => void loadTasks()}
						type="button"
					>
						Try again
					</button>
				</div>
			) : taskState.status === "empty" ? (
				<p className="text-sm text-slate-300" role="status">
					This project has no tasks yet.
				</p>
			) : (
				<ul className="space-y-2">
					{taskState.items.map((task) => (
						<li
							className="rounded-lg border border-slate-700 px-4 py-3"
							key={task.id}
						>
							<button
								aria-pressed={selectedTaskId === task.id}
								className={`w-full text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-300 disabled:opacity-60 ${selectedTaskId === task.id ? "text-emerald-200" : ""}`}
								disabled={submitting || updating || deleting}
								onClick={() => {
									saveSelectedTaskId(task.id);
									setSelectedTaskId(task.id);
									setTaskDetailState({ status: "loading" });
									setDetailFeedback(null);
									setDeleteFeedback(null);
								}}
								type="button"
							>
								<span className="block text-sm font-medium">{task.title}</span>
								<span className="mt-1 block text-xs text-slate-400">
									{taskStatusLabels[task.status]} ·{" "}
									{taskPriorityLabels[task.priority]}
									{task.dueDate ? ` · Due ${task.dueDate}` : " · No due date"}
								</span>
							</button>
						</li>
					))}
				</ul>
			)}

			{taskState.status === "ready" && selectedTaskId ? (
				<section
					aria-labelledby="task-detail-heading"
					className="space-y-3 rounded-lg border border-slate-700 p-4"
				>
					<h4 className="font-medium" id="task-detail-heading">
						Task details
					</h4>
					{taskDetailState.status === "loading" ? (
						<p className="text-sm text-slate-300" role="status">
							Loading task details…
						</p>
					) : taskDetailState.status === "error" ? (
						<div className="space-y-3" role="alert">
							<p className="text-sm text-rose-200">
								{detailFeedback?.message ??
									"Nexus could not load this task. Check project access or your connection, then try again."}
							</p>
							<button
								className="rounded-lg border border-slate-600 px-4 py-2 text-sm"
								onClick={() => void loadTaskDetails()}
								type="button"
							>
								Try again
							</button>
						</div>
					) : taskDetailState.status === "ready" ? (
						<form className="space-y-3" onSubmit={updateTask}>
							<div>
								<label
									className="mb-2 block text-sm font-medium"
									htmlFor="edit-task-title"
								>
									Task title
								</label>
								<input
									className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-3 text-sm focus:border-emerald-400 focus:ring-2 focus:ring-emerald-400/20"
									disabled={updating || submitting || deleting}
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
									Status
								</label>
								<select
									className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-3 text-sm focus:border-emerald-400 focus:ring-2 focus:ring-emerald-400/20"
									disabled={updating || submitting || deleting}
									id="edit-task-status"
									onChange={(event) =>
										setEditedStatus(event.target.value as Task["status"])
									}
									value={editedStatus}
								>
									<option value="TODO">To do</option>
									<option value="IN_PROGRESS">In progress</option>
									<option value="DONE">Done</option>
								</select>
							</div>
							<div>
								<label
									className="mb-2 block text-sm font-medium"
									htmlFor="edit-task-priority"
								>
									Priority
								</label>
								<select
									className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-3 text-sm focus:border-emerald-400 focus:ring-2 focus:ring-emerald-400/20"
									disabled={updating || submitting || deleting}
									id="edit-task-priority"
									onChange={(event) =>
										setEditedPriority(event.target.value as Task["priority"])
									}
									value={editedPriority}
								>
									<option value="LOW">Low</option>
									<option value="MEDIUM">Medium</option>
									<option value="HIGH">High</option>
								</select>
							</div>
							<div>
								<label
									className="mb-2 block text-sm font-medium"
									htmlFor="edit-task-due-date"
								>
									Due date (optional)
								</label>
								<input
									className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-3 text-sm focus:border-emerald-400 focus:ring-2 focus:ring-emerald-400/20"
									disabled={updating || submitting || deleting}
									id="edit-task-due-date"
									onChange={(event) => setEditedDueDate(event.target.value)}
									type="date"
									value={editedDueDate}
								/>
							</div>
							{detailFeedback ? (
								<p
									className={`text-sm ${detailFeedback.kind === "error" ? "text-rose-200" : "text-emerald-200"}`}
									role={detailFeedback.kind === "error" ? "alert" : "status"}
								>
									{detailFeedback.message}
								</p>
							) : null}
							<div className="grid grid-cols-2 gap-3">
								<button
									className="rounded-lg bg-emerald-400 px-4 py-3 text-sm font-semibold text-slate-950 disabled:opacity-60"
									disabled={updating || submitting || deleting}
									type="submit"
								>
									{updating ? "Saving…" : "Save task"}
								</button>
								<button
									className="rounded-lg border border-rose-700 px-4 py-3 text-sm font-semibold text-rose-200 disabled:opacity-60"
									disabled={updating || submitting || deleting}
									onClick={() => void deleteTask()}
									type="button"
								>
									{deleting ? "Deleting…" : "Delete task"}
								</button>
							</div>
						</form>
					) : null}
				</section>
			) : null}

			<form className="space-y-3" onSubmit={createTask}>
				<label className="sr-only" htmlFor="task-title">
					Task title
				</label>
				<input
					className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-3 text-sm focus:border-emerald-400 focus:ring-2 focus:ring-emerald-400/20"
					disabled={
						taskState.status === "loading" ||
						taskState.status === "error" ||
						submitting ||
						updating ||
						deleting
					}
					id="task-title"
					maxLength={200}
					minLength={1}
					onChange={(event) => setTitle(event.target.value)}
					placeholder="Task title"
					required
					value={title}
				/>
				{feedback && taskState.status !== "error" ? (
					<p className="text-sm text-rose-200" role="alert">
						{feedback.message}
					</p>
				) : null}
				<button
					className="w-full rounded-lg bg-emerald-400 px-4 py-3 text-sm font-semibold text-slate-950 disabled:opacity-60"
					disabled={
						submitting ||
						taskState.status === "loading" ||
						taskState.status === "error" ||
						updating ||
						deleting
					}
					type="submit"
				>
					{submitting ? "Creating task…" : "Create task"}
				</button>
			</form>
		</section>
	);
}
