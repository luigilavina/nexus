# ADR 0001: Hash registration passwords with Argon2id

- Status: Accepted
- Date: 2026-12-09

## Context

NEX-009 adds account registration. The API must store a one-way password hash and must not return password material. Password hashing parameters need to be recorded with each hash so future sign-in code can verify it and upgrade the work factor when needed.

## Decision

Use the asynchronous Argon2id implementation built into the supported Node.js 24 runtime. Generate a fresh 16-byte cryptographic salt for every password and store the encoded parameters and derived key using a PHC-style string:

`$argon2id$v=19$m=19456,t=2,p=1$<salt>$<hash>`

Use 19,456 KiB of memory, two passes, one lane, and a 32-byte derived key. Do not use a pepper in this flow; it would introduce a new secret-management requirement. Registration returns only the user ID, normalized email, and creation timestamp.

## Consequences

- Node.js 24.15 or newer is required; the built-in Argon2 API was added in Node.js 24.7.
- No third-party password hashing dependency is needed.
- Sign-in must parse and verify the stored parameters, compare derived keys in constant time, and consider rehashing when parameters change.
- The API rate-limits registration to five requests per IP per minute using in-memory storage. This is suitable for the current single-instance development API; deployments with multiple API instances need shared throttling storage.

## References

- [OWASP Password Storage Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html)
- [Node.js 24 Crypto API](https://nodejs.org/download/release/v24.22.3/docs/api/crypto.html#cryptoargon2algorithm-parameters-callback)
