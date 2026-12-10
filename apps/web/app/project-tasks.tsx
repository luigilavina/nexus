"use client";

import {
	useCallback,
	useEffect,
	useRef,
	useState,
	type FormEvent,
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

	async function createTask(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		setSubmitting(true);
		setFeedback(null);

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

	return (
		<section aria-labelledby="tasks-heading" className="space-y-4">
			<h3 className="font-medium" id="tasks-heading">
				Tasks
			</h3>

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
							<p className="text-sm font-medium">{task.title}</p>
							<p className="mt-1 text-xs text-slate-400">
								{task.status.replace("_", " ")} · {task.priority}
								{task.dueDate ? ` · Due ${task.dueDate}` : " · No due date"}
							</p>
						</li>
					))}
				</ul>
			)}

			<form className="space-y-3" onSubmit={createTask}>
				<label className="sr-only" htmlFor="task-title">
					Task title
				</label>
				<input
					className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-3 text-sm focus:border-emerald-400 focus:ring-2 focus:ring-emerald-400/20"
					disabled={
						taskState.status === "loading" || taskState.status === "error"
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
						taskState.status === "error"
					}
					type="submit"
				>
					{submitting ? "Creating task…" : "Create task"}
				</button>
			</form>
		</section>
	);
}
