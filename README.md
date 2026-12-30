# Vehicle Management System (Production Ready)

Multi-user, multi-role, multi-department vehicle management system built with
**Next.js + React + TypeScript + SQLite** (better-sqlite3), with proper
authentication and server-side authorization.

## Features

- **Authentication**: email/password login, bcrypt password hashing, httpOnly JWT
  session cookie (12h), login rate limiting, change password, user deactivation
  immediately revokes access
- **Authorization (server-enforced)**:
  - Admin — everything, including users, departments, organization settings
  - Driver / Secretary — raise service requests and record expenses for their
    own department; drivers update odometer
  - Department Manager — approve/reject requests of their own department only
  - Maintenance Incharge — select garage (in-house/external), approve/reject,
    start and complete work
  - CEO Office — final approval/rejection
  - Department scoping: non-global roles only see their department's vehicles,
    drivers, requests and expenses
- **Approval workflow**: Driver/Secretary raises → Department Manager →
  Maintenance Incharge (garage selection) → CEO Office final approval →
  work completion auto-records the expense and resets the service schedule
- **Product inventory**: SKU, category, unit, purchase/sale price, stock qty,
  minimum-stock alerts, supplier, store/workshop, stock in/out with full
  movement history, inventory value
- **Services catalog**: labour services with code, category, fixed price, duration
- **Line items on service requests**: while raising a request, select products
  and services with quantity — prices are taken from the catalog on the server,
  estimated cost is calculated automatically, stock warning if quantity exceeds
  available stock
- **Stock deduction**: completing a request deducts product stock and records
  stock movements automatically
- **Billing / invoices**: generate invoice from a completed request with
  product + service line items, discount, tax %, grand total, printable invoice,
  mark paid, outstanding tracking
- **POS Store** (Secretary and above roles only — Driver has no access):
  barcode scanning (USB scanner / manual SKU-barcode entry), tap-to-add product
  grid, cart with quantity controls, customer details, discount, tax, cash/card/
  transfer payment, change calculation, atomic stock deduction, printable
  receipt with organization header/footer and sale barcode, recent sales list
- **Barcodes**: every product has a unique barcode (EAN-13 auto-generated when
  blank), shown in inventory with printable barcode labels (name, price,
  organization) for sticking on products
- **Vehicles**: assignment (which driver has which vehicle), status, odometer,
  insurance/registration expiry, service interval tracking
- **Workshops**: in-house workshop + external garages, specialties, jobs, spend
- **Expenses**: fuel, maintenance, repair, tyres, insurance, etc. per
  vehicle/department
- **Maintenance reminders**: service due by km/date, insurance, registration,
  driver licence expiry
- **Organization / Company profile page** (Admin only): logo upload with
  preview, brand color presets + picker, company name, tagline, license number,
  registration number, tax/VAT number, phone, email, website, address, city,
  country, currency, bank details and invoice footer note — with a live invoice
  preview. This single source of truth appears consistently on every invoice,
  job card, report, and the app sidebar; non-admin users get a read-only view
- **Print generation**: service request / job card with approval history and
  signature blocks (Print / Save PDF)
- **Report generation**: date-range expense reports by vehicle, department,
  category and garage, product consumption, service revenue, billing summary
  (billed/paid/outstanding), inventory value and low-stock list, printable / PDF
- **Modern UI**: Tailwind CSS, Facebook-style clean cards, blue theme, sidebar
  with icons and notification badges, avatar profile, rounded modals
- **SQLite database**: WAL mode, foreign keys, indexes, automatic schema
  creation and demo seeding on first run

## Run locally

```bash
cp .env.example .env   # set JWT_SECRET
npm install
npm run dev
```

Open http://localhost:3000 and login.

### Demo accounts (seeded on first run)

Password for all demo users: value of `SEED_PASSWORD` (default `ChangeMe@123`).
**Change passwords / deactivate demo users before real use.**

| Email | Role | Department |
|---|---|---|
| admin@example.com | Admin | — |
| ahmed@example.com | Driver | Operations |
| ravi@example.com | Driver | Administration |
| sara@example.com | Secretary | Administration |
| omar@example.com | Department Manager | Operations |
| lina@example.com | Department Manager | Administration |
| khalid@example.com | Maintenance Incharge | Vehicle Maintenance |
| ceo.office@example.com | CEO Office | CEO Office |

## Production deployment

### Option A: Docker (recommended)

```bash
# edit JWT_SECRET and SEED_PASSWORD in docker-compose.yml first
docker compose up -d --build
```

App on http://localhost:3000, SQLite data persisted in the `vms-data` volume.
Put it behind a reverse proxy (Nginx/Caddy) with HTTPS for real deployment.

### Option B: Node server

```bash
cp .env.example .env   # set JWT_SECRET, DATABASE_PATH
npm ci
npm run build
npm start
```

## Environment variables

| Variable | Purpose |
|---|---|
| `JWT_SECRET` | **Required in production.** Long random secret for session signing |
| `DATABASE_PATH` | SQLite file path (default `./data/vms.db`) |
| `SEED_PASSWORD` | Password for seeded demo users (first run only) |

## Backup

Back up the SQLite file at `DATABASE_PATH` (with WAL, also copy `-wal`/`-shm`
files, or run `sqlite3 vms.db ".backup backup.db"`).

## Project structure

```
app/
  page.tsx                 Main shell: sidebar, dashboard and screen routing
  layout.tsx / globals.css App shell, Tailwind design system, print styles
  icon.svg                 App favicon
  api/auth/*               login / logout / me / change-password
  api/bootstrap/           role-scoped data for the logged-in user
  api/requests/            create request + approval workflow actions
  api/pos/sales|void       POS checkout (idempotent) and controlled void
  api/vehicles|expenses|drivers|departments|garages|users|organization/
  api/products|services|invoices/
components/
  PosStore.tsx             Barcode POS: scan, cart, checkout, recent sales
  RequestCard.tsx          Service request card with approval actions
  ModalForm.tsx            All create forms (vehicle, request+items, product...)
  OrganizationForm.tsx     Company profile with live invoice preview
  Reports.tsx              Reports + print report
  ConsistencyCheck.tsx     Data consistency audit panel
  AuthScreens.tsx          Login + forced password change
  Barcode.tsx              EAN-13 / Code128 barcode rendering
  print.tsx                Invoice, job card, POS receipt, barcode labels
lib/
  db.ts                    SQLite connection, schema migration, demo seeding
  auth.ts                  JWT session, role checks, password-change guard
  data.ts                  Department/role-scoped data loading
  validate.ts / barcode.ts Input validation, EAN-13 generation
  format.ts                Money/date formatting, service-due calculation
  types.ts / seed.ts       TypeScript models + demo seed data
scripts/
  test-approval-flow.py    35 approval-flow security tests
middleware.ts              CSRF origin + content-type guard for APIs
```

## Screenshots

_Screenshots / demo video coming soon._

## Author

**Abhishek Kumar** — Web Developer (Next.js, React, TypeScript; ASP.NET Core & AWS developing)
[LinkedIn](https://www.linkedin.com/in/abhishek-kumar-web-developer/) · [GitHub](https://github.com/freelancemrel-byte)
