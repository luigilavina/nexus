# ADR 0006: Store task due dates as calendar dates

- Status: Accepted
- Date: 2026-12-09

## Context

Task due dates represent a day on the calendar. A time of day or time zone is not part of the product requirement. Storing a deadline as a timestamp can display a different calendar day when clients or servers use different time zones.

## Decision

Represent a task due date as an optional `YYYY-MM-DD` value in the API and a PostgreSQL `DATE` column. New tasks have no due date. Clients clear a due date by sending `null` in a task update. API responses return the date string or `null` without adding a time or time-zone offset.

## Consequences

- Date validation checks both the exact format and that the calendar date exists.
- The web client must treat this value as a calendar date, not parse it as a local timestamp.
- Reminders and deadlines with a time of day require a separate product decision.
