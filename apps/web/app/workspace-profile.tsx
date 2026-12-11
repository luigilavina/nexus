"use client";

import Image from "next/image";
import {
	useCallback,
	useEffect,
	useRef,
	useState,
	type ChangeEvent,
	type FormEvent,
} from "react";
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
const MAX_PROFILE_PHOTO_BYTES = 2 * 1024 * 1024;
const PROFILE_PHOTO_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

export default function WorkspaceProfile({
	user,
	onUserChange,
	onSessionExpired,
}: WorkspaceProfileProps) {
	const { t } = useLocale();
	const [displayName, setDisplayName] = useState(user.displayName ?? "");
	const [isSaving, setIsSaving] = useState(false);
	const [photoUrl, setPhotoUrl] = useState<string | null>(null);
	const [isPhotoLoading, setIsPhotoLoading] = useState(true);
	const [photoAction, setPhotoAction] = useState<"upload" | "delete" | null>(
		null,
	);
	const [confirmPhotoRemoval, setConfirmPhotoRemoval] = useState(false);
	const [photoFeedback, setPhotoFeedback] = useState<
		{ kind: "error" | "success"; message: string } | undefined
	>();
	const [feedback, setFeedback] = useState<
		{ kind: "error" | "success"; message: string } | undefined
	>();
	const photoObjectUrl = useRef<string | null>(null);
	const photoRequest = useRef<AbortController | null>(null);

	const replacePhotoUrl = useCallback((nextUrl: string | null) => {
		if (photoObjectUrl.current) URL.revokeObjectURL(photoObjectUrl.current);
		photoObjectUrl.current = nextUrl;
		setPhotoUrl(nextUrl);
	}, []);

	const loadProfilePhoto = useCallback(async () => {
		photoRequest.current?.abort();
		const controller = new AbortController();
		photoRequest.current = controller;
		setIsPhotoLoading(true);

		try {
			const response = await fetch(`${API_BASE_URL}/auth/profile/photo`, {
				credentials: "include",
				cache: "no-store",
				signal: controller.signal,
			});
			if (response.status === 401) {
				onSessionExpired();
				return false;
			}
			if (response.status === 404) {
				replacePhotoUrl(null);
				return true;
			}
			if (!response.ok) throw new Error("Profile photo could not be loaded.");

			const image = await response.blob();
			if (!PROFILE_PHOTO_TYPES.has(image.type)) {
				throw new Error("Profile photo response had an unsupported type.");
			}
			replacePhotoUrl(URL.createObjectURL(image));
			return true;
		} catch {
			if (controller.signal.aborted) return false;
			replacePhotoUrl(null);
			setPhotoFeedback({
				kind: "error",
				message: "Nexus could not load your profile photo. Try again later.",
			});
			return false;
		} finally {
			if (!controller.signal.aborted) setIsPhotoLoading(false);
		}
	}, [onSessionExpired, replacePhotoUrl]);

	useEffect(() => {
		void loadProfilePhoto();
		return () => {
			photoRequest.current?.abort();
			if (photoObjectUrl.current) {
				URL.revokeObjectURL(photoObjectUrl.current);
				photoObjectUrl.current = null;
			}
		};
	}, [loadProfilePhoto]);

	async function uploadPhoto(event: ChangeEvent<HTMLInputElement>) {
		const input = event.currentTarget;
		const photo = input.files?.[0];
		input.value = "";
		if (!photo || photoAction) return;

		setPhotoFeedback(undefined);
		if (!PROFILE_PHOTO_TYPES.has(photo.type)) {
			setPhotoFeedback({
				kind: "error",
				message: "Choose a JPEG, PNG, or WebP image.",
			});
			return;
		}
		if (photo.size > MAX_PROFILE_PHOTO_BYTES) {
			setPhotoFeedback({
				kind: "error",
				message: "The photo must be 2 MiB or smaller.",
			});
			return;
		}

		setPhotoAction("upload");
		try {
			const form = new FormData();
			form.append("photo", photo);
			const response = await fetch(`${API_BASE_URL}/auth/profile/photo`, {
				method: "PUT",
				credentials: "include",
				body: form,
			});
			if (response.status === 401) {
				onSessionExpired();
				return;
			}
			if (response.status === 400 || response.status === 413) {
				setPhotoFeedback({
					kind: "error",
					message:
						response.status === 413
							? "The photo must be 2 MiB or smaller."
							: "Choose a valid JPEG, PNG, or WebP image.",
				});
				return;
			}
			if (!response.ok) {
				setPhotoFeedback({
					kind: "error",
					message: "Nexus could not save your profile photo. Try again later.",
				});
				return;
			}

			if (!(await loadProfilePhoto())) {
				setPhotoFeedback({
					kind: "error",
					message:
						"Nexus could not confirm the photo update. Reload your profile before trying again.",
				});
				return;
			}
			setConfirmPhotoRemoval(false);
			setPhotoFeedback({ kind: "success", message: "Profile photo updated." });
		} catch {
			setPhotoFeedback({
				kind: "error",
				message:
					"Nexus could not confirm the photo update. Reload your profile before trying again.",
			});
		} finally {
			setPhotoAction(null);
		}
	}

	async function removePhoto() {
		if (photoAction) return;
		setPhotoAction("delete");
		setPhotoFeedback(undefined);
		try {
			const response = await fetch(`${API_BASE_URL}/auth/profile/photo`, {
				method: "DELETE",
				credentials: "include",
			});
			if (response.status === 401) {
				onSessionExpired();
				return;
			}
			if (!response.ok) {
				setPhotoFeedback({
					kind: "error",
					message: "Nexus could not remove your profile photo. Try again later.",
				});
				return;
			}
			replacePhotoUrl(null);
			setConfirmPhotoRemoval(false);
			setPhotoFeedback({ kind: "success", message: "Profile photo removed." });
		} catch {
			setPhotoFeedback({
				kind: "error",
				message:
					"Nexus could not confirm the photo removal. Reload your profile before trying again.",
			});
		} finally {
			setPhotoAction(null);
		}
	}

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
					<div className="grid size-16 shrink-0 place-items-center overflow-hidden rounded-2xl bg-indigo-100 text-lg font-semibold text-indigo-700">
						{photoUrl ? (
							<Image
								alt={t("Profile photo")}
								className="size-full object-cover"
								data-testid="profile-photo"
								height={64}
								unoptimized
								src={photoUrl}
								width={64}
							/>
						) : (
							<span data-testid="profile-photo-fallback">
								{(user.displayName || user.email)
									.slice(0, 1)
									.toUpperCase()}
							</span>
						)}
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

				<div className="mt-6 rounded-2xl border border-slate-200 bg-slate-50 p-5">
					<h3 className="text-sm font-semibold text-slate-900">
						{t("Profile photo")}
					</h3>
					<p className="mt-1 text-sm text-slate-500">
						{t("Use a JPEG, PNG, or WebP image up to 2 MiB.")}
					</p>
					<label
						className="mt-4 block text-sm font-medium text-slate-800"
						htmlFor="profile-photo-input"
					>
						{t("Choose a profile photo")}
					</label>
					<input
						accept="image/jpeg,image/png,image/webp"
						className="mt-2 block w-full text-sm text-slate-700 file:mr-3 file:rounded-lg file:border-0 file:bg-indigo-600 file:px-4 file:py-2 file:font-semibold file:text-white hover:file:bg-indigo-700 disabled:opacity-60"
						disabled={isPhotoLoading || photoAction !== null}
						id="profile-photo-input"
						onChange={(event) => void uploadPhoto(event)}
						type="file"
					/>
					{isPhotoLoading ? (
						<p className="mt-2 text-xs text-slate-500" role="status">
							{t("Loading profile photo")}
						</p>
					) : null}
					{photoUrl && !confirmPhotoRemoval ? (
						<button
							className="mt-3 rounded-lg border border-rose-200 bg-white px-3 py-2 text-sm font-semibold text-rose-700 transition hover:bg-rose-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-600 disabled:cursor-wait disabled:opacity-60"
							data-testid="profile-photo-remove"
							disabled={photoAction !== null}
							onClick={() => setConfirmPhotoRemoval(true)}
							type="button"
						>
							{t("Remove photo")}
						</button>
					) : null}
					{confirmPhotoRemoval ? (
						<fieldset
							aria-label={t("Confirm profile photo removal")}
							className="mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4"
						>
							<legend className="sr-only">
								{t("Confirm profile photo removal")}
							</legend>
							<p className="mr-auto text-sm text-rose-800">
								{t("Remove this photo from your profile?")}
							</p>
							<button
								className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
								disabled={photoAction !== null}
								onClick={() => setConfirmPhotoRemoval(false)}
								type="button"
							>
								{t("Cancel")}
							</button>
							<button
								className="rounded-lg bg-rose-600 px-3 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:cursor-wait disabled:opacity-60"
								disabled={photoAction !== null}
								onClick={() => void removePhoto()}
								type="button"
							>
								{photoAction === "delete" ? t("Removing photo") : t("Remove photo")}
							</button>
						</fieldset>
					) : null}
					{photoFeedback ? (
						<p
							className={`mt-4 rounded-xl border px-4 py-3 text-sm ${photoFeedback.kind === "error" ? "border-rose-200 bg-rose-50 text-rose-800" : "border-emerald-200 bg-emerald-50 text-emerald-800"}`}
							role={photoFeedback.kind === "error" ? "alert" : "status"}
						>
							{t(photoFeedback.message)}
						</p>
					) : null}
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
