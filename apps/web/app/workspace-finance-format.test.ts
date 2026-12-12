import assert from "node:assert/strict";
import { test } from "node:test";
import { financePeriodRange, financeTotals, financeTrend, shiftFinancePeriod } from "./workspace-finance-period.ts";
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
} from "./workspace-finance-format.ts";

test("parses localized monetary input into exact BRL cents", () => {
	assert.equal(parseAmountToCents("12,34", "pt-BR"), 1234);
	assert.equal(parseAmountToCents("12.34", "en"), 1234);
	assert.equal(parseAmountToCents("0,01", "pt-BR"), 1);
	assert.equal(parseAmountToCents("1,2", "pt-BR"), 120);
	assert.equal(parseAmountToCents("12.34", "pt-BR"), null);
	assert.equal(parseAmountToCents("12,34", "en"), null);
	assert.equal(parseAmountToCents("12,345", "pt-BR"), null);
	assert.equal(parseAmountToCents("0,00", "pt-BR"), null);
	assert.equal(parseAmountToCents("21474836,48", "pt-BR"), null);
	assert.equal(parseAmountToCents("1.250,50", "pt-BR"), 125050);
	assert.equal(parseAmountToCents("1,250.50", "en"), 125050);
	assert.equal(parseAmountToCents("21.474.836,47", "pt-BR"), 2147483647);
});

test("formats existing cents for the active locale", () => {
	assert.equal(formatAmountDraft(amountCentsToDraft(125034), "pt-BR"), "1.250,34");
	assert.equal(formatAmountDraft(amountCentsToDraft(125034), "en"), "1,250.34");
});

test("groups whole digits while preserving an unfinished decimal amount", () => {
	assert.equal(formatAmountDraft("125", "pt-BR"), "125");
	assert.equal(formatAmountDraft("1250", "pt-BR"), "1.250");
	assert.equal(formatAmountDraft("1250.", "pt-BR"), "1.250,");
	assert.equal(formatAmountDraft("1250.5", "pt-BR"), "1.250,5");
	assert.equal(normalizeAmountDraft("1.250,", "pt-BR"), "1250.");
	assert.equal(normalizeAmountDraft("12.50", "pt-BR"), null);
});

test("validates date-only values without accepting impossible dates", () => {
	assert.equal(isFinanceDate("2024-02-29"), true);
	assert.equal(isFinanceDate("2025-02-29"), false);
	assert.equal(isFinanceDate("2026-13-01"), false);
	assert.equal(isFinanceDate("0000-01-01"), false);
	assert.equal(isFinanceDate("12/11/2026"), false);
});

test("formats date-only values and month navigation for the selected locale", () => {
	assert.equal(formatFinanceDate("2026-12-10", "en"), "Dec 10, 2026");
	assert.equal(formatFinanceDate("2026-12-10", "pt-BR"), "10 de dez. de 2026");
	assert.equal(formatFinanceMonth("2026-12", "en"), "December 2026");
	assert.equal(formatFinanceMonth("2026-12", "pt-BR"), "dezembro de 2026");
	assert.equal(shiftMonth("2026-12", 1), "2027-01");
	assert.equal(shiftMonth("2027-01", -1), "2026-12");
	assert.equal(getLocalMonthKey(new Date(2026, 11, 10)), "2026-12");
});

test("filters calendar periods across leap days and year boundaries", () => {
	assert.deepEqual(financePeriodRange("2027-01-01", "week"), {
		start: "2026-12-27",
		end: "2027-01-02",
	});
	assert.deepEqual(financePeriodRange("2028-02-15", "month"), {
		start: "2028-02-01",
		end: "2028-02-29",
	});
	assert.equal(shiftFinancePeriod("2028-02-28", "day", 1), "2028-02-29");
	assert.equal(shiftFinancePeriod("2026-12-31", "month", 1), "2027-01-01");
	assert.equal(shiftFinancePeriod("2026-12-31", "week", 1), "2027-01-07");
});

test("groups income and expenses in the six calendar months through the anchor", () => {
	const entries = [
		{ transactionDate: "2026-12-31", type: "EXPENSE", amountCents: 13000 },
		{ transactionDate: "2027-02-01", type: "INCOME", amountCents: 25000 },
		{ transactionDate: "2027-03-01", type: "EXPENSE", amountCents: 13000 },
	] as const;
	assert.deepEqual(financeTotals(entries), { income: 25000, expenses: 26000 });
	const points = financeTrend(entries, "2027-02-01");
	assert.equal(points.length, 6);
	assert.deepEqual(points[0], { month: "2026-09", income: 0, expenses: 0 });
	assert.deepEqual(points[3], { month: "2026-12", income: 0, expenses: 13000 });
	assert.deepEqual(points[5], { month: "2027-02", income: 25000, expenses: 0 });
});
