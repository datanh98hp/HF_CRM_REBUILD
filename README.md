# Finance CRM

Finance CRM is planned as a modular monolith: NestJS REST API, Next.js staff web client, PostgreSQL as the business source of truth through Prisma, and Redis for background queue transport/cache.

## Implementation snapshot — last reconciled 2026-12-04

The following implementation details are a historical snapshot reconciled on 2026-12-04, not a verification of the repository or runtime on the current date. P0-0 provides the Prisma/PostgreSQL client foundation, Redis/BullMQ queue and worker lifecycle, validated runtime configuration, and operational probes. P0-1 provides staff authentication and scoped organization/access-control APIs, with staff web screens for users, branches and roles. The system `MANAGE` role no longer receives default functional permissions; the two grants migrations were confirmed applied on the development database when checked with `.env.dev` (30/30 migrations up to date). Production migration status was unverified. The earlier P1000 came from running Prisma on the host without loading `.env.dev`, so it used the local fallback URL. P0-2 provides customer, assignment, care history, loan product/formula, loan request/contract and document workflows. Customer profiles include optional CCCD, address, place of origin, sex and place of issue fields; the migration was applied and verified on the isolated test database. P0-3 includes scoped plan/task APIs, immutable result revisions, audited verification decisions, verified-only KPI aggregation, and a task/KPI/calendar workspace. Task evidence supports upload and download through scanned private storage; global ADMIN can delete attachments with audit. Production storage/scanner validation remained open. P0-4 provides the background customer import pipeline (CSV/XLSX upload, local temp storage, ClamAV scan, worker parsing, atomic dedupe/import, file cleanup, count-only audit) with a staff UI at `/customers/import`. P0-5 (realtime chat) was skipped from the active implementation plan. P0-6 was in active implementation with 21 staff route pages, including customer status management, audit, reports and task calendar. The sidebar and routes were gated by effective permissions and scope; the API remained the security boundary. Recent work also added mobile detail dialogs, scoped branch/user lists, session-expiry logout, shared contract-status styling, normalized currency formatting, and manager notifications stored in PostgreSQL and delivered to connected clients over SSE. CUSTOMER role login, mock tokens, customer-facing APIs and PWA were out of scope. The dashboard remained incomplete. CI pipeline work was excluded. See [docs/REQUIRES.md](docs/REQUIRES.md) for the consolidated requirements and recorded implementation limitations.

## Requirements accepted so far

- The CRM core includes customers, assignment, care history, follow-up tasks, plans and verified KPI.
- Loan requests are staff-recorded intake/tracking, not automated eligibility or approval; the `CUSTOMER` source remains for historical/imported records. A separate contract record is created/linked when a contract actually exists.
- Realtime chat between ADVISING and CUSTOMER is skipped from the active MVP. External CRM integration and custom reporting are deferred.
- A customer has one primary assigned adviser at a time, with assignment history retained.
- Only a global `ADMIN` or `OPERATOR` can soft-delete a customer. Deleted profiles are hidden from active customer lists/details while related contracts, loan requests, assignments, histories and references remain stored.
- Customer import runs in the background as an automatic full-batch pipeline: the file is scanned, parsed and imported without a preview/confirm step, valid rows are written atomically, duplicate and invalid rows are skipped and counted, and the temporary file is deleted afterwards. The earlier "preview then confirm the whole batch" requirement was replaced by this decision; see [docs/REQUIRES.md](docs/REQUIRES.md).
- CUSTOMER role authentication, customer mock tokens and customer-facing PWA are removed from the current product scope.

## Documentation

- [Consolidated requirements and scope](docs/REQUIRES.md)
- [Project documentation index](docs/README.md)
- [Architecture and current product description](DESCRIPTION.md)

## Prerequisites

- Node.js 24 LTS (the installed Node.js 24.22.2 meets this prerequisite).
- npm.
- Bash (Git Bash on Windows).
- Docker Desktop or another Docker Compose implementation for local PostgreSQL and Redis.

## Local development

1. Copy `.env.dev.example` to `.env.dev`. Keep the database name/user and password consistent between `POSTGRES_DB`/`POSTGRES_USER`/`POSTGRES_PASSWORD` and `DATABASE_URL`.
2. Set a random `AUTH_ACCESS_TOKEN_SECRET` of at least 32 characters and bootstrap operator username/display name/password in `.env.dev`; keep these local secrets out of source control.
3. Use the wrapper to start PostgreSQL and Redis: `bash scripts/docker-compose.sh dev up postgres redis`.
4. To run a root npm script in the toolbox container, use the wrapper's `app` action. For example, generate Prisma Client, apply migrations, and seed:

   ```bash
   bash scripts/docker-compose.sh dev app db:generate
   bash scripts/docker-compose.sh dev app db:migrate:dev
   bash scripts/docker-compose.sh dev app db:seed
   ```

   The wrapper builds the toolbox image as needed, installs locked dependencies in the container, and points database connections at the Compose PostgreSQL service. All environments seed the current customer status catalog/workflow, KPI catalog, and loan product catalog. Development/test may also fill eligible empty business tables with synthetic sample data; production never seeds customers and adds one clearly marked sample loan request only when an existing customer is available. Existing workflow transitions and populated tables are preserved. The same form runs checks/builds in the container: `bash scripts/docker-compose.sh dev app typecheck`, `... app test`, or `... app build`. Root npm scripts remain unchanged and run on the host when called directly.
5. To start the full API/worker/web Compose stack, run `npm run docker:dev:up` (or `npm run docker:test:up` for test). Both stacks apply migrations and start with empty business tables; seed data is opt-in with `bash scripts/docker-compose.sh dev seed` or `bash scripts/docker-compose.sh test seed`. Seeding in development/test fills eligible empty tables with synthetic sample data and leaves populated tables unchanged. Production seed commands remain explicit. The default ports are `http://localhost:3001` for the API and `http://localhost:3000` for the web. These compiled service containers are separate from one-off toolbox commands.
6. To allow other devices on the LAN to use the development app, set `LAN_BIND_ADDRESS=0.0.0.0` in `.env.dev`. Restart with `bash scripts/docker-compose.sh dev up`; open `http://<LAN-IP>:3000` on the other device. The browser calls the web app on the same origin; the web container forwards `/api/*` to the `api` Compose service on port 3001, so no host IP or public API URL is needed. PostgreSQL and Redis remain loopback-only. Restrict Windows Firewall inbound TCP ports 3000 and 3001 to `LocalSubnet` and the network profile in use; do not disable the firewall. This development setup uses HTTP and is intended for a trusted network.

API probes: `GET /health` (process liveness) and `GET /ready` (PostgreSQL and Redis readiness). OpenAPI UI is served at `/api/docs` in non-production environments. Staff auth and scoped access administration requirements are documented in [docs/REQUIRES.md](docs/REQUIRES.md). Database schema changes are managed by Prisma migrations; run `npm run db:migrate:dev` for local development and `npm run db:migrate:deploy` in deployment workflows.

## Docker Compose deployment

1. Copy `.env.prod.example` to `.env.prod`, replace domain placeholders and set real DNS/TLS values. Keep populated `.env.*` files outside source control.
2. Set `POSTGRES_PASSWORD`, `AUTH_ACCESS_TOKEN_SECRET`, `BOOTSTRAP_ADMIN_PASSWORD` and `BACKUP_ENCRYPTION_KEY` to unique secret-manager values. Do not use example or placeholder secrets.
3. Build and start the production stack with `npm run docker:prod:up`. The `migrate` one-shot service applies committed migrations before API and worker start. Do not run `npm run db:migrate:deploy` directly on the host when `DATABASE_URL` uses the Compose hostname `postgres`; that name is only resolvable inside the Compose network. To run migrations separately, use `docker compose --env-file .env.prod -f docker-compose.yml -f docker-compose.prod.yml run --rm migrate`.
4. Run `npm run docker:prod:seed` to provision the bootstrap operator and seed the customer status/workflow and KPI catalogs, plus the 24 VietP2P loan products. If a customer already exists, the seed also creates one clearly marked sample loan request; customer records are never seeded in production. Existing workflow transitions and product codes are preserved on reruns; seeded products remain drafts until their terms are confirmed and approved formulas are configured.

The production overlay publishes Caddy on ports `80/443`. Caddy proxies `WEB_DOMAIN` to the web container and `API_DOMAIN` to the API container. PostgreSQL and Redis are private to the Compose network. Use real DNS records, open ports 80/443 and replace both example domains before starting Caddy.

For production mode on a local machine, use `.env.prod.local` and the production-local scripts:

- `npm run docker:prod-local:up`
- `npm run docker:prod-local:seed`
- `npm run docker:prod-local:ps`
- `npm run docker:prod-local:logs`
- `npm run docker:prod-local:down`

Production-local uses `NODE_ENV=production`, the production Docker images/config, bind-mounted data under `./data/prod-local/`, 2 API replicas, 2 worker replicas and Caddy load balancing. The `up` script runs the Compose `migrate` service before starting API and worker containers, applying committed migrations. The default LAN URL is `https://192.168.20.209`; set `WEB_DOMAIN` and `API_DOMAIN` in `.env.prod.local` if the host uses another IP. Caddy routes `/api/*`, `/health`, `/ready` and `/api/docs*` to the API replicas, and all other paths to the web container. Port `80` redirects to HTTPS on `443`. PostgreSQL, Redis, web and API ports remain unpublished.

If running only the production-local migration, use `docker compose --env-file .env.prod.local -f docker-compose.yml -f docker-compose.prod.yml -f docker-compose.prod-local.yml run --rm migrate`. Compose starts PostgreSQL and waits for its health check before running the migration. Running `npm run db:migrate:deploy` directly on the host will fail when its database URL points to `postgres:5432`, because that service name is internal to Docker.

On Windows, keep Windows Firewall enabled and allow inbound TCP ports `80,443` from `LocalSubnet` on the active network profile. If the rule is missing, run PowerShell as Administrator:

```powershell
if (-not (Get-NetFirewallRule -DisplayName 'HF_CRM prod-local LAN' -ErrorAction SilentlyContinue)) {
  New-NetFirewallRule -DisplayName 'HF_CRM prod-local LAN' -Direction Inbound -Action Allow -Protocol TCP -LocalPort 80,443 -RemoteAddress LocalSubnet -Profile Private,Public
}
```

Open `https://<LAN-IP>` from other LAN devices. On the host itself, use `https://127.0.0.1`; Windows Docker Desktop does not reliably hairpin a host connection through its own LAN IP.

Other devices must trust this prod-local instance's Caddy root CA to avoid HTTPS certificate warnings. After starting the stack, copy `./data/prod-local/caddy/data/caddy/pki/authorities/local/root.crt` to each intended client and install it in that device's trusted root certificate store. On Windows, run `certutil -user -addstore Root root.crt`; compare its SHA-256 fingerprint with the one printed by `npm run docker:prod-local:trust` on the host. Share only `root.crt`, never `root.key`. Then open `https://<LAN-IP>`.

TLS termination is provided inside the Caddy container. The web and API containers communicate with Caddy over HTTP on the private Docker network; PostgreSQL, Redis, web and API ports are not published in the production overlays. Public production Caddy publishes ports `80/443` and obtains certificates for the configured domains.

The first `docker:prod-local:up` creates `.env.prod.local` from `.env.prod.local.example` with random local secrets. The file is gitignored. Run `npm run docker:prod-local:seed` once after the stack starts to create the bootstrap operator. Caddy's local root/intermediate CA and leaf certificates persist under `./data/prod-local/caddy/data/caddy/`; the root CA file is `pki/authorities/local/root.crt` inside that data directory. The `/data` bind mount preserves the same CA across Caddy container recreation.

To trust Caddy's local root CA for the current Windows user, run `npm run docker:prod-local:trust` in PowerShell. The script reads the root certificate from `/data/caddy/pki/authorities/local/root.crt`, prints its SHA-256 fingerprint, and adds it to the current user's Trusted Root Certification Authorities store; administrator privileges are not required. Then open `https://192.168.20.209`. The CA is local to this deployment and should only be trusted on devices that are intended to access this `prod-local` instance.

For local development, use `http://localhost:3000` and `http://localhost:3001`. Do not start the production overlay or Caddy for local development; production HTTPS is only for real domains with valid DNS and certificates.

The default production topology runs 2 API replicas behind Caddy and 2 BullMQ worker replicas. Set `API_REPLICAS` and `WORKER_REPLICAS` in `.env.prod` from `1` to `20`; `npm run docker:prod:up` applies those values as Compose scale settings. Caddy load-balances the `api:3001` service using round-robin and probes `/ready`. Both worker replicas consume the same Redis queue and use the shared import volume for temporary files.

The development and test overlays do not define or scale replicas; they remain single-instance API/worker stacks. Use `API_REPLICAS` and `WORKER_REPLICAS` only in `.env.prod`.

### Separate environments

Create local, ignored files from `.env.dev.example`, `.env.test.example`, and `.env.prod.example` named `.env.dev`, `.env.test`, and `.env.prod`. Use a different database, ports, volumes, and `AUTH_ACCESS_TOKEN_SECRET` for each environment. Production secrets belong in the deployment secret manager; never commit the populated `.env.*` files.

Run and manage each stack with the matching npm scripts:

- Development: `npm run docker:dev:up`, `npm run docker:dev:ps`, `npm run docker:dev:logs`, `npm run docker:dev:down`.
- Test: `npm run docker:test:up`, `npm run docker:test:ps`, `npm run docker:test:logs`, `npm run docker:test:down`.
- Production: `npm run docker:prod:up`, `npm run docker:prod:seed`, `npm run docker:prod:ps`, `npm run docker:prod:logs`, `npm run docker:prod:down`.

Each command reads only its matching `.env.*` file. Copy the corresponding `.env.*.example` before running it. PostgreSQL, Redis and toolbox `node_modules` are stored under `./data/<environment>/`; production Caddy data and config use `./data/<environment>/caddy/`. ClamAV signatures use the Docker named volume `clamav_database`, separate from `./data`. API/worker files use `./data/<environment>/storage/`: `customer-import`, `task-evidence`, `contracts-docs`, and `legacy-contracts` for existing document compatibility. Compose overlays choose the environment-specific host paths directly; no storage directory environment variables are needed.

Before starting, `scripts/validate-compose-data.mjs` verifies the effective Compose configuration and existing containers against the matching `./data/<environment>/` paths. The Bash wrapper and npm `up` scripts run this preflight. It also blocks startup if an old PostgreSQL or Redis named volume is left orphaned after its container was removed. If a check fails, inspect and migrate the old data before retrying; Compose never copies data between a named volume and a bind mount. Do not delete an old volume until the replacement data has been verified. Likewise, before moving existing uploads from old mounts (including `./apps/contracts` and old task-evidence/import directories), copy them into the matching `./data/<environment>/storage/` folders. The npm `docker:*` scripts and wrapper lifecycle actions execute Docker Compose on the host.

Set `POSTGRES_PASSWORD_URLENCODED` to the URL-encoded form of `POSTGRES_PASSWORD` in each environment file; Compose uses it in Prisma's PostgreSQL connection URL. Keep `POSTGRES_PASSWORD` unchanged for PostgreSQL initialization. For example, encode `@` as `%40`.

Run the bounded authenticated customer-list load test only against the isolated test stack with `npm run perf:test --workspace @finance-crm/api`. It defaults to 100 virtual users, 20 requests per second, and 60 seconds; virtual users share the test-admin token. It is restricted to `127.0.0.1:3002` and does not modify customer data.

These use distinct host data directories; stop a stack with the same `--env-file` and `-f` arguments followed by `down`. Stopping a stack preserves its data under `./data/`.

The Bash wrapper supports both Compose lifecycle commands and running an npm script inside the toolbox container:

```bash
bash scripts/docker-compose.sh dev up postgres redis
bash scripts/docker-compose.sh test ps
bash scripts/docker-compose.sh prod logs api
bash scripts/docker-compose.sh dev down
bash scripts/docker-compose.sh dev app typecheck
```

Production-local Bash wrapper commands:

```bash
bash scripts/docker-compose.sh prod-local up
bash scripts/docker-compose.sh prod-local seed
bash scripts/docker-compose.sh prod-local ps
bash scripts/docker-compose.sh prod-local logs caddy
bash scripts/docker-compose.sh prod-local app db:validate
bash scripts/docker-compose.sh prod-local down
```

It uses the matching `.env.dev`, `.env.test`, `.env.prod`, or `.env.prod.local` file and Compose overlay. `up` starts selected services in the background; `logs` follows output. The `app` action runs a root npm script in a one-off toolbox container; start required services first when that script needs PostgreSQL or Redis. For prod-local, open `https://127.0.0.1/` or `https://localhost/`; the Caddy local CA must be trusted by the host/browser for HTTPS without a certificate warning.

On Windows, if the browser reports a certificate error, start the `prod-local` stack first, then open PowerShell **as Administrator** in the repository root and run:

```powershell
Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
.\scripts\trust-caddy-local.ps1
```

This imports the local Caddy root certificate into the machine-wide Windows Trusted Root store. Use it only for local development, then restart the browser and open `https://127.0.0.1/` again.

### PostgreSQL backup and restore

Backup and restore use separate commands. Run `bash scripts/backup.sh dev` (replace `dev` with `test`, `prod`, or `prod-local` as needed) to create one AES-256-GCM encrypted bundle under the ignored repository `backup/` directory. It contains a PostgreSQL custom dump plus all local backend storage under `./data/<environment>/storage/` (contract documents, task evidence and import staging). The script requires the matching Compose stack to be running and briefly stops API/worker while it captures the database and files, then restarts them. PostgreSQL itself remains online for `pg_dump`. If MinIO/S3 is configured, the command refuses to produce a potentially incomplete local bundle; back up the matching object bucket separately first. Add `--db-only` to create a PostgreSQL-only backup.

Restore replaces the selected environment's database and local contract/task-evidence directories without an interactive confirmation. It verifies the encrypted bundle, environment/database identity, and expected storage paths; restores PostgreSQL into a temporary database; stops API/worker; snapshots existing files for rollback; restores the files; then activates the staged database. Existing DB connections are terminated during activation. Choose the environment carefully and preserve the bundle/key off-host. MinIO/S3 files require a separate approved object-store restore procedure.

```bash
bash scripts/restore.sh dev \
  backup/finance-crm-dev-2026-12-08T14-30-00-000Z.bundle.enc
```

Replace the sample backup filename with the actual `.bundle.enc` file under `backup/`.

Both scripts select the Compose project for each environment (`hf_crm`, `hf-crm-test`, `hf-crm-prod`, `hf-crm-prod-local`); set `COMPOSE_PROJECT_NAME` only when intentionally using a custom project. If the test stack uses a custom PostgreSQL volume, export the same `TEST_POSTGRES_DATA_VOLUME_NAME` used when starting it. Backups remain on this host until separately copied to approved off-site storage.

## Checks

- Host: `npm run typecheck`, `npm run test`, `npm run build`.
- Toolbox container: `bash scripts/docker-compose.sh dev app typecheck`, `... app test`, `... app build`.

If API suites fail to load with missing modules (`exceljs`, `unzipper`, `@aws-sdk/client-s3`) or a stale Prisma Client, run `npm install` and `npm run db:generate` (or run the checks inside the toolbox container) before retrying.

No production-readiness claim is made by this scaffold. See `AGENT.md`, the Phase 0 decision log, and P0 stage plans for required controls, gates and remaining configuration.
