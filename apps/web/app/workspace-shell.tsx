"use client";

import { type ReactNode, useState } from "react";
import { useLocale } from "./locale";
import { useTheme } from "./theme";

export type WorkspaceView =
	| "home"
	| "projects"
	| "calendar"
	| "tables"
	| "finance"
	| "assistant"
	| "profile";

interface WorkspaceShellProps {
	activeView: WorkspaceView;
	onViewChange: (view: WorkspaceView) => void;
	userEmail: string;
	userDisplayName: string | null;
	isSigningOut: boolean;
	onSignOut: () => void;
	children: ReactNode;
	workspaceControl?: ReactNode;
}

const navigation: { id: WorkspaceView; label: string; icon: string }[] = [
	{ id: "home", label: "Home", icon: "home" },
	{ id: "projects", label: "Projects", icon: "projects" },
	{ id: "calendar", label: "Calendar", icon: "calendar" },
	{ id: "tables", label: "Smart tables", icon: "tables" },
	{ id: "finance", label: "Finance", icon: "finance" },
	{ id: "assistant", label: "Assistant", icon: "conversations" },
	{ id: "profile", label: "Profile", icon: "profile" },
];

export function WorkspaceIcon({ name }: { name: string }) {
	const paths: Record<string, ReactNode> = {
		home: (
			<path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z" />
		),
		projects: (
			<>
				<rect x="3" y="4" width="18" height="16" rx="2" />
				<path d="M8 9h8M8 13h5" />
			</>
		),
		calendar: (
			<>
				<rect x="3" y="5" width="18" height="16" rx="2" />
				<path d="M16 3v4M8 3v4M3 10h18" />
			</>
		),
		tables: (
			<>
				<rect x="3" y="4" width="18" height="16" rx="2" />
				<path d="M3 10h18M9 10v10M15 10v10" />
			</>
		),
		finance: (
			<>
				<rect x="3" y="5" width="18" height="14" rx="2" />
				<path d="M7 10h10M7 14h4" />
			</>
		),
		conversations: (
			<>
				<path d="M20 11.5a7.5 7.5 0 0 1-7.5 7.5H5l1.6-2.8A7.5 7.5 0 1 1 20 11.5Z" />
				<path d="M8 11h8M8 14h5" />
			</>
		),
		profile: (
			<>
				<circle cx="12" cy="8" r="4" />
				<path d="M5 21v-2a7 7 0 0 1 14 0v2" />
			</>
		),
		sidebar: (
			<>
				<rect x="3" y="4" width="18" height="16" rx="2" />
				<path d="M9 4v16" />
			</>
		),
	};
	return (
		<svg
			aria-hidden="true"
			className="h-5 w-5 shrink-0"
			fill="none"
			stroke="currentColor"
			strokeLinecap="round"
			strokeLinejoin="round"
			strokeWidth="1.7"
			viewBox="0 0 24 24"
		>
			{paths[name] ?? <circle cx="12" cy="12" r="8" />}
		</svg>
	);
}

export function LanguageControl({
	appearance = "sidebar",
}: {
	appearance?: "sidebar" | "surface";
}) {
	const { locale, setLocale, t } = useLocale();
	const activeClass = "bg-white text-slate-900";
	const inactiveClass =
		appearance === "surface"
			? "text-slate-600 hover:text-slate-900"
			: "text-slate-300 hover:text-white";
	return (
		<fieldset className="inline-flex rounded-xl border border-white/10 bg-white/5 p-1">
			<legend className="sr-only">{t("Language")}</legend>
			<button
				aria-pressed={locale === "pt-BR"}
				className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${locale === "pt-BR" ? activeClass : inactiveClass}`}
				onClick={() => setLocale("pt-BR")}
				type="button"
			>
				PT
			</button>
			<button
				aria-pressed={locale === "en"}
				className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${locale === "en" ? activeClass : inactiveClass}`}
				onClick={() => setLocale("en")}
				type="button"
			>
				EN
			</button>
		</fieldset>
	);
}

function ThemeControl() {
	const { ready, theme, toggleTheme } = useTheme();
	const { t } = useLocale();
	const label = ready
		? t(theme === "dark" ? "Switch to light theme" : "Switch to dark theme")
		: t("Theme");

	return (
		<button
			aria-label={label}
			aria-pressed={ready ? theme === "dark" : undefined}
			className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-xs font-semibold text-slate-200 transition hover:bg-white/10 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-300 disabled:cursor-wait disabled:opacity-60"
			data-testid="theme-toggle"
			disabled={!ready}
			onClick={toggleTheme}
			type="button"
		>
			<svg
				aria-hidden="true"
				className="size-4"
				fill="none"
				stroke="currentColor"
				strokeLinecap="round"
				strokeLinejoin="round"
				strokeWidth="1.7"
				viewBox="0 0 24 24"
			>
				{theme === "dark" ? (
					<>
						<circle cx="12" cy="12" r="4" />
						<path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42" />
					</>
				) : (
					<path d="M20.5 15.5A8.5 8.5 0 0 1 8.5 3.5 8.5 8.5 0 1 0 20.5 15.5Z" />
				)}
			</svg>
			<span>
				{ready
					? t(theme === "dark" ? "Dark theme" : "Light theme")
					: t("Theme")}
			</span>
		</button>
	);
}

export default function WorkspaceShell({
	activeView,
	onViewChange,
	userEmail,
	userDisplayName,
	isSigningOut,
	onSignOut,
	children,
	workspaceControl,
}: WorkspaceShellProps) {
	const { t } = useLocale();
	const [mobileNavigationOpen, setMobileNavigationOpen] = useState(false);
	const [desktopNavigationVisible, setDesktopNavigationVisible] =
		useState(true);
	const activeTitle = t(
		navigation.find((item) => item.id === activeView)?.label ?? "Home",
	);

	function navigate(view: WorkspaceView) {
		onViewChange(view);
		setMobileNavigationOpen(false);
	}

	return (
		<div className="workspace-canvas fixed inset-0 isolate overflow-hidden text-slate-900">
			{mobileNavigationOpen ? (
				<button
					aria-label={t("Close navigation")}
					className="fixed inset-0 z-40 cursor-default bg-slate-950/45 backdrop-blur-[2px] lg:hidden"
					onClick={() => setMobileNavigationOpen(false)}
					type="button"
				/>
			) : null}

			<div className="flex h-full w-full">
				<div
					aria-hidden="true"
					className={`hidden h-full shrink-0 transition-[width] duration-200 lg:block ${desktopNavigationVisible ? "w-[286px]" : "w-0"}`}
				/>
				<main
					className="workspace-content h-full min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain px-4 pb-10 pt-4 sm:px-8 sm:pt-7 xl:px-12"
					id="workspace-content"
					key={activeView}
				>
					<header
						className={`mb-5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-slate-200 pb-4 ${desktopNavigationVisible ? "mx-auto max-w-[1440px]" : ""}`}
					>
						<div className="flex min-w-0 items-center gap-3">
							<button
								aria-controls="workspace-sidebar"
								aria-expanded={mobileNavigationOpen}
								aria-label={t("Open navigation")}
								className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-slate-200 bg-white text-slate-700 shadow-sm transition hover:border-slate-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-500 lg:hidden"
								onClick={() => setMobileNavigationOpen(true)}
								type="button"
							>
								<span aria-hidden="true" className="text-xl leading-none">
									☰
								</span>
							</button>
							{!desktopNavigationVisible ? (
								<button
									aria-controls="workspace-sidebar"
									aria-expanded="false"
									aria-label={t("Show sidebar")}
									title={t("Show sidebar")}
									className="hidden h-10 w-10 shrink-0 place-items-center rounded-xl border border-slate-200 bg-white text-slate-700 shadow-sm transition hover:border-slate-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-500 lg:-ml-4 lg:grid xl:-ml-8"
									onClick={() => setDesktopNavigationVisible(true)}
									type="button"
								>
									<WorkspaceIcon name="sidebar" />
								</button>
							) : null}
							<div className="min-w-0">
								<h1 className="truncate text-lg font-semibold tracking-tight text-slate-900 sm:text-xl">
									{activeTitle}
								</h1>
							</div>
						</div>
						{workspaceControl}
					</header>
					{children}
				</main>

				<aside
					id="workspace-sidebar"
					aria-label={t("Main navigation")}
					className={`fixed inset-y-0 left-0 z-50 flex w-[286px] max-w-full shrink-0 flex-col overflow-y-auto overscroll-contain border-r border-white/10 bg-[#171a2c] px-4 py-5 text-slate-100 shadow-2xl shadow-slate-950/15 transition-transform duration-200 lg:shadow-none ${desktopNavigationVisible ? "lg:flex" : "lg:hidden"} ${mobileNavigationOpen ? "visible translate-x-0" : "invisible -translate-x-full lg:visible lg:translate-x-0"}`}
				>
					<div className="flex items-center justify-between px-2">
						<div className="flex items-center gap-3">
							<div className="grid h-10 w-10 place-items-center rounded-2xl bg-indigo-600 text-sm font-black text-white shadow-lg shadow-indigo-950/30">
								N
							</div>
							<div>
								<p className="font-semibold tracking-tight text-white">Nexus</p>
								<p className="text-[11px] text-slate-400">{t("Workspace")}</p>
							</div>
						</div>
						<button
							aria-controls="workspace-sidebar"
							aria-expanded="true"
							aria-label={t("Hide sidebar")}
							title={t("Hide sidebar")}
							className="hidden h-9 w-9 place-items-center rounded-lg border border-white/20 bg-white/5 text-slate-100 transition hover:bg-white/15 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-300 lg:grid"
							onClick={() => setDesktopNavigationVisible(false)}
							type="button"
						>
							<WorkspaceIcon name="sidebar" />
						</button>
						<button
							aria-label={t("Close navigation")}
							className="rounded-lg p-2 text-slate-400 hover:bg-white/10 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-300 lg:hidden"
							onClick={() => setMobileNavigationOpen(false)}
							type="button"
						>
							<span aria-hidden="true">×</span>
						</button>
					</div>

					<div className="mt-9 px-2 text-[10px] font-bold uppercase tracking-[0.2em] text-slate-500">
						{t("Workspace modules")}
					</div>
					<nav aria-label={t("Workspace modules")} className="mt-3 space-y-1">
						{navigation.map((item) => (
							<button
								aria-current={activeView === item.id ? "page" : undefined}
								className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-300 ${activeView === item.id ? "bg-indigo-400/20 text-white ring-1 ring-inset ring-indigo-300/25" : "text-slate-300 hover:bg-white/5 hover:text-white"}`}
								data-workspace-view={item.id}
								key={item.id}
								onClick={() => navigate(item.id)}
								type="button"
							>
								<WorkspaceIcon name={item.icon} />
								<span>{t(item.label)}</span>
								{activeView === item.id ? (
									<span
										aria-hidden="true"
										className="ml-auto h-1.5 w-1.5 rounded-full bg-indigo-300"
									/>
								) : null}
							</button>
						))}
					</nav>

					<div className="mb-6 mt-6 border-t border-white/10 px-3 pt-4">
						<p className="text-xs font-semibold text-slate-300">
							{t("Conversations")}
						</p>
						<p className="mt-1 text-xs text-slate-400">
							{t("No conversations yet")}
						</p>
					</div>
					<div className="mt-auto border-t border-white/10 pt-5">
						<div className="flex items-center justify-between gap-2 px-1">
							<span className="px-2 text-[10px] font-bold uppercase tracking-[0.2em] text-slate-500">
								{t("Language")}
							</span>
							<LanguageControl />
						</div>
						<div className="mt-3 flex items-center justify-between gap-2 px-1">
							<span className="px-2 text-[10px] font-bold uppercase tracking-[0.2em] text-slate-500">
								{t("Theme")}
							</span>
							<ThemeControl />
						</div>
						<div className="mt-4 flex min-w-0 items-center gap-3 rounded-xl bg-white/5 px-3 py-3">
							<div className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-indigo-400/20 text-xs font-bold text-indigo-200">
								{(userDisplayName || userEmail).slice(0, 1).toUpperCase()}
							</div>
							<div className="min-w-0 flex-1">
								<p className="truncate text-xs font-medium text-white">
									{userDisplayName || userEmail}
								</p>
								{userDisplayName ? (
									<p className="truncate text-[11px] text-slate-400">
										{userEmail}
									</p>
								) : null}
								<button
									className="mt-1 text-xs text-slate-400 transition hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-300"
									disabled={isSigningOut}
									onClick={onSignOut}
									type="button"
								>
									{isSigningOut ? t("Signing out…") : t("Sign out")}
								</button>
							</div>
						</div>
					</div>
				</aside>
			</div>
		</div>
	);
}
