# ADR 0008: Define a bounded formula model for Smart Tables

- Status: Accepted
- Date: 2026-12-10

## Context

The product includes basic formulas in Smart Tables, which currently store only typed values (`TEXT`, `NUMBER`, `DATE`, and `BOOLEAN`) in table rows. Formula behavior must be consistent across API clients and the existing sort, filter, and CSV workflows. The product is not intended to become a full spreadsheet engine. See the [product vision](../PRODUCT.md#modules) and [architecture](../ARCHITECTURE.md).

## Decision

- A formula belongs to a computed table column. One expression applies to every row in that column; members do not edit formula results cell by cell.
- The first implementation supports numeric formulas only. Expressions contain finite decimal literals, references written as `@<column-id>` to existing `NUMBER` input columns, parentheses, unary minus, and the `+`, `-`, `*`, and `/` operators. Multiplication and division have precedence over addition and subtraction; parentheses override precedence. The editor should offer a column picker that inserts valid reference tokens. Functions, cross-row references, and references to other formula columns are unsupported.
- Column references are resolved to stable column IDs when a formula is saved. Renaming a referenced column therefore does not silently change the formula's meaning. Deleting a referenced input column must be rejected until dependent formulas are updated or removed.
- Formula definitions are stored with their table column. Results are derived from the current row values on the server and are not written into row JSON. The API returns derived numeric values with the authorized rows so web clients use the same result for display, sorting, filtering, and CSV export. A row with calculation errors includes an optional `formulaErrors` map keyed by formula column ID; its values are the stable error codes `#DIV/0!` and `#NUM!`. Blank results are omitted from `values`, and formula errors sort and filter as missing values.
- Formula columns cannot be assigned through row create, update, bulk create, or CSV import. CSV exports include computed formula results; imports require every writable input header and ignore any included formula-column values so exported files can be safely re-imported.
- A blank referenced input produces a blank result. Division by zero produces `#DIV/0!`; non-finite results produce `#NUM!`, never `NaN` or infinity. Formula errors sort and filter as missing values and are exported as literal error text. Invalid syntax and unsupported references are rejected when a formula is saved.
- Formula evaluation happens only after workspace authorization. Implementations must parse a restricted grammar into a bounded syntax tree and evaluate that tree; they must never use `eval`, `Function`, or another dynamic code execution mechanism.
- The initial evaluator limits each expression to 256 characters, 64 syntax-tree nodes, and nesting depth 16. It must reject invalid syntax, unsupported references, and calculations that exceed these limits without affecting other rows.

## Alternatives considered

- **Evaluate formulas only in the browser:** rejected because clients could disagree on values and API consumers could not reliably sort, filter, or export computed results.
- **Persist every computed result in row JSON:** rejected because edits to source values could leave stale formula results and require transactional recalculation.
- **Use a general-purpose expression or spreadsheet engine:** rejected for the initial product scope; it adds syntax, dependency, and security surface that basic numeric formulas do not require.
- **Allow formula-to-formula and cross-row references initially:** rejected because they introduce dependency graphs, cycle handling, and recalculation ordering before users need them.

## Consequences

- Formula support requires a safe server-side parser and evaluator, formula metadata on columns, and API validation that excludes computed values from writes.
- Formula results remain consistent for all authorized clients and can participate in existing row views without becoming stored source data.
- The first release is intentionally limited to per-row numeric calculations. Functions, dates, text expressions, formula chaining, and cross-row calculations require a separate product decision.
- The row API and CSV import/export contracts must distinguish writable input columns from computed formula columns.
