import assert from "node:assert/strict";
import test from "node:test";
import {
	type CalendarLocale,
	getCalendarMarkersForYears,
	getCalendarWeekdayLabels,
} from "./workspace-calendar-holidays.ts";

function findMarker(dateKey: string, locale: CalendarLocale, name: string) {
	return getCalendarMarkersForYears([Number(dateKey.slice(0, 4))], locale).find(
		(marker) => marker.dateKey === dateKey && marker.name === name,
	);
}

test("calendar weeks start on Sunday in Brazilian Portuguese and English", () => {
	assert.deepEqual(getCalendarWeekdayLabels("pt-BR"), [
		"Dom",
		"Seg",
		"Ter",
		"Qua",
		"Qui",
		"Sex",
		"Sáb",
	]);
	assert.deepEqual(getCalendarWeekdayLabels("en"), [
		"Sun",
		"Mon",
		"Tue",
		"Wed",
		"Thu",
		"Fri",
		"Sat",
	]);
});

test("Brazilian calendar distinguishes national holidays and observances", () => {
	assert.deepEqual(
		findMarker("2026-01-01", "pt-BR", "Confraternização Universal"),
		{
			dateKey: "2026-01-01",
			name: "Confraternização Universal",
			kind: "holiday",
			icon: "🎆",
			observed: false,
		},
	);
	assert.equal(
		findMarker("2026-04-03", "pt-BR", "Paixão de Cristo")?.kind,
		"holiday",
	);
	assert.equal(
		findMarker("2026-02-16", "pt-BR", "Carnaval (segunda-feira)")?.kind,
		"observance",
	);
	assert.equal(
		findMarker("2026-02-17", "pt-BR", "Carnaval (terça-feira)")?.kind,
		"observance",
	);
	assert.equal(findMarker("2026-04-05", "pt-BR", "Páscoa")?.kind, "observance");
	assert.equal(
		findMarker(
			"2026-11-20",
			"pt-BR",
			"Dia Nacional de Zumbi e da Consciência Negra",
		)?.kind,
		"holiday",
	);
	assert.equal(findMarker("2026-12-25", "pt-BR", "Natal")?.kind, "holiday");
});

test("U.S. federal holidays include observed dates and selected observances", () => {
	assert.equal(
		findMarker("2026-11-26", "en", "Thanksgiving Day")?.kind,
		"holiday",
	);
	assert.deepEqual(findMarker("2026-07-03", "en", "Independence Day"), {
		dateKey: "2026-07-03",
		name: "Independence Day",
		kind: "holiday",
		icon: "🇺🇸",
		observed: true,
	});
	assert.equal(
		findMarker("2026-07-04", "en", "Independence Day")?.observed,
		false,
	);
	assert.equal(findMarker("2026-10-31", "en", "Halloween")?.kind, "observance");
	assert.equal(
		findMarker("2026-04-05", "en", "Easter Sunday")?.kind,
		"observance",
	);
});

test("Christmas and New Year's dates are marked in both regional calendars", () => {
	const seasonalDates = [
		{
			dateKey: "2026-01-01",
			portugueseName: "Confraternização Universal",
			englishName: "New Year's Day",
			kind: "holiday",
		},
		{
			dateKey: "2026-12-24",
			portugueseName: "Véspera de Natal",
			englishName: "Christmas Eve",
			kind: "observance",
		},
		{
			dateKey: "2026-12-25",
			portugueseName: "Natal",
			englishName: "Christmas Day",
			kind: "holiday",
		},
		{
			dateKey: "2026-12-31",
			portugueseName: "Véspera de Ano Novo",
			englishName: "New Year's Eve",
			kind: "observance",
		},
	] as const;

	for (const date of seasonalDates) {
		assert.equal(
			findMarker(date.dateKey, "pt-BR", date.portugueseName)?.kind,
			date.kind,
		);
		assert.equal(
			findMarker(date.dateKey, "en", date.englishName)?.kind,
			date.kind,
		);
	}
});

test("federal observances crossing a year boundary remain available", () => {
	assert.deepEqual(findMarker("2021-12-31", "en", "New Year's Day"), {
		dateKey: "2021-12-31",
		name: "New Year's Day",
		kind: "holiday",
		icon: "🎆",
		observed: true,
	});
});

test("Easter dates are calculated correctly in leap and non-leap years", () => {
	assert.equal(
		findMarker("2024-03-31", "en", "Easter Sunday")?.kind,
		"observance",
	);
	assert.equal(
		findMarker("2025-04-20", "en", "Easter Sunday")?.kind,
		"observance",
	);
});
