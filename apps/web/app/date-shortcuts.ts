import type { KeyboardEvent } from "react";

export function localTodayKey(now = new Date()): string {
	const year = String(now.getFullYear()).padStart(4, "0");
	const month = String(now.getMonth() + 1).padStart(2, "0");
	const day = String(now.getDate()).padStart(2, "0");
	return `${year}-${month}-${day}`;
}

export function applyDateShortcut(
	event: KeyboardEvent<HTMLInputElement>,
	setDate: (dateKey: string) => void,
) {
	if (
		event.defaultPrevented ||
		event.altKey ||
		event.ctrlKey ||
		event.metaKey ||
		event.nativeEvent.isComposing ||
		event.currentTarget.disabled ||
		event.currentTarget.readOnly
	) return;

	const key = event.key.toLowerCase();
	if (key !== "d" && key !== "m" && key !== "a") return;

	event.preventDefault();
	const today = localTodayKey();
	setDate(key === "d" ? today : key === "m" ? `${today.slice(0, 7)}-01` : `${today.slice(0, 4)}-01-01`);
}
