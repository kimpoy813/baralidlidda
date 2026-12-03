# BaraAction

Web-based Community Handling System with Data Analytics for the Municipality of Lidlidda, Ilocos Sur.

A database-backed thesis implementation for centralized, multi-barangay complaint handling. Three roles only: DILG Super Administrator, Barangay Administrator, Resident. Descriptive analytics only.

## Development setup

Requirements: Node.js 20.9+ (22 recommended), npm, and a PostgreSQL database (Neon works). Use a separate development database. Do not store real complaints during evaluation.

1. Clone the repository.
2. Run `npm install`.
3. Copy `.env.example` to `.env`. Supply DATABASE_URL, APP_ORIGIN (http://localhost:3000 for local development), BOOTSTRAP_EMAIL and a unique BOOTSTRAP_PASSWORD of at least 12 characters.
4. Initialize the schema and first DILG account: `node --env-file=.env scripts/setup.mjs`. The script is also available as npm run db:setup when the environment variables are already loaded. It creates the account only if the email does not exist. Remove the bootstrap password from the environment afterward.
5. Run `npm run dev`, then open http://localhost:3000.
6. Sign in with your bootstrap DILG account. Add participating barangays and their administrator accounts. Residents can then register for an active barangay.

Do not use shared or default administrator passwords. Confirm all barangay names, categories, institutional branding permissions, privacy notices and data-sharing arrangements with stakeholders.

## Development and deployment

- `npm test` runs the pure policy and password tests after dependencies are installed.
- `npm run build` creates a production build; `npm start` runs it.
- For Vercel, import this GitHub repository, set DATABASE_URL and APP_ORIGIN to the exact deployed HTTPS origin, and initialize the database separately before serving users. Use a pooled PostgreSQL connection string. Do not place credentials in the repository. On preview deployments, set the matching origin or use a separate preview environment.
- Application: Next.js Node.js route handlers render server-side HTML, with responsive custom CSS. PostgreSQL is accessed through parameterized pg queries, without an ORM. This avoids generated clients and simplifies deployment.
- Optional evidence uses private PostgreSQL bytea storage with a 3 MB limit and authenticated downloads, not a public file bucket. For production scale, migrate to authorized private object storage and malware scanning.
- A resized copy of the supplied Lidlidda seal is included; replace it with an authorized high-resolution version for production print.
- Reports: aggregate CSV export and A4 print layout (browser Print / Save as PDF); no separate server-generated PDF library.

## Features implemented

- Resident registration, hashed passwords, expiring database-backed sessions and basic login throttling.
- Barangay configuration, administrator creation/deactivation, and configurable redacted DILG status-record access.
- Resident online and administrator walk-in complaint filing, optional evidence, unique random tracking reference, acknowledgment print view.
- Classification, personnel directory, assignment, status transitions, resident-visible updates, internal notes, additional information and resolution history.
- Role-scoped queries, database constraints for barangay relationships, notifications, audit events.
- Search and filters; summary counts, category frequency, status distribution, submission channel, barangay comparison and filing-cohort resolution trends.
- Role-specific responsive pages, local municipal seal and navy/blue/gold design tokens.

## Analytics definitions

All metrics summarize stored complaint records. Date filters use filing dates in Asia/Manila. Resolution rate = currently resolved or closed complaints with a recorded resolution divided by all complaints filed in the selected cohort. Average duration is elapsed calendar days for those resolved complaints. Reopening clears the current resolution timestamp; the historical status events remain. Monthly resolution columns are cohort-based, not a count of resolutions occurring in that month. No forecasts, machine learning or sentiment analysis.

## Scope and limitations

This is an initial implementation, not an officially approved or production-certified municipal system. The legal authority to resolve disputes remains with the appropriate officials; the application records actions only. No real complaint data, verified respondent counts, approved barangay coverage or research findings are included.

Before production: conduct an independent security and privacy review, validate the build and end-to-end workflows against a real test database, approve retention/backup and deletion procedures, implement verified account recovery, accessibility testing, upload malware screening, comprehensive rate limits and abuse controls, and confirm hosting/data-sharing arrangements. Current DILG detail access is redacted only; it never grants raw evidence or complainant details. The UI includes account assistance rather than a self-service recovery workflow. Walk-in complaints are tracked through the barangay office; secure guest tracking/account linking is not implemented. No SMS/email delivery is configured. The seed script provides categories only; official barangays and users are configured by an administrator. Public institutional notices are drafts.

## Structure

- `app/[[...path]]/route.js`: HTTP pages, actions, authenticated downloads and reports.
- `lib/auth.mjs`: credentials, sessions and request origin checks.
- `lib/policy.mjs`: role scope, complaint transition rules, metrics and CSV safety.
- `lib/operations.mjs`: transactional write operations.
- `lib/read.mjs`: scoped reads and descriptive aggregations.
- `lib/ui.mjs` and `public/style.css`: interface and design system.
- `db/schema.sql`: initial relational database schema.
- `scripts/setup.mjs`: database initialization and administrator bootstrap.
- `tests/policy.test.mjs`: starter unit tests.

## Optional demonstration records

On a dedicated empty demonstration database, initialize the DILG account first and set DEMO_SEED=YES and DEMO_PASSWORD (a unique password of at least 12 characters) in the environment. Run `node --env-file=.env scripts/demo.mjs`. This adds five clearly fictional barangays and 300 fictional complaints; no real municipality records are included. The script refuses to run if any barangay already exists or NODE_ENV is production.

## Integration checks

With a dedicated disposable test database and running application, load the same DATABASE_URL, APP_ORIGIN, BOOTSTRAP_EMAIL and BOOTSTRAP_PASSWORD into the process and run `npm run test:integration`. The test creates fictional accounts and records, so never run it against production. CI is intended to execute this suite with an ephemeral PostgreSQL service.
