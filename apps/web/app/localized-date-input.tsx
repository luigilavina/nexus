"use client";

import { useEffect, useRef, useState } from "react";
import { applyDateShortcut } from "./date-shortcuts";
import { useLocale } from "./locale";

function formatDateInput(value: string, portuguese: boolean) {
	if (!value) return "";
	const [year, month, day] = value.split("-");
	return portuguese ? `${day}/${month}/${year}` : `${month}/${day}/${year}`;
}

function parseDateInput(input: string, portuguese: boolean) {
	const value = input.trim();
	const local = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value) ??
		/^(\d{2})(\d{2})(\d{4})$/.exec(value);
	const key = local
		? portuguese
			? `${local[3]}-${local[2]}-${local[1]}`
			: `${local[3]}-${local[1]}-${local[2]}`
		: value;
	if (!/^(?!0000)\d{4}-\d{2}-\d{2}$/.test(key)) return "";
	const date = new Date(`${key}T00:00:00Z`);
	return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === key ? key : "";
}

export default function LocalizedDateInput({
	id,
	value,
	className,
	onValueChange,
	required,
	disabled,
}: {
	id: string;
	value: string;
	className: string;
	onValueChange: (value: string) => void;
	required?: boolean;
	disabled?: boolean;
}) {
	const { locale, t } = useLocale();
	const portuguese = locale === "pt-BR";
	const field = useRef<HTMLInputElement>(null);
	const picker = useRef<HTMLInputElement>(null);
	const [draft, setDraft] = useState<{ text: string; dateKey: string; locale: string } | null>(null);
	const text = draft?.dateKey === value && draft.locale === locale
		? draft.text
		: formatDateInput(value, portuguese);
	const formatHint = t("Date format: MM/DD/YYYY.");
	const invalid = Boolean(text.trim() && !parseDateInput(text, portuguese));

	useEffect(() => {
		field.current?.setCustomValidity(invalid ? formatHint : "");
	}, [formatHint, invalid]);

	function commit(dateKey: string) {
		field.current?.setCustomValidity("");
		setDraft(null);
		onValueChange(dateKey);
	}

	return (
		<span className="relative block min-w-0">
			<input
				autoComplete="off"
				className={`${className} pr-12`}
				disabled={disabled}
				id={id}
				inputMode="numeric"
				maxLength={10}
				onBlur={() => {
					if (value && !invalid) setDraft(null);
				}}
				onChange={(event) => {
					const edited = event.currentTarget.value;
					const dateKey = parseDateInput(edited, portuguese);
					event.currentTarget.setCustomValidity(edited.trim() && !dateKey ? formatHint : "");
					setDraft({ text: edited, dateKey, locale });
					onValueChange(dateKey);
				}}
				onKeyDown={(event) => applyDateShortcut(event, commit)}
				placeholder={t("MM/DD/YYYY")}
				ref={field}
				required={required}
				type="text"
				value={text}
			/>
			<input
				aria-hidden="true"
				className="pointer-events-none absolute bottom-1 right-1 h-8 w-8 opacity-0"
				disabled={disabled}
				onChange={(event) => commit(event.currentTarget.value)}
				ref={picker}
				tabIndex={-1}
				type="date"
				value={value}
			/>
			<button
				aria-label={t("Open date picker")}
				className="absolute bottom-1 right-1 grid h-8 w-8 place-items-center rounded-md text-slate-600 hover:bg-slate-100"
				disabled={disabled}
				onClick={() => {
					const input = picker.current;
					if (input?.showPicker) input.showPicker();
					else input?.focus();
				}}
				type="button"
			>
				<span aria-hidden="true" className="grid size-3.5 place-items-center rounded-sm border border-current before:w-full before:border-t before:border-current" />
			</button>
		</span>
	);
}
