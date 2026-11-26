# ClinicOS Master Architectural & Execution Brief

This repository implements **ClinicOS**, a real-world, tenant-aware, real-time Hospital & Clinic Management SaaS Platform.

## Reference Artifacts
- Primary UI Reference: [ClinicOS Claymorphism Hospital Dashboard.png](./ClinicOS%20Claymorphism%20Hospital%20Dashboard.png)
- Implementation Tracker: [PROJECT_PLAN.md](./PROJECT_PLAN.md)
- Architecture Docs: [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md), [docs/DATABASE.md](./docs/DATABASE.md), [docs/API.md](./docs/API.md), [docs/WORKFLOWS.md](./docs/WORKFLOWS.md), [docs/SECURITY.md](./docs/SECURITY.md)

## Non-Negotiable Engineering Rules
1. Frontend React components strictly use `.jsx` (JavaScript, never TypeScript/TSX).
2. Backend uses Node.js ES Modules (`.js`) with Prisma ORM + PostgreSQL + Zod + Socket.IO + BullMQ/Redis.
3. No mock data in runtime APIs; all dashboard stats, schedules, labs, pharmacy stock, IPD beds, billing, and reports persist in PostgreSQL.
4. Double booking, negative stock, double bed allocation, overwriting signed clinical records, unverified final lab reports, and trusting client-side payment status are all prevented at service and database constraint levels.
5. UI follows the Claymorphism design system and passes Playwright responsive checks from `320x568` up to `3840x2160`.
