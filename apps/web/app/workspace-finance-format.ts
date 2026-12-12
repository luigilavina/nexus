export type FinanceLocale = "en" | "pt-BR";

const MAX_AMOUNT_CENTS = 2_147_483_647;

export function normalizeAmountDraft(
	input: string,
	locale: FinanceLocale,
): string | null {
	const pattern =
		locale === "pt-BR"
			? /^(?:\d{0,8}|\d{1,3}(?:\.\d{3}){1,2})(?:,\d{0,2})?$/
			: /^(?:\d{0,8}|\d{1,3}(?:,\d{3}){1,2})(?:\.\d{0,2})?$/;
	if (!pattern.test(input)) return null;

	const value =
		locale === "pt-BR"
			? input.replaceAll(".", "").replace(",", ".")
			: input.replaceAll(",", "");
	return value.split(".")[0].length <= 8 ? value : null;
}

export function formatAmountDraft(value: string, locale: FinanceLocale): string {
	const [whole, fraction] = value.split(".");
	const group = locale === "pt-BR" ? "." : ",";
	const decimal = locale === "pt-BR" ? "," : ".";
	const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, group);
	return fraction === undefined ? grouped : `${grouped}${decimal}${fraction}`;
}

export function parseAmountToCents(
	input: string,
	locale: FinanceLocale,
): number | null {
	const value = normalizeAmountDraft(input.trim(), locale);
	const match = value === null ? null : /^(\d{1,8})(?:\.(\d{0,2}))?$/.exec(value);
	if (!match) return null;

	const whole = Number(match[1]);
	const fraction = Number((match[2] ?? "").padEnd(2, "0"));
	const amountCents = whole * 100 + fraction;
	return Number.isSafeInteger(amountCents) && amountCents > 0 && amountCents <= MAX_AMOUNT_CENTS
		? amountCents
		: null;
}

export function amountCentsToDraft(amountCents: number): string {
	return (amountCents / 100).toFixed(2);
}

export function isFinanceDate(value: unknown): value is string {
	if (typeof value !== "string") return false;
	const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
	if (!match) return false;
	const year = Number(match[1]);
	const month = Number(match[2]);
	const day = Number(match[3]);
	const date = new Date(Date.UTC(year, month - 1, day));
	return (
		year > 0 &&
		date.getUTCFullYear() === year &&
		date.getUTCMonth() === month - 1 &&
		date.getUTCDate() === day
	);
}

export function formatFinanceDate(
	dateKey: string,
	locale: FinanceLocale,
): string {
	if (!isFinanceDate(dateKey)) return dateKey;
	return new Intl.DateTimeFormat(locale, {
		day: "numeric",
		month: "short",
		year: "numeric",
		timeZone: "UTC",
	}).format(new Date(`${dateKey}T00:00:00.000Z`));
}

export function formatFinanceMonth(
	monthKey: string,
	locale: FinanceLocale,
): string {
	const [year, month] = monthKey.split("-").map(Number);
	return new Intl.DateTimeFormat(locale, {
		month: "long",
		year: "numeric",
		timeZone: "UTC",
	}).format(new Date(Date.UTC(year, month - 1, 1)));
}

export function getLocalMonthKey(date = new Date()): string {
	return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

export function shiftMonth(monthKey: string, offset: number): string {
	const [year, month] = monthKey.split("-").map(Number);
	const date = new Date(year, month - 1 + offset, 1);
	return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}
