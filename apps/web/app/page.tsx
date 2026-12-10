"use client";

import {
	useCallback,
	useEffect,
	useRef,
	useState,
	type FormEvent,
} from "react";

interface PublicUser {
	id: string;
	email: string;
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
const SELECTED_WORKSPACE_STORAGE_KEY = "nexus.selectedWorkspaceId";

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

function isPublicUser(value: unknown): value is PublicUser {
	if (typeof value !== "object" || value === null) {
		return false;
	}

	const user = value as Record<string, unknown>;
	return typeof user.id === "string" && typeof user.email === "string";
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
	return "Nexus could not complete the request. Try again later.";
}

export default function Home() {
	const [auth, setAuth] = useState<AuthState>({ status: "checking" });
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
	const [projectSubmitting, setProjectSubmitting] = useState(false);
	const [projectFeedback, setProjectFeedback] = useState<string | null>(null);
	const projectRequestId = useRef(0);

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
				setAuth({ status: "signed-out" });
				setFeedback({
					kind: "error",
					message: "Your session expired. Sign in again to continue.",
				});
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
	}, []);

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

				const user: unknown = await response.json();
				if (!isPublicUser(user)) {
					throw new Error("Session response was invalid.");
				}

				setAuth({ status: "signed-in", user });
			} catch {
				if (active) {
					setAuth({ status: "signed-out" });
					setFeedback({
						kind: "error",
						message:
							"Nexus could not check your session. Check your connection and try again.",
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
			if (!isPublicUser(user)) {
				setFeedback({
					kind: "error",
					message: "Nexus received an invalid sign-in response. Try again.",
				});
				return;
			}

			setPassword("");
			setAuth({ status: "signed-in", user });
		} catch {
			setFeedback({
				kind: "error",
				message:
					"Nexus could not reach the API. Check your connection and try again.",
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
					message: "Nexus could not sign you out. Try again.",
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
					"Nexus could not reach the API. Check your connection and try again.",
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
							: "Nexus could not create the workspace. Try again later.",
				});
				return;
			}

			const payload: unknown = await response.json();
			if (!isWorkspace(payload)) {
				setFeedback({
					kind: "error",
					message: "Nexus received an invalid workspace response. Try again.",
				});
				return;
			}
			setWorkspaceName("");
			setWorkspaceState({ status: "ready", items: [payload] });
			saveSelectedWorkspaceId(payload.id);
			setSelectedWorkspaceId(payload.id);
		} catch {
			setFeedback({
				kind: "error",
				message:
					"Nexus could not reach the API. Check your connection and try again.",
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
						"Nexus could not confirm whether project creation completed. Refresh the list before trying again.",
					);
					void loadProjects();
					return;
				}
				setProjectFeedback(
					response.status === 400
						? "Enter a project name from 1 to 100 characters."
						: "Nexus could not create the project. Try again later.",
				);
				return;
			}

			const payload: unknown = await response.json();
			if (!isProject(payload) || payload.workspaceId !== selectedWorkspaceId) {
				setProjectFeedback(
					"Nexus could not confirm whether project creation completed. Refresh the list before trying again.",
				);
				void loadProjects();
				return;
			}

			setProjectName("");
			setProjectState((current) => ({
				status: "ready",
				items: [...current.items, payload],
			}));
		} catch {
			setProjectFeedback(
				"Nexus could not confirm whether project creation completed. Refresh the list before trying again.",
			);
			void loadProjects();
		} finally {
			setProjectSubmitting(false);
		}
	}

	function changeMode(nextMode: Mode) {
		setMode(nextMode);
		setPassword("");
		setFeedback(null);
	}

	return (
		<main className="flex min-h-screen items-center justify-center bg-slate-950 px-5 py-12 text-slate-50 sm:px-8">
			<section className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-2xl shadow-black/20 sm:p-9">
				<div className="mb-8">
					<p className="text-sm font-semibold uppercase tracking-[0.24em] text-emerald-300">
						Nexus
					</p>
					<h1 className="mt-3 text-3xl font-semibold tracking-tight">
						A clearer space for your work.
					</h1>
					<p className="mt-3 text-sm leading-6 text-slate-300">
						Organize projects and keep track of what needs your attention.
					</p>
				</div>

				{auth.status === "checking" ? (
					<p
						className="rounded-lg bg-slate-800 px-4 py-3 text-sm text-slate-200"
						role="status"
					>
						Checking your session…
					</p>
				) : auth.status === "signed-in" ? (
					<div className="space-y-5">
						<div className="rounded-lg border border-emerald-900 bg-emerald-950/50 p-4">
							<h2 className="font-medium">You are signed in</h2>
							<p className="mt-1 break-all text-sm text-slate-300">
								{auth.user.email}
							</p>
						</div>
						{workspaceState.status === "loading" ? (
							<p className="text-sm text-slate-300" role="status">
								Loading your workspaces…
							</p>
						) : workspaceState.status === "error" ? (
							<div className="space-y-3" role="alert">
								<p className="text-sm text-rose-200">
									Nexus could not load your workspaces. Check your connection
									and try again.
								</p>
								<button
									className="rounded-lg border border-slate-600 px-4 py-2 text-sm"
									onClick={() => void loadWorkspaces()}
									type="button"
								>
									Try again
								</button>
							</div>
						) : workspaceState.status === "needs-creation" ? (
							<form className="space-y-3" onSubmit={createWorkspace}>
								<div>
									<h2 className="font-medium">Create your private workspace</h2>
									<p className="mt-1 text-sm text-slate-300">
										Your workspace is private to your account.
									</p>
								</div>
								<label className="sr-only" htmlFor="workspace-name">
									Workspace name
								</label>
								<input
									className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-3 text-sm"
									id="workspace-name"
									maxLength={100}
									minLength={1}
									onChange={(event) => setWorkspaceName(event.target.value)}
									placeholder="Workspace name"
									required
									value={workspaceName}
								/>
								{feedback?.kind === "error" ? (
									<p className="text-sm text-rose-200" role="alert">
										{feedback.message}
									</p>
								) : null}
								<button
									className="w-full rounded-lg bg-emerald-400 px-4 py-3 text-sm font-semibold text-slate-950 disabled:opacity-60"
									disabled={workspaceSubmitting}
									type="submit"
								>
									{workspaceSubmitting
										? "Creating workspace…"
										: "Create workspace"}
								</button>
							</form>
						) : (
							<div className="space-y-5">
								<div>
									<h2 className="font-medium" id="workspace-heading">
										Your projects
									</h2>
									<label
										className="mb-2 mt-3 block text-sm font-medium"
										htmlFor="workspace-select"
									>
										Workspace
									</label>
									<select
										className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-3 text-sm"
										disabled={projectSubmitting}
										id="workspace-select"
										onChange={(event) => {
											const workspaceId = event.target.value;
											saveSelectedWorkspaceId(workspaceId);
											setSelectedWorkspaceId(workspaceId);
											setProjectName("");
											setProjectFeedback(null);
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
								</div>

								{!selectedWorkspaceId || projectState.status === "idle" ? (
									<p className="text-sm text-slate-300" role="status">
										Choose a workspace to see its projects.
									</p>
								) : projectState.status === "loading" ? (
									<p className="text-sm text-slate-300" role="status">
										Loading projects…
									</p>
								) : projectState.status === "error" ? (
									<div className="space-y-3" role="alert">
										<p className="text-sm text-rose-200">
											Nexus could not load these projects. Check workspace
											access or your connection, then try again.
										</p>
										<button
											className="rounded-lg border border-slate-600 px-4 py-2 text-sm"
											onClick={() => void loadProjects()}
											type="button"
										>
											Try again
										</button>
									</div>
								) : projectState.status === "empty" ? (
									<p className="text-sm text-slate-300" role="status">
										This workspace has no projects yet.
									</p>
								) : (
									<section aria-label="Workspace projects">
										<ul className="space-y-2">
											{projectState.items.map((project) => (
												<li
													className="rounded-lg border border-slate-700 px-4 py-3 text-sm"
													key={project.id}
												>
													{project.name}
												</li>
											))}
										</ul>
									</section>
								)}

								{selectedWorkspaceId ? (
									<form className="space-y-3" onSubmit={createProject}>
										<div>
											<h3 className="font-medium">Create a project</h3>
										</div>
										<label className="sr-only" htmlFor="project-name">
											Project name
										</label>
										<input
											className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-3 text-sm"
											id="project-name"
											maxLength={100}
											minLength={1}
											onChange={(event) => setProjectName(event.target.value)}
											placeholder="Project name"
											required
											value={projectName}
										/>
										{projectFeedback ? (
											<p className="text-sm text-rose-200" role="alert">
												{projectFeedback}
											</p>
										) : null}
										<button
											className="w-full rounded-lg bg-emerald-400 px-4 py-3 text-sm font-semibold text-slate-950 disabled:opacity-60"
											disabled={
												projectSubmitting ||
												projectState.status === "idle" ||
												projectState.status === "loading" ||
												projectState.status === "error"
											}
											type="submit"
										>
											{projectSubmitting
												? "Creating project…"
												: "Create project"}
										</button>
									</form>
								) : null}
							</div>
						)}
						<button
							className="w-full rounded-lg border border-slate-600 px-4 py-3 text-sm font-semibold transition hover:border-slate-400 disabled:cursor-not-allowed disabled:opacity-60"
							disabled={submitting}
							onClick={() => void signOut()}
							type="button"
						>
							{submitting ? "Signing out…" : "Sign out"}
						</button>
					</div>
				) : (
					<>
						<fieldset className="mb-6 rounded-lg bg-slate-800 p-1">
							<legend className="sr-only">Account access</legend>
							<div className="grid grid-cols-2">
								<button
									aria-pressed={mode === "sign-in"}
									className={`rounded-md px-3 py-2 text-sm font-medium transition ${mode === "sign-in" ? "bg-slate-600 text-white" : "text-slate-300 hover:text-white"}`}
									onClick={() => changeMode("sign-in")}
									type="button"
								>
									Sign in
								</button>
								<button
									aria-pressed={mode === "register"}
									className={`rounded-md px-3 py-2 text-sm font-medium transition ${mode === "register" ? "bg-slate-600 text-white" : "text-slate-300 hover:text-white"}`}
									onClick={() => changeMode("register")}
									type="button"
								>
									Create account
								</button>
							</div>
						</fieldset>

						<form className="space-y-4" onSubmit={submitCredentials}>
							<div>
								<label
									className="mb-2 block text-sm font-medium"
									htmlFor="email"
								>
									Email address
								</label>
								<input
									autoComplete="email"
									className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-3 text-sm outline-none transition placeholder:text-slate-500 focus:border-emerald-400 focus:ring-2 focus:ring-emerald-400/20"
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
									className="mb-2 block text-sm font-medium"
									htmlFor="password"
								>
									Password
								</label>
								<input
									autoComplete={
										mode === "register" ? "new-password" : "current-password"
									}
									className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-3 text-sm outline-none transition placeholder:text-slate-500 focus:border-emerald-400 focus:ring-2 focus:ring-emerald-400/20"
									id="password"
									maxLength={128}
									minLength={12}
									onChange={(event) => setPassword(event.target.value)}
									required
									type="password"
									value={password}
								/>
								{mode === "register" ? (
									<p className="mt-2 text-xs leading-5 text-slate-400">
										Use at least 12 characters. The API also limits passwords to
										128 UTF-8 bytes.
									</p>
								) : null}
							</div>

							{feedback ? (
								<p
									className={`rounded-lg px-4 py-3 text-sm ${feedback.kind === "error" ? "border border-rose-900 bg-rose-950/50 text-rose-200" : "border border-emerald-900 bg-emerald-950/50 text-emerald-200"}`}
									role={feedback.kind === "error" ? "alert" : "status"}
								>
									{feedback.message}
								</p>
							) : null}

							<button
								className="w-full rounded-lg bg-emerald-400 px-4 py-3 text-sm font-semibold text-slate-950 transition hover:bg-emerald-300 disabled:cursor-not-allowed disabled:opacity-60"
								disabled={submitting}
								type="submit"
							>
								{submitting
									? mode === "register"
										? "Creating account…"
										: "Signing in…"
									: mode === "register"
										? "Create account"
										: "Sign in"}
							</button>
						</form>
					</>
				)}

				{auth.status === "checking" && feedback ? (
					<p
						className="mt-4 rounded-lg bg-rose-950/50 px-4 py-3 text-sm text-rose-200"
						role="alert"
					>
						{feedback.message}
					</p>
				) : null}
			</section>
		</main>
	);
}
