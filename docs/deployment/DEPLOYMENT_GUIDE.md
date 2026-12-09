# PeopleCore — Free-Tier Cloud Deployment Guide

## A. Recommended Deployment Order
1. **Supabase PostgreSQL + Private Storage** (already provisioned: `employee-documents`, `company-policies`, `payslips`).
2. **Upstash Redis Free** (TLS `rediss://...` endpoint).
3. **Render Free — Python FastAPI Service** (`peoplecore-python`).
4. **Render Free — Express Backend Service** (`peoplecore-backend`).
5. **Vercel Hobby — Next.js Frontend** (`peoplecore-frontend`).
6. **Final URL Synchronization**: Update `FRONTEND_URL`, `APP_URL`, `API_URL`, and `BACKEND_URL` across Render and Vercel, then redeploy.

---

## B. Render Python Service (`peoplecore-python`)
- **Repository**: `https://github.com/MayankAgrawal2005/peoplecore`
- **Root Directory**: `python`
- **Runtime**: Docker (`./python/Dockerfile`) or Python 3.11
- **Build Command** (if native): `pip install -r requirements.txt`
- **Start Command**: `uvicorn app.main:app --host 0.0.0.0 --port $PORT`
- **Health Check Path**: `/health`
- **Required Env Vars**: `APP_ENV=production`, `INTERNAL_SERVICE_TOKEN`, `AI_ENABLED=true`, `AI_PROVIDER=openai_compatible`, `AI_BASE_URL`, `AI_API_KEY`, `AI_MODEL`, `AI_EMBEDDING_PROVIDER`, `AI_EMBEDDING_MODEL`.

---

## C. Render Backend Service (`peoplecore-backend`)
- **Root Directory**: `backend`
- **Runtime**: Docker (`./backend/Dockerfile`)
- **Build Command**: `npm ci && npx prisma generate && npm run build`
- **Start Command**: `node dist/server.js`
- **Migration Command** (run once before start): `npx prisma migrate deploy`
- **Health Check Path**: `/api/v1/health`
- **Worker Strategy on Render Free**: Render Free allows web services (no separate free background worker). Set `ENABLE_WORKER=false` if running web-only or run an inline bounded BullMQ worker only while the web instance is active; email/outbox jobs retry safely on wake.

---

## D. Vercel Frontend (`peoplecore-frontend`)
- **Framework Preset**: Next.js
- **Root Directory**: `frontend`
- **Install Command**: `npm ci`
- **Build Command**: `npm run build`
- **Required Env Vars**:
  - `NEXT_PUBLIC_APP_NAME=PeopleCore`
  - `NEXT_PUBLIC_APP_URL=https://<your-vercel-domain>`
  - `NEXT_PUBLIC_API_BASE_URL=/api/v1`
  - `BACKEND_URL=https://<your-render-backend>.onrender.com` (server-side proxy target for `/api/v1/[...path]`)
  - `NEXT_PUBLIC_DEFAULT_TIMEZONE=Asia/Kolkata`

---

## E. Environment Variable Summary
| Variable | Service | Required | Sensitive | Reuse Local? | Notes |
|---|---|---|---|---|---|
| `DATABASE_URL` | Backend | Yes | Yes | Yes | Supabase pooler URI with `?sslmode=verify-full` |
| `DIRECT_URL` | Backend | Yes | Yes | Yes | Supabase migration URI |
| `REDIS_URL` | Backend | Yes | Yes | **No** | Use Upstash `rediss://` URL in cloud |
| `JWT_ACCESS_SECRET` / `JWT_REFRESH_SECRET` / `COOKIE_SECRET` / `CSRF_SECRET` / `TOKEN_ENCRYPTION_KEY` | Backend | Yes | Yes | Generate new 32+ byte random secrets for prod |
| `INTERNAL_SERVICE_TOKEN` | Backend & Python | Yes | Yes | Generate shared secret | Must match between Backend & Python |
| `PYTHON_SERVICE_URL` | Backend | Yes | No | **No** | `https://<render-python>.onrender.com` |
| `FRONTEND_URL` / `APP_URL` | Backend | Yes | No | **No** | `https://<your-vercel-domain>` (used for Brevo email links) |
| `SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY` | Backend | Yes | Yes | Yes | Server-side only; never `NEXT_PUBLIC_` |
| `BREVO_API_KEY` / `EMAIL_FROM` | Backend | Yes | Yes | Yes | Brevo HTTPS API |
| `AI_API_KEY` / `AI_BASE_URL` / `AI_MODEL` | Python | Optional | Yes | Yes | Groq OpenAI-compatible free tier |

---

## F. Free-Tier Hosting Limitations
- **Cold Starts & Sleeping**: Render Free sleeps after 15 minutes of inactivity (~30–50s wake latency).
- **Background Worker Availability**: Continuous 24/7 BullMQ worker execution is not guaranteed on free web tiers without an external cron trigger or paid worker.
- **Database & Redis Quotas**: Supabase Free connection limits require pooled `DATABASE_URL` at runtime; Upstash Free has daily command limits.
