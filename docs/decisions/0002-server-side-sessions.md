# ADR 0002: Use opaque server-side sessions for browser authentication

- Status: Accepted
- Date: 2026-12-09

## Context

NEX-010 adds sign-in, session verification, and sign-out. The existing web app and API use different ports locally, and the API needs to invalidate a session immediately at sign-out. Session state therefore needs a server-side record and a browser-safe transport.

## Decision

- Generate a cryptographically random 32-byte opaque session token at sign-in. Send it only in a cookie; store only its SHA-256 hash in PostgreSQL.
- Use a host-only, `HttpOnly`, `SameSite=Strict`, `Path=/` cookie. Set `Secure` in production and use the `__Host-` cookie prefix there. Never expose the token in JSON or URLs.
- Give each session a fixed seven-day expiry. Do not extend it on use. Delete it on sign-out and reject expired sessions.
- Require the exact configured `WEB_ORIGIN` on login and logout. Configure CORS for that one origin with credentials enabled. The web client must include credentials in browser requests.
- Require `WEB_ORIGIN` to be an HTTPS origin in production. Local development defaults to `http://localhost:3000` and uses an unprefixed cookie because local HTTP cannot set a `__Host-` cookie.
- Return one generic error for invalid email/password combinations. Perform a dummy Argon2id derivation for missing accounts to reduce response-time differences.

## Consequences

- The database can invalidate a session immediately without waiting for a signed token to expire.
- The session token is not available to client-side JavaScript, but same-origin script execution can still issue requests using the cookie.
- Exact origin checks and `SameSite=Strict` provide the CSRF defense for the current login/logout routes. Apply equivalent origin protection or a CSRF token to future authenticated state-changing routes.
- The session table is shared across API instances, but the current IP rate limiter is in-memory and is not shared across instances.
- The seven-day expiry is absolute. Password reset, session listing/revocation, refresh, idle timeout, and cleanup scheduling are outside NEX-010.
- Production deployment must provide HTTPS for the API and web origin; deployment is outside this ticket.

## References

- [OWASP Session Management Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html)
- [OWASP CSRF Prevention Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html)
- [OWASP CORS Security Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/CORS_Security_Cheat_Sheet.html)
