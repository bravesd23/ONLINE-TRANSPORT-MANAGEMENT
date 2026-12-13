# Vehicle Service Manager

Full-stack fleet booking, trip fare calculation, payment ledger, and financial reporting platform for transport and vehicle-arrangement businesses.

## Architecture Overview

- **Frontend**: React 19 + TypeScript + Vite + Tailwind CSS v4 (`src/components/`, `src/context/`, `src/services/`).
- **Backend**: Node.js + Express REST API (`server.ts`, `src/routes/`, `src/middleware/`, `src/services/`).
- **Database**: PostgreSQL with Drizzle ORM (`src/db/schema.ts`, `src/db/index.ts`, `src/db/drizzle.config.ts`).
- **Authentication & Security**:
  - Admin-provisioned User ID + `bcryptjs` password login issuing JWT access (`15m`) and rotating refresh (`7d`) tokens stored hashed in `refresh_tokens`.
  - Account lockout after 5 consecutive failed attempts (15 minutes), forced password change on first login (`mustChangePassword`), and Google Sign-In support via Firebase Auth.
  - Strict CORS origin allowlist, Helmet headers, rate limiting, Zod validation, and role/ownership middleware.
- **Exports**: `exceljs` for `.xlsx` workbooks and `pdfkit` for formatted invoices, payment receipts, and tabular reports.

## Folder Structure

```text
├── server.ts                  # Express + Vite dev/prod entry point
├── scripts/backup-db.ts       # Daily JSON backup + 30-day retention script
├── docs/postman_collection.json
├── Dockerfile & docker-compose.yml
└── src/
    ├── db/
    │   ├── schema.ts          # PostgreSQL tables, FKs, and indexes
    │   ├── drizzle.config.ts  # Drizzle Kit migration config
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
    ├── utils/                 # calculations.ts & calculations.test.ts
    ├── context/AuthContext.tsx
    └── components/            # LoginView, DashboardView, BookingForm, BookingsListView, etc.
```

## REST API Endpoints

| Group | Method & Path | Access | Description |
| :--- | :--- | :--- | :--- |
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
| Bookings | `GET /api/bookings` | Auth | Search, filter, sort, paginate active bookings |
| Bookings | `POST /api/bookings` | Auth | Create booking (`VSM-YYYY-XXXX`) with auto balance |
| Bookings | `GET /api/bookings/:id` | Auth | Booking details + payment history timeline |
| Bookings | `PUT/DELETE /api/bookings/:id` | Owner/Perm/Admin | Update or soft-delete booking |
| Payments | `GET/POST /api/bookings/:id/payments` | Auth | List or add payment with overpayment blocking |
| Payments | `DELETE /api/bookings/:bId/payments/:pId` | Admin | Soft-delete payment and recalculate balance |
| Receipts | `GET /api/bookings/:id/receipt/pdf` | Auth | PDF booking invoice or `?paymentId=` receipt |
| Dashboard | `GET /api/dashboard/summary` | Auth | KPI totals, today/week/month collections, charts |
| Reports | `GET /api/reports/summary` | Auth | Daily, monthly, vehicle, owner, pending-balance |
| Reports | `GET /api/reports/export/excel` | Auth | Download `.xlsx` workbook |
| Reports | `GET /api/reports/export/pdf` | Auth | Download `.pdf` summary report |
| Admin | `GET /api/audit-logs` | Admin | Filterable paginated activity log |
| Admin | `GET/PUT /api/settings` | Auth / Admin | Business branding, INR formatting, receipt footer |

## Setup & Running Locally

1. Copy `.env.example` to `.env` and populate `SQL_HOST`, `SQL_DB_NAME`, `SQL_USER`, `SQL_PASSWORD`, `SQL_ADMIN_USER`, `SQL_ADMIN_PASSWORD`, `JWT_SECRET`, and `JWT_REFRESH_SECRET`.
2. Install dependencies: `npm install`
3. Apply database schema: `npm run db:push`
4. Run unit tests: `npm test`
5. Start development server: `npm run dev` (runs on port `3000`).

## Production Deployment (Docker & VPS)

### Docker Compose
1. Export production secrets in `.env` (`SQL_PASSWORD`, `JWT_SECRET`, `JWT_REFRESH_SECRET`, `APP_URL`).
2. Start PostgreSQL + application container:
   ```bash
   docker compose up -d --build
   ```
3. Push schema inside the container on first deploy:
   ```bash
   docker compose exec app npm run db:push
   ```

### Daily Database Backups
Schedule `scripts/backup-db.ts` via host `crontab -e`:
```cron
0 2 * * * cd /path/to/app && npx tsx scripts/backup-db.ts >> /var/log/vsm-backup.log 2>&1
```

## Suggested Future Enhancements

- **Automated Payment Reminders**: Schedule WhatsApp Business API or SMS alerts to vehicle owners/customers when a booking balance remains unpaid past the trip date.
- **Driver Assignment & Bata Tracking**: Dedicated driver directory storing license expiry dates, trip allowance (bata), and fuel/toll expense deductions.
- **Live GPS & Trip Milestone Tracking**: Webhook integration with fleet GPS trackers to mark trip dispatch, transit checkpoints, and proof-of-delivery (POD) uploads.
- **GST Tax Invoices & E-Way Bill Reference**: Configurable CGST/SGST/IGST breakdown, HSN/SAC codes, and E-Way bill number fields on PDF invoices.
