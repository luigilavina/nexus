"use client";

import { useEffect, useState } from "react";
import { useLocale } from "./locale";
import { formatFinanceMonth } from "./workspace-finance-format";
import type { financeTrend } from "./workspace-finance-period";

export default function WorkspaceFinanceTrend({
	points,
	currencyFormatter,
}: {
	points: ReturnType<typeof financeTrend>;
	currencyFormatter: Intl.NumberFormat;
}) {
	const { locale, t } = useLocale();
	const [activeMonth, setActiveMonth] = useState<string | null>(null);
	const maximum = Math.max(0, ...points.flatMap(({ income, expenses }) => [income, expenses]));
	const shortMonth = new Intl.DateTimeFormat(locale, {
		month: "short",
		timeZone: "UTC",
	});

	useEffect(() => {
		if (activeMonth === null) return;
		function dismiss(event: KeyboardEvent) {
			if (event.key === "Escape") setActiveMonth(null);
		}
		window.addEventListener("keydown", dismiss);
		return () => window.removeEventListener("keydown", dismiss);
	}, [activeMonth]);

	return (
		<section aria-labelledby="finance-trend-heading" className="rounded-3xl border border-slate-200 bg-white p-4 sm:p-6">
			<h3 id="finance-trend-heading" className="text-lg font-semibold">
				{t("Income and expenses over time")}
			</h3>
			<p className="mt-1 text-sm text-slate-600">
				{t("Six months up to the month in view, including scheduled entries.")}
			</p>
			{maximum === 0 ? (
				<p className="mt-4 rounded-xl bg-slate-50 p-4 text-sm text-slate-600">
					{t("Add a transaction in this range to see your trend.")}
				</p>
			) : (
				<>
					<div>
						<div aria-hidden="true" className="mt-4 flex flex-wrap gap-4 text-xs font-medium text-slate-700">
							<span className="flex items-center gap-1.5"><span className="size-3 rounded-sm bg-brand-600" />{t("Income")}</span>
							<span className="flex items-center gap-1.5"><span className="size-3 rounded-sm bg-rose-500" />{t("Expenses")}</span>
						</div>
						<div className="mt-3 grid grid-flow-col auto-cols-fr gap-1 sm:gap-3">
							{points.map(({ month, income, expenses }, index) => {
								const monthLabel = formatFinanceMonth(month, locale);
								const incomeValue = currencyFormatter.format(income / 100);
								const expenseValue = currencyFormatter.format(expenses / 100);
								const isActive = activeMonth === month;
								const close = () => setActiveMonth((current) => current === month ? null : current);
								return (
									<div
										className="relative min-w-0"
										key={month}
										onPointerEnter={(event) => {
											if (event.pointerType === "mouse") setActiveMonth(month);
										}}
										onPointerLeave={(event) => {
											if (event.pointerType === "mouse") close();
										}}
									>
										<button
											aria-label={`${monthLabel}: ${t("Income")} ${incomeValue}; ${t("Expenses")} ${expenseValue}`}
											className="block w-full rounded-sm text-center"
											onBlur={close}
											onClick={() => setActiveMonth((current) => current === month ? null : month)}
											onFocus={(event) => {
												if (event.currentTarget.matches(":focus-visible")) setActiveMonth(month);
											}}
											type="button"
										>
											<span aria-hidden="true" className="flex h-28 items-end justify-center gap-0.5 border-b border-slate-300 sm:h-36 sm:gap-1">
												<span className="w-2/5 max-w-7 rounded-t-sm bg-brand-600" style={{ height: `${income / maximum * 100}%` }} />
												<span className="w-2/5 max-w-7 rounded-t-sm bg-rose-500" style={{ height: `${expenses / maximum * 100}%` }} />
											</span>
											<span className="mt-2 block text-[10px] text-slate-600 sm:text-xs">{shortMonth.format(new Date(`${month}-01T00:00:00Z`))}</span>
										</button>
										{isActive ? (
											<div
												aria-hidden="true"
												className={`absolute bottom-full z-10 w-40 max-w-[calc(100vw-4rem)] rounded-xl border border-slate-200 bg-white p-2.5 text-xs text-slate-800 shadow-lg sm:w-48 ${index < points.length / 2 ? "left-0" : "right-0"}`}
												data-testid="finance-trend-tooltip"
											>
												<p className="mb-1.5 font-semibold first-letter:uppercase">{monthLabel}</p>
												<dl className="space-y-1">
													<div className="flex flex-wrap justify-between gap-x-2"><dt>{t("Income")}</dt><dd className="font-semibold tabular-nums text-brand-700">{incomeValue}</dd></div>
													<div className="flex flex-wrap justify-between gap-x-2"><dt>{t("Expenses")}</dt><dd className="font-semibold tabular-nums text-rose-700">{expenseValue}</dd></div>
												</dl>
											</div>
										) : null}
									</div>
								);
							})}
						</div>
					</div>
					<details className="mt-4 border-t border-slate-200 pt-3">
						<summary className="text-sm font-semibold text-brand-700">{t("View chart values")}</summary>
						<table className="mt-2 w-full text-xs sm:text-sm">
							<caption className="sr-only">{t("Income and expenses over time")}</caption>
							<thead>
								<tr className="text-left"><th scope="col">{t("Month")}</th><th scope="col" className="text-right">{t("Income")}</th><th scope="col" className="text-right">{t("Expenses")}</th></tr>
							</thead>
							<tbody className="divide-y divide-slate-200">
								{points.map(({ month, income, expenses }) => (
									<tr key={month}>
										<th scope="row" className="py-2 text-left font-medium">{formatFinanceMonth(month, locale)}</th>
										<td className="py-2 pl-2 text-right tabular-nums">{currencyFormatter.format(income / 100)}</td>
										<td className="py-2 pl-2 text-right tabular-nums">{currencyFormatter.format(expenses / 100)}</td>
									</tr>
								))}
							</tbody>
						</table>
					</details>
				</>
			)}
		</section>
	);
}
