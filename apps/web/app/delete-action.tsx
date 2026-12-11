"use client";

import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { useLocale } from "./locale";
import TrashIcon from "./trash-icon";

type Props = {
	label: string;
	itemName?: string;
	consequence?: string;
	"aria-label"?: string;
	className?: string;
	disabled?: boolean;
	title?: string;
	children: ReactNode;
	onConfirm: () => void;
};

export default function DeleteAction({
	label,
	itemName,
	consequence = "This cannot be undone.",
	children,
	onConfirm,
	...buttonProps
}: Props) {
	const { t } = useLocale();
	const [open, setOpen] = useState(false);
	const trigger = useRef<HTMLButtonElement>(null);
	const dialog = useRef<HTMLDialogElement>(null);
	const cancelButton = useRef<HTMLButtonElement>(null);
	const titleId = useId();
	const itemId = useId();
	const descriptionId = useId();

	useEffect(() => {
		if (open && dialog.current && !dialog.current.open) {
			dialog.current.showModal();
			cancelButton.current?.focus({ preventScroll: true });
		}
	}, [open]);

	function dismiss() {
		dialog.current?.close();
		setOpen(false);
		trigger.current?.focus({ preventScroll: true });
	}

	return (
		<>
			<button
				{...buttonProps}
				aria-haspopup="dialog"
				onClick={() => setOpen(true)}
				ref={trigger}
				type="button"
			>
				{children}
			</button>
			{open ? (
				<dialog
					aria-describedby={
						itemName ? `${itemId} ${descriptionId}` : descriptionId
					}
					aria-labelledby={titleId}
					className="fixed inset-0 m-auto max-h-[calc(100dvh_-_2rem)] w-[calc(100%_-_2rem)] max-w-md overflow-y-auto rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl shadow-slate-950/25 backdrop:bg-slate-950/45 backdrop:backdrop-blur-[2px]"
					onCancel={(event) => {
						event.preventDefault();
						dismiss();
					}}
					onClose={() => setOpen(false)}
					ref={dialog}
					role="alertdialog"
				>
					<div className="p-5 sm:p-6">
						<div className="flex items-center gap-3">
							<span className="grid size-11 shrink-0 place-items-center rounded-xl bg-rose-50 text-rose-700">
								<TrashIcon />
							</span>
							<h2 className="text-lg font-semibold tracking-tight" id={titleId}>
								{t(label)}?
							</h2>
						</div>
						{itemName ? (
							<p
								className="mt-4 rounded-xl bg-slate-50 px-3 py-2 text-sm font-medium break-words"
								id={itemId}
							>
								{itemName}
							</p>
						) : null}
						<p
							className="mt-3 text-sm leading-6 text-slate-600"
							id={descriptionId}
						>
							{t(consequence)}
						</p>
					</div>
					<div className="flex flex-wrap justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-4 sm:px-6">
						<button
							className="sheet-control"
							onClick={dismiss}
							ref={cancelButton}
							type="button"
						>
							{t("Cancel")}
						</button>
						<button
							className="min-h-10 rounded-lg bg-rose-700 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-800 disabled:opacity-50"
							disabled={buttonProps.disabled}
							onClick={() => {
								dismiss();
								onConfirm();
							}}
							type="button"
						>
							{t("Delete permanently")}
						</button>
					</div>
				</dialog>
			) : null}
		</>
	);
}
