# Changelog

All notable changes to PeopleCore are documented in this file.

## [1.0.0] - 2026-12-09
### Added
- Multi-tenant HRMS architecture with PostgreSQL + Prisma ORM, Express API, FastAPI processing engine, and Next.js App Router frontend.
- Role-based and resource-level authorization for `SUPER_ADMIN`, `COMPANY_ADMIN`, `HR_OFFICER`, `MANAGER`, `PAYROLL_SPECIALIST`, and `EMPLOYEE`.
- Company registration, email verification, staff/employee invitations, and onboarding workflows.
- Attendance & shift engine with overnight shift support, IANA timezones, and auditable corrections.
- Transactional leave engine with accrual, carry-forward, holiday/weekly-off exclusion, and multi-step approvals.
- Decimal-based Python payroll engine with idempotency keys, immutable snapshots, separate approval, PDF payslips, and simulated bank-file CSV exports.
- Performance reviews, secure document management, offboarding, workforce analytics, Brevo email, iCalendar ICS feeds, and Redis/BullMQ background jobs.
- PeopleCore HR Assistant with pgvector retrieval, deterministic mock provider, and checkpointed Leave Assistance Agent with MCP-compatible tool adapter.
- Docker Compose stacks, GitHub Actions CI, incident simulation suite, and comprehensive assessment documentation.
