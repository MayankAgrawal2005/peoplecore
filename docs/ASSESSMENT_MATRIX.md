# PeopleCore — Assessment Coverage Matrix

| Assessment | Scope | Implementation Evidence | Status |
|---|---|---|---|
| **01 — HRMS Frontend** | Next.js App Router, 6 role dashboards, Light/Dark themes, responsive shell, Recharts, forms | `frontend/src/app/dashboard/*`, `frontend/src/features/*`, `frontend/src/components/DashboardShell.tsx` | Implemented and verified (Playwright Chromium 6/6 passed at 390/768/1440px + all 6 role logins) |
| **02 — HRMS Backend APIs** | Modular Express + TypeScript, Zod validation, standardized errors, Swagger/OpenAPI | `backend/src/app.ts`, `backend/src/modules/*`, `backend/src/middleware/errorHandler.ts` | Implemented and verified |
| **03 — HR Database Model** | Normalized Prisma schema, multi-tenancy, composite keys, pgvector `KnowledgeChunk` | `backend/prisma/schema.prisma`, `backend/prisma/seed.ts` | Implemented (`prisma generate` verified; cloud migration pending `DATABASE_URL`) |
| **04 — HR Data Security** | RBAC matrix, salary field isolation, CSRF, rotating refresh tokens, audit logs | `backend/src/security/permissions.ts`, `backend/src/middleware/auth.ts`, `backend/tests/security-and-domain.test.ts` | Implemented and verified |
| **05 — Python Payroll Engine** | `Decimal` arithmetic, `ROUND_HALF_UP`, proration, overtime, exception handling | `python/app/payroll/engine.py`, `python/tests/test_payroll_and_ai.py` | Implemented and verified |
| **06 — FastAPI Workforce Analytics** | Headcount, attendance, attrition, leave utilization, division-by-zero protection | `python/app/analytics/router.py`, `backend/src/modules/analytics/analytics.routes.ts` | Implemented and verified |
| **07 — Attendance & Leave Engine** | UTC punches, overnight shifts, overlap checks, transactional balance reservations, Leave Agent | `backend/src/modules/attendance/*`, `backend/src/modules/leave/*`, `python/app/agents/leave_agent.py` | Implemented and verified |
| **08 — Third-Party Integrations** | Brevo email, iCalendar ICS, Supabase Storage signed URLs, Razorpay Test Mode, MCP tools | `backend/src/integrations/brevo.ts`, `backend/src/modules/calendar/*`, `backend/src/modules/sandbox/*` | Implemented, external verification pending credentials |
| **09 — Docker HRMS Stack** | Multi-stage Dockerfiles, non-root users, `docker-compose.yml`, `docker-compose.cloud.yml` | `backend/Dockerfile`, `python/Dockerfile`, `frontend/Dockerfile`, `docker-compose*.yml` | Implemented and verified (all 6 containers running & healthy via `docker compose up -d --build`) |
| **10 — Git & Payroll Governance** | Direct-main atomic commits, `CODEOWNERS`, PR/migration/payroll/AI checklists, `CHANGELOG.md` | `.github/pull_request_template.md`, `CODEOWNERS`, `CHANGELOG.md` | Implemented (direct-main deviation documented per owner instruction) |
| **11 — HRMS CI/CD** | GitHub Actions CI for backend, Python, frontend, and secret scanning | `.github/workflows/ci.yml` | Implemented |
| **12 — Payroll & HR Testing** | Vitest, pytest, golden AI security evals, Playwright smoke spec | `backend/tests/*`, `python/tests/*`, `frontend/tests/*` | Implemented and verified (unit/API/Python suites) |
| **13 — HRMS API Documentation** | OpenAPI 3.0 spec, Swagger UI, Postman collection | `backend/src/app.ts`, `postman/PeopleCore.postman_collection.json` | Implemented |
| **14 — Secure HRMS Deployment** | `render.yaml`, Vercel-ready `frontend/`, encrypted backup/restore script | `render.yaml`, `scripts/backup-restore.sh` | Implemented, external verification pending deployment |
| **15 — HRMS Incident Simulation** | Reproducible incident playbooks & regression tests | `docs/incidents/INCIDENT_REPORTS.md` | Implemented and verified |
