"use client";

import { type ChangeEvent, type FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocale } from "./locale";
import { localTodayKey } from "./date-shortcuts";
import LocalizedDateInput from "./localized-date-input";
import DeleteAction from "./delete-action";
import {
	amountCentsToDraft,
	formatAmountDraft,
	formatFinanceDate,
	formatFinanceMonth,
	isFinanceDate,
	normalizeAmountDraft,
	parseAmountToCents,
} from "./workspace-finance-format";
import {
	type FinancePeriod,
	financePeriodRange,
	financeTotals,
	financeTrend,
	shiftFinancePeriod,
} from "./workspace-finance-period";
import WorkspaceFinanceTrend from "./workspace-finance-trend";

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
	monthly: boolean;
	installmentCount: string;
};

type Feedback = { kind: "error" | "success"; message: string };

type Props = {
	workspaceId: string;
	onSessionExpired: () => void;
};

const API_BASE_URL = (
	process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001"
).replace(/\/+$/, "");

const categorySuggestions = {
	INCOME: ["Salary", "Freelance", "Rent received", "Other income"],
	EXPENSE: ["Subscriptions", "Groceries", "Housing", "Transport", "Health", "Education", "Leisure"],
};
const periods = [
	{ id: "day", label: "Day", income: "Income this day", expenses: "Expenses this day" },
	{ id: "week", label: "Week", income: "Income this week", expenses: "Expenses this week" },
	{ id: "month", label: "Month", income: "Income this month", expenses: "Expenses this month" },
] as const;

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
		monthly: false,
		installmentCount: "",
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
	const [anchor, setAnchor] = useState(localTodayKey);
	const [period, setPeriod] = useState<FinancePeriod>("month");
	const [filter, setFilter] = useState<TransactionFilter>("ALL");
	const [formOpen, setFormOpen] = useState(false);
	const [editingId, setEditingId] = useState<string | null>(null);
	const [draft, setDraft] = useState<Draft>(() => emptyDraft());
	const [saving, setSaving] = useState(false);
	const [saveUncertain, setSaveUncertain] = useState(false);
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

	const { start, end } = financePeriodRange(anchor, period);
	const periodTransactions = transactions.filter(
		(item) => item.transactionDate >= start && item.transactionDate <= end,
	);
	const totals = financeTotals(periodTransactions);
	const balance = totals.income - totals.expenses;
	const visibleTransactions = periodTransactions.filter(
		(item) => filter === "ALL" || item.type === filter,
	);
	const trend = useMemo(() => financeTrend(transactions, anchor), [transactions, anchor]);
	const selectedPeriod = periods.find(({ id }) => id === period) ?? periods[2];
	const periodLabel =
		period === "month"
			? formatFinanceMonth(anchor.slice(0, 7), locale)
			: period === "week"
				? `${formatFinanceDate(start, locale)} – ${formatFinanceDate(end, locale)}`
				: formatFinanceDate(anchor, locale);
	const monthly = !editingId && draft.monthly;
	const count = Number(draft.installmentCount);
	const validCount = /^\d+$/.test(draft.installmentCount) && Number.isInteger(count) && count >= 2 && count <= 120;
	const installmentAmount = monthly ? parseAmountToCents(draft.amount, "en") : null;

	function openNewForm(type: TransactionType = "EXPENSE") {
		setEditingId(null);
		setDraft({ ...emptyDraft(), type, transactionDate: anchor });
		setFeedback(null);
		setSaveUncertain(false);
		setFormOpen(true);
	}

	function openEditForm(item: FinanceTransaction) {
		setEditingId(item.id);
		setDraft({
			...emptyDraft(),
			type: item.type,
			amount: amountCentsToDraft(item.amountCents),
			category: item.category,
			transactionDate: item.transactionDate,
			description: item.description ?? "",
		});
		setFeedback(null);
		setSaveUncertain(false);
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
		if (saving || saveUncertain || loadState === "loading") return;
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
		if (monthly && !validCount) {
			setFeedback({ kind: "error", message: "Enter a number of installments from 2 to 120." });
			return;
		}

		const body = {
			type: draft.type,
			amountCents,
			category,
			transactionDate: draft.transactionDate,
			description: description || null,
			...(monthly ? { installmentCount: count } : {}),
		};
		const transactionPath = `${API_BASE_URL}/workspaces/${workspaceId}/finance/transactions`;
		const path = editingId
			? `${transactionPath}/${editingId}`
			: monthly ? `${transactionPath}/installments` : transactionPath;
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
			const records: unknown[] = monthly && Array.isArray(payload) ? payload : [payload];
			if (
				records.length !== (monthly ? count : 1) ||
				!records.every((item) => isFinanceTransaction(item, workspaceId))
			) {
				throw new Error("Finance response was invalid.");
			}
			outcomeMayBeUncertain = false;
			const recordIds = new Set(records.map(({ id }) => id));
			setTransactions((current) =>
				sortTransactions([
					...current.filter((item) => !recordIds.has(item.id)),
					...records,
				]),
			);
			setAnchor(draft.transactionDate);
			if (filter !== "ALL" && filter !== draft.type) setFilter("ALL");
			setFormOpen(false);
			setFeedback({
				kind: "success",
				message: editingId ? "Transaction updated." : monthly ? "Installments saved." : "Transaction saved.",
			});
		} catch {
			if (!responseReceived || outcomeMayBeUncertain) {
				setSaveUncertain(monthly);
				await loadTransactions();
			}
			setFeedback({
				kind: "error",
				message: !responseReceived || outcomeMayBeUncertain
					? "Unfoldd could not confirm whether this transaction was saved. Refresh the list before trying again."
					: "Unfoldd could not save this transaction. Check the fields and try again.",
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
					? "Unfoldd could not confirm whether this transaction was deleted. Refresh the list before trying again."
					: "Unfoldd could not delete this transaction. Refresh the list and try again.",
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
			<section className="brand-feature rounded-3xl px-5 py-7 sm:px-8 sm:py-9">
				<div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
					<div className="brand-feature-copy min-w-0">
						<h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">
							{t("A clearer view of your money.")}
						</h2>
						<p className="brand-feature-muted mt-2 text-sm leading-6">
							{t("Track income and expenses in one place.")}
						</p>
					</div>
					<button
						data-testid="finance-new-transaction"
						className="brand-outline-action inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition"
						onClick={() => openNewForm()}
						type="button"
					>
						<span aria-hidden="true" className="text-lg leading-none">+</span>
						{t("New transaction")}
					</button>
				</div>
			</section>

			<div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3">
				<fieldset aria-label={t("Finance period")} className="flex gap-1 rounded-xl bg-slate-50 p-1">
					{periods.map(({ id, label }) => (
						<button
							aria-pressed={period === id}
							className={`min-h-9 rounded-lg px-3 text-sm font-semibold ${period === id ? "bg-brand-600 text-white" : "text-slate-700 hover:bg-brand-50"}`}
							key={id}
							onClick={() => setPeriod(id)}
							type="button"
						>
							{t(label)}
						</button>
					))}
				</fieldset>
				<div className="flex min-w-0 flex-wrap items-center gap-1">
					<button
						aria-label={t("Previous period")}
						className="size-9 shrink-0 rounded-lg border border-slate-200 text-slate-700 hover:bg-brand-50"
						onClick={() => setAnchor((current) => shiftFinancePeriod(current, period, -1))}
						type="button"
					>
						<span aria-hidden="true">←</span>
					</button>
					<p aria-live="polite" className="max-w-52 px-1 text-center text-sm font-semibold text-slate-800 first-letter:uppercase sm:max-w-none">
						{periodLabel}
					</p>
					<button
						aria-label={t("Next period")}
						className="size-9 shrink-0 rounded-lg border border-slate-200 text-slate-700 hover:bg-brand-50"
						onClick={() => setAnchor((current) => shiftFinancePeriod(current, period, 1))}
						type="button"
					>
						<span aria-hidden="true">→</span>
					</button>
					<button
						className="min-h-9 rounded-lg px-2 text-sm font-semibold text-brand-700 hover:bg-brand-50"
						onClick={() => setAnchor(localTodayKey())}
						type="button"
					>
						{t("Today")}
					</button>
				</div>
			</div>

			<div className="grid gap-3 sm:grid-cols-3 sm:gap-4">
				<SummaryCard
					label={t(selectedPeriod.income)}
					value={currencyFormatter.format(totals.income / 100)}
					accent="emerald"
					testId="finance-income-total"
				/>
				<SummaryCard
					label={t(selectedPeriod.expenses)}
					value={currencyFormatter.format(totals.expenses / 100)}
					accent="rose"
					testId="finance-expenses-total"
				/>
				<SummaryCard
					label={t("Balance")}
					value={currencyFormatter.format(balance / 100)}
					accent={balance < 0 ? "rose" : "brand"}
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
					className="rounded-2xl border border-brand-100 bg-white p-4 shadow-sm sm:p-6"
				>
					<div className="mb-5 flex items-start justify-between gap-3">
						<div>
							<p className="text-xs font-semibold uppercase tracking-wider text-brand-600">
								{t(editingId ? "Edit transaction" : "New transaction")}
							</p>
							<h3 className="mt-1 text-lg font-semibold text-slate-900" id="finance-form-title">
								{t(editingId ? "Update transaction" : "Add a transaction")}
							</h3>
						</div>
						<button
							aria-label={t("Cancel")}
							className="grid size-9 shrink-0 place-items-center rounded-lg text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-500"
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
								className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm text-slate-900 outline-none focus:border-brand-400 focus:ring-4 focus:ring-brand-100"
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
							{t(monthly ? "Amount per installment (BRL)" : "Amount (BRL)")}
							<input
								autoComplete="off"
								className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm tabular-nums text-slate-900 outline-none focus:border-brand-400 focus:ring-4 focus:ring-brand-100"
								id="finance-amount"
								inputMode="decimal"
								onChange={changeAmount}
								placeholder={locale === "pt-BR" ? "0,00" : "0.00"}
								required
								value={formatAmountDraft(draft.amount, locale)}
							/>
						</label>
						{!editingId ? (
							<div className="grid gap-3 rounded-xl border border-brand-200 bg-brand-50 p-4 sm:col-span-2 sm:grid-cols-2">
								<label className="block text-sm font-medium text-slate-700" htmlFor="finance-schedule">
									{t("Schedule")}
									<select
										className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm text-slate-900"
										id="finance-schedule"
										value={monthly ? "monthly" : "single"}
										onChange={(event) => {
											const enabled = event.target.value === "monthly";
											setDraft((current) => ({ ...current, monthly: enabled }));
										}}
									>
										<option value="single">{t("One-time entry")}</option>
										<option value="monthly">{t("Fixed monthly entry")}</option>
									</select>
								</label>
								{monthly ? (
									<>
										<label className="block text-sm font-medium text-slate-700" htmlFor="finance-installment-count">
											{t("Number of installments")}
											<input
												className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm text-slate-900"
												id="finance-installment-count"
												inputMode="numeric"
												min={2}
												max={120}
												placeholder="6"
												step={1}
												required
												type="number"
												value={draft.installmentCount}
												onChange={(event) => {
													const value = event.target.value;
													setDraft((current) => ({ ...current, installmentCount: value }));
												}}
											/>
										</label>
										<p className="text-sm text-slate-600 sm:col-span-2">
											{t("One entry per month starting on the selected date. Edit or delete each entry separately.")}
										</p>
										{validCount && installmentAmount !== null ? (
											<p className="text-sm font-semibold text-brand-700 sm:col-span-2" aria-live="polite">
												{t("{count} × {amount} · Total: {total}")
													.replace("{count}", String(count))
													.replace("{amount}", currencyFormatter.format(installmentAmount / 100))
													.replace("{total}", currencyFormatter.format(installmentAmount * count / 100))}
											</p>
										) : null}
									</>
								) : null}
							</div>
						) : null}
						<label className="block text-sm font-medium text-slate-700" htmlFor="finance-category">
							{t("Category")}
							<input
								autoComplete="off"
								className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm text-slate-900 outline-none focus:border-brand-400 focus:ring-4 focus:ring-brand-100"
								id="finance-category"
								list="finance-category-suggestions"
								maxLength={50}
								onChange={(event) =>
									setDraft((current) => ({ ...current, category: event.target.value }))
								}
								placeholder={t("Choose or type a category")}
								required
								value={draft.category}
							/>
							<datalist id="finance-category-suggestions">
								{categorySuggestions[draft.type].map((category) => (
									<option key={category} value={t(category)} />
								))}
							</datalist>
						</label>
						<div>
							<label className="block text-sm font-medium text-slate-700" htmlFor="finance-date">
								{t(monthly ? "First installment date" : "Date")}
							</label>
							<LocalizedDateInput
								className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm text-slate-900 outline-none focus:border-brand-400 focus:ring-4 focus:ring-brand-100"
								id="finance-date"
								onValueChange={(transactionDate) =>
									setDraft((current) => ({
										...current,
										transactionDate,
									}))
								}
								required
								value={draft.transactionDate}
							/>
						</div>
						<label className="block text-sm font-medium text-slate-700 sm:col-span-2" htmlFor="finance-description">
							{t("Description (optional)")}
							<input
								autoComplete="off"
								className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm text-slate-900 outline-none focus:border-brand-400 focus:ring-4 focus:ring-brand-100"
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
								className="min-h-11 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-500"
								disabled={saving}
								onClick={() => setFormOpen(false)}
								type="button"
							>
								{t("Cancel")}
							</button>
							<button
								className="min-h-11 rounded-xl bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-brand-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 disabled:cursor-wait disabled:opacity-60"
								disabled={saving || saveUncertain || loadState === "loading"}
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
					</div>
					<fieldset aria-label={t("Filter transactions")} className="mt-4 flex max-w-full gap-1 overflow-x-auto pb-1">
						{filterOptions.map((option) => (
							<button
								aria-pressed={filter === option.id}
								className={`min-h-9 shrink-0 rounded-lg px-3 py-2 text-xs font-semibold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-500 ${filter === option.id ? "bg-brand-50 text-brand-700 ring-1 ring-inset ring-brand-100" : "text-slate-500 hover:bg-slate-50 hover:text-slate-800"}`}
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
							{t("Unfoldd could not load these transactions. Check workspace access or your connection, then try again.")}
						</p>
						<button
							className="mt-4 min-h-10 rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-500"
							onClick={() => void loadTransactions()}
							type="button"
						>
							{t("Try again")}
						</button>
					</div>
				) : visibleTransactions.length === 0 ? (
					<div className="px-5 py-12 text-center sm:px-8 sm:py-16" data-testid="finance-empty-state">
						<span aria-hidden="true" className="mx-auto grid size-12 place-items-center rounded-2xl bg-brand-50 text-xl text-brand-600">↗</span>
						<h4 className="mt-4 text-base font-semibold text-slate-900">
							{filter === "ALL" ? t("No transactions in this period.") : t("No matching transactions.")}
						</h4>
						<p className="mx-auto mt-2 max-w-md text-sm leading-6 text-slate-500">
							{t("Add an income or expense to see it here and update your summary.")}
						</p>
						<button
							className="mt-5 min-h-11 rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-brand-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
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
										className="min-h-9 rounded-lg px-3 py-2 text-xs font-semibold text-brand-700 transition hover:bg-brand-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-500 disabled:opacity-50"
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
			{loadState === "ready" ? <WorkspaceFinanceTrend points={trend} currencyFormatter={currencyFormatter} /> : null}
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
	accent: "emerald" | "rose" | "brand";
	testId: string;
}) {
	const colors = {
		emerald: "border-emerald-100 bg-emerald-50 text-emerald-800",
		rose: "border-rose-100 bg-rose-50 text-rose-800",
		brand: "border-brand-100 bg-brand-50 text-brand-800",
	};
	return (
		<section className={`min-w-0 rounded-2xl border p-4 shadow-sm sm:p-5 ${colors[accent]}`}>
			<p className="text-xs font-semibold text-slate-600">{label}</p>
			<p className="mt-2 break-words text-xl font-bold tracking-tight tabular-nums sm:text-2xl" data-testid={testId}>{value}</p>
		</section>
	);
}
