import type {
	FormulaErrorCode,
	TableColumn,
	TableRow,
} from "./workspace-table-row-sorting.ts";

export type NumericChartPoint = {
	id: string;
	label: string;
	value: number | null;
	error: FormulaErrorCode | null;
};

export type NumericChartRange = {
	min: number;
	max: number;
	unitScale: number;
	span: number;
	zeroPosition: number;
};

export function createNumericChartPoints(
	rows: TableRow[],
	numericColumn: TableColumn,
	labelColumn: TableColumn | undefined,
): NumericChartPoint[] {
	return rows.map((row, index) => {
		const labelValue = labelColumn ? row.values[labelColumn.id] : undefined;
		const label =
			typeof labelValue === "string" && labelValue.trim() !== ""
				? labelValue
				: `Row ${index + 1}`;
		const error = row.formulaErrors?.[numericColumn.id] ?? null;
		const rawValue = row.values[numericColumn.id];
		return {
			id: row.id,
			label,
			value: error === null && typeof rawValue === "number" ? rawValue : null,
			error,
		};
	});
}

export function getNumericChartRange(
	points: NumericChartPoint[],
): NumericChartRange | null {
	const values = points.flatMap((point) =>
		point.value === null ? [] : [point.value],
	);
	if (values.length === 0) return null;

	let min = 0;
	let max = 0;
	for (const value of values) {
		min = Math.min(min, value);
		max = Math.max(max, value);
	}
	if (min === 0 && max === 0) max = 1;
	const unitScale = Math.max(Math.abs(min), Math.abs(max));
	const scaledMin = min / unitScale;
	const scaledMax = max / unitScale;
	const span = scaledMax - scaledMin;
	return {
		min,
		max,
		unitScale,
		span,
		zeroPosition: ((0 - scaledMin) / span) * 100,
	};
}

export function getNumericBarLayout(
	value: number | null,
	range: NumericChartRange,
): { left: number; width: number } | null {
	if (value === null) return null;
	const scaledValue = value / range.unitScale;
	const width = (Math.abs(scaledValue) / range.span) * 100;
	return {
		left: value < 0 ? range.zeroPosition - width : range.zeroPosition,
		width,
	};
}
