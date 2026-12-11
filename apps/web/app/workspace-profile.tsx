"use client";

import { useState, type FormEvent } from "react";
import { useLocale } from "./locale";

interface ProfileUser {
	id: string;
	email: string;
	displayName: string | null;
}

interface WorkspaceProfileProps {
	user: ProfileUser;
	onUserChange: (user: ProfileUser) => void;
	onSessionExpired: () => void;
}

const API_BASE_URL = (
	process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001"
).replace(/\/+$/, "");

export default function WorkspaceProfile({
	user,
	onUserChange,
	onSessionExpired,
}: WorkspaceProfileProps) {
	const { t } = useLocale();
	const [displayName, setDisplayName] = useState(user.displayName ?? "");
	const [isSaving, setIsSaving] = useState(false);
	const [feedback, setFeedback] = useState<
		{ kind: "error" | "success"; message: string } | undefined
	>();

	async function saveProfile(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (isSaving) return;

		setIsSaving(true);
		setFeedback(undefined);
		try {
			const response = await fetch(`${API_BASE_URL}/auth/profile`, {
				method: "PATCH",
				credentials: "include",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({ displayName: displayName.trim() || null }),
			});

			if (response.status === 401) {
				onSessionExpired();
				return;
			}
			if (response.status === 400) {
				setFeedback({
					kind: "error",
					message: "Enter a name from 1 to 80 characters.",
				});
				return;
			}
			if (!response.ok) {
				setFeedback({
					kind: "error",
					message: "Nexus could not save your profile. Try again later.",
				});
				return;
			}

			const payload: unknown = await response.json();
			if (
				typeof payload !== "object" ||
				payload === null ||
				!("id" in payload) ||
				payload.id !== user.id ||
				!("email" in payload) ||
				payload.email !== user.email ||
				!("displayName" in payload) ||
				(payload.displayName !== null &&
					typeof payload.displayName !== "string")
			) {
				setFeedback({
					kind: "error",
					message:
						"Nexus could not confirm the profile update. Reload your profile before trying again.",
				});
				return;
			}

			onUserChange({
				id: user.id,
				email: user.email,
				displayName: payload.displayName,
			});
			setDisplayName(payload.displayName ?? "");
			setFeedback({ kind: "success", message: "Profile updated." });
		} catch {
			setFeedback({
				kind: "error",
				message:
					"Nexus could not confirm the profile update. Reload your profile before trying again.",
			});
		} finally {
			setIsSaving(false);
		}
	}

	return (
		<div className="mx-auto max-w-3xl space-y-6">
			<section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
				<div className="flex items-center gap-4">
					<div className="grid size-14 shrink-0 place-items-center rounded-2xl bg-indigo-100 text-lg font-semibold text-indigo-700">
						{(user.displayName || user.email).slice(0, 1).toUpperCase()}
					</div>
					<div className="min-w-0">
						<h2 className="text-xl font-semibold tracking-tight text-slate-900">
							{t("Your profile")}
						</h2>
						<p className="mt-1 truncate text-sm text-slate-500">
							{user.displayName || user.email}
						</p>
					</div>
				</div>

				<form className="mt-8 space-y-5" onSubmit={saveProfile}>
					<div>
						<label
							className="block text-sm font-medium text-slate-800"
							htmlFor="profile-display-name"
						>
							{t("Display name")}
						</label>
						<p className="mt-1 text-sm text-slate-500">
							{t("This name appears in your workspace.")}
						</p>
						<input
							autoComplete="name"
							className="mt-3 w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-indigo-400 focus:ring-4 focus:ring-indigo-100"
							id="profile-display-name"
							maxLength={80}
							onChange={(event) => setDisplayName(event.target.value)}
							placeholder={t("Enter your name")}
							value={displayName}
						/>
						<p className="mt-2 text-xs text-slate-500">
							{t("Leave blank to use your email address.")}
						</p>
					</div>

					<div>
						<span className="block text-sm font-medium text-slate-800">
							{t("Email address")}
						</span>
						<p className="mt-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600">
							{user.email}
						</p>
					</div>

					{feedback ? (
						<p
							className={`rounded-xl border px-4 py-3 text-sm ${feedback.kind === "error" ? "border-rose-200 bg-rose-50 text-rose-800" : "border-emerald-200 bg-emerald-50 text-emerald-800"}`}
							role={feedback.kind === "error" ? "alert" : "status"}
						>
							{t(feedback.message)}
						</p>
					) : null}

					<button
						className="rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:cursor-wait disabled:opacity-60"
						disabled={isSaving}
						type="submit"
					>
						{isSaving ? t("Saving…") : t("Save changes")}
					</button>
				</form>
			</section>
		</div>
	);
}
