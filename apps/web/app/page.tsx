"use client";

import { useEffect, useState, type FormEvent } from "react";

interface PublicUser {
	id: string;
	email: string;
}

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

function isPublicUser(value: unknown): value is PublicUser {
	if (typeof value !== "object" || value === null) {
		return false;
	}

	const user = value as Record<string, unknown>;
	return typeof user.id === "string" && typeof user.email === "string";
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
