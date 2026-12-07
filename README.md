# Hard2Soft Dashboard

The workspace runs on the Next.js App Router. Auth.js handles email and password sign-in. PostgreSQL stores accounts, permissions, inventory, audit events, backups, workbook rows, and spreadsheet formulas.

## Run locally

Use Node.js 24. For a fresh workspace, set `H2S_GOOGLE_WORKBOOK_URL` in `.env.local` or pass an exported ORDER SUMMARY workbook to the seed command.

```powershell
npm ci
npm run seed
npm run dev
```

Open http://127.0.0.1:5051. For a production-mode preview, run `npm run build` then `npm start`.

With no `DATABASE_URL`, the seed uses embedded PostgreSQL under `var/postgres` and generates an Auth.js secret in `.env.local`. If the previous workspace exists, the seed copies accounts and password hashes, inventory, audit entries, backups, and the Google workbook from `var/workspace.sqlite`. Sign in again with your existing account. A fresh seed creates `admin@hard2soft.com` and writes the generated initial password to `var/admin-credentials.txt`. Use `H2S_ADMIN_EMAIL` and `H2S_ADMIN_PASSWORD` to choose a fresh administrator. Seed reruns preserve existing accounts, inventory edits, and uploaded workbooks.

## Workbooks and permissions

**Orders Workbook** opens the imported Google **ORDER SUMMARY** workbook. It includes all eight worksheets, saved cell values and formulas, search, and pagination. The inventory ledger continues to drive stock calculations so overlapping order IDs contribute only once.

Admins can upload `.xlsx` and `.csv` files up to 4 MB from **Orders Workbook**. Each upload has its own entry in the workbook picker. Uploading the same content returns the existing entry. For detailed data, Excel files support up to 48 worksheets, 256 columns, and 200,000 populated cells. The viewer displays the workbook's saved values. The original Google workbook can be refreshed separately:

```powershell
npm run seed -- --refresh-google
npm run seed -- "C:\path\to\order-summary.xlsx"
```

**Members & Permissions** lets an Admin create Members, delegate view or manage access, reset passwords, and disable accounts. The server checks the current role and permissions on each protected request. Members with workbook permission can browse the imported and uploaded data.

## Deploy to Vercel

1. Create a Vercel project with the **Next.js** preset, the repository root as the root directory, and Node.js **24.x**. Let Vercel use the default Next.js output configuration.
2. Connect a PostgreSQL database. Set `DATABASE_URL` to its pooled connection string and set a strong `AUTH_SECRET` for each app environment. Keep preview and production on separate databases if both need seeded records.
3. Seed the target database from this workspace with its connection string loaded in the shell or a private env file. For example, use the same `DATABASE_URL` assigned to that deployment in a git-ignored file:

```powershell
node --env-file=.env.vercel.local scripts/seed-next-workspace.js
```

   A fresh remote database without migrated accounts requires `H2S_ADMIN_PASSWORD` for this command. A migration copies the existing account hashes and data to the chosen database. For a fresh workspace, set `H2S_INVENTORY_SEED_FILE` to a local inventory JSON snapshot to bring over existing transactions. Without a snapshot, the inventory starts from its opening balances.
4. Deploy and open `/health`. A seeded installation reports `healthy`. Sign in and confirm the workbook and inventory views.

`var/`, database files, spreadsheets, and instance secrets stay outside the deployment bundle. Inventory backups are stored in PostgreSQL and are available under **Backups & Recovery**. Use your PostgreSQL provider's backup tooling for full workspace recovery, including accounts and workbooks.

## Checks

```powershell
npm test
npm run build
```

Historical diagnostics and real datasets are kept in the original local workspace.

# h2s_inventory_dashbaord
