# ClinicOS — Production Go-Live & Deployment Guide

## 1. Clean Database (Zero Fake Data)

Before going live, ensure all fictional development seed records are wiped so the system starts cleanly with your real hospital:

```powershell
npm run db:clean
```

When you open ClinicOS in your browser for the first time on a clean database, it automatically opens the **Hospital Initialization Wizard (`/setup`)** where you enter:
- Your real Hospital/Clinic Name, Legal Name, Registration No, Address, Phone, Email, UHID Prefix, and GSTIN
- Your real Super Administrator account (Name, Email, Strong Password)

Once initialized, `/setup` locks permanently (`403 SETUP_ALREADY_COMPLETED`) and normal login (`/login`) takes over.

---

## 2. Production Environment Variables (`.env`)

Generate strong 64-character random secrets before production startup (ClinicOS enforces strong secrets in `NODE_ENV=production` and exits if weak defaults are left):

```powershell
# PowerShell: generate 64-char secrets
-join ((48..57) + (65..90) + (97..122) | Get-Random -Count 64 | ForEach-Object {[char]$_})
```

Required production variables:
- `NODE_ENV=production`
- `DATABASE_URL` & `DIRECT_URL` (Managed PostgreSQL or Docker Postgres with SSL + automated daily `pg_dump` backups)
- `REDIS_URL` (Managed Redis or Docker Redis)
- `JWT_ACCESS_SECRET` & `JWT_REFRESH_SECRET` (unique 64+ chars)
- `CLIENT_URL` & `API_URL` (your real HTTPS domain, e.g. `https://hms.yourhospital.com`)
- `COOKIE_SECURE=true` (when served over HTTPS)
- Optional live integrations:
  - `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`
  - `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM`
  - `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`

---

## 3. Running in Production

### Single-Command Docker Production Stack
```bash
docker compose -f docker-compose.prod.yml up -d --build
```

### Direct Node.js Production Build & Serve (Windows / Linux VPS behind Nginx/Caddy/Cloudflare)
```powershell
npm run db:migrate:deploy
npm run build
npm run start:prod
```
In production mode (`SERVE_WEB=true`), Express serves the compiled React UI (`apps/web/dist`) alongside `/api/v1` and Socket.IO on port `5000`. Put Nginx, Caddy, or Cloudflare TLS termination in front of port `5000` with HTTPS enabled.
