export type CalendarLocale = "pt-BR" | "en";
export type CalendarMarkerKind = "holiday" | "observance";

export interface CalendarMarker {
	dateKey: string;
	name: string;
	kind: CalendarMarkerKind;
	icon: string;
	observed: boolean;
}

const weekdayNames = [
	{ en: "Sun", pt: "Dom" },
	{ en: "Mon", pt: "Seg" },
	{ en: "Tue", pt: "Ter" },
	{ en: "Wed", pt: "Qua" },
	{ en: "Thu", pt: "Qui" },
	{ en: "Fri", pt: "Sex" },
	{ en: "Sat", pt: "Sáb" },
] as const;

export function getCalendarWeekdayLabels(locale: CalendarLocale): string[] {
	return weekdayNames.map((day) => (locale === "pt-BR" ? day.pt : day.en));
}

function toDateKey(year: number, month: number, day: number): string {
	return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function shiftDate(dateKey: string, offsetDays: number): string {
	const [year, month, day] = dateKey.split("-").map(Number);
	const date = new Date(Date.UTC(year, month - 1, day + offsetDays));
	return toDateKey(
		date.getUTCFullYear(),
		date.getUTCMonth() + 1,
		date.getUTCDate(),
	);
}

function easterSunday(year: number): string {
	const century = Math.floor(year / 100);
	const yearWithinCentury = year % 100;
	const leapYears = Math.floor(century / 4);
	const centuryRemainder = century % 4;
	const correction = Math.floor((century + 8) / 25);
	const centuryCorrection = Math.floor((century - correction + 1) / 3);
	const goldenNumber = year % 19;
	const epact =
		(19 * goldenNumber + century - leapYears - centuryCorrection + 15) % 30;
	const yearLeapDays = Math.floor(yearWithinCentury / 4);
	const yearRemainder = yearWithinCentury % 4;
	const weekdayCorrection =
		(32 + 2 * centuryRemainder + 2 * yearLeapDays - epact - yearRemainder) % 7;
	const lunarCorrection = Math.floor(
		(goldenNumber + 11 * epact + 22 * weekdayCorrection) / 451,
	);
	const month = Math.floor(
		(epact + weekdayCorrection - 7 * lunarCorrection + 114) / 31,
	);
	const day =
		((epact + weekdayCorrection - 7 * lunarCorrection + 114) % 31) + 1;
	return toDateKey(year, month, day);
}

function nthWeekdayOfMonth(
	year: number,
	month: number,
	weekday: number,
	occurrence: number,
): string {
	const firstWeekday = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
	const day = 1 + ((weekday - firstWeekday + 7) % 7) + (occurrence - 1) * 7;
	return toDateKey(year, month, day);
}

function lastWeekdayOfMonth(
	year: number,
	month: number,
	weekday: number,
): string {
	const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
	const lastWeekday = new Date(Date.UTC(year, month - 1, lastDay)).getUTCDay();
	const day = lastDay - ((lastWeekday - weekday + 7) % 7);
	return toDateKey(year, month, day);
}

function makeMarker(
	dateKey: string,
	name: string,
	kind: CalendarMarkerKind,
	icon: string,
	observed = false,
): CalendarMarker {
	return { dateKey, name, kind, icon, observed };
}

function getBrazilianMarkers(year: number): CalendarMarker[] {
	const fixedHolidays = [
		[1, 1, "Confraternização Universal", "🎆"],
		[4, 21, "Tiradentes", "🏇"],
		[5, 1, "Dia Mundial do Trabalho", "🛠️"],
		[9, 7, "Independência do Brasil", "🇧🇷"],
		[10, 12, "Nossa Senhora Aparecida", "🙏"],
		[11, 2, "Finados", "🕯️"],
		[11, 15, "Proclamação da República", "🇧🇷"],
		[11, 20, "Dia Nacional de Zumbi e da Consciência Negra", "✊🏿"],
		[12, 25, "Natal", "🎄"],
	] as const;
	const easter = easterSunday(year);
	const markers = fixedHolidays.map(([month, day, name, icon]) =>
		makeMarker(toDateKey(year, month, day), name, "holiday", icon),
	);
	markers.push(
		makeMarker(shiftDate(easter, -2), "Paixão de Cristo", "holiday", "🕊️"),
		makeMarker(
			shiftDate(easter, -48),
			"Carnaval (segunda-feira)",
			"observance",
			"🎭",
		),
		makeMarker(
			shiftDate(easter, -47),
			"Carnaval (terça-feira)",
			"observance",
			"🎭",
		),
		makeMarker(easter, "Páscoa", "observance", "🐣"),
		makeMarker(toDateKey(year, 12, 24), "Véspera de Natal", "observance", "🎄"),
		makeMarker(
			toDateKey(year, 12, 31),
			"Véspera de Ano Novo",
			"observance",
			"🎆",
		),
	);
	return markers;
}

interface FederalHoliday {
	name: string;
	icon: string;
	date: (year: number) => string;
}

function getUnitedStatesMarkers(year: number): CalendarMarker[] {
	const federalHolidays: FederalHoliday[] = [
		{
			name: "New Year's Day",
			icon: "🎆",
			date: (calendarYear) => toDateKey(calendarYear, 1, 1),
		},
		{
			name: "Birthday of Martin Luther King, Jr.",
			icon: "✊🏿",
			date: (calendarYear) => nthWeekdayOfMonth(calendarYear, 1, 1, 3),
		},
		{
			name: "Washington's Birthday",
			icon: "🎩",
			date: (calendarYear) => nthWeekdayOfMonth(calendarYear, 2, 1, 3),
		},
		{
			name: "Memorial Day",
			icon: "🕊️",
			date: (calendarYear) => lastWeekdayOfMonth(calendarYear, 5, 1),
		},
		{
			name: "Juneteenth National Independence Day",
			icon: "🎉",
			date: (calendarYear) => toDateKey(calendarYear, 6, 19),
		},
		{
			name: "Independence Day",
			icon: "🇺🇸",
			date: (calendarYear) => toDateKey(calendarYear, 7, 4),
		},
		{
			name: "Labor Day",
			icon: "🛠️",
			date: (calendarYear) => nthWeekdayOfMonth(calendarYear, 9, 1, 1),
		},
		{
			name: "Columbus Day",
			icon: "🚢",
			date: (calendarYear) => nthWeekdayOfMonth(calendarYear, 10, 1, 2),
		},
		{
			name: "Veterans Day",
			icon: "🎖️",
			date: (calendarYear) => toDateKey(calendarYear, 11, 11),
		},
		{
			name: "Thanksgiving Day",
			icon: "🦃",
			date: (calendarYear) => nthWeekdayOfMonth(calendarYear, 11, 4, 4),
		},
		{
			name: "Christmas Day",
			icon: "🎄",
			date: (calendarYear) => toDateKey(calendarYear, 12, 25),
		},
	];
	const markers = federalHolidays.flatMap((holiday) => {
		const actualDate = holiday.date(year);
		const actualWeekday = new Date(`${actualDate}T00:00:00Z`).getUTCDay();
		const observedDate =
			actualWeekday === 6
				? shiftDate(actualDate, -1)
				: actualWeekday === 0
					? shiftDate(actualDate, 1)
					: actualDate;
		const actualMarker = makeMarker(
			actualDate,
			holiday.name,
			"holiday",
			holiday.icon,
		);
		if (observedDate === actualDate) return [actualMarker];
		return [
			actualMarker,
			makeMarker(observedDate, holiday.name, "holiday", holiday.icon, true),
		];
	});

	const easter = easterSunday(year);
	markers.push(
		makeMarker(easter, "Easter Sunday", "observance", "🐣"),
		makeMarker(toDateKey(year, 10, 31), "Halloween", "observance", "🎃"),
		makeMarker(toDateKey(year, 12, 24), "Christmas Eve", "observance", "🎄"),
		makeMarker(toDateKey(year, 12, 31), "New Year's Eve", "observance", "🎆"),
	);
	return markers;
}

export function getCalendarMarkersForYears(
	years: readonly number[],
	locale: CalendarLocale,
): CalendarMarker[] {
	const generatedYears = new Set(
		years.flatMap((year) => [year - 1, year, year + 1]),
	);
	const markers = [...generatedYears].flatMap((year) =>
		locale === "pt-BR"
			? getBrazilianMarkers(year)
			: getUnitedStatesMarkers(year),
	);
	const unique = new Map<string, CalendarMarker>();
	for (const marker of markers) {
		unique.set(`${marker.dateKey}:${marker.name}:${marker.kind}`, marker);
	}
	return [...unique.values()].sort(
		(first, second) =>
			first.dateKey.localeCompare(second.dateKey) ||
			first.name.localeCompare(second.name),
	);
}
