"use client";

import BrandWordmark from "./brand-wordmark";

import {
	type FormEvent,
	useCallback,
	useEffect,
	useRef,
	useState,
} from "react";
import { useLocale } from "./locale";
import ProjectTasks from "./project-tasks";
import DeleteAction from "./delete-action";
import TrashIcon from "./trash-icon";
import WorkspaceCustomTables from "./workspace-custom-tables";
import WorkspaceShell, {
	LanguageControl,
	type WorkspaceView,
	WorkspaceIcon,
} from "./workspace-shell";
import WorkspaceAssistant from "./workspace-assistant";
import WorkspaceTaskCalendar from "./workspace-task-calendar";
import WorkspaceTaskDashboard from "./workspace-task-dashboard";
import WorkspaceFinance from "./workspace-finance";
import WorkspaceProfile from "./workspace-profile";

interface PublicUser {
	id: string;
	email: string;
	displayName: string | null;
}

interface Workspace {
	id: string;
	name: string;
	createdAt?: string;
}

interface Project {
	id: string;
	workspaceId: string;
	name: string;
	createdAt: string;
}

type WorkspaceState =
	| { status: "loading" | "needs-creation" | "error"; items: Workspace[] }
	| { status: "ready"; items: Workspace[] };

type ProjectState =
	| { status: "idle" | "loading" | "empty" | "error"; items: Project[] }
	| { status: "ready"; items: Project[] };

type ProjectDetailState =
	| { status: "idle" | "loading" | "error" }
	| { status: "ready"; project: Project };

type AuthState =
	| { status: "checking" }
	| { status: "signed-out" }
	| { status: "signed-in"; user: PublicUser };

type Feedback = {
	kind: "error" | "success";
	message: string;
};

type Mode = "register" | "sign-in";

const API_BASE_URL = (
	process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001"
).replace(/\/+$/, "");
const workspaceShortcuts = [
	{
		view: "projects",
		title: "Projects",
		description: "Organize tasks and track progress.",
		icon: "projects",
	},
	{
		view: "tables",
		title: "Smart tables",
		description: "Track lists, dates, and numbers.",
		icon: "tables",
	},
	{
		view: "finance",
		title: "Finance",
		description: "Track income and expenses.",
		icon: "finance",
	},
	{
		view: "calendar",
		title: "Calendar",
		description: "See when your tasks are due.",
		icon: "calendar",
	},
	{
		view: "assistant",
		title: "Assistant",
		description: "Get a summary of your tasks.",
		icon: "conversations",
	},
] as const;

const SELECTED_WORKSPACE_STORAGE_KEY = "nexus.selectedWorkspaceId";
const SELECTED_PROJECT_STORAGE_KEY = "nexus.selectedProjectId";

function readSelectedWorkspaceId(): string {
	try {
		return window.sessionStorage.getItem(SELECTED_WORKSPACE_STORAGE_KEY) ?? "";
	} catch {
		return "";
	}
}

function saveSelectedWorkspaceId(workspaceId: string) {
	try {
		if (workspaceId) {
			window.sessionStorage.setItem(
				SELECTED_WORKSPACE_STORAGE_KEY,
				workspaceId,
			);
		} else {
			window.sessionStorage.removeItem(SELECTED_WORKSPACE_STORAGE_KEY);
		}
	} catch {
		// The workspace remains usable when browser storage is unavailable.
	}
}

function readSelectedProjectId(): string {
	try {
		return window.sessionStorage.getItem(SELECTED_PROJECT_STORAGE_KEY) ?? "";
	} catch {
		return "";
	}
}

function saveSelectedProjectId(projectId: string) {
	try {
		if (projectId) {
			window.sessionStorage.setItem(SELECTED_PROJECT_STORAGE_KEY, projectId);
		} else {
			window.sessionStorage.removeItem(SELECTED_PROJECT_STORAGE_KEY);
		}
	} catch {
		// The project remains usable when browser storage is unavailable.
	}
}

function parsePublicUser(value: unknown): PublicUser | undefined {
	if (typeof value !== "object" || value === null) {
		return undefined;
	}

	const user = value as Record<string, unknown>;
	if (
		typeof user.id !== "string" ||
		typeof user.email !== "string" ||
		(user.displayName !== undefined &&
			user.displayName !== null &&
			typeof user.displayName !== "string")
	) {
		return undefined;
	}

	return {
		id: user.id,
		email: user.email,
		displayName: typeof user.displayName === "string" ? user.displayName : null,
	};
}

function isWorkspace(value: unknown): value is Workspace {
	if (typeof value !== "object" || value === null) {
		return false;
	}

	const workspace = value as Record<string, unknown>;
	return (
		typeof workspace.id === "string" &&
		typeof workspace.name === "string" &&
		(workspace.createdAt === undefined ||
			typeof workspace.createdAt === "string")
	);
}

function isProject(value: unknown): value is Project {
	if (typeof value !== "object" || value === null) {
		return false;
	}

	const project = value as Record<string, unknown>;
	return (
		typeof project.id === "string" &&
		typeof project.workspaceId === "string" &&
		typeof project.name === "string" &&
		typeof project.createdAt === "string"
	);
}

function getRequestError(status: number, mode: Mode): string {
	if (status === 400) {
		return "Check your email and password requirements, then try again.";
	}
	if (status === 401) {
		return "The email or password is incorrect.";
	}
	if (status === 409 && mode === "register") {
		return "An account with this email already exists. Try signing in.";
	}
	if (status === 429) {
		return "There have been too many attempts. Wait a moment and try again.";
	}
	return "Unfoldd could not complete the request. Try again later.";
}

export default function Home() {
	const { t } = useLocale();
	const [auth, setAuth] = useState<AuthState>({ status: "checking" });
	const [activeView, setActiveView] = useState<WorkspaceView>("home");
	const [mode, setMode] = useState<Mode>("sign-in");
	const [email, setEmail] = useState("");
	const [password, setPassword] = useState("");
	const [submitting, setSubmitting] = useState(false);
	const [feedback, setFeedback] = useState<Feedback | null>(null);
	const [workspaceState, setWorkspaceState] = useState<WorkspaceState>({
		status: "loading",
		items: [],
	});
	const [workspaceName, setWorkspaceName] = useState("");
	const [workspaceSubmitting, setWorkspaceSubmitting] = useState(false);
	const workspaceRequestId = useRef(0);
	const [selectedWorkspaceId, setSelectedWorkspaceId] = useState("");
	const [projectState, setProjectState] = useState<ProjectState>({
		status: "idle",
		items: [],
	});
	const [projectName, setProjectName] = useState("");
	const projectCreateDialog = useRef<HTMLDialogElement>(null);
	const projectNameInput = useRef<HTMLInputElement>(null);
	const [projectSubmitting, setProjectSubmitting] = useState(false);
	const [projectFeedback, setProjectFeedback] = useState<string | null>(null);
	const projectRequestId = useRef(0);
	const [selectedProjectId, setSelectedProjectId] = useState("");
	const [projectDetailState, setProjectDetailState] =
		useState<ProjectDetailState>({ status: "idle" });
	const [editProjectName, setEditProjectName] = useState("");
	const [projectUpdateSubmitting, setProjectUpdateSubmitting] = useState(false);
	const [projectDeletingId, setProjectDeletingId] = useState<string | null>(
		null,
	);
	const [projectDeleteFeedback, setProjectDeleteFeedback] =
		useState<Feedback | null>(null);
	const projectMutationPending =
		projectSubmitting || projectUpdateSubmitting || projectDeletingId !== null;
	const [projectDetailFeedback, setProjectDetailFeedback] =
		useState<Feedback | null>(null);
	const projectDetailRequestId = useRef(0);

	const handleSessionExpired = useCallback(() => {
		setAuth({ status: "signed-out" });
		setFeedback({
			kind: "error",
			message: "Your session expired. Sign in again to continue.",
		});
	}, []);

	const loadWorkspaces = useCallback(async () => {
		const requestId = ++workspaceRequestId.current;
		setWorkspaceState({ status: "loading", items: [] });
		try {
			const response = await fetch(`${API_BASE_URL}/workspaces`, {
				credentials: "include",
				cache: "no-store",
			});

			if (requestId !== workspaceRequestId.current) return;
			if (response.status === 401) {
				handleSessionExpired();
				return;
			}
			if (!response.ok) throw new Error("Workspace lookup failed.");

			const payload: unknown = await response.json();
			if (!Array.isArray(payload) || !payload.every(isWorkspace)) {
				throw new Error("Workspace response was invalid.");
			}

			setWorkspaceState({
				status: payload.length === 0 ? "needs-creation" : "ready",
				items: payload,
			});
			const savedWorkspaceId = readSelectedWorkspaceId();
			const selectedWorkspaceId = payload.some(
				(workspace) => workspace.id === savedWorkspaceId,
			)
				? savedWorkspaceId
				: (payload[0]?.id ?? "");
			saveSelectedWorkspaceId(selectedWorkspaceId);
			setSelectedWorkspaceId(selectedWorkspaceId);
		} catch {
			if (requestId === workspaceRequestId.current) {
				setWorkspaceState({ status: "error", items: [] });
			}
		}
	}, [handleSessionExpired]);

	useEffect(() => {
		if (auth.status !== "signed-in") {
			setWorkspaceState({ status: "loading", items: [] });
			return;
		}

		void loadWorkspaces();
		return () => {
			workspaceRequestId.current += 1;
		};
	}, [auth.status, loadWorkspaces]);

	const loadProjects = useCallback(async () => {
		if (!selectedWorkspaceId) {
			setProjectState({ status: "idle", items: [] });
			return;
		}

		const requestId = ++projectRequestId.current;
		setProjectState({ status: "loading", items: [] });
		try {
			const response = await fetch(
				`${API_BASE_URL}/workspaces/${selectedWorkspaceId}/projects`,
				{ credentials: "include", cache: "no-store" },
			);

			if (requestId !== projectRequestId.current) return;
			if (response.status === 401) {
				setAuth({ status: "signed-out" });
				setFeedback({
					kind: "error",
					message: "Your session expired. Sign in again to continue.",
				});
				return;
			}
			if (response.status === 404) {
				throw new Error("Workspace is no longer available.");
			}
			if (!response.ok) throw new Error("Project lookup failed.");

			const payload: unknown = await response.json();
			if (
				!Array.isArray(payload) ||
				!payload.every(
					(project) =>
						isProject(project) && project.workspaceId === selectedWorkspaceId,
				)
			) {
				throw new Error("Project response was invalid.");
			}

			setProjectState({
				status: payload.length === 0 ? "empty" : "ready",
				items: payload,
			});
			setProjectFeedback(null);
			const savedProjectId = readSelectedProjectId();
			const selectedProjectId = payload.some(
				(project) => project.id === savedProjectId,
			)
				? savedProjectId
				: "";
			saveSelectedProjectId(selectedProjectId);
			setSelectedProjectId(selectedProjectId);
		} catch {
			if (requestId === projectRequestId.current) {
				setProjectState({ status: "error", items: [] });
			}
		}
	}, [selectedWorkspaceId]);

	useEffect(() => {
		if (auth.status !== "signed-in" || workspaceState.status !== "ready") {
			setProjectState({ status: "idle", items: [] });
			return;
		}

		void loadProjects();
		return () => {
			projectRequestId.current += 1;
		};
	}, [auth.status, loadProjects, workspaceState.status]);

	const loadProjectDetails = useCallback(async () => {
		if (!selectedWorkspaceId || !selectedProjectId) {
			setProjectDetailState({ status: "idle" });
			return;
		}

		const requestId = ++projectDetailRequestId.current;
		setProjectDetailState({ status: "loading" });
		try {
			const response = await fetch(
				`${API_BASE_URL}/workspaces/${selectedWorkspaceId}/projects/${selectedProjectId}`,
				{ credentials: "include", cache: "no-store" },
			);

			if (requestId !== projectDetailRequestId.current) return;
			if (response.status === 401) {
				setAuth({ status: "signed-out" });
				setFeedback({
					kind: "error",
					message: "Your session expired. Sign in again to continue.",
				});
				return;
			}
			if (!response.ok) throw new Error("Project details could not be loaded.");

			const payload: unknown = await response.json();
			if (
				!isProject(payload) ||
				payload.id !== selectedProjectId ||
				payload.workspaceId !== selectedWorkspaceId
			) {
				throw new Error("Project detail response was invalid.");
			}

			setProjectDetailState({ status: "ready", project: payload });
			setEditProjectName(payload.name);
			setProjectDetailFeedback(null);
		} catch {
			if (requestId === projectDetailRequestId.current) {
				setProjectDetailState({ status: "error" });
			}
		}
	}, [selectedProjectId, selectedWorkspaceId]);

	useEffect(() => {
		if (
			auth.status !== "signed-in" ||
			projectState.status !== "ready" ||
			!selectedProjectId
		) {
			setProjectDetailState({ status: "idle" });
			return;
		}

		void loadProjectDetails();
		return () => {
			projectDetailRequestId.current += 1;
		};
	}, [auth.status, loadProjectDetails, projectState.status, selectedProjectId]);

	useEffect(() => {
		let active = true;

		async function restoreSession() {
			try {
				const response = await fetch(`${API_BASE_URL}/auth/session`, {
					credentials: "include",
					cache: "no-store",
				});

				if (!active) {
					return;
				}
				if (response.status === 401) {
					setAuth({ status: "signed-out" });
					return;
				}
				if (!response.ok) {
					throw new Error("Session lookup failed.");
				}

				const payload: unknown = await response.json();
				const user = parsePublicUser(payload);
				if (!user) {
					throw new Error("Session response was invalid.");
				}

				setAuth({ status: "signed-in", user });
			} catch {
				if (active) {
					setAuth({ status: "signed-out" });
					setFeedback({
						kind: "error",
						message:
							"Unfoldd could not check your session. Check your connection and try again.",
					});
				}
			}
		}

		void restoreSession();
		return () => {
			active = false;
		};
	}, []);

	async function submitCredentials(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		setSubmitting(true);
		setFeedback(null);

		const endpoint = mode === "register" ? "/auth/register" : "/auth/login";
		try {
			const response = await fetch(`${API_BASE_URL}${endpoint}`, {
				method: "POST",
				credentials: "include",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({ email, password }),
			});

			if (!response.ok) {
				setFeedback({
					kind: "error",
					message: getRequestError(response.status, mode),
				});
				return;
			}

			if (mode === "register") {
				setMode("sign-in");
				setPassword("");
				setFeedback({
					kind: "success",
					message: "Your account was created. Sign in to continue.",
				});
				return;
			}

			const payload: unknown = await response.json();
			const user =
				typeof payload === "object" && payload !== null
					? (payload as Record<string, unknown>).user
					: undefined;
			const publicUser = parsePublicUser(user);
			if (!publicUser) {
				setFeedback({
					kind: "error",
					message: "Unfoldd received an invalid sign-in response. Try again.",
				});
				return;
			}

			setPassword("");
			setAuth({ status: "signed-in", user: publicUser });
		} catch {
			setFeedback({
				kind: "error",
				message:
					"Unfoldd could not reach the API. Check your connection and try again.",
			});
		} finally {
			setSubmitting(false);
		}
	}

	async function signOut() {
		setSubmitting(true);
		setFeedback(null);

		try {
			const response = await fetch(`${API_BASE_URL}/auth/logout`, {
				method: "POST",
				credentials: "include",
			});

			if (!response.ok) {
				setFeedback({
					kind: "error",
					message: "Unfoldd could not sign you out. Try again.",
				});
				return;
			}

			setAuth({ status: "signed-out" });
			setMode("sign-in");
			setPassword("");
			setFeedback({ kind: "success", message: "You are signed out." });
		} catch {
			setFeedback({
				kind: "error",
				message:
					"Unfoldd could not reach the API. Check your connection and try again.",
			});
		} finally {
			setSubmitting(false);
		}
	}

	async function createWorkspace(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		setWorkspaceSubmitting(true);
		setFeedback(null);

		try {
			const response = await fetch(`${API_BASE_URL}/workspaces`, {
				method: "POST",
				credentials: "include",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({ name: workspaceName }),
			});

			if (response.status === 401) {
				setAuth({ status: "signed-out" });
				setFeedback({
					kind: "error",
					message: "Your session expired. Sign in again to continue.",
				});
				return;
			}
			if (!response.ok) {
				setFeedback({
					kind: "error",
					message:
						response.status === 400
							? "Enter a workspace name from 1 to 100 characters."
							: "Unfoldd could not create the workspace. Try again later.",
				});
				return;
			}

			const payload: unknown = await response.json();
			if (!isWorkspace(payload)) {
				setFeedback({
					kind: "error",
					message: "Unfoldd received an invalid workspace response. Try again.",
				});
				return;
			}
			setWorkspaceName("");
			setWorkspaceState({ status: "ready", items: [payload] });
			saveSelectedWorkspaceId(payload.id);
			setSelectedWorkspaceId(payload.id);
			setActiveView("projects");
		} catch {
			setFeedback({
				kind: "error",
				message:
					"Unfoldd could not reach the API. Check your connection and try again.",
			});
		} finally {
			setWorkspaceSubmitting(false);
		}
	}

	async function createProject(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		setProjectSubmitting(true);
		setProjectFeedback(null);

		try {
			const response = await fetch(
				`${API_BASE_URL}/workspaces/${selectedWorkspaceId}/projects`,
				{
					method: "POST",
					credentials: "include",
					headers: { "content-type": "application/json" },
					body: JSON.stringify({ name: projectName }),
				},
			);

			if (response.status === 401) {
				setAuth({ status: "signed-out" });
				setFeedback({
					kind: "error",
					message: "Your session expired. Sign in again to continue.",
				});
				return;
			}
			if (response.status === 404) {
				setProjectFeedback(
					"This workspace is no longer available. Reload your workspaces and try again.",
				);
				return;
			}
			if (!response.ok) {
				if (response.status >= 500) {
					setProjectFeedback(
						"Unfoldd could not confirm whether project creation completed. Refresh the list before trying again.",
					);
					void loadProjects();
					return;
				}
				setProjectFeedback(
					response.status === 400
						? "Enter a project name from 1 to 100 characters."
						: "Unfoldd could not create the project. Try again later.",
				);
				return;
			}

			const payload: unknown = await response.json();
			if (!isProject(payload) || payload.workspaceId !== selectedWorkspaceId) {
				setProjectFeedback(
					"Unfoldd could not confirm whether project creation completed. Refresh the list before trying again.",
				);
				void loadProjects();
				return;
			}

			setProjectName("");
			setProjectState((current) => ({
				status: "ready",
				items: [...current.items, payload],
			}));
			saveSelectedProjectId(payload.id);
			setSelectedProjectId(payload.id);
			projectCreateDialog.current?.close();
		} catch {
			setProjectFeedback(
				"Unfoldd could not confirm whether project creation completed. Refresh the list before trying again.",
			);
			void loadProjects();
		} finally {
			setProjectSubmitting(false);
		}
	}

	async function updateProject(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		setProjectUpdateSubmitting(true);
		setProjectDetailFeedback(null);

		try {
			const response = await fetch(
				`${API_BASE_URL}/workspaces/${selectedWorkspaceId}/projects/${selectedProjectId}`,
				{
					method: "PATCH",
					credentials: "include",
					headers: { "content-type": "application/json" },
					body: JSON.stringify({ name: editProjectName }),
				},
			);

			if (response.status === 401) {
				setAuth({ status: "signed-out" });
				setFeedback({
					kind: "error",
					message: "Your session expired. Sign in again to continue.",
				});
				return;
			}
			if (response.status === 404) {
				setProjectDetailState({ status: "error" });
				setProjectDetailFeedback({
					kind: "error",
					message: "This project is no longer available in this workspace.",
				});
				return;
			}
			if (!response.ok) {
				if (response.status >= 500) {
					setProjectDetailFeedback({
						kind: "error",
						message:
							"Unfoldd could not confirm whether the update completed. Refresh the project before trying again.",
					});
					void loadProjectDetails();
					void loadProjects();
					return;
				}
				setProjectDetailFeedback({
					kind: "error",
					message:
						response.status === 400
							? "Enter a project name from 1 to 100 characters."
							: "Unfoldd could not update the project. Try again later.",
				});
				return;
			}

			const payload: unknown = await response.json();
			if (
				!isProject(payload) ||
				payload.id !== selectedProjectId ||
				payload.workspaceId !== selectedWorkspaceId
			) {
				setProjectDetailFeedback({
					kind: "error",
					message:
						"Unfoldd could not confirm whether the update completed. Refresh the project before trying again.",
				});
				void loadProjectDetails();
				void loadProjects();
				return;
			}

			setProjectDetailState({ status: "ready", project: payload });
			setEditProjectName(payload.name);
			setProjectState((current) => ({
				status: "ready",
				items: current.items.map((project) =>
					project.id === payload.id ? payload : project,
				),
			}));
			setProjectDetailFeedback({
				kind: "success",
				message: "Project name updated.",
			});
		} catch {
			setProjectDetailFeedback({
				kind: "error",
				message:
					"Unfoldd could not confirm whether the update completed. Refresh the project before trying again.",
			});
			void loadProjectDetails();
			void loadProjects();
		} finally {
			setProjectUpdateSubmitting(false);
		}
	}

	async function deleteProject(project: Project) {
		if (projectMutationPending || project.workspaceId !== selectedWorkspaceId)
			return;

		setProjectDeletingId(project.id);
		setProjectDeleteFeedback(null);
		try {
			const response = await fetch(
				`${API_BASE_URL}/workspaces/${selectedWorkspaceId}/projects/${project.id}`,
				{ method: "DELETE", credentials: "include" },
			);
			if (response.status === 401) {
				handleSessionExpired();
				return;
			}
			if (response.status !== 204)
				throw new Error("Project deletion not confirmed.");

			projectRequestId.current += 1;
			if (project.id === selectedProjectId) {
				projectDetailRequestId.current += 1;
				saveSelectedProjectId("");
				setSelectedProjectId("");
				setProjectDetailState({ status: "idle" });
				setProjectDetailFeedback(null);
			}
			setProjectState((current) => {
				const items = current.items.filter(({ id }) => id !== project.id);
				return { status: items.length === 0 ? "empty" : "ready", items };
			});
			setProjectDeleteFeedback({
				kind: "success",
				message: "Project deleted.",
			});
		} catch {
			await loadProjects();
			setProjectDeleteFeedback({
				kind: "error",
				message:
					"Unfoldd could not confirm whether the project was deleted. Check the project list before trying again.",
			});
		} finally {
			setProjectDeletingId(null);
		}
	}

	function changeMode(nextMode: Mode) {
		setMode(nextMode);
		setPassword("");
		setFeedback(null);
	}

	return auth.status === "signed-in" ? (
		<WorkspaceShell
			activeView={activeView}
			isSigningOut={submitting}
			onSignOut={() => void signOut()}
			onViewChange={setActiveView}
			userEmail={auth.user.email}
			userDisplayName={auth.user.displayName}
			workspaceControl={
				workspaceState.status === "ready" ? (
					<label
						className="flex min-w-0 items-center gap-2 text-xs font-semibold text-slate-600"
						htmlFor="workspace-select"
					>
						{t("Workspace")}
						<select
							className="max-w-36 rounded-lg sm:max-w-56 border border-slate-200 bg-white px-2.5 py-1.5 text-sm font-semibold text-slate-800 outline-none focus:border-brand-400 focus:ring-4 focus:ring-brand-100"
							disabled={projectMutationPending}
							id="workspace-select"
							onChange={(event) => {
								const workspaceId = event.target.value;
								saveSelectedWorkspaceId(workspaceId);
								setSelectedWorkspaceId(workspaceId);
								saveSelectedProjectId("");
								setSelectedProjectId("");
								setProjectDetailState({ status: "idle" });
								setProjectDetailFeedback(null);
								setProjectName("");
								setProjectFeedback(null);
								setProjectDeleteFeedback(null);
								setProjectState({ status: "idle", items: [] });
							}}
							value={selectedWorkspaceId}
						>
							{workspaceState.items.map((workspace) => (
								<option key={workspace.id} value={workspace.id}>
									{workspace.name}
								</option>
							))}
						</select>
					</label>
				) : null
			}
		>
			<div className="mx-auto max-w-[1440px] space-y-6">
				{feedback ? (
					<p
						className={`rounded-2xl border px-4 py-3 text-sm ${feedback.kind === "error" ? "border-rose-200 bg-rose-50 text-rose-800" : "border-emerald-200 bg-emerald-50 text-emerald-800"}`}
						role={feedback.kind === "error" ? "alert" : "status"}
					>
						{t(feedback.message)}
					</p>
				) : null}

				{activeView === "profile" ? (
					<WorkspaceProfile
						user={auth.user}
						onSessionExpired={handleSessionExpired}
						onUserChange={(user) => setAuth({ status: "signed-in", user })}
					/>
				) : workspaceState.status === "loading" ? (
					<div
						className="rounded-3xl border border-slate-200 bg-white p-8 shadow-sm"
						role="status"
					>
						<p className="text-sm text-slate-500">
							{t("Loading your workspaces…")}
						</p>
					</div>
				) : workspaceState.status === "error" ? (
					<div
						className="rounded-3xl border border-rose-200 bg-white p-8 shadow-sm"
						role="alert"
					>
						<p className="text-sm text-rose-700">
							{t(
								"Unfoldd could not load your workspaces. Check your connection and try again.",
							)}
						</p>
						<button
							className="mt-4 rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium hover:bg-slate-50"
							onClick={() => void loadWorkspaces()}
							type="button"
						>
							{t("Try again")}
						</button>
					</div>
				) : workspaceState.status === "needs-creation" ? (
					<section className="mx-auto mt-12 max-w-xl rounded-3xl border border-slate-200 bg-white p-7 shadow-sm sm:p-9">
						<BrandWordmark className="mb-4 w-24 text-brand-700" />
						<h2 className="mt-2 text-2xl font-semibold tracking-tight">
							{t("Create your private workspace")}
						</h2>
						<p className="mt-2 text-sm leading-6 text-slate-500">
							{t(
								"Your private workspace holds your projects, calendar, and spreadsheets. You can add your first project after creating it.",
							)}
						</p>
						<form className="mt-6 space-y-4" onSubmit={createWorkspace}>
							<label
								className="block text-sm font-medium"
								htmlFor="workspace-name"
							>
								{t("Workspace name")}
							</label>
							<input
								className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm shadow-sm outline-none transition placeholder:text-slate-400 focus:border-brand-400 focus:ring-4 focus:ring-brand-100"
								id="workspace-name"
								maxLength={100}
								minLength={1}
								onChange={(event) => setWorkspaceName(event.target.value)}
								placeholder={t("Example: Personal workspace")}
								required
								value={workspaceName}
							/>
							{feedback?.kind === "error" ? (
								<p className="text-sm text-rose-700" role="alert">
									{t(feedback.message)}
								</p>
							) : null}
							<button
								className="rounded-xl bg-brand-600 px-5 py-3 text-sm font-semibold text-white shadow-lg shadow-brand-200 transition hover:bg-brand-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 disabled:opacity-60"
								disabled={workspaceSubmitting}
								type="submit"
							>
								{workspaceSubmitting
									? t("Creating workspace…")
									: t("Create workspace")}
							</button>
						</form>
					</section>
				) : (
					<div className="min-w-0">
						{activeView === "home" ? (
							<div className="space-y-7">
								<section>
									<div className="brand-feature rounded-3xl px-5 py-7 sm:px-8 sm:py-10 lg:px-10">
										<div className="brand-feature-copy">
											<h2 className="break-words text-3xl font-extrabold tracking-tight sm:text-4xl">
												{t("Welcome back")},{" "}
												{auth.user.displayName || auth.user.email.split("@")[0]}.
											</h2>
											<p className="brand-feature-muted mt-3 text-sm sm:text-base">
												{t("What would you like to work on today?")}
											</p>
										</div>
									</div>
									<div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
										{workspaceShortcuts.map(
											({ view, title, description, icon }) => (
												<button
													className="group flex min-w-0 items-start gap-3 rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-sm transition hover:border-brand-500 hover:bg-brand-50"
													key={view}
													onClick={() => setActiveView(view)}
													type="button"
												>
													<span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-brand-600 text-white ring-2 ring-brand-200/60">
														<WorkspaceIcon name={icon} />
													</span>
													<span className="min-w-0">
														<span className="block text-sm font-semibold">
															{t(title)}
														</span>
														<span className="mt-1 block text-xs leading-5 text-slate-600">
															{t(description)}
														</span>
													</span>
												</button>
											),
										)}
									</div>
								</section>
								{projectState.status === "loading" ||
								projectState.status === "idle" ? (
									<section
										className="rounded-3xl border border-slate-200 bg-white p-6 text-sm text-slate-500 shadow-sm"
										role="status"
									>
										{t("Loading projects…")}
									</section>
								) : projectState.status === "error" ? (
									<section
										className="rounded-3xl border border-rose-200 bg-white p-6 text-sm text-rose-700 shadow-sm"
										role="alert"
									>
										{t(
											"Unfoldd could not load these projects. Check workspace access or your connection, then try again.",
										)}
									</section>
								) : projectState.status === "empty" ? (
									<section className="rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-sm">
										<h3 className="font-semibold text-slate-900">
											{t("No projects yet")}
										</h3>
										<p className="mt-2 text-sm text-slate-500">
											{t("Create your first project to get started.")}
										</p>
										<button
											className="mt-5 rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white"
											onClick={() => setActiveView("projects")}
											type="button"
										>
											{t("Create a project")}
										</button>
									</section>
								) : (
									<section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-7">
										<div className="mb-5 flex items-center justify-between gap-3">
											<div>
												<p className="text-xs font-semibold uppercase tracking-[0.16em] text-brand-600">
													{t("Workspace overview")}
												</p>
												<h3 className="mt-1 text-lg font-semibold text-slate-900">
													{t("Your projects")}
												</h3>
											</div>
											<button
												className="text-sm font-semibold text-brand-700 hover:text-brand-900"
												onClick={() => setActiveView("projects")}
												type="button"
											>
												{t("View all projects")}{" "}
												<span aria-hidden="true">→</span>
											</button>
										</div>
										<div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
											{projectState.items.slice(0, 6).map((project) => (
												<button
													className="group flex min-h-28 flex-col justify-between rounded-2xl border border-slate-200 bg-slate-50 p-4 text-left transition hover:-translate-y-0.5 hover:border-brand-200 hover:bg-white hover:shadow-lg hover:shadow-brand-100/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-500"
													key={project.id}
													onClick={() => {
														saveSelectedProjectId(project.id);
														setSelectedProjectId(project.id);
														setProjectDetailState({ status: "loading" });
														setActiveView("projects");
													}}
													type="button"
												>
													<span className="grid h-9 w-9 place-items-center rounded-xl bg-brand-100 text-brand-700">
														<span aria-hidden="true">▦</span>
													</span>
													<span className="mt-4 flex items-center justify-between gap-2 text-sm font-semibold text-slate-800">
														{project.name}
														<span
															aria-hidden="true"
															className="text-brand-600 transition group-hover:translate-x-1"
														>
															→
														</span>
													</span>
												</button>
											))}
										</div>
									</section>
								)}
								{projectState.status === "ready" ||
								projectState.status === "empty" ? (
									<WorkspaceTaskDashboard
										key={selectedWorkspaceId}
										defaultOpen
										workspaceId={selectedWorkspaceId}
										projects={projectState.items}
										onSessionExpired={handleSessionExpired}
									/>
								) : null}
							</div>
						) : activeView === "calendar" ? (
							<WorkspaceTaskCalendar
								key={selectedWorkspaceId}
								workspaceId={selectedWorkspaceId}
								projects={projectState.items}
								onSessionExpired={handleSessionExpired}
							/>
						) : activeView === "finance" ? (
							<WorkspaceFinance
								key={selectedWorkspaceId}
								workspaceId={selectedWorkspaceId}
								onSessionExpired={handleSessionExpired}
							/>
						) : activeView === "assistant" ? (
							<WorkspaceAssistant
								key={selectedWorkspaceId}
								workspaceId={selectedWorkspaceId}
								onSessionExpired={handleSessionExpired}
							/>
						) : activeView === "tables" ? (
							<WorkspaceCustomTables
								key={selectedWorkspaceId}
								onSessionExpired={handleSessionExpired}
								workspaceId={selectedWorkspaceId}
							/>
						) : (
							<div className="space-y-6">
								<section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-7">
									<div className="flex flex-wrap items-center justify-between gap-4">
										<div>
											<h2 className="text-xl font-semibold">
												{t("Your projects")}
											</h2>
											{projectState.status === "empty" ? (
												<p className="mt-2 text-sm text-slate-600" role="status">
													{t(
														"This workspace has no projects yet. Create your first project to get started.",
													)}
												</p>
											) : null}
										</div>
										<button
											className="rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white shadow-md shadow-brand-200 transition hover:bg-brand-700 disabled:opacity-60"
											disabled={
												projectMutationPending ||
												projectState.status === "idle" ||
												projectState.status === "loading" ||
												projectState.status === "error"
											}
											onClick={() => {
												setProjectName("");
												setProjectFeedback(null);
												projectCreateDialog.current?.showModal();
												projectNameInput.current?.focus();
											}}
											type="button"
										>
											+ {t("Create a project")}
										</button>
									</div>
									<dialog
										aria-labelledby="create-project-title"
										className="fixed inset-0 m-auto max-h-[calc(100dvh_-_2rem)] w-[calc(100%_-_2rem)] max-w-md overflow-y-auto rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl shadow-slate-950/25 backdrop:bg-slate-950/45 backdrop:backdrop-blur-sm"
										onCancel={(event) => {
											if (projectSubmitting) event.preventDefault();
										}}
										onClose={() => {
											setProjectName("");
											setProjectFeedback(null);
										}}
										ref={projectCreateDialog}
									>
										<form className="space-y-5 p-6" onSubmit={createProject}>
											<h3
												className="text-lg font-semibold"
												id="create-project-title"
											>
												{t("Create a project")}
											</h3>
											<div>
												<label
													className="mb-2 block text-sm font-medium text-slate-700"
													htmlFor="project-name"
												>
													{t("Project name")}
												</label>
												<input
													className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm outline-none focus:border-brand-400 focus:ring-4 focus:ring-brand-100"
													id="project-name"
													maxLength={100}
													minLength={1}
													onChange={(event) => setProjectName(event.target.value)}
													placeholder={t("Project name")}
													ref={projectNameInput}
													required
													value={projectName}
												/>
											</div>
											{projectFeedback ? (
												<p className="text-sm text-rose-700" role="alert">
													{t(projectFeedback)}
												</p>
											) : null}
											<div className="flex justify-end gap-2">
												<button
													className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold"
													disabled={projectSubmitting}
													onClick={() => projectCreateDialog.current?.close()}
													type="button"
												>
													{t("Cancel")}
												</button>
												<button
													className="rounded-xl bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white shadow-md shadow-brand-200 transition hover:bg-brand-700 disabled:opacity-60"
													disabled={projectMutationPending}
													type="submit"
												>
													{projectSubmitting
														? t("Creating project…")
														: t("Create project")}
												</button>
											</div>
										</form>
									</dialog>
									{projectDeleteFeedback ? (
										<p
											className={`mt-3 text-sm ${projectDeleteFeedback.kind === "error" ? "text-rose-700" : "text-emerald-700"}`}
											role={
												projectDeleteFeedback.kind === "error"
													? "alert"
													: "status"
											}
										>
											{t(projectDeleteFeedback.message)}
										</p>
									) : null}
									{!selectedWorkspaceId || projectState.status === "idle" ? (
										<p className="mt-5 text-sm text-slate-500" role="status">
											{t("Choose a workspace to see its projects.")}
										</p>
									) : projectState.status === "loading" ? (
										<p className="mt-5 text-sm text-slate-500" role="status">
											{t("Loading projects…")}
										</p>
									) : projectState.status === "error" ? (
										<div className="mt-5 space-y-3" role="alert">
											<p className="text-sm text-rose-700">
												{t(
													"Unfoldd could not load these projects. Check workspace access or your connection, then try again.",
												)}
											</p>
											<button
												className="rounded-xl border border-slate-200 px-4 py-2 text-sm"
												onClick={() => void loadProjects()}
												type="button"
											>
												{t("Try again")}
											</button>
										</div>
									) : projectState.status === "empty" ? null : (
										<div className="mt-6 grid gap-6 xl:grid-cols-[minmax(220px,0.65fr)_minmax(0,1.8fr)]">
											<section
												aria-label={t("Workspace projects")}
												className="space-y-2"
											>
												{projectState.items.map((project) => (
													<div
														className="flex min-w-0 items-center gap-1"
														key={project.id}
													>
														<button
															aria-pressed={selectedProjectId === project.id}
															className={`flex w-full items-center gap-3 rounded-2xl border p-4 text-left transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-500 ${selectedProjectId === project.id ? "border-brand-200 bg-brand-50 shadow-sm" : "border-slate-200 hover:bg-slate-50"}`}
															disabled={projectDeletingId !== null}
															onClick={() => {
																saveSelectedProjectId(project.id);
																setSelectedProjectId(project.id);
																setProjectDetailState({ status: "loading" });
																setProjectDetailFeedback(null);
															}}
															type="button"
														>
															<span className="grid h-10 w-10 place-items-center rounded-xl bg-brand-100 text-brand-700">
																▦
															</span>
															<span className="min-w-0 flex-1 truncate text-sm font-semibold text-slate-800">
																{project.name}
															</span>
															<span
																aria-hidden="true"
																className="text-slate-400"
															>
																→
															</span>
														</button>
														<DeleteAction
															label="Delete project"
															itemName={project.name}
															consequence="This also permanently deletes all its tasks."
															aria-label={`${t("Delete project")}: ${project.name}`}
															className="danger-action min-h-10 min-w-10 shrink-0"
															disabled={projectMutationPending}
															onConfirm={() => void deleteProject(project)}
															title={t("Delete project")}
														>
															<TrashIcon />
														</DeleteAction>
													</div>
												))}
											</section>
											<section
												aria-labelledby="project-detail-heading"
												className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
											>
												<h3
													className="font-semibold text-slate-900"
													id="project-detail-heading"
												>
													{t("Project details")}
												</h3>
												{!selectedProjectId ? (
													<p className="mt-3 text-sm text-slate-500">
														{t("Select a project to see its details.")}
													</p>
												) : projectDetailState.status === "loading" ? (
													<p
														className="mt-3 text-sm text-slate-500"
														role="status"
													>
														{t("Loading project details…")}
													</p>
												) : projectDetailState.status === "error" ? (
													<div className="mt-3 space-y-3" role="alert">
														<p className="text-sm text-rose-700">
															{t(
																projectDetailFeedback?.message ??
																	t(
																		"Unfoldd could not load this project. Check workspace access or your connection, then try again.",
																	),
															)}
														</p>
														<button
															className="rounded-xl border border-slate-200 px-4 py-2 text-sm"
															onClick={() => void loadProjectDetails()}
															type="button"
														>
															{t("Try again")}
														</button>
													</div>
												) : projectDetailState.status === "ready" ? (
													<>
														<form
															className="mt-4 flex flex-wrap items-end gap-3"
															onSubmit={updateProject}
														>
															<div className="min-w-0 flex-1">
																<label
																	className="mb-2 block text-sm font-medium text-slate-700"
																	htmlFor="edit-project-name"
																>
																	{t("Project name")}
																</label>
																<input
																	className="w-full rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm outline-none focus:border-brand-400 focus:ring-4 focus:ring-brand-100"
																	id="edit-project-name"
																	maxLength={100}
																	minLength={1}
																	onChange={(event) =>
																		setEditProjectName(event.target.value)
																	}
																	required
																	value={editProjectName}
																/>
															</div>
															<button
																className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
																disabled={projectMutationPending}
																type="submit"
															>
																{projectUpdateSubmitting
																	? t("Saving…")
																	: t("Save project")}
															</button>
														</form>
														{projectDetailFeedback ? (
															<p
																className={`mt-3 text-sm ${projectDetailFeedback.kind === "error" ? "text-rose-700" : "text-emerald-700"}`}
																role={
																	projectDetailFeedback.kind === "error"
																		? "alert"
																		: "status"
																}
															>
																{t(projectDetailFeedback.message)}
															</p>
														) : null}
														<div className="mt-6 border-t border-slate-100 pt-5">
															<ProjectTasks
																key={projectDetailState.project.id}
																projectId={projectDetailState.project.id}
																onSessionExpired={handleSessionExpired}
																workspaceId={selectedWorkspaceId}
															/>
														</div>
													</>
												) : null}
											</section>
										</div>
									)}
								</section>
							</div>
						)}
					</div>
				)}
			</div>
		</WorkspaceShell>
	) : (
		<main className="workspace-canvas flex min-h-screen flex-col px-4 text-slate-900 sm:px-8">
			<header className="mx-auto flex w-full max-w-7xl flex-wrap items-center justify-between gap-3 border-b-2 border-brand-500 py-5 sm:py-7">
				<a
					className="rounded-sm text-brand-700"
					href="/"
				>
					<BrandWordmark className="w-28 sm:w-36" />
				</a>
				<div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-white p-1 sm:gap-2">
					<span className="px-2 text-[10px] font-bold uppercase tracking-[0.16em] text-slate-600">
						{t("Language")}
					</span>
					<LanguageControl appearance="surface" />
				</div>
			</header>
			<div className="mx-auto grid w-full max-w-7xl flex-1 items-center gap-8 py-8 sm:py-12 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)] lg:gap-16 xl:gap-24">
				<section className="min-w-0 max-w-2xl">
					<div className="brand-feature brand-intro rounded-3xl px-5 py-7 sm:px-8 sm:py-10 lg:px-10 lg:py-14">
						<div className="brand-feature-copy">
							<h1 className="break-words text-3xl font-extrabold leading-[1.06] tracking-tight sm:text-4xl xl:text-5xl">
								{t("No rush to be productive.")}
							</h1>
							<p className="brand-feature-muted mt-4 text-base leading-7 sm:text-lg">
								{t(
									"A thoughtful space to plan work, follow progress, and focus on what matters.",
								)}
							</p>
						</div>
					</div>
					<div className="mt-3 grid grid-cols-3 gap-2 sm:mt-4 sm:gap-4">
						{workspaceShortcuts.slice(0, 3).map(({ view, title, icon }) => (
							<div
								className="min-w-0 rounded-2xl border border-slate-200 bg-white px-2 py-3 sm:px-4 sm:py-4"
								key={view}
							>
								<span className="grid h-8 w-8 place-items-center rounded-lg bg-brand-600 text-white">
									<WorkspaceIcon name={icon} />
								</span>
								<p className="mt-2 break-words text-xs font-semibold text-slate-800 sm:text-sm">
									{t(title)}
								</p>
							</div>
						))}
					</div>
				</section>
				<section
					aria-labelledby="auth-heading"
					className="mx-auto w-full max-w-md rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-8"
				>
					<div className="mb-6">
						<h2
							className="mt-2 text-2xl font-semibold tracking-tight"
							id="auth-heading"
						>
							{mode === "register" ? t("Create account") : t("Sign in")}
						</h2>
					</div>
					{auth.status === "checking" ? (
						<p
							className="rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-600"
							role="status"
						>
							{t("Checking your session…")}
						</p>
					) : (
						<>
							<fieldset className="mb-6 rounded-xl bg-slate-100 p-1">
								<legend className="sr-only">{t("Account access")}</legend>
								<div className="grid grid-cols-2">
									<button
										aria-pressed={mode === "sign-in"}
										className={`rounded-lg px-3 py-2.5 text-sm font-semibold transition ${mode === "sign-in" ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-800"}`}
										onClick={() => changeMode("sign-in")}
										type="button"
									>
										{t("Sign in")}
									</button>
									<button
										aria-pressed={mode === "register"}
										className={`rounded-lg px-3 py-2.5 text-sm font-semibold transition ${mode === "register" ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-800"}`}
										onClick={() => changeMode("register")}
										type="button"
									>
										{t("Create account")}
									</button>
								</div>
							</fieldset>
							<form className="space-y-4" onSubmit={submitCredentials}>
								<div>
									<label
										className="mb-2 block text-sm font-semibold text-slate-700"
										htmlFor="email"
									>
										{t("Email address")}
									</label>
									<input
										autoComplete="email"
										className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm outline-none transition placeholder:text-slate-400 focus:border-brand-400 focus:ring-4 focus:ring-brand-100"
										id="email"
										maxLength={254}
										onChange={(event) => setEmail(event.target.value)}
										required
										type="email"
										value={email}
									/>
								</div>
								<div>
									<label
										className="mb-2 block text-sm font-semibold text-slate-700"
										htmlFor="password"
									>
										{t("Password")}
									</label>
									<input
										autoComplete={
											mode === "register" ? "new-password" : "current-password"
										}
										className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm outline-none transition placeholder:text-slate-400 focus:border-brand-400 focus:ring-4 focus:ring-brand-100"
										id="password"
										maxLength={128}
										minLength={12}
										onChange={(event) => setPassword(event.target.value)}
										required
										type="password"
										value={password}
									/>
									{mode === "register" ? (
										<p className="mt-2 text-xs leading-5 text-slate-500">
											{t(
												"Use at least 12 characters. The API also limits passwords to 128 UTF-8 bytes.",
											)}
										</p>
									) : null}
								</div>
								{feedback ? (
									<p
										className={`rounded-xl px-4 py-3 text-sm ${feedback.kind === "error" ? "border border-rose-200 bg-rose-50 text-rose-800" : "border border-emerald-200 bg-emerald-50 text-emerald-800"}`}
										role={feedback.kind === "error" ? "alert" : "status"}
									>
										{t(feedback.message)}
									</p>
								) : null}
								<button
									className="w-full rounded-xl bg-brand-600 px-4 py-3.5 text-sm font-semibold text-white shadow-lg shadow-brand-200 transition hover:bg-brand-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 disabled:cursor-not-allowed disabled:opacity-60"
									disabled={submitting}
									type="submit"
								>
									{submitting
										? mode === "register"
											? t("Creating account…")
											: t("Signing in…")
										: mode === "register"
											? t("Create account")
											: t("Sign in")}
								</button>
							</form>
						</>
					)}
				</section>
			</div>
		</main>
	);
}
