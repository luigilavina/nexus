# ADR 0012: Store small profile photos in PostgreSQL

- Status: Accepted
- Date: 2026-12-11

## Context

NEX-084 adds an optional profile photo to the account profile. The project needs private storage that persists with the existing account database. This ticket must not introduce AWS or another storage service.

## Decision

Store one photo per user in a separate `profile_photos` PostgreSQL table keyed by the account's user ID. Accept JPEG, PNG, and WebP files up to 2 MiB, validate the declared media type against the file signature, and serve the bytes only through the authenticated profile-photo API with private, non-cacheable response headers. Keep photo bytes out of generic account responses.

## Consequences

- Database backups include profile photos, and deleting a user cascades to its photo.
- The file-size limit bounds database and request memory use for each photo.
- The design avoids public URLs, object-storage credentials, a new service, and new dependencies.
- Reconsider storage only in a separately approved ticket if measured usage exceeds this small, private account-photo need.
