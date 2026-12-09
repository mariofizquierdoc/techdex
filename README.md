# techdex
Inventory for tech devices in the company.

Track every device: who has it, their job title and location, its condition, and a dated history of
everything that happened to it (bought, assigned, returned, repaired, notes).

## Stack
Next.js 15 (App Router, Server Actions) · TypeScript · Prisma 6 + SQLite · Auth.js v5 · Tailwind + shadcn/ui · Vitest

## Getting started
```bash
npm install
cp .env.example .env          # then set AUTH_SECRET (npx auth secret) and seed passwords
npm run db:migrate            # creates prisma/dev.db
npm run db:seed               # admin + viewer accounts, categories, sample data
npm run dev                   # http://localhost:3000
```
Default seed accounts (change them in `.env` before seeding, or reset their passwords under **Users**):

| Role   | Email                | Password     |
|--------|----------------------|--------------|
| Admin  | `admin@example.com`  | `admin1234`  |
| Viewer | `viewer@example.com` | `viewer1234` |

## Roles
- **Admin**: create/edit/delete items, assign, return, record repairs, manage people, categories and users.
- **Viewer**: read-only access to everything except the settings pages.

Permissions are enforced in every server action (`requireAdmin()` in `src/lib/authz.ts`), not just hidden in the UI.

## Data model
- **Branch** (Guayaquil, Quito, Cuenca, Manta, Machala) and **Department**: managed lists under **Settings**.
- **Person**: someone who can hold equipment or services (name, email, department, branch, current job title,
  active). Deactivate people who leave; their history stays.
- **Location**: a place inside a branch (office, floor, storeroom), shown as "Branch › Location".
- **Category**: with an asset tag prefix (`LT`, `DT`, `MN`…). A blank asset tag is generated as `LT-0001`, `LT-0002`…
- **Item**: asset tag, serial, category, brand/model, description, free-form specs (CPU, RAM, AnyDesk ID…), price,
  purchase date, invoice/PO number, warranty expiry, condition, ownership (`Owned`, `Leased`, `Outsourced`) with
  an optional lease contract, status (`In use`, `In storage`, `In repair`, `Retired`) and current location.
  A monitor or UPS can be **attached** to a PC (one level); it then follows the PC when it is assigned, returned,
  moved or retired.
- **Assignment**: one row per holding period: item, the person *or department* holding it, job title and location
  at hand-over, start and end date. The open row (no end date) is the current holder.
- **ItemEvent**: the item history. Each event has the real-world date it happened, notes, the assignment it belongs
  to, the location after it, a repair cost for repairs, and from/to status only when the status changed. Items with
  history can't be deleted; retire them instead.
- **Vendor** and **Service**: phone lines, PBX and printer lease contracts, internet links, licences, domains, SSL
  certificates and hosting, with holder (person or department), branch, price per billing period, renewal date
  and status (`Active`, `To replace`, `To cancel`, `Cancelled`). A contract groups its lines and leased items.
- **ServiceEvent**: the service history (created/imported, holder, price, renewal, status, notes).

All changes to status, holder, location or condition go through `src/lib/inventory.ts` (items) and
`src/lib/services.ts` (services), which write the event and update the record in a single transaction.

## Scripts
| Command | What it does |
|---|---|
| `npm run dev` | Dev server |
| `npm run build && npm start` | Production build / server |
| `npm test` | Unit tests (uses a throwaway `prisma/test.db`) |
| `npm run lint` | ESLint |
| `npm run db:migrate` | Apply / create migrations |
| `npm run db:seed` | Seed accounts, categories and sample data (sample items only on an empty DB) |
| `npm run db:studio` | Browse the database in Prisma Studio |
| `npm run import:extract` | Read the inventory spreadsheets into a review workbook (see below) |
| `npm run import:load` | Load the reviewed workbook (`--dry-run` first) |

## Importing the spreadsheets
A one-off import of `INVENTARIO SISTEMAS.xlsx` and `Lineas, planes y convencional.xlsx`, in three steps:

1. **Extract**: writes `import/review.xlsx` and `import/report.md`. Nothing touches the database.
   ```
   npm run import:extract -- --inventory "<INVENTARIO SISTEMAS.xlsx>" --lines "<Lineas, planes y convencional.xlsx>" --people "<people.csv|xlsx>"
   ```
   The people list needs the columns Name, Email, Department, Job title and Branch (Spanish headers such as
   Nombre, Correo, Departamento, Cargo and Sucursal work too). Email is required.
2. **Review**: read `report.md` (duplicates, holders without a match), then edit the workbook: the *How to* sheet
   explains each column. Every holder needs a match (`person:<email>`, `department:<name>` or `storage`), and
   duplicates are resolved with *Merge into* or *Skip*.
3. **Load**: `npm run import:load -- --dry-run` checks everything and loads into a throwaway copy of the database,
   then prints what would be created. Repeat until it is clean, then run `npm run import:load` (a backup of the
   database is written next to it first). The load refuses a database that already has items or services unless
   given `--allow-nonempty`.

**Privacy.** The `import/` folder holds personal data and is git-ignored. The importer reads only the columns it
needs. In the computer blocks it never reads columns E–J or L–P (IP, Office, email, antivirus, licences and
activation keys). Any cell that looks like a password, key, login or IP address is dropped and only counted.
Passwords are never stored in techdex.

## Deploying (Windows Server intranet)
1. Install Node.js LTS and [NSSM](https://nssm.cc).
2. In the project folder: `npm ci`, create `.env` (set `DATABASE_URL="file:./prod.db"`, a fresh `AUTH_SECRET`,
   `AUTH_TRUST_HOST=true`, `AUTH_URL`, strong seed passwords), then
   `npx prisma migrate deploy`, `npm run db:seed` (first time only), `npm run build`.
3. Run as a service: `nssm install techdex "C:\Program Files\nodejs\npm.cmd" "start -- -p 3000"`,
   set its `AppDirectory` to the project folder, then `nssm start techdex`.
4. Expose it: open TCP 3000 in Windows Firewall, or (better) put IIS with URL Rewrite + ARR in front as a reverse
   proxy with an HTTPS certificate from your internal CA.

To update: `git pull`, `npm ci`, `npx prisma migrate deploy`, `npm run build`, `nssm restart techdex`.
Use `migrate deploy` on servers, never `migrate dev` or `migrate reset`.

## Backups
All data lives in a single SQLite file (`prisma/dev.db` locally, `prisma/prod.db` on the server). Back it up by
copying that file while the app is stopped, or with `sqlite3 prod.db ".backup backup.db"` while it runs.
