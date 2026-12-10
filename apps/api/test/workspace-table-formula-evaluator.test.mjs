import assert from "node:assert/strict";
import { test } from "node:test";
import {
  MAX_FORMULA_LENGTH,
  MAX_FORMULA_NESTING_DEPTH,
  InvalidFormulaError,
  evaluateFormula,
  getFormulaColumnReferences,
  parseFormulaExpression,
} from "../dist/workspaces/workspace-table-formula-evaluator.js";

const amountColumnId = "b69cb127-97d6-4cb9-8c1a-63617c738d49";
const otherColumnId = "714fc092-a34d-4dd6-90d7-285defe2a913";

function evaluate(expression, columnValues = {}) {
  return evaluateFormula(expression, columnValues);
}

test("evaluates arithmetic with documented precedence and parentheses", () => {
  assert.deepEqual(evaluate("1 + 2 * 3"), { value: 7 });
  assert.deepEqual(evaluate("(1 + 2) * 3"), { value: 9 });
  assert.deepEqual(evaluate("8 / 4 / 2"), { value: 1 });
});

test("evaluates unary minus and stable numeric column references", () => {
  assert.deepEqual(evaluate("--2"), { value: 2 });
  assert.deepEqual(
    evaluate(`-@${amountColumnId} + @${otherColumnId} * 2`, {
      [amountColumnId]: 3,
      [otherColumnId]: 5,
    }),
    { value: 7 },
  );
});

test("collects unique stable references from a validated expression", () => {
  assert.deepEqual(
    getFormulaColumnReferences(
      `@${amountColumnId} + @${otherColumnId} + @${amountColumnId}`,
    ),
    [amountColumnId, otherColumnId],
  );
});

test("propagates blank inputs and rejects missing or non-numeric references", () => {
  assert.deepEqual(
    evaluate(`@${amountColumnId} * 2`, { [amountColumnId]: null }),
    {
      value: null,
    },
  );
  assert.throws(
    () =>
      evaluate(`@${amountColumnId} + @${otherColumnId}`, {
        [amountColumnId]: null,
      }),
    InvalidFormulaError,
  );
  assert.throws(
    () => evaluate(`@${amountColumnId}`, { [amountColumnId]: "3" }),
    InvalidFormulaError,
  );
});

test("returns stable division and non-finite result errors", () => {
  assert.deepEqual(evaluate("1 / 0"), { value: null, error: "#DIV/0!" });
  assert.deepEqual(evaluate("1e308 * 1e308"), {
    value: null,
    error: "#NUM!",
  });
  assert.deepEqual(
    evaluate(`@${amountColumnId}`, { [amountColumnId]: Infinity }),
    {
      value: null,
      error: "#NUM!",
    },
  );
});

test("rejects malformed syntax, unsupported tokens, and code injection", () => {
  for (const expression of [
    "1 +",
    "1 2",
    "Math.max(1, 2)",
    "globalThis.process.exit()",
    'constructor.constructor("return process")()',
    "1; throw new Error()",
    "@__proto__",
    "@00000000-0000-0000-0000-000000000000",
  ]) {
    assert.throws(
      () => parseFormulaExpression(expression),
      InvalidFormulaError,
    );
  }
  assert.equal(
    (() => {
      try {
        parseFormulaExpression("globalThis.process.exit()");
      } catch (error) {
        return error.message;
      }
      return "unexpected success";
    })(),
    "Invalid formula.",
  );
});

test("enforces expression length, syntax-tree node, and nesting limits", () => {
  assert.equal(MAX_FORMULA_LENGTH, 256);
  assert.equal(MAX_FORMULA_NESTING_DEPTH, 16);
  assert.doesNotThrow(() => parseFormulaExpression(`${" ".repeat(255)}1`));
  assert.throws(
    () => parseFormulaExpression(`${" ".repeat(256)}1`),
    InvalidFormulaError,
  );
  assert.doesNotThrow(() =>
    parseFormulaExpression(Array(32).fill("1").join("+")),
  );
  assert.throws(
    () => parseFormulaExpression(Array(33).fill("1").join("+")),
    InvalidFormulaError,
  );
  assert.doesNotThrow(() =>
    parseFormulaExpression(
      `${"(".repeat(MAX_FORMULA_NESTING_DEPTH)}1${")".repeat(MAX_FORMULA_NESTING_DEPTH)}`,
    ),
  );
  assert.throws(
    () => parseFormulaExpression(`${"(".repeat(17)}1${")".repeat(17)}`),
    InvalidFormulaError,
  );
  assert.throws(
    () => parseFormulaExpression(`${"-".repeat(17)}1`),
    InvalidFormulaError,
  );
});
