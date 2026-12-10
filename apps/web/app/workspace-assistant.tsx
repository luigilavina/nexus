"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useLocale } from "./locale";
import { parseWorkspaceAssistantSummary } from "./workspace-assistant-response";
import type { WorkspaceAssistantSummary } from "./workspace-assistant-response";

interface WorkspaceAssistantProps {
	workspaceId: string;
	onSessionExpired: () => void;
}

type AssistantState =
	| { status: "loading" }
	| { status: "error" }
	| { status: "ready" | "empty"; data: WorkspaceAssistantSummary };

const API_BASE_URL = (
	process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001"
).replace(/\/+$/, "");

export default function WorkspaceAssistant({
	workspaceId,
	onSessionExpired,
}: WorkspaceAssistantProps) {
	const { locale, t } = useLocale();
	const [state, setState] = useState<AssistantState>({ status: "loading" });
	const requestId = useRef(0);

	const loadSummary = useCallback(async () => {
		const currentRequestId = ++requestId.current;
		setState({ status: "loading" });

		try {
			const response = await fetch(
				`${API_BASE_URL}/workspaces/${workspaceId}/assistant/summary`,
				{
					method: "POST",
					credentials: "include",
					cache: "no-store",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({ locale }),
				},
			);

			if (currentRequestId !== requestId.current) return;
			if (response.status === 401) {
				onSessionExpired();
				return;
			}
			if (!response.ok) {
				setState({ status: "error" });
				return;
			}

			const payload: unknown = await response.json();
			if (currentRequestId !== requestId.current) return;
			const data = parseWorkspaceAssistantSummary(payload);
			if (!data) {
				setState({ status: "error" });
				return;
			}

			setState({ status: data.taskCount === 0 ? "empty" : "ready", data });
		} catch {
			if (currentRequestId === requestId.current) {
				setState({ status: "error" });
			}
		}
	}, [locale, onSessionExpired, workspaceId]);

	useEffect(() => {
		void loadSummary();
		return () => {
			requestId.current += 1;
		};
	}, [loadSummary]);

	return (
		<div className="space-y-6">
			<header className="flex flex-wrap items-start justify-between gap-4">
				<div>
					<p className="text-xs font-semibold uppercase tracking-[0.16em] text-indigo-600">
						{t("Workspace assistant")}
					</p>
					<h2 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">
						{t("Read-only summary")}
					</h2>
					<p className="mt-2 text-sm text-slate-500">
						{t("A read-only snapshot of the selected workspace's tasks.")}
					</p>
				</div>
				{state.status === "error" ? null : (
					<button
						className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-500 disabled:cursor-wait disabled:opacity-60"
						disabled={state.status === "loading"}
						onClick={() => void loadSummary()}
						type="button"
					>
						{state.status === "loading"
							? t("Updating summary…")
							: t("Refresh summary")}
					</button>
				)}
			</header>

			{state.status === "loading" ? (
				<section
					className="rounded-3xl border border-slate-200 bg-white p-8 text-sm text-slate-500 shadow-sm"
					role="status"
					aria-live="polite"
				>
					{t("Loading assistant summary…")}
				</section>
			) : state.status === "error" ? (
				<section
					className="rounded-3xl border border-rose-200 bg-white p-7 shadow-sm"
					role="alert"
				>
					<p className="text-sm text-rose-700">
						{t("Nexus could not load the assistant summary. Try again.")}
					</p>
					<button
						className="mt-4 rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-500"
						onClick={() => void loadSummary()}
						type="button"
					>
						{t("Try again")}
					</button>
				</section>
			) : (
				<>
					<section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
						<p className="text-xs font-semibold uppercase tracking-[0.16em] text-indigo-600">
							{t("Workspace summary")}
						</p>
						<p className="mt-3 text-base leading-7 text-slate-800">
							{state.data.summary}
						</p>
						{state.status === "empty" ? (
							<p className="mt-4 rounded-2xl bg-indigo-50 px-4 py-3 text-sm text-indigo-800">
								{t("The selected workspace has no tasks yet.")}
							</p>
						) : null}
						<p className="mt-4 text-xs text-slate-400">
							{t("This summary is advisory and does not change your tasks.")}
						</p>
					</section>

					<section
						aria-labelledby="assistant-suggestions-title"
						className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8"
					>
						<h3
							className="text-lg font-semibold text-slate-900"
							id="assistant-suggestions-title"
						>
							{t("Suggested tasks")}
						</h3>
						{state.data.suggestions.length === 0 ? (
							<p className="mt-3 text-sm text-slate-500" role="status">
								{t(
									"No suggestions are available for this workspace right now.",
								)}
							</p>
						) : (
							<ul className="mt-4 space-y-3">
								{state.data.suggestions.map((suggestion) => (
									<li
										className="rounded-2xl border border-slate-200 bg-slate-50 p-4"
										key={suggestion.taskId}
									>
										<h4 className="font-semibold text-slate-900">
											{suggestion.title}
										</h4>
										<p className="mt-1 text-sm leading-6 text-slate-600">
											{suggestion.reason}
										</p>
									</li>
								))}
							</ul>
						)}
					</section>
				</>
			)}
		</div>
	);
}
