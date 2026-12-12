"use client";

import {
	type FormEvent,
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import { applyDateShortcut, localTodayKey } from "./date-shortcuts";
import DeleteAction from "./delete-action";
import { type Locale, useLocale } from "./locale";
import TrashIcon from "./trash-icon";
import {
	type CalendarMarker,
	getCalendarMarkersForYears,
	getCalendarWeekdayLabels,
} from "./workspace-calendar-holidays";

type Task = {
	id: string;
	projectId: string;
	title: string;
	dueDate: string | null;
};

type CalendarEvent = {
	id: string;
	workspaceId: string;
	title: string;
	eventDate: string;
	createdAt: string;
};

type Project = { id: string; name: string };
type LoadStatus = "idle" | "loading" | "ready" | "error";
type ViewMode = "day" | "week" | "month";

type Props = {
	workspaceId: string;
	projects: Project[];
	onSessionExpired: () => void;
};

const API_BASE_URL = (
	process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001"
).replace(/\/+$/, "");
function formatEventDate(dateKey: string, locale: Locale): string {
	const [year, month, day] = dateKey.split("-");
	return locale === "pt-BR"
		? `${day}/${month}/${year}`
		: `${month}/${day}/${year}`;
}

function parseEventDate(input: string, locale: Locale): string | null {
	const value = input.trim();
	if (!/^(?:\d{2}\/\d{2}\/\d{4}|\d{8})$/.test(value)) return null;
	const digits = value.replaceAll("/", "");
	const first = digits.slice(0, 2);
	const second = digits.slice(2, 4);
	const year = digits.slice(4);
	const dateKey =
		locale === "pt-BR"
			? `${year}-${second}-${first}`
			: `${year}-${first}-${second}`;
	return isCalendarDate(dateKey) ? dateKey : null;
}

function isCalendarDate(value: unknown): value is string {
	if (typeof value !== "string") return false;
	const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
	if (!match) return false;
	const year = Number(match[1]);
	const month = Number(match[2]);
	const day = Number(match[3]);
	const date = new Date(Date.UTC(year, month - 1, day));
	return (
		date.getUTCFullYear() === year &&
		date.getUTCMonth() === month - 1 &&
		date.getUTCDate() === day
	);
}

function isTaskForProject(value: unknown, projectId: string): value is Task {
	if (typeof value !== "object" || value === null) return false;
	const task = value as Record<string, unknown>;
	return (
		typeof task.id === "string" &&
		task.projectId === projectId &&
		typeof task.title === "string" &&
		(task.dueDate === null || isCalendarDate(task.dueDate))
	);
}

function isEventForWorkspace(
	value: unknown,
	workspaceId: string,
): value is CalendarEvent {
	if (typeof value !== "object" || value === null) return false;
	const event = value as Record<string, unknown>;
	return (
		typeof event.id === "string" &&
		event.workspaceId === workspaceId &&
		typeof event.title === "string" &&
		isCalendarDate(event.eventDate) &&
		typeof event.createdAt === "string"
	);
}

function toDateKey(date: Date): string {
	return date.toISOString().slice(0, 10);
}

export default function WorkspaceTaskCalendar({
	workspaceId,
	projects,
	onSessionExpired,
}: Props) {
	const { locale, t } = useLocale();
	const calendarDateFormatter = new Intl.DateTimeFormat(locale, {
		month: "long",
		day: "numeric",
		year: "numeric",
		timeZone: "UTC",
	});
	const monthFormatter = new Intl.DateTimeFormat(locale, {
		month: "long",
		year: "numeric",
		timeZone: "UTC",
	});
	const weekDateFormatter = new Intl.DateTimeFormat(locale, {
		weekday: "short",
		month: "short",
		day: "numeric",
		timeZone: "UTC",
	});
	const [isOpen, setIsOpen] = useState(true);
	const [loadStatus, setLoadStatus] = useState<LoadStatus>("idle");
	const [tasks, setTasks] = useState<Task[]>([]);
	const [events, setEvents] = useState<CalendarEvent[]>([]);
	const [showEventForm, setShowEventForm] = useState(false);
	const [eventTitle, setEventTitle] = useState("");
	const [eventDateDraft, setEventDateDraft] = useState({ text: "", locale });
	const eventDateKey = parseEventDate(
		eventDateDraft.text,
		eventDateDraft.locale,
	);
	const eventDateText =
		eventDateDraft.locale === locale
			? eventDateDraft.text
			: eventDateKey
				? formatEventDate(eventDateKey, locale)
				: "";
	const eventDateInput = useRef<HTMLInputElement>(null);
	const calendarGrid = useRef<HTMLOListElement>(null);
	const [submittingEvent, setSubmittingEvent] = useState(false);
	const [deletingEventId, setDeletingEventId] = useState<string | null>(null);
	const [eventFeedback, setEventFeedback] = useState<{
		kind: "error" | "success";
		message: string;
	} | null>(null);
	const [viewMode, setViewMode] = useState<ViewMode>("day");
	const [focusedDateKey, setFocusedDateKey] = useState(localTodayKey);
	const todayKey = localTodayKey();
	const requestId = useRef(0);
	const eventRevision = useRef(0);

	const loadTasks = useCallback(async () => {
		const currentRequestId = ++requestId.current;
		const loadedEventRevision = eventRevision.current;
		setLoadStatus("loading");
		let sessionExpired = false;

		try {
			const [taskLists, eventResponse] = await Promise.all([
				Promise.all(
					projects.map(async (project) => {
						const response = await fetch(
							`${API_BASE_URL}/workspaces/${workspaceId}/projects/${project.id}/tasks`,
							{ credentials: "include", cache: "no-store" },
						);

						if (response.status === 401) {
							if (!sessionExpired) {
								sessionExpired = true;
								onSessionExpired();
							}
							throw new Error("Session expired.");
						}
						if (!response.ok) throw new Error("Task lookup failed.");

						const payload: unknown = await response.json();
						if (
							!Array.isArray(payload) ||
							!payload.every((task) => isTaskForProject(task, project.id))
						) {
							throw new Error("Task response was invalid.");
						}
						return payload as Task[];
					}),
				),
				fetch(`${API_BASE_URL}/workspaces/${workspaceId}/events`, {
					credentials: "include",
					cache: "no-store",
				}),
			]);

			if (eventResponse.status === 401) {
				if (!sessionExpired) {
					sessionExpired = true;
					onSessionExpired();
				}
				throw new Error("Session expired.");
			}
			if (!eventResponse.ok) throw new Error("Event lookup failed.");
			const eventPayload: unknown = await eventResponse.json();
			if (
				!Array.isArray(eventPayload) ||
				!eventPayload.every((event) => isEventForWorkspace(event, workspaceId))
			) {
				throw new Error("Event response was invalid.");
			}

			if (currentRequestId !== requestId.current) return;
			setTasks(taskLists.flat());
			if (loadedEventRevision === eventRevision.current) {
				setEvents(eventPayload);
			}
			setLoadStatus("ready");
		} catch {
			if (currentRequestId === requestId.current && !sessionExpired) {
				setLoadStatus("error");
			}
		}
	}, [onSessionExpired, projects, workspaceId]);

	useEffect(() => {
		if (isOpen) void loadTasks();
		return () => {
			requestId.current += 1;
		};
	}, [isOpen, loadTasks]);

	const projectNames = useMemo(
		() => new Map(projects.map((project) => [project.id, project.name])),
		[projects],
	);
	const eventsByDate = useMemo(() => {
		const byDate = new Map<string, CalendarEvent[]>();
		for (const event of events) {
			const dayEvents = byDate.get(event.eventDate) ?? [];
			dayEvents.push(event);
			byDate.set(event.eventDate, dayEvents);
		}
		for (const dayEvents of byDate.values()) {
			dayEvents.sort((first, second) =>
				first.title.localeCompare(second.title),
			);
		}
		return byDate;
	}, [events]);
	const focusDate = new Date(`${focusedDateKey}T00:00:00Z`);
	const focusYear = focusDate.getUTCFullYear();
	const focusMonth = focusDate.getUTCMonth();
	const focusDay = focusDate.getUTCDate();
	const monthStart = new Date(Date.UTC(focusYear, focusMonth, 1));
	const monthPrefix = `${focusYear}-${String(focusMonth + 1).padStart(2, "0")}`;
	const firstWeekday = 0;
	const orderedWeekdays = getCalendarWeekdayLabels(locale);
	const firstDayOffset = (monthStart.getUTCDay() - firstWeekday + 7) % 7;
	const daysInMonth = new Date(
		Date.UTC(focusYear, focusMonth + 1, 0),
	).getUTCDate();
	const cellCount = Math.ceil((firstDayOffset + daysInMonth) / 7) * 7;
	const monthFirstCell = new Date(
		Date.UTC(focusYear, focusMonth, 1 - firstDayOffset),
	);
	const monthDays = Array.from({ length: cellCount }, (_, index) => {
		const date = new Date(monthFirstCell);
		date.setUTCDate(monthFirstCell.getUTCDate() + index);
		return toDateKey(date);
	});
	const weekStartOffset = (focusDate.getUTCDay() - firstWeekday + 7) % 7;
	const weekStart = new Date(
		Date.UTC(focusYear, focusMonth, focusDay - weekStartOffset),
	);
	const weekDays = Array.from({ length: 7 }, (_, index) => {
		const date = new Date(weekStart);
		date.setUTCDate(weekStart.getUTCDate() + index);
		return toDateKey(date);
	});
	const dayDays = [focusedDateKey];
	const calendarDays =
		viewMode === "month" ? monthDays : viewMode === "week" ? weekDays : dayDays;
	const visibleDates = new Set(calendarDays);
	const visibleYears = calendarDays.map((dateKey) =>
		Number(dateKey.slice(0, 4)),
	);
	const calendarMarkersByDate = new Map<string, CalendarMarker[]>();
	for (const marker of getCalendarMarkersForYears(visibleYears, locale)) {
		if (!visibleDates.has(marker.dateKey)) continue;
		const markers = calendarMarkersByDate.get(marker.dateKey) ?? [];
		markers.push(marker);
		calendarMarkersByDate.set(marker.dateKey, markers);
	}
	const tasksByDate = useMemo(() => {
		const byDate = new Map<string, Task[]>();
		for (const task of tasks) {
			if (!task.dueDate) continue;
			const dayTasks = byDate.get(task.dueDate) ?? [];
			dayTasks.push(task);
			byDate.set(task.dueDate, dayTasks);
		}
		for (const dayTasks of byDate.values()) {
			dayTasks.sort((first, second) => first.title.localeCompare(second.title));
		}
		return byDate;
	}, [tasks]);
	const hasPeriodItems = calendarDays.some(
		(dateKey) =>
			(viewMode !== "month" || dateKey.startsWith(`${monthPrefix}-`)) &&
			(tasksByDate.has(dateKey) || eventsByDate.has(dateKey)),
	);
	const monthTitle = monthFormatter.format(monthStart);
	const weekTitle = `${calendarDateFormatter.format(new Date(`${weekDays[0]}T00:00:00Z`))} ${t("to")} ${calendarDateFormatter.format(new Date(`${weekDays[6]}T00:00:00Z`))}`;
	const periodTitle =
		viewMode === "month"
			? monthTitle
			: viewMode === "week"
				? weekTitle
				: calendarDateFormatter.format(focusDate);
	const selectedDate = new Date(`${focusedDateKey}T00:00:00Z`);
	const selectedDateMarkers = calendarMarkersByDate.get(focusedDateKey) ?? [];
	const selectedDateTasks = tasksByDate.get(focusedDateKey) ?? [];
	const selectedDateEvents = eventsByDate.get(focusedDateKey) ?? [];
	const hasSelectedDateItems =
		selectedDateMarkers.length > 0 ||
		selectedDateTasks.length > 0 ||
		selectedDateEvents.length > 0;

	async function createEvent(submitEvent: FormEvent<HTMLFormElement>) {
		submitEvent.preventDefault();
		const title = eventTitle.trim();
		if (title.length < 1 || title.length > 100 || !eventDateKey) {
			setEventFeedback({
				kind: "error",
				message:
					"Enter an event title from 1 to 100 characters and a valid date.",
			});
			return;
		}

		setSubmittingEvent(true);
		setEventFeedback(null);
		try {
			const response = await fetch(
				`${API_BASE_URL}/workspaces/${workspaceId}/events`,
				{
					method: "POST",
					credentials: "include",
					headers: { "content-type": "application/json" },
					body: JSON.stringify({ title, eventDate: eventDateKey }),
				},
			);

			if (response.status === 401) {
				onSessionExpired();
				return;
			}
			if (response.status === 400) {
				setEventFeedback({
					kind: "error",
					message: "Check the event title and date, then try again.",
				});
				return;
			}
			if (response.status === 404) {
				setEventFeedback({
					kind: "error",
					message: "This workspace is no longer available.",
				});
				return;
			}
			if (!response.ok) {
				setEventFeedback({
					kind: "error",
					message:
						"Unfoldd could not confirm whether the event was created. Refreshing calendar data before another attempt.",
				});
				await loadTasks();
				return;
			}

			const payload: unknown = await response.json();
			if (!isEventForWorkspace(payload, workspaceId)) {
				setEventFeedback({
					kind: "error",
					message:
						"Unfoldd could not confirm whether the event was created. Refreshing calendar data before another attempt.",
				});
				await loadTasks();
				return;
			}

			eventRevision.current += 1;
			setEvents((current) => [
				...current.filter((event) => event.id !== payload.id),
				payload,
			]);
			setFocusedDateKey(payload.eventDate);
			setEventTitle("");
			setShowEventForm(false);
			setEventFeedback({ kind: "success", message: "Event created." });
		} catch {
			setEventFeedback({
				kind: "error",
				message:
					"Unfoldd could not confirm whether the event was created. Refreshing calendar data before another attempt.",
			});
			await loadTasks();
		} finally {
			setSubmittingEvent(false);
		}
	}

	async function deleteEvent(event: CalendarEvent) {
		if (submittingEvent || deletingEventId) return;

		setDeletingEventId(event.id);
		setEventFeedback(null);
		try {
			const response = await fetch(
				`${API_BASE_URL}/workspaces/${workspaceId}/events/${event.id}`,
				{ method: "DELETE", credentials: "include" },
			);
			if (response.status === 401) {
				onSessionExpired();
				return;
			}
			if (response.status !== 204)
				throw new Error("Event deletion not confirmed.");

			eventRevision.current += 1;
			setEvents((current) => current.filter(({ id }) => id !== event.id));
			setEventFeedback({ kind: "success", message: "Event deleted." });
		} catch {
			setEventFeedback({
				kind: "error",
				message:
					"Unfoldd could not confirm whether the event was deleted. Refreshing the calendar.",
			});
			await loadTasks();
		} finally {
			setDeletingEventId(null);
		}
	}

	function changePeriod(offset: number) {
		const nextDate =
			viewMode === "month"
				? new Date(Date.UTC(focusYear, focusMonth + offset, 1))
				: new Date(
						Date.UTC(
							focusYear,
							focusMonth,
							focusDay + offset * (viewMode === "week" ? 7 : 1),
						),
					);
		setFocusedDateKey(toDateKey(nextDate));
	}
	return (
		<details
			className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6"
			open={isOpen}
			onToggle={(event) => setIsOpen(event.currentTarget.open)}
		>
			<summary className="cursor-pointer text-lg font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-400">
				{t("Workspace calendar")}
			</summary>
			<div className="mt-4 space-y-4">
				<div className="flex flex-wrap items-center justify-between gap-2">
					<fieldset className="flex flex-wrap items-center gap-2 border-0 p-0">
						<legend className="sr-only">{t("Calendar view")}</legend>
						<button
							aria-pressed={viewMode === "day"}
							className={`rounded-lg border px-3 py-2 text-sm ${viewMode === "day" ? "border-emerald-400 text-emerald-700" : "border-slate-200"}`}
							onClick={() => setViewMode("day")}
							type="button"
						>
							{t("Day")}
						</button>
						<button
							aria-pressed={viewMode === "month"}
							className={`rounded-lg border px-3 py-2 text-sm ${viewMode === "month" ? "border-emerald-400 text-emerald-700" : "border-slate-200"}`}
							onClick={() => setViewMode("month")}
							type="button"
						>
							{t("Month")}
						</button>
						<button
							aria-pressed={viewMode === "week"}
							className={`rounded-lg border px-3 py-2 text-sm ${viewMode === "week" ? "border-emerald-400 text-emerald-700" : "border-slate-200"}`}
							onClick={() => setViewMode("week")}
							type="button"
						>
							{t("Week")}
						</button>
					</fieldset>
					<button
						className="sheet-control"
						type="button"
						onClick={() => {
							setFocusedDateKey(localTodayKey());
							setViewMode("day");
						}}
					>
						{t("Today")}
					</button>
				</div>
				<div className="flex flex-wrap items-center justify-between gap-2">
					<button
						aria-label={`${t("Previous")} ${t(viewMode === "day" ? t("Day") : viewMode === "week" ? t("Week") : t("Month"))}`}
						className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
						onClick={() => changePeriod(-1)}
						type="button"
					>
						{t("Previous")}
					</button>
					<h3
						aria-live="polite"
						className="flex-1 text-center text-sm font-medium sm:text-base"
					>
						{periodTitle}
					</h3>
					<button
						aria-label={`${t("Next")} ${t(viewMode === "day" ? t("Day") : viewMode === "week" ? t("Week") : t("Month"))}`}
						className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
						onClick={() => changePeriod(1)}
						type="button"
					>
						{t("Next")}
					</button>
				</div>
				<div className="flex flex-wrap items-center gap-3">
					<button
						aria-controls="calendar-event-form"
						aria-expanded={showEventForm}
						className="rounded-lg border border-slate-200 px-4 py-2 text-sm disabled:opacity-60"
						disabled={
							loadStatus !== "ready" ||
							submittingEvent ||
							deletingEventId !== null
						}
						onClick={() => {
							setEventFeedback(null);
							if (showEventForm) {
								setShowEventForm(false);
								return;
							}
							setEventDateDraft({
								text: formatEventDate(focusedDateKey, locale),
								locale,
							});
							setShowEventForm(true);
						}}
						type="button"
					>
						{showEventForm ? t("Cancel event") : t("Add event")}
					</button>
					{eventFeedback ? (
						<p
							className={`text-sm ${eventFeedback.kind === "error" ? "text-rose-700" : "text-emerald-700"}`}
							role={eventFeedback.kind === "error" ? "alert" : "status"}
						>
							{t(eventFeedback.message)}
						</p>
					) : null}
				</div>
				{showEventForm ? (
					<form
						className="space-y-3 rounded-lg border border-slate-200 p-4"
						id="calendar-event-form"
						onSubmit={createEvent}
					>
						<div>
							<label
								className="mb-2 block text-sm font-medium"
								htmlFor="calendar-event-title"
							>
								{t("Event title")}
							</label>
							<input
								className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-3 text-sm focus:border-brand-400 focus:ring-4 focus:ring-brand-100 disabled:opacity-60"
								disabled={submittingEvent}
								id="calendar-event-title"
								maxLength={100}
								minLength={1}
								onChange={(event) => setEventTitle(event.target.value)}
								placeholder={t("Event title")}
								required
								value={eventTitle}
							/>
						</div>
						<div>
							<label
								className="mb-2 block text-sm font-medium"
								htmlFor="calendar-event-date"
							>
								{t("Event date")}
							</label>
							<div className="flex flex-wrap items-center gap-2">
								<input
									aria-describedby="calendar-event-date-format calendar-event-date-preview"
									className="w-40 max-w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-3 text-sm tabular-nums focus:border-brand-400 focus:ring-4 focus:ring-brand-100 disabled:opacity-60"
									disabled={submittingEvent}
									id="calendar-event-date"
									inputMode="numeric"
									maxLength={10}
									onBlur={() => {
										if (eventDateKey)
											setEventDateDraft({
												text: formatEventDate(eventDateKey, locale),
												locale,
											});
									}}
									onChange={(event) =>
										setEventDateDraft({ text: event.target.value, locale })
									}
									onKeyDown={(event) =>
										applyDateShortcut(event, (dateKey) =>
											setEventDateDraft({ text: formatEventDate(dateKey, locale), locale }),
										)
									}
									placeholder={t("MM/DD/YYYY")}
									ref={eventDateInput}
									required
									type="text"
									value={eventDateText}
								/>
								<button
									className="sheet-control"
									disabled={submittingEvent || loadStatus !== "ready"}
									onClick={() => {
										setViewMode("month");
										if (eventDateKey) setFocusedDateKey(eventDateKey);
										calendarGrid.current?.focus();
									}}
									type="button"
								>
									{t("Choose on calendar")}
								</button>
							</div>
							<p className="sr-only" id="calendar-event-date-format">
								{t("Date format: MM/DD/YYYY.")}
							</p>
							<p
								className="mt-2 text-sm text-slate-600"
								id="calendar-event-date-preview"
							>
								{eventDateKey
									? calendarDateFormatter.format(
											new Date(`${eventDateKey}T00:00:00Z`),
										)
									: null}
							</p>
						</div>
						<button
							className="rounded-lg bg-brand-600 hover:bg-brand-700 px-4 py-3 text-sm font-semibold text-white disabled:opacity-60"
							disabled={submittingEvent || deletingEventId !== null}
							type="submit"
						>
							{submittingEvent ? t("Creating event…") : t("Create event")}
						</button>
					</form>
				) : null}
				{loadStatus === "loading" ? (
					<p className="text-sm text-slate-600" role="status">
						{t("Loading calendar tasks…")}
					</p>
				) : loadStatus === "error" ? (
					<div className="space-y-3" role="alert">
						<p className="text-sm text-rose-700">
							{t(
								"Unfoldd could not load calendar tasks. Check your connection and try again.",
							)}
						</p>
						<button
							className="rounded-lg border border-slate-200 px-4 py-2 text-sm"
							onClick={() => void loadTasks()}
							type="button"
						>
							{t("Try again")}
						</button>
					</div>
				) : (
					<>
						{loadStatus === "ready" && !hasPeriodItems ? (
							<p className="text-sm text-slate-600" role="status">
								{viewMode === "day"
									? t("No tasks or events on this day.")
									: viewMode === "week"
										? `${t("No tasks or events in this")} ${t("Week").toLowerCase()}.`
										: t("No tasks or events this month.")}
							</p>
						) : null}
						{viewMode === "month" ? (
							<div className="grid grid-cols-7 gap-1 text-center text-xs text-slate-600 sm:gap-2">
								{orderedWeekdays.map((weekday) => (
									<p
										className="py-1 font-medium"
										data-calendar-weekday={weekday}
										key={weekday}
									>
										{t(weekday)}
									</p>
								))}
							</div>
						) : null}
						<fieldset
							aria-label={t("Calendar date markers")}
							className="flex flex-wrap gap-x-4 gap-y-1 border-0 p-0 text-xs text-slate-600"
						>
							<span>
								<span
									aria-hidden="true"
									className="mr-1 font-bold text-amber-700"
								>
									★
								</span>
								{t(locale === "pt-BR" ? "National holiday" : "Federal holiday")}
							</span>
							<span>
								<span
									aria-hidden="true"
									className="mr-1 font-bold text-violet-700"
								>
									✦
								</span>
								{t("Observance")}
							</span>
							<span>
								<span aria-hidden="true" className="mr-1 text-emerald-700">
									●
								</span>
								{t("Task due")}
							</span>
							<span>
								<span aria-hidden="true" className="mr-1 text-brand-700">
									◆
								</span>
								{t("Event")}
							</span>
						</fieldset>
						<ol
							aria-label={`${periodTitle} ${t("Calendar days")}`}
							className={`grid gap-1 sm:gap-2 ${viewMode === "week" ? "grid-cols-1 xl:grid-cols-7" : viewMode === "day" ? "grid-cols-1" : "grid-cols-7"}`}
							data-testid="calendar-days"
							ref={calendarGrid}
							tabIndex={-1}
						>
							{calendarDays.map((dateKey) => {
								const isCurrentMonth =
									viewMode !== "month" || dateKey.startsWith(`${monthPrefix}-`);
								const dayTasks =
									viewMode !== "month" || isCurrentMonth
										? (tasksByDate.get(dateKey) ?? [])
										: [];
								const dayEvents =
									viewMode !== "month" || isCurrentMonth
										? (eventsByDate.get(dateKey) ?? [])
										: [];
								const dayMarkers =
									viewMode !== "month" || isCurrentMonth
										? (calendarMarkersByDate.get(dateKey) ?? [])
										: [];
								const hasHoliday = dayMarkers.some(
									(marker) => marker.kind === "holiday",
								);
								const day = Number(dateKey.slice(-2));
								const date = new Date(`${dateKey}T00:00:00Z`);
								const dateLabel = calendarDateFormatter.format(date);

								return (
									<li
										className={`${viewMode === "week" ? "min-h-20 xl:min-h-32" : viewMode === "month" ? "min-h-14 xl:min-h-32" : "min-h-24 sm:min-h-32"} min-w-0 rounded-md border p-1 sm:p-2 ${hasHoliday ? "border-amber-300 bg-amber-50" : dayMarkers.length > 0 ? "border-violet-200 bg-violet-50" : dateKey === focusedDateKey ? "border-brand-400 bg-brand-50" : isCurrentMonth ? "border-slate-200 bg-slate-50" : "border-slate-200 bg-white/40 text-slate-500"}`}
										data-calendar-date={dateKey}
										key={dateKey}
									>
										<time
											aria-current={dateKey === todayKey ? "date" : undefined}
											className="text-xs font-medium"
											dateTime={dateKey}
										>
											{viewMode === "day" ? (
												weekDateFormatter.format(date)
											) : (
												<button
													aria-label={`${t("Select date")}: ${dateLabel}`}
													aria-pressed={dateKey === focusedDateKey}
													className={`min-h-7 min-w-7 max-w-full rounded-md px-1 text-xs font-semibold hover:bg-brand-100 hover:text-brand-800 ${dateKey === todayKey ? "bg-brand-600 text-white" : "border border-current/20"} ${dateKey === focusedDateKey ? "ring-2 ring-brand-400 ring-offset-1" : ""}`}
													data-calendar-date-select="true"
													disabled={submittingEvent}
													onClick={() => {
														setFocusedDateKey(dateKey);
														if (showEventForm) {
															setEventDateDraft({
																text: formatEventDate(dateKey, locale),
																locale,
															});
															eventDateInput.current?.focus();
														}
													}}
													type="button"
												>
													{viewMode === "week" ? dateLabel : day}
												</button>
											)}
										</time>
										{viewMode === "month" ? (
											<div
												aria-hidden="true"
												className="mt-1 flex min-h-2 flex-wrap gap-1 xl:hidden"
												data-calendar-compact-indicators="true"
											>
												{dayMarkers.map((marker) => (
													<span
														className={`text-[10px] leading-none ${marker.kind === "holiday" ? "text-amber-700" : "text-violet-700"}`}
														data-calendar-compact-indicator={marker.kind}
														key={`${dateKey}-compact-${marker.name}`}
													>
														{marker.kind === "holiday" ? "★" : marker.icon}
													</span>
												))}
												{dayTasks.length > 0 ? (
													<span
														className="text-[10px] leading-none text-emerald-700"
														data-calendar-compact-indicator="task"
													>
														●
													</span>
												) : null}
												{dayEvents.length > 0 ? (
													<span
														className="text-[10px] leading-none text-brand-700"
														data-calendar-compact-indicator="event"
													>
														◆
													</span>
												) : null}
											</div>
										) : null}
										{dayMarkers.length > 0 ? (
											<ul
												aria-label={t("Calendar date markers")}
												className="mt-1 hidden space-y-1 xl:block"
											>
												{dayMarkers.map((marker) => {
													const category =
														marker.kind === "holiday"
															? t(
																	locale === "pt-BR"
																		? "National holiday"
																		: "Federal holiday",
																)
															: t("Observance");
													const observedLabel = marker.observed
														? ` ${t("Observed")}`
														: "";
													const accessibleLabel = `${marker.name}. ${category}${observedLabel}`;
													return (
														<li
															aria-label={accessibleLabel}
															className={`flex min-w-0 items-start gap-1 break-words rounded px-1 py-1 text-left text-[10px] font-medium sm:text-xs ${marker.kind === "holiday" ? "text-amber-800" : "text-violet-800"}`}
															data-calendar-marker={dateKey}
															data-marker-kind={marker.kind}
															key={`${dateKey}-${marker.name}-${marker.observed}`}
															title={accessibleLabel}
														>
															<span aria-hidden="true" className="shrink-0">
																{marker.kind === "holiday" ? "★" : marker.icon}
															</span>
															<span className="min-w-0 break-words">
																{marker.name}
																{marker.observed ? ` (${t("Observed")})` : ""}
															</span>
														</li>
													);
												})}
											</ul>
										) : null}
										{dayTasks.length > 0 ? (
											<ul className="mt-1 hidden space-y-1 xl:block">
												{dayTasks.map((task) => (
													<li
														className="break-words rounded bg-emerald-50 px-1 py-1 text-left text-[11px] text-emerald-800 sm:px-2 sm:text-xs"
														key={task.id}
													>
														<span className="block font-medium">
															{task.title}
														</span>
														<span className="block text-emerald-700/70">
															{projectNames.get(task.projectId) ?? t("Project")}
														</span>
													</li>
												))}
											</ul>
										) : null}
										{dayEvents.length > 0 ? (
											<ul className="mt-1 hidden space-y-1 xl:block">
												{dayEvents.map((event) => (
													<li
														className="break-words rounded bg-brand-50 px-1 py-1 text-left text-[11px] text-brand-800 sm:px-2 sm:text-xs"
														key={event.id}
													>
														<span className="mb-0.5 block text-[10px] font-semibold uppercase tracking-wide text-brand-700">
															{t("Event")}
														</span>
														<span className="block font-medium">
															{event.title}
														</span>
														<DeleteAction
															label="Delete event"
															itemName={event.title}
															aria-label={`${t("Delete event")}: ${event.title}`}
															className="danger-action mt-1"
															disabled={
																submittingEvent || deletingEventId !== null
															}
															onConfirm={() => void deleteEvent(event)}
															title={t("Delete event")}
														>
															<TrashIcon />
															<span className="hidden lg:inline">
																{deletingEventId === event.id
																	? t("Deleting…")
																	: t("Delete")}
															</span>
														</DeleteAction>
													</li>
												))}
											</ul>
										) : null}
									</li>
								);
							})}
						</ol>
						{viewMode === "month" ? (
							<section
								aria-labelledby="calendar-selected-date-title"
								className="space-y-3 rounded-xl border border-slate-200 bg-white p-3 shadow-sm xl:hidden sm:p-4"
								data-testid="calendar-selected-date-details"
							>
								<h4 className="font-semibold" id="calendar-selected-date-title">
									{t("Selected date")}:{" "}
									{calendarDateFormatter.format(selectedDate)}
								</h4>
								{!hasSelectedDateItems ? (
									<p className="text-sm text-slate-600">
										{t("No calendar items on this date.")}
									</p>
								) : null}
								{selectedDateMarkers.length > 0 ? (
									<ul
										aria-label={t("Calendar date markers")}
										className="space-y-2"
									>
										{selectedDateMarkers.map((marker) => (
											<li
												className={`rounded-lg px-3 py-2 text-sm ${marker.kind === "holiday" ? "bg-amber-50 text-amber-900" : "bg-violet-50 text-violet-900"}`}
												data-calendar-detail-marker={marker.kind}
												key={`${focusedDateKey}-detail-${marker.name}`}
											>
												<span aria-hidden="true" className="mr-2">
													{marker.kind === "holiday" ? "★" : marker.icon}
												</span>
												<span className="font-medium">{marker.name}</span>
												<span className="ml-2 text-xs opacity-80">
													{t(
														marker.kind === "holiday"
															? locale === "pt-BR"
																? "National holiday"
																: "Federal holiday"
															: "Observance",
													)}
												</span>
												{marker.observed ? (
													<span className="ml-1 text-xs opacity-80">
														({t("Observed")})
													</span>
												) : null}
											</li>
										))}
									</ul>
								) : null}
								{selectedDateTasks.length > 0 ? (
									<div>
										<h5 className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">
											{t("Tasks")}
										</h5>
										<ul className="space-y-1">
											{selectedDateTasks.map((task) => (
												<li
													className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900"
													key={task.id}
												>
													<p className="break-words font-medium">
														{task.title}
													</p>
													<p className="text-xs text-emerald-800/75">
														{projectNames.get(task.projectId) ?? t("Project")}
													</p>
												</li>
											))}
										</ul>
									</div>
								) : null}
								{selectedDateEvents.length > 0 ? (
									<div>
										<h5 className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">
											{t("Events")}
										</h5>
										<ul className="space-y-1">
											{selectedDateEvents.map((event) => (
												<li
													className="rounded-lg bg-brand-50 px-3 py-2 text-sm text-brand-900"
													key={event.id}
												>
													<p className="break-words font-medium">
														{event.title}
													</p>
													<DeleteAction
														label="Delete event"
														itemName={event.title}
														aria-label={`${t("Delete event")}: ${event.title}`}
														className="danger-action mt-2"
														disabled={
															submittingEvent || deletingEventId !== null
														}
														onConfirm={() => void deleteEvent(event)}
														title={t("Delete event")}
													>
														<TrashIcon />
														{deletingEventId === event.id
															? t("Deleting…")
															: t("Delete")}
													</DeleteAction>
												</li>
											))}
										</ul>
									</div>
								) : null}
							</section>
						) : null}
					</>
				)}
				{loadStatus !== "error" ? (
					<button
						className="rounded-lg border border-slate-200 px-4 py-2 text-sm disabled:opacity-60"
						disabled={
							loadStatus === "loading" ||
							submittingEvent ||
							deletingEventId !== null
						}
						onClick={() => void loadTasks()}
						type="button"
					>
						{t("Refresh calendar")}
					</button>
				) : null}
			</div>
		</details>
	);
}
