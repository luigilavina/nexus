"use client";

import { type ChangeEvent, type FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocale } from "./locale";
import DeleteAction from "./delete-action";
import {
	amountCentsToDraft,
	formatAmountDraft,
	formatFinanceDate,
	formatFinanceMonth,
	getLocalMonthKey,
	isFinanceDate,
	normalizeAmountDraft,
	parseAmountToCents,
	shiftMonth,
} from "./workspace-finance-format";

type TransactionType = "INCOME" | "EXPENSE";
type TransactionFilter = "ALL" | TransactionType;
type LoadState = "loading" | "ready" | "error";

type FinanceTransaction = {
	id: string;
	workspaceId: string;
	type: TransactionType;
	amountCents: number;
	category: string;
	transactionDate: string;
	description: string | null;
	createdAt: string;
	updatedAt: string;
};

type Draft = {
	type: TransactionType;
	amount: string;
	category: string;
	transactionDate: string;
	description: string;
};

type Feedback = { kind: "error" | "success"; message: string };

type Props = {
	workspaceId: string;
	onSessionExpired: () => void;
};

const API_BASE_URL = (
	process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001"
).replace(/\/+$/, "");

function localTodayKey(): string {
	const now = new Date();
	return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

function isFinanceTransaction(
	value: unknown,
	workspaceId: string,
): value is FinanceTransaction {
	if (typeof value !== "object" || value === null) return false;
	const item = value as Record<string, unknown>;
	return (
		typeof item.id === "string" &&
		item.workspaceId === workspaceId &&
		(item.type === "INCOME" || item.type === "EXPENSE") &&
		typeof item.amountCents === "number" &&
		Number.isSafeInteger(item.amountCents) &&
		item.amountCents > 0 &&
		typeof item.category === "string" &&
		isFinanceDate(item.transactionDate) &&
		(item.description === null || typeof item.description === "string") &&
		typeof item.createdAt === "string" &&
		typeof item.updatedAt === "string"
	);
}

function emptyDraft(): Draft {
	return {
		type: "EXPENSE",
		amount: "",
		category: "",
		transactionDate: localTodayKey(),
		description: "",
	};
}

function sortTransactions(items: FinanceTransaction[]): FinanceTransaction[] {
	return [...items].sort(
		(left, right) =>
		right.transactionDate.localeCompare(left.transactionDate) ||
		right.createdAt.localeCompare(left.createdAt) ||
		left.id.localeCompare(right.id),
	);
}

export default function WorkspaceFinance({
	workspaceId,
	onSessionExpired,
}: Props) {
	const { locale, t } = useLocale();
	const [transactions, setTransactions] = useState<FinanceTransaction[]>([]);
	const [loadState, setLoadState] = useState<LoadState>("loading");
	const [feedback, setFeedback] = useState<Feedback | null>(null);
	const [month, setMonth] = useState(() => getLocalMonthKey());
	const [filter, setFilter] = useState<TransactionFilter>("ALL");
	const [formOpen, setFormOpen] = useState(false);
	const [editingId, setEditingId] = useState<string | null>(null);
	const [draft, setDraft] = useState<Draft>(() => emptyDraft());
	const [saving, setSaving] = useState(false);
	const [deletingId, setDeletingId] = useState<string | null>(null);
	const requestId = useRef(0);
	const currencyFormatter = useMemo(
		() => new Intl.NumberFormat(locale, { style: "currency", currency: "BRL" }),
		[locale],
	);

	const loadTransactions = useCallback(async () => {
		const currentRequestId = ++requestId.current;
		setLoadState("loading");
		try {
			const response = await fetch(
				`${API_BASE_URL}/workspaces/${workspaceId}/finance/transactions`,
				{ credentials: "include", cache: "no-store" },
			);
			if (currentRequestId !== requestId.current) return false;
			if (response.status === 401) {
				onSessionExpired();
				return false;
			}
			if (!response.ok) throw new Error("Finance records could not be loaded.");
			const payload: unknown = await response.json();
			if (
				!Array.isArray(payload) ||
				!payload.every((item) => isFinanceTransaction(item, workspaceId))
			) {
				throw new Error("Finance response was invalid.");
			}
			if (currentRequestId !== requestId.current) return false;
			setTransactions(sortTransactions(payload));
			setLoadState("ready");
			return true;
		} catch {
			if (currentRequestId === requestId.current) setLoadState("error");
			return false;
		}
	}, [onSessionExpired, workspaceId]);

	useEffect(() => {
		void loadTransactions();
		return () => {
			requestId.current += 1;
		};
	}, [loadTransactions]);

	const monthlyTransactions = transactions.filter((item) =>
		item.transactionDate.startsWith(month),
	);
	const totals = monthlyTransactions.reduce(
		(current, item) => {
			if (item.type === "INCOME") current.income += item.amountCents;
			else current.expenses += item.amountCents;
			return current;
		},
		{ income: 0, expenses: 0 },
	);
	const balance = totals.income - totals.expenses;
	const visibleTransactions = monthlyTransactions.filter(
		(item) => filter === "ALL" || item.type === filter,
	);

	function openNewForm(type: TransactionType = "EXPENSE") {
		setEditingId(null);
		setDraft({ ...emptyDraft(), type });
		setFeedback(null);
		setFormOpen(true);
	}

	function openEditForm(item: FinanceTransaction) {
		setEditingId(item.id);
		setDraft({
			type: item.type,
			amount: amountCentsToDraft(item.amountCents),
			category: item.category,
			transactionDate: item.transactionDate,
			description: item.description ?? "",
		});
		setFeedback(null);
		setFormOpen(true);
	}

	function changeAmount(event: ChangeEvent<HTMLInputElement>) {
		const field = event.currentTarget;
		const value = field.value;
		const caret = field.selectionStart ?? value.length;
		const group = locale === "pt-BR" ? "." : ",";
		const inputType =
			event.nativeEvent instanceof InputEvent ? event.nativeEvent.inputType : "";
		// Editing a digit can leave the previous grouping temporarily out of place.
		const editableValue =
			inputType === "insertFromPaste" || inputType === "insertFromDrop"
				? value
				: value.replaceAll(group, "");
		const amount = normalizeAmountDraft(editableValue, locale);
		if (amount === null) return;

		const display = formatAmountDraft(amount, locale);
		if (display !== value) {
			const rawPosition = value.slice(0, caret).replaceAll(group, "").length;
			let position = 0;
			let characters = 0;
			while (position < display.length && characters < rawPosition) {
				if (display[position] !== group) characters++;
				position++;
			}
			if (
				inputType === "deleteContentForward" &&
				amount === draft.amount &&
				display[position] === group
			) {
				position++;
			}
			field.value = display;
			field.setSelectionRange(position, position);
		}
		setDraft((current) => ({ ...current, amount }));
	}

	async function saveTransaction(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		const amountCents = parseAmountToCents(draft.amount, "en");
		const category = draft.category.trim();
		const description = draft.description.trim();
		if (
			amountCents === null ||
			category.length < 1 ||
			category.length > 50 ||
			!isFinanceDate(draft.transactionDate) ||
			description.length > 500
		) {
			setFeedback({
				kind: "error",
				message: "Check the amount, category, and date, then try again.",
			});
			return;
		}

		const body = {
			type: draft.type,
			amountCents,
			category,
			transactionDate: draft.transactionDate,
			description: description || null,
		};
		const path = editingId
			? `${API_BASE_URL}/workspaces/${workspaceId}/finance/transactions/${editingId}`
			: `${API_BASE_URL}/workspaces/${workspaceId}/finance/transactions`;
		setSaving(true);
		setFeedback(null);
		let responseReceived = false;
		let outcomeMayBeUncertain = false;
		try {
			const response = await fetch(path, {
				method: editingId ? "PATCH" : "POST",
				credentials: "include",
				headers: { "content-type": "application/json" },
				body: JSON.stringify(body),
			});
			responseReceived = true;
			if (response.status === 401) {
				onSessionExpired();
				return;
			}
			if (!response.ok) {
				outcomeMayBeUncertain = response.status >= 500;
				throw new Error("Finance record could not be saved.");
			}
			outcomeMayBeUncertain = true;
			const payload: unknown = await response.json();
			if (!isFinanceTransaction(payload, workspaceId)) {
				throw new Error("Finance response was invalid.");
			}
			outcomeMayBeUncertain = false;
			setTransactions((current) =>
				sortTransactions([
					...current.filter((item) => item.id !== payload.id),
					payload,
				]),
			);
			setMonth(payload.transactionDate.slice(0, 7));
			setFormOpen(false);
			setFeedback({
				kind: "success",
				message: editingId ? "Transaction updated." : "Transaction saved.",
			});
		} catch {
			if (!responseReceived || outcomeMayBeUncertain) await loadTransactions();
			setFeedback({
				kind: "error",
				message: !responseReceived || outcomeMayBeUncertain
					? "Nexus could not confirm whether this transaction was saved. Refresh the list before trying again."
					: "Nexus could not save this transaction. Check the fields and try again.",
			});
		} finally {
			setSaving(false);
		}
	}

	async function deleteTransaction(item: FinanceTransaction) {
		setDeletingId(item.id);
		setFeedback(null);
		let responseReceived = false;
		let outcomeMayBeUncertain = false;
		try {
			const response = await fetch(
				`${API_BASE_URL}/workspaces/${workspaceId}/finance/transactions/${item.id}`,
				{ method: "DELETE", credentials: "include" },
			);
			responseReceived = true;
			if (response.status === 401) {
				onSessionExpired();
				return;
			}
			if (!response.ok) {
				outcomeMayBeUncertain = response.status >= 500;
				throw new Error("Finance record could not be deleted.");
			}
			setTransactions((current) => current.filter(({ id }) => id !== item.id));
			setFeedback({ kind: "success", message: "Transaction deleted." });
		} catch {
			if (!responseReceived || outcomeMayBeUncertain) await loadTransactions();
			setFeedback({
				kind: "error",
				message: !responseReceived || outcomeMayBeUncertain
					? "Nexus could not confirm whether this transaction was deleted. Refresh the list before trying again."
					: "Nexus could not delete this transaction. Refresh the list and try again.",
			});
		} finally {
			setDeletingId(null);
		}
	}

	const filterOptions: { id: TransactionFilter; label: string }[] = [
		{ id: "ALL", label: "All transactions" },
		{ id: "INCOME", label: "Income" },
		{ id: "EXPENSE", label: "Expenses" },
	];

	return (
		<div className="mx-auto max-w-6xl space-y-5 sm:space-y-6">
			<section className="relative isolate overflow-hidden rounded-3xl bg-gradient-to-br from-indigo-700 via-indigo-600 to-violet-600 px-5 py-6 text-white shadow-xl shadow-indigo-200/60 sm:px-8 sm:py-8">
				<div
					aria-hidden="true"
					className="pointer-events-none absolute -right-12 -top-24 -z-10 size-72 rounded-full border-[32px] border-white/10"
				/>
				<div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
					<div className="max-w-2xl">
						<p className="text-xs font-bold uppercase tracking-[0.2em] text-indigo-100">
							{t("Financial overview")}
						</p>
						<h2 className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">
							{t("A clearer view of your money.")}
						</h2>
						<p className="mt-2 max-w-xl text-sm leading-6 text-indigo-100">
							{t("Track income and expenses in one place.")}
						</p>
					</div>
					<button
						data-testid="finance-new-transaction"
						className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-indigo-700 shadow-sm transition hover:bg-indigo-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
						onClick={() => openNewForm()}
						type="button"
					>
						<span aria-hidden="true" className="text-lg leading-none">+</span>
						{t("New transaction")}
					</button>
				</div>
			</section>

			<div className="grid gap-3 sm:grid-cols-3 sm:gap-4">
				<SummaryCard
					label="Income this month"
					value={currencyFormatter.format(totals.income / 100)}
					accent="emerald"
					testId="finance-income-total"
				/>
				<SummaryCard
					label="Expenses this month"
					value={currencyFormatter.format(totals.expenses / 100)}
					accent="rose"
					testId="finance-expenses-total"
				/>
				<SummaryCard
					label="Balance"
					value={currencyFormatter.format(balance / 100)}
					accent={balance < 0 ? "rose" : "indigo"}
					testId="finance-balance-total"
				/>
			</div>

			{feedback ? (
				<p
					className={`rounded-xl border px-4 py-3 text-sm ${feedback.kind === "error" ? "border-rose-200 bg-rose-50 text-rose-800" : "border-emerald-200 bg-emerald-50 text-emerald-800"}`}
					role={feedback.kind === "error" ? "alert" : "status"}
				>
					{t(feedback.message)}
				</p>
			) : null}

			{formOpen ? (
				<section
					aria-labelledby="finance-form-title"
					className="rounded-2xl border border-indigo-100 bg-white p-4 shadow-sm sm:p-6"
				>
					<div className="mb-5 flex items-start justify-between gap-3">
						<div>
							<p className="text-xs font-semibold uppercase tracking-wider text-indigo-600">
								{t(editingId ? "Edit transaction" : "New transaction")}
							</p>
							<h3 className="mt-1 text-lg font-semibold text-slate-900" id="finance-form-title">
								{t(editingId ? "Update transaction" : "Add a transaction")}
							</h3>
						</div>
						<button
							aria-label={t("Cancel")}
							className="grid size-9 shrink-0 place-items-center rounded-lg text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-500"
							disabled={saving}
							onClick={() => setFormOpen(false)}
							type="button"
						>
							<span aria-hidden="true">×</span>
						</button>
					</div>
					<form className="grid gap-4 sm:grid-cols-2" onSubmit={saveTransaction}>
						<label className="block text-sm font-medium text-slate-700" htmlFor="finance-type">
							{t("Transaction type")}
							<select
								className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm text-slate-900 outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-100"
								id="finance-type"
								value={draft.type}
								onChange={(event) =>
									setDraft((current) => ({
										...current,
										type: event.target.value as TransactionType,
									}))
								}
							>
								<option value="INCOME">{t("Income")}</option>
								<option value="EXPENSE">{t("Expense")}</option>
							</select>
						</label>
						<label className="block text-sm font-medium text-slate-700" htmlFor="finance-amount">
							{t("Amount (BRL)")}
							<input
								autoComplete="off"
								className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm tabular-nums text-slate-900 outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-100"
								id="finance-amount"
								inputMode="decimal"
								onChange={changeAmount}
								placeholder={locale === "pt-BR" ? "0,00" : "0.00"}
								required
								value={formatAmountDraft(draft.amount, locale)}
							/>
						</label>
						<label className="block text-sm font-medium text-slate-700" htmlFor="finance-category">
							{t("Category")}
							<input
								autoComplete="off"
								className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm text-slate-900 outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-100"
								id="finance-category"
								maxLength={50}
								onChange={(event) =>
									setDraft((current) => ({ ...current, category: event.target.value }))
								}
								placeholder={t("e.g. Food")}
								required
								value={draft.category}
							/>
						</label>
						<label className="block text-sm font-medium text-slate-700" htmlFor="finance-date">
							{t("Date")}
							<input
								className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm text-slate-900 outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-100"
								id="finance-date"
								lang={locale}
								onChange={(event) =>
									setDraft((current) => ({
										...current,
										transactionDate: event.target.value,
									}))
								}
								required
								type="date"
								value={draft.transactionDate}
							/>
						</label>
						<label className="block text-sm font-medium text-slate-700 sm:col-span-2" htmlFor="finance-description">
							{t("Description (optional)")}
							<input
								autoComplete="off"
								className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm text-slate-900 outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-100"
								id="finance-description"
								maxLength={500}
								onChange={(event) =>
									setDraft((current) => ({
										...current,
										description: event.target.value,
									}))
								}
								placeholder={t("A short note")}
								value={draft.description}
							/>
						</label>
						<div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:col-span-2 sm:flex-row sm:justify-end">
							<button
								className="min-h-11 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-500"
								disabled={saving}
								onClick={() => setFormOpen(false)}
								type="button"
							>
								{t("Cancel")}
							</button>
							<button
								className="min-h-11 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:cursor-wait disabled:opacity-60"
								disabled={saving}
								type="submit"
							>
								{t(saving ? "Saving transaction..." : "Save transaction")}
							</button>
						</div>
					</form>
				</section>
			) : null}

			<section
				aria-labelledby="finance-transactions-title"
				className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"
			>
				<div className="border-b border-slate-100 px-4 py-4 sm:px-6">
					<div className="flex flex-wrap items-center justify-between gap-3">
						<div>
							<p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
								{t("Your activity")}
							</p>
							<h3 className="mt-1 text-lg font-semibold text-slate-900" id="finance-transactions-title">
								{t("Transactions")}
							</h3>
						</div>
						<div className="inline-flex max-w-full items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 p-1">
							<button
								aria-label={t("Previous month")}
								className="grid size-9 shrink-0 place-items-center rounded-lg text-slate-600 transition hover:bg-white hover:text-indigo-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-500"
								onClick={() => setMonth((current) => shiftMonth(current, -1))}
								type="button"
							>
								<span aria-hidden="true">←</span>
							</button>
							<p aria-live="polite" className="min-w-28 px-1 text-center text-sm font-semibold capitalize text-slate-800 sm:min-w-36">
								{formatFinanceMonth(month, locale)}
							</p>
							<button
								aria-label={t("Next month")}
								className="grid size-9 shrink-0 place-items-center rounded-lg text-slate-600 transition hover:bg-white hover:text-indigo-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-500"
								onClick={() => setMonth((current) => shiftMonth(current, 1))}
								type="button"
							>
								<span aria-hidden="true">→</span>
							</button>
							{month !== getLocalMonthKey() ? (
								<button
									className="rounded-lg px-2 py-2 text-xs font-semibold text-indigo-700 transition hover:bg-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-500"
									onClick={() => setMonth(getLocalMonthKey())}
									type="button"
								>
									{t("Current month")}
								</button>
							) : null}
						</div>
					</div>
					<fieldset aria-label={t("Filter transactions")} className="mt-4 flex max-w-full gap-1 overflow-x-auto pb-1">
						{filterOptions.map((option) => (
							<button
								aria-pressed={filter === option.id}
								className={`min-h-9 shrink-0 rounded-lg px-3 py-2 text-xs font-semibold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-500 ${filter === option.id ? "bg-indigo-50 text-indigo-700 ring-1 ring-inset ring-indigo-100" : "text-slate-500 hover:bg-slate-50 hover:text-slate-800"}`}
								key={option.id}
								onClick={() => setFilter(option.id)}
								type="button"
							>
								{t(option.label)}
							</button>
						))}
					</fieldset>
				</div>

				{loadState === "loading" ? (
					<div className="space-y-3 p-4 sm:p-6" aria-label={t("Loading transactions")} role="status">
						<div className="h-16 animate-pulse rounded-xl bg-slate-100" />
						<div className="h-16 animate-pulse rounded-xl bg-slate-100" />
				</div>
				) : loadState === "error" ? (
					<div className="p-6 text-center sm:p-10" role="alert">
						<p className="text-sm text-rose-700">
							{t("Nexus could not load these transactions. Check workspace access or your connection, then try again.")}
						</p>
						<button
							className="mt-4 min-h-10 rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-500"
							onClick={() => void loadTransactions()}
							type="button"
						>
							{t("Try again")}
						</button>
					</div>
				) : visibleTransactions.length === 0 ? (
					<div className="px-5 py-12 text-center sm:px-8 sm:py-16" data-testid="finance-empty-state">
						<span aria-hidden="true" className="mx-auto grid size-12 place-items-center rounded-2xl bg-indigo-50 text-xl text-indigo-600">↗</span>
						<h4 className="mt-4 text-base font-semibold text-slate-900">
							{filter === "ALL" ? t("No transactions for this month.") : t("No matching transactions.")}
						</h4>
						<p className="mx-auto mt-2 max-w-md text-sm leading-6 text-slate-500">
							{t("Add an income or expense to see it here and update your monthly summary.")}
						</p>
						<button
							className="mt-5 min-h-11 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
							onClick={() => openNewForm()}
							type="button"
						>
							{t("Add your first transaction")}
						</button>
					</div>
				) : (
					<ul className="divide-y divide-slate-100">
						{visibleTransactions.map((item) => (
							<li className="flex min-w-0 flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6" key={item.id}>
								<div className="flex min-w-0 items-start gap-3">
									<span className={`grid size-10 shrink-0 place-items-center rounded-xl text-lg font-semibold ${item.type === "INCOME" ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"}`} aria-hidden="true">
										{item.type === "INCOME" ? "+" : "−"}
									</span>
									<div className="min-w-0 flex-1">
										<div className="flex flex-wrap items-center gap-2">
											<h4 className="break-words text-sm font-semibold text-slate-900">{item.category}</h4>
											<span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${item.type === "INCOME" ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"}`}>
												{t(item.type === "INCOME" ? "Income" : "Expense")}
											</span>
										</div>
										<p className="mt-1 text-xs text-slate-500">{formatFinanceDate(item.transactionDate, locale)}</p>
										{item.description ? <p className="mt-1 break-words text-sm text-slate-600">{item.description}</p> : null}
									</div>
								</div>
								<div className="flex min-w-0 flex-wrap items-center justify-between gap-2 sm:justify-end">
									<p className={`mr-auto tabular-nums text-sm font-semibold sm:mr-2 ${item.type === "INCOME" ? "text-emerald-700" : "text-slate-800"}`}>
										{item.type === "INCOME" ? "+" : "−"}{currencyFormatter.format(item.amountCents / 100)}
									</p>
									<button
										className="min-h-9 rounded-lg px-3 py-2 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-500 disabled:opacity-50"
										disabled={saving || deletingId !== null}
										onClick={() => openEditForm(item)}
										type="button"
									>
										{t("Edit")}
									</button>
									<DeleteAction
										className="min-h-9 rounded-lg px-3 py-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-rose-500 disabled:opacity-50"
										disabled={deletingId === item.id || saving}
										itemName={item.category}
										label="Delete transaction"
										consequence="This transaction will be permanently deleted."
										onConfirm={() => void deleteTransaction(item)}
									>
										{t("Delete")}
									</DeleteAction>
								</div>
							</li>
						))}
					</ul>
				)}
			</section>
		</div>
	);
}

function SummaryCard({
	label,
	value,
	accent,
	testId,
}: {
	label: string;
	value: string;
	accent: "emerald" | "rose" | "indigo";
	testId: string;
}) {
	const colors = {
		emerald: "border-emerald-100 bg-gradient-to-br from-emerald-50 to-white text-emerald-800",
		rose: "border-rose-100 bg-gradient-to-br from-rose-50 to-white text-rose-800",
		indigo: "border-indigo-100 bg-gradient-to-br from-indigo-50 to-white text-indigo-800",
	};
	return (
		<section className={`min-w-0 rounded-2xl border p-4 shadow-sm sm:p-5 ${colors[accent]}`}>
			<p className="text-xs font-semibold text-slate-600">{label}</p>
			<p className="mt-2 break-words text-xl font-bold tracking-tight tabular-nums sm:text-2xl" data-testid={testId}>{value}</p>
		</section>
	);
}
