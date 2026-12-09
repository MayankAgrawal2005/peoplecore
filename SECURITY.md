# Security Policy

## Scope
PeopleCore is an educational HRMS platform built with synthetic data only. It must never be used to process real employee PII, real banking instructions, or real monetary disbursements.

## Security Controls
- Multi-tenant isolation enforced via server-side organization context, composite foreign keys, and tenant-scoped queries.
- Argon2id password hashing, short-lived JWT access tokens, rotating refresh sessions with reuse detection, and HTTP-only cookies.
- CSRF double-submit / header protection on state-changing requests.
- Field-level salary authorization and manager reporting-scope checks.
- Private Supabase Storage buckets with short-lived signed URLs and strict MIME/size/signature validation.
- AI prompt injection guardrails, tenant/role-filtered retrieval, and explicit human confirmation bound to an idempotency key for write actions.

## Reporting Issues
Do not commit secrets, `.env` files, or private keys. Report security concerns via GitHub Issues or directly to the repository owner.
