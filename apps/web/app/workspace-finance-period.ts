export type FinancePeriod = "day" | "week" | "month";

type DatedAmount = {
	transactionDate: string;
	type: "INCOME" | "EXPENSE";
	amountCents: number;
};

const firstDate = "0001-01-01";
const lastDate = "9999-12-31";

function toDateKey(date: Date) {
	const year = date.getUTCFullYear();
	if (year < 1) return firstDate;
	if (year > 9999) return lastDate;
	return date.toISOString().slice(0, 10);
}

function monthKey(index: number) {
	return `${String(Math.floor(index / 12)).padStart(4, "0")}-${String(index % 12 + 1).padStart(2, "0")}`;
}

function monthIndex(date: string) {
	return Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7)) - 1;
}

export function financePeriodRange(anchor: string, period: FinancePeriod) {
	const date = new Date(`${anchor}T00:00:00Z`);
	if (period === "day") return { start: anchor, end: anchor };
	if (period === "week") {
		date.setUTCDate(date.getUTCDate() - date.getUTCDay());
		const start = toDateKey(date);
		date.setUTCDate(date.getUTCDate() + 6);
		return { start, end: toDateKey(date) };
	}
	date.setUTCMonth(date.getUTCMonth() + 1, 0);
	return { start: `${anchor.slice(0, 7)}-01`, end: toDateKey(date) };
}

export function shiftFinancePeriod(
	anchor: string,
	period: FinancePeriod,
	direction: -1 | 1,
) {
	if (period === "month") {
		const index = monthIndex(anchor) + direction;
		return index < 12 || index >= 120000 ? anchor : `${monthKey(index)}-01`;
	}
	const date = new Date(`${anchor}T00:00:00Z`);
	date.setUTCDate(date.getUTCDate() + direction * (period === "week" ? 7 : 1));
	return toDateKey(date);
}

export function financeTotals(items: readonly DatedAmount[]) {
	return items.reduce(
		(totals, item) => {
			if (item.type === "INCOME") totals.income += item.amountCents;
			else totals.expenses += item.amountCents;
			return totals;
		},
		{ income: 0, expenses: 0 },
	);
}

export function financeTrend(items: readonly DatedAmount[], anchor: string) {
	const last = monthIndex(anchor);
	const first = Math.max(12, last - 5);
	const buckets = new Map(
		Array.from({ length: last - first + 1 }, (_, offset) => [
			monthKey(first + offset),
			{ income: 0, expenses: 0 },
		]),
	);
	for (const { transactionDate, type, amountCents } of items) {
		const bucket = buckets.get(transactionDate.slice(0, 7));
		if (!bucket) continue;
		if (type === "INCOME") bucket.income += amountCents;
		else bucket.expenses += amountCents;
	}
	return Array.from(buckets, ([month, totals]) => ({ month, ...totals }));
}
