export const MAX_FORMULA_LENGTH = 256;
export const MAX_FORMULA_NODES = 64;
export const MAX_FORMULA_NESTING_DEPTH = 16;

export type FormulaErrorCode = "#DIV/0!" | "#NUM!";

export type FormulaResult =
	| { value: number | null; error?: never }
	| { value: null; error: FormulaErrorCode };

export class InvalidFormulaError extends Error {
	constructor() {
		super("Invalid formula.");
		this.name = "InvalidFormulaError";
	}
}

type FormulaNode =
	| { kind: "number"; value: number }
	| { kind: "reference"; columnId: string }
	| { kind: "negate"; operand: FormulaNode }
	| {
			kind: "binary";
			operator: "+" | "-" | "*" | "/";
			left: FormulaNode;
			right: FormulaNode;
		};

type Token =
	| { kind: "number"; value: number }
	| { kind: "reference"; columnId: string }
	| { kind: "operator"; value: "+" | "-" | "*" | "/" }
	| { kind: "left-parenthesis" }
	| { kind: "right-parenthesis" }
	| { kind: "end" };

const COLUMN_ID_PATTERN =
	/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const DECIMAL_PATTERN = /^(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/i;

function invalidFormula(): never {
	throw new InvalidFormulaError();
}

function tokenize(expression: string): Token[] {
	const tokens: Token[] = [];
	let index = 0;

	while (index < expression.length) {
		const character = expression[index];
		if (/\s/.test(character)) {
			index += 1;
			continue;
		}

		if ("+-*/".includes(character)) {
			tokens.push({
				kind: "operator",
				value: character as "+" | "-" | "*" | "/",
			});
			index += 1;
			continue;
		}
		if (character === "(") {
			tokens.push({ kind: "left-parenthesis" });
			index += 1;
			continue;
		}
		if (character === ")") {
			tokens.push({ kind: "right-parenthesis" });
			index += 1;
			continue;
		}
		if (character === "@") {
			const match = /^@([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})/i.exec(
				expression.slice(index),
			);
			if (!match || !COLUMN_ID_PATTERN.test(match[1])) return invalidFormula();
			tokens.push({ kind: "reference", columnId: match[1].toLowerCase() });
			index += match[0].length;
			continue;
		}

		const numberMatch = DECIMAL_PATTERN.exec(expression.slice(index));
		if (!numberMatch) return invalidFormula();
		const value = Number(numberMatch[0]);
		if (!Number.isFinite(value)) return invalidFormula();
		tokens.push({ kind: "number", value });
		index += numberMatch[0].length;
	}

	tokens.push({ kind: "end" });
	return tokens;
}

class FormulaParser {
	private index = 0;
	private nodeCount = 0;

	constructor(private readonly tokens: Token[]) {}

	parse(): FormulaNode {
		const expression = this.parseExpression(0);
		if (this.current().kind !== "end") return invalidFormula();
		return expression;
	}

	private parseExpression(nestingDepth: number): FormulaNode {
		let expression = this.parseTerm(nestingDepth);
		while (this.isOperator("+") || this.isOperator("-")) {
			const operator = this.advance();
			if (operator.kind !== "operator") return invalidFormula();
			expression = this.createNode({
				kind: "binary",
				operator: operator.value,
				left: expression,
				right: this.parseTerm(nestingDepth),
			});
		}
		return expression;
	}

	private parseTerm(nestingDepth: number): FormulaNode {
		let term = this.parseUnary(nestingDepth);
		while (this.isOperator("*") || this.isOperator("/")) {
			const operator = this.advance();
			if (operator.kind !== "operator") return invalidFormula();
			term = this.createNode({
				kind: "binary",
				operator: operator.value,
				left: term,
				right: this.parseUnary(nestingDepth),
			});
		}
		return term;
	}

	private parseUnary(nestingDepth: number): FormulaNode {
		if (!this.isOperator("-")) return this.parsePrimary(nestingDepth);
		if (nestingDepth >= MAX_FORMULA_NESTING_DEPTH) return invalidFormula();
		this.advance();
		return this.createNode({
			kind: "negate",
			operand: this.parseUnary(nestingDepth + 1),
		});
	}

	private parsePrimary(nestingDepth: number): FormulaNode {
		const token = this.current();
		if (token.kind === "number" || token.kind === "reference") {
			this.advance();
			return this.createNode(token);
		}
		if (token.kind !== "left-parenthesis") return invalidFormula();
		if (nestingDepth >= MAX_FORMULA_NESTING_DEPTH) return invalidFormula();
		this.advance();
		const expression = this.parseExpression(nestingDepth + 1);
		if (this.current().kind !== "right-parenthesis") return invalidFormula();
		this.advance();
		return expression;
	}

	private createNode<T extends FormulaNode>(node: T): T {
		this.nodeCount += 1;
		if (this.nodeCount > MAX_FORMULA_NODES) return invalidFormula();
		return node;
	}

	private current(): Token {
		return this.tokens[this.index];
	}

	private advance(): Token {
		const token = this.current();
		this.index += 1;
		return token;
	}

	private isOperator(value: "+" | "-" | "*" | "/"): boolean {
		const token = this.current();
		return token.kind === "operator" && token.value === value;
	}
}

export function parseFormulaExpression(expression: string): FormulaNode {
	if (typeof expression !== "string" || expression.length === 0) {
		return invalidFormula();
	}
	if (expression.length > MAX_FORMULA_LENGTH) return invalidFormula();
	return new FormulaParser(tokenize(expression)).parse();
}

function collectReferences(node: FormulaNode, references: Set<string>): void {
	if (node.kind === "reference") {
		references.add(node.columnId);
	} else if (node.kind === "negate") {
		collectReferences(node.operand, references);
	} else if (node.kind === "binary") {
		collectReferences(node.left, references);
		collectReferences(node.right, references);
	}
}

export function getFormulaColumnReferences(expression: string): string[] {
	const references = new Set<string>();
	collectReferences(parseFormulaExpression(expression), references);
	return [...references];
}

type EvaluationValue = number | null | FormulaErrorCode;

function isFormulaError(value: EvaluationValue): value is FormulaErrorCode {
	return value === "#DIV/0!" || value === "#NUM!";
}

function validateReferences(
	node: FormulaNode,
	columnValues: Readonly<Record<string, number | null | undefined>>,
): void {
	if (node.kind === "reference") {
		if (!Object.hasOwn(columnValues, node.columnId)) invalidFormula();
		const value = columnValues[node.columnId];
		if (
			value !== null &&
			value !== undefined &&
			typeof value !== "number"
		) {
			invalidFormula();
		}
		return;
	}
	if (node.kind === "negate") {
		validateReferences(node.operand, columnValues);
		return;
	}
	if (node.kind === "binary") {
		validateReferences(node.left, columnValues);
		validateReferences(node.right, columnValues);
	}
}

function evaluateNode(
	node: FormulaNode,
	columnValues: Readonly<Record<string, number | null | undefined>>,
): EvaluationValue {
	switch (node.kind) {
		case "number":
			return node.value;
		case "reference": {
			if (!Object.hasOwn(columnValues, node.columnId)) return invalidFormula();
			const value = columnValues[node.columnId];
			if (value === null || value === undefined) return null;
			return typeof value === "number" && Number.isFinite(value)
				? value
				: "#NUM!";
		}
		case "negate": {
			const value = evaluateNode(node.operand, columnValues);
			if (value === null || isFormulaError(value)) return value;
			const result = -value;
			return Number.isFinite(result) ? result : "#NUM!";
		}
		case "binary": {
			const left = evaluateNode(node.left, columnValues);
			if (left === null || isFormulaError(left)) return left;
			const right = evaluateNode(node.right, columnValues);
			if (right === null || isFormulaError(right)) return right;
			if (node.operator === "/" && right === 0) return "#DIV/0!";
			const result =
				node.operator === "+"
					? left + right
					: node.operator === "-"
						? left - right
						: node.operator === "*"
							? left * right
							: left / right;
			return Number.isFinite(result) ? result : "#NUM!";
		}
	}
}

export function evaluateFormula(
	expression: string,
	columnValues: Readonly<Record<string, number | null | undefined>>,
): FormulaResult {
	try {
		const parsedExpression = parseFormulaExpression(expression);
		validateReferences(parsedExpression, columnValues);
		const value = evaluateNode(parsedExpression, columnValues);
		if (isFormulaError(value)) return { value: null, error: value };
		return { value };
	} catch (error) {
		if (error instanceof InvalidFormulaError) throw error;
		return { value: null, error: "#NUM!" };
	}
}
