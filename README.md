# Vehicle Service Manager

Full-stack fleet booking, trip fare calculation, payment ledger, shared factory/material catalog, and financial reporting platform for transport and vehicle-arrangement businesses.

## Key Features

- **Role-Based Staff & Admin Portals**: Separate login flows for Administrators and Staff with JWT access (`15m`) + rotating refresh (`7d`) tokens, Firebase Google Sign-In verification, 5-attempt account lockout, and first-login password enforcement.
- **View All, Edit Own Booking Ownership**: All authenticated staff can view all bookings, filter by staff member, and view financial dashboards/reports, while editing, updating, deleting, or recording payments is restricted on the backend to the booking creator (`created_by`), staff with `canManageAll`, or Admins.
- **Shared Master Data & Auto-Suggestions**: Optional **Factory Name** and **Materials** fields (plus vehicles, locations, and customers) entered by any staff member are automatically stored in a shared database (`factories`, `materials`) and surfaced to all staff on future bookings.
- **Real-Time Payment Ledger & Receipts**: Automatic calculation of total paid, remaining balance, and payment status (`Unpaid`, `Partially Paid`, `Fully Paid`) with overpayment protection, full-screen booking detail view, printable receipt modal, native Web Share (PDF & summary text + WhatsApp/Email/Copy fallback), and downloadable PDFKit invoices.
- **Analytics & Exports**: Live KPI dashboard, monthly revenue charts, daily/monthly/vehicle/owner/pending-balance reports, and `.xlsx` / `.pdf` exports.

## Architecture Overview

- **Frontend**: React 19 + TypeScript + Vite + Tailwind CSS v4 (`src/components/`, `src/context/`, `src/services/`).
- **Backend**: Node.js + Express REST API (`server.ts`, `src/routes/`, `src/middleware/`, `src/services/`).
- **Database**: PostgreSQL with Drizzle ORM (`src/db/schema.ts`, `src/db/index.ts`, `src/db/drizzle.config.ts`).
- **Exports**: `exceljs` for `.xlsx` workbooks and `pdfkit` for formatted invoices, payment receipts, and tabular reports.

## Folder Structure

```text
├── .github/workflows/ci.yml   # GitHub Actions CI (lint, unit tests, build)
├── server.ts                  # Express + Vite dev/prod entry point
├── scripts/backup-db.ts       # Daily JSON backup + 30-day retention script
├── docs/postman_collection.json
├── Dockerfile & docker-compose.yml
└── src/
    ├── db/
    │   ├── schema.ts          # PostgreSQL tables (bookings, factories, materials, payments, etc.)
    │   ├── drizzle.config.ts  # Drizzle Kit schema config
    │   ├── index.ts           # pg.Pool connection manager
    │   └── seed.ts            # Idempotent vehicle types, INR settings & sample trips
    ├── lib/
    │   ├── firebase.ts        # Client Firebase Auth
    │   ├── firebase-admin.ts  # Server Firebase Admin ID token verifier
    │   └── jwt.ts             # JWT access/refresh signing & SHA-256 hashing
    ├── middleware/
    │   ├── auth.ts            # Bearer token, forced-password & Admin RBAC
    │   └── error.ts           # Consistent Zod & AppError JSON handler
    ├── routes/                # auth, users, vehicleTypes, bookings, dashboard, reports, admin
    ├── services/              # audit.ts, pdfReceipt.ts, api.ts
    ├── utils/                 # calculations.ts, authorization.ts & Vitest suites
    ├── context/AuthContext.tsx
    └── components/            # LoginView, DashboardView, BookingForm, BookingDetailModal, ReceiptModal, etc.
```

## REST API Endpoints

| Group | Method & Path | Access | Description |
| :--- | :--- | :--- | :--- |
| Health | `GET /api/health` | Public | Service health check |
| Auth | `GET /api/auth/bootstrap-status` | Public | Checks if initial admin setup is required |
| Auth | `POST /api/auth/bootstrap` | Public (1x) | One-time first admin setup (locks automatically after creation) |
| Auth | `POST /api/auth/login` | Public | Credential login with 5-attempt lockout |
| Auth | `POST /api/auth/refresh` | Public | Rotate refresh token and issue new access token |
| Auth | `POST /api/auth/logout` | Public | Revoke refresh token |
| Auth | `POST /api/auth/change-password` | Auth | Update password and clear `mustChangePassword` |
| Auth | `GET /api/auth/me` | Auth | Get current authenticated profile |
| Users | `GET /api/users` | Admin | List all staff/admin accounts |
| Users | `POST /api/users` | Admin | Create staff/admin account |
| Users | `PUT /api/users/:id` | Admin | Edit user, role, `canManageAll`, active state, unlock |
| Users | `POST /api/users/:id/reset-password` | Admin | Set temporary password and force change |
| Users | `DELETE /api/users/:id` | Admin | Delete unused account |
| Types | `GET /api/vehicle-types` | Auth | List vehicle types (`?activeOnly=true`) |
| Types | `POST/PUT/DELETE /api/vehicle-types` | Admin | Manage vehicle categories |
| Bookings | `GET /api/bookings/staff-options` | Auth | List staff options for booking filters |
| Bookings | `GET /api/bookings/suggestions` | Auth | Shared autocomplete lists (factories, materials, locations, customers, vehicles) |
| Bookings | `GET /api/bookings` | Auth | Search, filter, sort, paginate active bookings |
| Bookings | `POST /api/bookings` | Auth | Create booking (`VSM-YYYY-XXXX`) and sync shared catalog data |
| Bookings | `GET /api/bookings/:id` | Auth | Booking details + payment history timeline |
| Bookings | `PUT/DELETE /api/bookings/:id` | Owner/Perm/Admin | Update or soft-delete booking |
| Payments | `GET/POST /api/bookings/:id/payments` | Auth / Owner | List or add payment with overpayment blocking |
| Payments | `DELETE /api/bookings/:bId/payments/:pId` | Admin | Soft-delete payment and recalculate balance |
| Receipts | `GET /api/bookings/:id/receipt/pdf` | Auth | PDF booking invoice or `?paymentId=` receipt |
| Dashboard | `GET /api/dashboard/summary` | Auth | KPI totals, today/week/month collections, charts |
| Reports | `GET /api/reports/summary` | Auth | Daily, monthly, vehicle, owner, pending-balance |
| Reports | `GET /api/reports/export/excel` | Auth | Download `.xlsx` workbook |
| Reports | `GET /api/reports/export/pdf` | Auth | Download `.pdf` summary report |
| Admin | `GET /api/audit-logs` | Admin | Filterable paginated activity log |
| Admin | `GET/PUT /api/settings` | Auth / Admin | Business branding, INR formatting, receipt footer |

## Setup & Running Locally

1. Copy `.env.example` to `.env` and set your PostgreSQL credentials (`SQL_HOST`, `SQL_DB_NAME`, `SQL_USER`, `SQL_PASSWORD`, `SQL_ADMIN_USER`, `SQL_ADMIN_PASSWORD`) and strong `JWT_SECRET` / `JWT_REFRESH_SECRET` values.
2. Install dependencies:
   ```bash
   npm install
   ```
3. Push the Drizzle schema to PostgreSQL:
   ```bash
   npm run db:push
   ```
4. Verify types, tests, and production bundle:
   ```bash
   npm run lint
   npm test
   npm run build
   ```
5. Start the development server:
   ```bash
   npm run dev
   ```
   The app and API will listen on `http://localhost:3000`.

## Production Deployment (Docker & VPS)

1. Configure your production `.env` with `SQL_PASSWORD`, `JWT_SECRET`, `JWT_REFRESH_SECRET`, `APP_URL`, and `CORS_ORIGIN`.
2. Start PostgreSQL + application container:
   ```bash
   docker compose up -d --build
   ```
3. Push the schema on initial deploy:
   ```bash
   docker compose exec app npm run db:push
   ```
4. Schedule daily database backups via `crontab -e`:
   ```cron
   0 2 * * * cd /path/to/app && npx tsx scripts/backup-db.ts >> /var/log/vsm-backup.log 2>&1
   ```

## License

Licensed under the [MIT License](LICENSE).
