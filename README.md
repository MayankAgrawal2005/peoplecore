# PeopleCore — Employee Lifecycle, Attendance, Leave & Payroll Platform

PeopleCore is a multi-tenant, educational HRMS & Payroll SaaS platform built with Next.js App Router, Express + Prisma + PostgreSQL (`pgvector`), FastAPI (Python `Decimal` payroll, workforce analytics, and grounded AI/agent orchestration), Redis/BullMQ, Brevo transactional email, and private Supabase Storage.

> **Educational & Synthetic Data Notice:** PeopleCore is designed strictly for educational use with synthetic data. It does not perform real payroll disbursements, real bank submissions, or statutory tax filings.

## Architecture

```mermaid
flowchart LR
  User["Browser (Next.js App Router)"] -->|Same-Origin /api/v1| Proxy["Next.js Rewrite Proxy"]
  Proxy -->|HTTP + Cookies + CSRF| API["Express API (TypeScript + Prisma)"]
  API -->|SQL / pgvector| DB["Supabase Cloud PostgreSQL"]
  API -->|Queues / Rate Limits| Redis["Redis / BullMQ"]
  API -->|Internal Token| Py["FastAPI Processing Engine"]
  API -->|HTTPS API| Brevo["Brevo Email"]
  API -->|Signed URLs| Storage["Supabase Private Storage"]
```

## Quick Start (Local Development)

1. **Copy environment templates** (already initialized if `.env` was missing):
   - `backend/.env.example` → `backend/.env`
   - `frontend/.env.example` → `frontend/.env`
   - `python/.env.example` → `python/.env`
2. **Database migration & seed** (configure `DATABASE_URL` and `DIRECT_URL` in `backend/.env` first):
   ```bash
   cd backend
   npx prisma migrate deploy
   SEED_ENABLED=true SEED_DEMO_DATA=true SEED_PASSWORD=12345678 npx prisma db seed
   ```
3. **Start services with Docker Compose**:
   ```bash
   docker compose up -d --build
   ```
   Or run each service locally:
   - Python: `cd python && uvicorn app.main:app --host 0.0.0.0 --port 8000`
   - Backend: `cd backend && npm run dev`
   - Frontend: `cd frontend && npm run dev`

## API Documentation
- Swagger UI: `http://localhost:4000/api/docs`
- OpenAPI JSON: `http://localhost:4000/api/openapi.json`
- Postman Collection: [PeopleCore.postman_collection.json](postman/PeopleCore.postman_collection.json)

## Assessment & Incident Documentation
- [Assessment Matrix](docs/ASSESSMENT_MATRIX.md)
- [Architecture & Workflows](docs/architecture/OVERVIEW.md)
- [Incident Simulation Reports](docs/incidents/INCIDENT_REPORTS.md)
